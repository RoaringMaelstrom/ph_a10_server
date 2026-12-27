import type { ObjectId } from "mongodb"

import {
  collection,
  type OrderDoc,
  type PaymentDoc,
  type UserDoc,
} from "../../config/collections.js"

/** Who is reading an order decides which contact details it carries. */
export type Viewer = "buyer" | "seller" | "admin"

export function toPayment(payment: PaymentDoc) {
  return {
    _id: payment._id,
    orderId: payment.orderId,
    transactionId: payment.transactionId ?? payment.stripeSessionId,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    createdAt: payment.paidAt ?? payment.createdAt,
  }
}

/** The order's paid or refunded payment; the real one before a duplicate. */
export async function findPayment(orderId: ObjectId) {
  return (await collection("payments")).findOne(
    { orderId, status: { $in: ["paid", "refunded"] } },
    { sort: { autoRefunded: 1, createdAt: 1 } }
  )
}

const byId = <T extends { _id: ObjectId }>(rows: T[]) =>
  new Map(rows.map((row) => [row._id.toHexString(), row]))

/**
 * Orders as the API returns them. Title, price and photo come from the
 * snapshot on the order, so a deleted or edited listing changes nothing.
 */
export async function presentOrders(orders: OrderDoc[], viewer: Viewer) {
  const [users, listings, reviews] = await Promise.all([
    collection("users"),
    collection("listings"),
    collection("reviews"),
  ])
  const people = orders.flatMap((order) => [order.buyerId, order.sellerId])
  const [userRows, liveRows, reviewRows] = await Promise.all([
    users.find({ _id: { $in: people } }).toArray(),
    listings
      .find(
        { _id: { $in: orders.map((o) => o.listingId) }, isDeleted: false },
        { projection: { _id: 1 } }
      )
      .toArray(),
    reviews.find({ orderId: { $in: orders.map((o) => o._id) } }).toArray(),
  ])
  const userById = byId(userRows)
  const existing = new Set(liveRows.map((row) => row._id.toHexString()))
  const reviewByOrder = new Map(
    reviewRows.map((row) => [row.orderId.toHexString(), row])
  )

  const withEmail = (user: UserDoc) =>
    viewer === "admin" ? { email: user.email } : {}

  return orders.map((order) => {
    const seller = userById.get(order.sellerId.toHexString())
    const buyer = userById.get(order.buyerId.toHexString())
    const review = reviewByOrder.get(order._id.toHexString())
    const { title, image, price, condition } = order.listing
    return {
      _id: order._id,
      buyerId: order.buyerId,
      listing: {
        _id: order.listingId,
        title,
        image,
        price,
        condition,
        isDeleted: !existing.has(order.listingId.toHexString()),
      },
      seller: seller
        ? {
            _id: seller._id,
            name: seller.name,
            businessName: seller.businessName ?? null,
            image: seller.image ?? null,
            ...withEmail(seller),
          }
        : null,
      ...(viewer === "buyer"
        ? {}
        : {
            buyer: buyer
              ? {
                  _id: buyer._id,
                  name: buyer.name,
                  image: buyer.image ?? null,
                  ...withEmail(buyer),
                }
              : null,
          }),
      ...(viewer === "admin" ? { refundReason: order.refundReason } : {}),
      amount: order.amount,
      status: order.status,
      paymentStatus: order.paymentStatus,
      shippingAddress: order.shippingAddress,
      paidAt: order.paidAt,
      shippedAt: order.shippedAt,
      deliveredAt: order.deliveredAt,
      cancelledAt: order.cancelledAt,
      refundedAt: order.refundedAt,
      review: review
        ? {
            _id: review._id,
            rating: review.rating,
            comment: review.comment,
            createdAt: review.createdAt,
          }
        : null,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    }
  })
}

/** One order with its payment. */
export async function presentOrder(order: OrderDoc, viewer: Viewer) {
  const [[presented], payment] = await Promise.all([
    presentOrders([order], viewer),
    findPayment(order._id),
  ])
  return { ...presented!, payment: payment ? toPayment(payment) : null }
}
