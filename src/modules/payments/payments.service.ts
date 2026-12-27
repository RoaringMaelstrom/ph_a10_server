import { ObjectId, type Filter } from "mongodb"

import {
  collection,
  type PaymentDoc,
  type UserDoc,
} from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import { pageMeta, skipFor } from "../../utils/pagination.js"
import { containsRegex } from "../../utils/query.js"
import { notify } from "../notifications/notify.js"
import { purchaseLink, saleLink } from "../orders/orders.links.js"
import { presentOrder } from "../orders/orders.presenter.js"
import { orderIdMatch } from "../orders/orders.service.js"
import {
  fulfil,
  markAttemptFailed,
  recordFailure,
  releaseListing,
} from "./fulfilment.service.js"
import {
  refundPayment,
  retrieveSession,
  type CheckoutSession,
} from "./payments.gateway.js"
import type { AdminPaymentsQuery } from "./payments.validation.js"

const UNKNOWN_SESSION = "Payment not found"

async function outcome(session: CheckoutSession) {
  if (session.payment_status === "paid") {
    await fulfil(session)
    const payment = await (
      await collection("payments")
    ).findOne({ stripeSessionId: session.id })
    // Charged but sent straight back (sold to someone else, cancelled).
    return payment?.autoRefunded ? "failed" : "paid"
  }
  if (session.status === "expired") {
    await markAttemptFailed(session.id)
    return "expired"
  }
  const intent = session.payment_intent
  if (
    session.status === "complete" &&
    intent &&
    typeof intent !== "string" &&
    intent.status === "requires_payment_method"
  ) {
    await recordFailure(session)
    return "failed"
  }
  return "pending"
}

/**
 * The success page's check. It runs the same fulfilment as the webhook, so
 * the order is confirmed even when the webhook is late.
 */
export async function verify(user: UserDoc, sessionId: string) {
  const session = await retrieveSession(sessionId)
  const orderId = session?.metadata?.orderId
  if (!session || !ObjectId.isValid(orderId ?? "")) {
    throw ApiError.notFound(UNKNOWN_SESSION)
  }
  const orders = await collection("orders")
  const mine = { _id: new ObjectId(orderId), buyerId: user._id }
  if (!(await orders.findOne(mine))) throw ApiError.notFound(UNKNOWN_SESSION)

  const status = await outcome(session)
  const order = await orders.findOne(mine)
  if (!order) throw ApiError.notFound(UNKNOWN_SESSION)
  const { payment, ...rest } = await presentOrder(order, "buyer")
  return { status, order: rest, payment }
}

// ------------------------------------------------------------------- Admin

export async function refund(id: ObjectId, reason: string) {
  const orders = await collection("orders")
  const payments = await collection("payments")
  const order = await orders.findOne({ _id: id })
  if (!order) throw ApiError.notFound("Order not found")
  if (
    order.paymentStatus !== "paid" ||
    (order.status !== "confirmed" && order.status !== "shipped")
  ) {
    throw ApiError.conflict(
      "Only paid orders that haven’t been delivered can be refunded"
    )
  }
  const payment = await payments.findOne({ orderId: id, status: "paid" })
  if (!payment?.stripePaymentIntentId) {
    throw ApiError.conflict("This order has no card payment to refund")
  }

  await refundPayment(
    payment.stripePaymentIntentId,
    `refund-${id.toHexString()}`
  )

  // The money is on its way back, so record it whatever happened meanwhile.
  const now = new Date()
  await payments.updateOne(
    { _id: payment._id },
    { $set: { status: "refunded", updatedAt: now } }
  )
  const { modifiedCount } = await orders.updateOne(
    { _id: id, paymentStatus: "paid" },
    {
      $set: {
        status: "refunded",
        paymentStatus: "refunded",
        refundedAt: now,
        refundReason: reason,
        updatedAt: now,
      },
    }
  )
  await releaseListing(order)
  if (modifiedCount) {
    const { title } = order.listing
    await Promise.all([
      notify(order.buyerId, {
        type: "order_refunded",
        title: "Your order was refunded",
        message: `“${title}”: ${reason}`,
        link: await purchaseLink(order.buyerId, id),
      }),
      notify(order.sellerId, {
        type: "order_refunded",
        title: "An order was refunded",
        message: `“${title}”: ${reason}`,
        link: saleLink(id),
      }),
    ])
  }

  const saved = await orders.findOne({ _id: id })
  if (!saved) throw ApiError.notFound("Order not found")
  return presentOrder(saved, "admin")
}

export async function listForAdmin({ q, status, ...page }: AdminPaymentsQuery) {
  const filter: Filter<PaymentDoc> = {}
  if (status) filter.status = status
  if (q) {
    const match = containsRegex(q)
    const people = await (
      await collection("users")
    ).distinct("_id", { $or: [{ name: match }, { businessName: match }] })
    filter.$or = [
      { transactionId: match },
      { stripeSessionId: q },
      { buyerId: { $in: people } },
      { sellerId: { $in: people } },
      ...(orderIdMatch(q, "orderId") as Filter<PaymentDoc>[]),
    ]
  }

  const payments = await collection("payments")
  const person = (field: string, as: string, fields: string[]) => [
    {
      $lookup: {
        from: "users",
        localField: field,
        foreignField: "_id",
        pipeline: [
          {
            $project: Object.fromEntries(
              fields.map((name) => [name, { $ifNull: [`$${name}`, null] }])
            ),
          },
        ],
        as,
      },
    },
    { $set: { [as]: { $ifNull: [{ $first: `$${as}` }, null] } } },
  ]
  const [rows, total] = await Promise.all([
    payments
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: skipFor(page) },
        { $limit: page.limit },
        ...person("buyerId", "buyer", ["name", "email"]),
        ...person("sellerId", "seller", ["name", "businessName"]),
        {
          $project: {
            transactionId: { $ifNull: ["$transactionId", "$stripeSessionId"] },
            orderId: 1,
            amount: 1,
            currency: 1,
            method: 1,
            status: 1,
            createdAt: { $ifNull: ["$paidAt", "$createdAt"] },
            listingTitle: 1,
            buyer: 1,
            seller: 1,
          },
        },
      ])
      .toArray(),
    payments.countDocuments(filter),
  ])
  return { rows, meta: pageMeta(page, total) }
}

/** Platform totals. `revenue` is what was charged and not refunded. */
export async function summary() {
  const isPaid = { $eq: ["$status", "paid"] }
  const isRefunded = { $eq: ["$status", "refunded"] }
  const thisMonth = {
    $and: [
      isPaid,
      {
        $gte: [
          "$paidAt",
          { $dateTrunc: { date: "$$NOW", unit: "month", timezone: "+06:00" } },
        ],
      },
    ],
  }
  const count = (cond: object) => ({ $sum: { $cond: [cond, 1, 0] } })
  const amount = (cond: object) => ({ $sum: { $cond: [cond, "$amount", 0] } })

  const [row] = await (
    await collection("payments")
  )
    .aggregate([
      {
        $group: {
          _id: null,
          revenue: amount(isPaid),
          paidCount: count(isPaid),
          refundedAmount: amount(isRefunded),
          refundedCount: count(isRefunded),
          monthRevenue: amount(thisMonth),
          monthCount: count(thisMonth),
          failedCount: count({ $eq: ["$status", "failed"] }),
        },
      },
      { $project: { _id: 0 } },
    ])
    .toArray()
  return (
    row ?? {
      revenue: 0,
      paidCount: 0,
      refundedAmount: 0,
      refundedCount: 0,
      monthRevenue: 0,
      monthCount: 0,
      failedCount: 0,
    }
  )
}
