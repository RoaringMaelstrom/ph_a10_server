import type { RequestHandler } from "express"

import { env } from "../../config/env.js"
import { stripe } from "../../config/stripe.js"
import { ApiError } from "../../utils/ApiError.js"
import { fulfil, markAttemptFailed, recordFailure } from "./fulfilment.service.js"
import { retrieveSession } from "./payments.gateway.js"

/**
 * POST /api/v1/payments/webhook. Mounted in app.ts with a raw body.
 * An error answers 5xx, which makes Stripe send the event again.
 */
export const stripeWebhook: RequestHandler = async (req, res) => {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new ApiError(503, "The Stripe webhook isn’t configured")
  }
  const signature = req.headers["stripe-signature"]
  let event
  try {
    event = stripe.webhooks.constructEvent(
      req.body as Buffer,
      typeof signature === "string" ? signature : "",
      env.STRIPE_WEBHOOK_SECRET
    )
  } catch {
    throw ApiError.badRequest("Invalid Stripe signature")
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      // Read it again: the event has no charge details and may be old.
      const session = await retrieveSession(event.data.object.id)
      if (session) await fulfil(session)
      break
    }
    case "checkout.session.async_payment_failed":
      await recordFailure(event.data.object)
      break
    case "checkout.session.expired":
      await markAttemptFailed(event.data.object.id)
      break
  }
  res.json({ received: true })
}
