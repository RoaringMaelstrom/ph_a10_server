import { MongoServerError, ObjectId, type Document, type Filter } from "mongodb"

import {
  collection,
  LIVE_STATUSES,
  type OrderDoc,
  type UserDoc,
} from "../../config/collections.js"
import { assertCanSell } from "../../middlewares/requireApprovedSeller.js"
import { ApiError } from "../../utils/ApiError.js"
import { pageMeta, skipFor, type Page } from "../../utils/pagination.js"
import { containsRegex } from "../../utils/query.js"
import { notify } from "../notifications/notify.js"
import { closeCheckout } from "../payments/checkout.service.js"
import { purchaseLink, SALES_LINK } from "./orders.links.js"
import {
  presentOrder,
  presentOrders,
  type Viewer,
} from "./orders.presenter.js"
import type {
  AdminOrdersQuery,
  CreateOrderInput,
  OrdersQuery,
} from "./orders.validation.js"

const NOT_FOUND = "Order not found"

/** The listing if this buyer can order it now; throws otherwise. */
export async function assertBuyable(listingId: ObjectId, buyerId: ObjectId) {
  const listing = await (
    await collection("listings")
  ).findOne({ _id: listingId, isDeleted: false })
  if (!listing) throw ApiError.notFound("This listing is no longer available")
  if (listing.sellerId.equals(buyerId)) {
    throw ApiError.forbidden("You can’t buy your own listing")
  }
  if (listing.status === "sold") {
    throw ApiError.conflict("Sorry, this item has already been sold")
  }
  const seller = await (
    await collection("users")
  ).findOne({ _id: listing.sellerId })
  if (
    !LIVE_STATUSES.includes(listing.status) ||
    !seller ||
    seller.isBanned ||
    seller.isSuspended
  ) {
    throw ApiError.conflict("This listing isn’t available right now")
  }
  return listing
}

/**
 * Creates an unpaid order. The price comes from the listing in the database.
 * A buyer has at most one open order per listing: ordering again updates it.
 */
export async function create(
  buyer: UserDoc,
  { listingId, shippingAddress }: CreateOrderInput
) {
  const listing = await assertBuyable(new ObjectId(listingId), buyer._id)
  const orders = await collection("orders")
  const now = new Date()
  const open: Filter<OrderDoc> = {
    buyerId: buyer._id,
    listingId: listing._id,
    status: "pending",
  }
  const current = {
    listing: {
      title: listing.title,
      image: listing.images[0] ?? null,
      price: listing.price,
      condition: listing.condition,
      categoryId: listing.categoryId,
    },
    amount: listing.price,
    shippingAddress,
  }

  const reuse = async () => {
    // `updatedAt` moves only when something changed: it versions the Stripe
    // session, so a double click gets the same one.
    await orders.updateOne(
      {
        ...open,
        $or: Object.entries(current).map(([key, value]) => ({
          [key]: { $ne: value },
        })) as Filter<OrderDoc>[],
      },
      { $set: { ...current, updatedAt: now } }
    )
    return orders.findOne(open)
  }

  let order = await reuse()
  let created = false
  if (!order) {
    order = {
      _id: new ObjectId(),
      buyerId: buyer._id,
      sellerId: listing.sellerId,
      listingId: listing._id,
      ...current,
      status: "pending",
      paymentStatus: "unpaid",
      paidAt: null,
      shippedAt: null,
      deliveredAt: null,
      cancelledAt: null,
      refundedAt: null,
      refundReason: null,
      createdAt: now,
      updatedAt: now,
    }
    try {
      await orders.insertOne(order)
      created = true
    } catch (error) {
      // Two requests at once: the unique index let only one through.
      if (!(error instanceof MongoServerError && error.code === 11000)) {
        throw error
      }
      order = await reuse()
      if (!order) throw ApiError.conflict("Please try again")
    }
  }
  return { created, order: await presentOrder(order, "buyer") }
}

async function list(filter: Filter<OrderDoc>, page: Page, viewer: Viewer) {
  const orders = await collection("orders")
  const [rows, total] = await Promise.all([
    orders
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(page))
      .limit(page.limit)
      .toArray(),
    orders.countDocuments(filter),
  ])
  return {
    rows: await presentOrders(rows, viewer),
    meta: pageMeta(page, total),
  }
}

export function listPurchases(buyer: UserDoc, query: OrdersQuery) {
  const { status, ...page } = query
  return list(
    { buyerId: buyer._id, ...(status ? { status: { $in: status } } : {}) },
    page,
    "buyer"
  )
}

/** Sellers see an order once it has been paid for. */
export function listSales(seller: UserDoc, query: OrdersQuery) {
  const { status, ...page } = query
  return list(
    {
      sellerId: seller._id,
      paymentStatus: { $in: ["paid", "refunded"] },
      ...(status ? { status: { $in: status } } : {}),
    },
    page,
    "seller"
  )
}

/** 404 rather than 403 for someone else's order, so ids don't leak. */
export async function getOne(user: UserDoc, id: ObjectId) {
  const order = await (await collection("orders")).findOne({ _id: id })
  if (!order) throw ApiError.notFound(NOT_FOUND)
  if (user.role === "admin") return presentOrder(order, "admin")
  if (order.buyerId.equals(user._id)) return presentOrder(order, "buyer")
  if (order.sellerId.equals(user._id)) return presentOrder(order, "seller")
  throw ApiError.notFound(NOT_FOUND)
}

// ------------------------------------------------------------- Transitions

/** Changes an order only if it is still in the expected state. */
async function transition(
  owned: Filter<OrderDoc>,
  expected: Filter<OrderDoc>,
  changes: Partial<OrderDoc>,
  conflict: string
): Promise<OrderDoc> {
  const orders = await collection("orders")
  const saved = await orders.findOneAndUpdate(
    { $and: [owned, expected] },
    { $set: { ...changes, updatedAt: new Date() } },
    { returnDocument: "after" }
  )
  if (saved) return saved
  throw (await orders.findOne(owned))
    ? ApiError.conflict(conflict)
    : ApiError.notFound(NOT_FOUND)
}

export async function ship(seller: UserDoc, id: ObjectId) {
  const order = await transition(
    { _id: id, sellerId: seller._id },
    { status: "confirmed", paymentStatus: "paid" },
    { status: "shipped", shippedAt: new Date() },
    "Only paid orders waiting to be sent can be marked as shipped"
  )
  await notify(order.buyerId, {
    type: "order_shipped",
    title: "Your order is on its way",
    message: `“${order.listing.title}” was shipped by the seller.`,
    link: await purchaseLink(order.buyerId, id),
  })
  return presentOrder(order, "seller")
}

/** The buyer confirms delivery, or the seller after handing it over. */
export async function deliver(user: UserDoc, id: ObjectId) {
  const found = await (
    await collection("orders")
  ).findOne({
    _id: id,
    $or: [{ buyerId: user._id }, { sellerId: user._id }],
  })
  if (!found) throw ApiError.notFound(NOT_FOUND)
  const asBuyer = found.buyerId.equals(user._id)
  if (!asBuyer) assertCanSell(user)

  const order = await transition(
    { _id: id },
    { status: "shipped" },
    { status: "delivered", deliveredAt: new Date() },
    "Only shipped orders can be marked as delivered"
  )
  const { title } = order.listing
  await notify(
    asBuyer ? order.sellerId : order.buyerId,
    asBuyer
      ? {
          type: "order_delivered",
          title: "Order delivered",
          message: `The buyer received “${title}”.`,
          link: SALES_LINK,
        }
      : {
          type: "order_delivered",
          title: "Order delivered",
          message: `The seller marked “${title}” as delivered. How was it?`,
          link: await purchaseLink(order.buyerId, id),
        }
  )
  return presentOrder(order, asBuyer ? "buyer" : "seller")
}

export async function cancel(buyer: UserDoc, id: ObjectId) {
  const order = await transition(
    { _id: id, buyerId: buyer._id },
    { status: "pending", paymentStatus: { $in: ["unpaid", "failed"] } },
    { status: "cancelled", cancelledAt: new Date() },
    "Only unpaid orders can be cancelled"
  )
  await closeCheckout(order)
  return presentOrder(order, "buyer")
}

// ------------------------------------------------------------------- Admin

/** Orders whose id is, or ends with, what the admin typed (`#1A2B3C4D`). */
export function orderIdMatch(q: string, field: string): Document[] {
  const id = q.replace(/^#/, "").toLowerCase()
  if (!/^(?:[a-f\d]{8}|[a-f\d]{24})$/.test(id)) return []
  return [
    {
      $expr: {
        $regexMatch: { input: { $toString: `$${field}` }, regex: `${id}$` },
      },
    },
  ]
}

async function adminFilter({
  q,
  status,
  paymentStatus,
  from,
  to,
}: AdminOrdersQuery): Promise<Filter<OrderDoc>> {
  const filter: Filter<OrderDoc> = {}
  if (status) filter.status = status
  if (paymentStatus) filter.paymentStatus = paymentStatus
  if (from || to) {
    // Days are Bangladesh days (UTC+6), both ends included.
    filter.createdAt = {
      ...(from ? { $gte: new Date(`${from}T00:00:00+06:00`) } : {}),
      ...(to ? { $lte: new Date(`${to}T23:59:59.999+06:00`) } : {}),
    }
  }
  if (q) {
    const match = containsRegex(q)
    const people = await (
      await collection("users")
    ).distinct("_id", { $or: [{ name: match }, { email: match }] })
    filter.$or = [
      { buyerId: { $in: people } },
      { sellerId: { $in: people } },
      ...(orderIdMatch(q, "_id") as Filter<OrderDoc>[]),
    ]
  }
  return filter
}

export async function listForAdmin(query: AdminOrdersQuery) {
  const { page, limit } = query
  return list(await adminFilter(query), { page, limit }, "admin")
}
