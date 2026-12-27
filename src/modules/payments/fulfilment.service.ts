import { randomInt } from "node:crypto"

import { MongoServerError, ObjectId } from "mongodb"

import { collection, type OrderDoc } from "../../config/collections.js"
import { notify } from "../notifications/notify.js"
import { purchaseLink, saleLink } from "../orders/orders.links.js"
import {
  paymentIntentId,
  paymentMethod,
  refundPayment,
  type CheckoutSession,
} from "./payments.gateway.js"

/** `TXN-20261227-8F3KQ2`: Bangladesh date, no look-alike characters. */
function newTransactionId(now: Date): string {
  const date = new Date(now.getTime() + 6 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
    .replaceAll("-", "")
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
  const code = Array.from(
    { length: 6 },
    () => alphabet[randomInt(alphabet.length)]
  ).join("")
  return `TXN-${date}-${code}`
}

/** Saves a charged session. Safe to repeat: one record per session. */
async function recordCharge(
  session: CheckoutSession,
  order: OrderDoc,
  status: "paid" | "refunded"
) {
  const now = new Date()
  const payments = await collection("payments")
  const save = () =>
    payments.updateOne(
      { stripeSessionId: session.id },
      [
        {
          $set: {
            _id: { $ifNull: ["$_id", new ObjectId()] },
            orderId: order._id,
            buyerId: order.buyerId,
            sellerId: order.sellerId,
            listingTitle: { $literal: order.listing.title },
            transactionId: {
              $ifNull: ["$transactionId", newTransactionId(now)],
            },
            stripePaymentIntentId: paymentIntentId(session),
            amount: (session.amount_total ?? order.amount * 100) / 100,
            currency: session.currency ?? "bdt",
            method: paymentMethod(session),
            // A refund is final: a late webhook can't turn it back.
            status: {
              $cond: [{ $eq: ["$status", "refunded"] }, "refunded", status],
            },
            ...(status === "refunded" ? { autoRefunded: true } : {}),
            gatewayResponse: {
              $literal: {
                id: session.id,
                status: session.status,
                payment_status: session.payment_status,
                amount_total: session.amount_total,
                currency: session.currency,
                payment_intent: paymentIntentId(session),
              },
            },
            paidAt: { $ifNull: ["$paidAt", now] },
            createdAt: { $ifNull: ["$createdAt", now] },
            updatedAt: now,
          },
        },
      ],
      { upsert: true }
    )
  try {
    await save()
  } catch (error) {
    // The webhook and the success page inserted at once (or a one in a
    // billion transaction id clash): the second try updates.
    if (!(error instanceof MongoServerError && error.code === 11000)) throw error
    await save()
  }
}

/** The buyer paid for something we can't sell them: send the money back. */
async function refundCharge(session: CheckoutSession, order: OrderDoc) {
  const intent = paymentIntentId(session)
  if (intent) await refundPayment(intent, `refund-session-${session.id}`)
  await recordCharge(session, order, "refunded")
}

async function refundOrder(
  session: CheckoutSession,
  order: OrderDoc,
  reason: string
) {
  await refundCharge(session, order)
  const now = new Date()
  const { modifiedCount } = await (
    await collection("orders")
  ).updateOne(
    { _id: order._id, paymentStatus: { $nin: ["paid", "refunded"] } },
    {
      $set: {
        status: "refunded",
        paymentStatus: "refunded",
        paidAt: now,
        refundedAt: now,
        refundReason: reason,
        updatedAt: now,
      },
    }
  )
  if (modifiedCount) {
    await notify(order.buyerId, {
      type: "order_refunded",
      title: "Your payment was refunded",
      message: `“${order.listing.title}”: ${reason}`,
      link: await purchaseLink(order.buyerId, order._id),
    })
  }
}

/**
 * Turns a paid Stripe session into a confirmed order. The webhook and the
 * success page both call this, possibly at the same time or repeatedly, so
 * every step is safe to run again and only the call that confirms the order
 * sends the notifications.
 */
export async function fulfil(session: CheckoutSession): Promise<void> {
  const orderId = session.metadata?.orderId
  if (session.payment_status !== "paid" || !ObjectId.isValid(orderId ?? "")) {
    return
  }
  const orders = await collection("orders")
  const listings = await collection("listings")
  const _id = new ObjectId(orderId)
  const order = await orders.findOne({ _id })
  if (!order) {
    console.error(`[payments] paid session ${session.id} has no order`)
    return
  }

  if (order.paymentStatus === "paid" || order.paymentStatus === "refunded") {
    // Normally a repeat. But if another session already paid for this
    // order, the buyer was charged twice.
    const settled = await (
      await collection("payments")
    ).findOne({ orderId: _id, status: { $in: ["paid", "refunded"] } })
    const known = await (
      await collection("payments")
    ).findOne({
      stripeSessionId: session.id,
      status: { $in: ["paid", "refunded"] },
    })
    if (settled && !known) await refundCharge(session, order)
    return
  }
  if (order.status === "cancelled") {
    await refundOrder(session, order, "This order was cancelled before the payment arrived.")
    return
  }

  // Claim the item. Only one order can, so two buyers can't both get it.
  const claim = await listings.updateOne(
    {
      _id: order.listingId,
      $or: [{ status: { $ne: "sold" } }, { soldOrderId: _id }],
    },
    { $set: { status: "sold", soldOrderId: _id, updatedAt: new Date() } }
  )
  if (!claim.matchedCount) {
    await refundOrder(session, order, "Another buyer paid for this item first.")
    return
  }

  await recordCharge(session, order, "paid")
  const now = new Date()
  const { modifiedCount } = await orders.updateOne(
    { _id, status: "pending" },
    {
      $set: {
        status: "confirmed",
        paymentStatus: "paid",
        paidAt: now,
        updatedAt: now,
      },
    }
  )
  if (!modifiedCount) {
    const latest = await orders.findOne({ _id })
    if (latest?.status === "cancelled") {
      // Cancelled between the check above and now: put the item back.
      await releaseListing(latest)
      await refundOrder(session, latest, "This order was cancelled before the payment arrived.")
    }
    return
  }

  await Promise.all([
    notify(order.buyerId, {
      type: "payment_succeeded",
      title: "Payment successful",
      message: `You paid for “${order.listing.title}”. The seller will send it soon.`,
      link: await purchaseLink(order.buyerId, _id),
    }),
    notify(order.sellerId, {
      type: "order_placed",
      title: "You have a new order",
      message: `“${order.listing.title}” was bought and paid for. Send it to the buyer.`,
      link: saleLink(_id),
    }),
  ])
}

/** Puts the item an order had claimed back on sale, unless it was deleted. */
export async function releaseListing(order: OrderDoc): Promise<void> {
  await (
    await collection("listings")
  ).updateOne(
    {
      _id: order.listingId,
      status: "sold",
      soldOrderId: order._id,
      isDeleted: false,
    },
    { $set: { status: "active", soldOrderId: null, updatedAt: new Date() } }
  )
}

export async function markAttemptFailed(sessionId: string): Promise<void> {
  await (
    await collection("payments")
  ).updateOne(
    { stripeSessionId: sessionId, status: "pending" },
    { $set: { status: "failed", updatedAt: new Date() } }
  )
}

/** A delayed payment method was declined. The buyer can try again. */
export async function recordFailure(session: CheckoutSession): Promise<void> {
  await markAttemptFailed(session.id)
  const orderId = session.metadata?.orderId
  if (!ObjectId.isValid(orderId ?? "")) return
  await (
    await collection("orders")
  ).updateOne(
    {
      _id: new ObjectId(orderId),
      status: "pending",
      paymentStatus: "unpaid",
      checkoutSessionId: session.id,
    },
    { $set: { paymentStatus: "failed" } }
  )
}
