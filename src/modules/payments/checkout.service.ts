import { ObjectId } from "mongodb"

import { collection, type OrderDoc, type UserDoc } from "../../config/collections.js"
import { env } from "../../config/env.js"
import { stripe } from "../../config/stripe.js"
import { ApiError } from "../../utils/ApiError.js"
import { assertBuyable } from "../orders/orders.service.js"
import { fulfil, markAttemptFailed } from "./fulfilment.service.js"
import { callStripe, retrieveSession } from "./payments.gateway.js"

const START_FAILED = "We couldn’t start the payment. Please try again."

/** Closes the order's open Stripe page, so it can't be paid any more. */
export async function closeCheckout(order: OrderDoc): Promise<void> {
  if (!order.checkoutSessionId) return
  try {
    await stripe.checkout.sessions.expire(order.checkoutSessionId)
    await markAttemptFailed(order.checkoutSessionId)
  } catch (error) {
    // Already finished or expired. If it was paid in the meantime,
    // fulfilment sees the order's state and refunds the buyer.
    console.warn("[stripe] could not expire a session:", error)
  }
}

export async function createCheckout(buyer: UserDoc, orderId: string) {
  const orders = await collection("orders")
  const order = await orders.findOne({
    _id: new ObjectId(orderId),
    buyerId: buyer._id,
  })
  if (!order) throw ApiError.notFound("Order not found")
  if (order.paymentStatus === "paid") {
    throw ApiError.conflict("This order has already been paid for")
  }
  if (order.status !== "pending") {
    throw ApiError.conflict(`This order was ${order.status}`)
  }
  await assertBuyable(order.listingId, buyer._id)

  const previousId = order.checkoutSessionId
  if (previousId) {
    const previous = await retrieveSession(previousId)
    if (previous?.payment_status === "paid") {
      await fulfil(previous)
      throw ApiError.conflict("This order has already been paid for")
    }
    if (previous?.status === "complete") {
      throw ApiError.conflict("Your payment is still being processed")
    }
    if (previous?.status === "open") {
      const current =
        order.checkoutVersion?.getTime() === order.updatedAt.getTime()
      if (current && previous.url) {
        return { url: previous.url, sessionId: previous.id }
      }
      await closeCheckout(order)
    }
  }

  const id = order._id.toHexString()
  const session = await callStripe(START_FAILED, () =>
    stripe.checkout.sessions.create(
      {
        mode: "payment",
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "bdt",
              unit_amount: order.amount * 100,
              product_data: {
                name: order.listing.title,
                ...(order.listing.image
                  ? { images: [order.listing.image] }
                  : {}),
              },
            },
          },
        ],
        client_reference_id: id,
        customer_email: buyer.email,
        metadata: { orderId: id },
        payment_intent_data: { metadata: { orderId: id } },
        success_url: `${env.clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${env.clientUrl}/payment/cancel?order_id=${id}`,
      },
      {
        // A double click gets the same session. A changed order, or one
        // whose last session ended, gets a new one.
        idempotencyKey: `checkout-${id}-${order.updatedAt.getTime()}-${previousId ?? "first"}`,
      }
    )
  )
  if (!session.url) throw new ApiError(502, START_FAILED)

  const now = new Date()
  await (
    await collection("payments")
  ).updateOne(
    { stripeSessionId: session.id },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        orderId: order._id,
        buyerId: order.buyerId,
        sellerId: order.sellerId,
        listingTitle: order.listing.title,
        stripeSessionId: session.id,
        stripePaymentIntentId: null,
        amount: order.amount,
        currency: "bdt",
        method: null,
        status: "pending",
        gatewayResponse: null,
        paidAt: null,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true }
  )
  // The order's own `updatedAt` stays: it versions the session.
  const { matchedCount } = await orders.updateOne(
    { _id: order._id, status: "pending" },
    {
      $set: {
        checkoutSessionId: session.id,
        checkoutVersion: order.updatedAt,
      },
    }
  )
  if (!matchedCount) {
    // Cancelled while we were talking to Stripe.
    await closeCheckout({ ...order, checkoutSessionId: session.id })
    throw ApiError.conflict("This order is no longer open")
  }
  return { url: session.url, sessionId: session.id }
}
