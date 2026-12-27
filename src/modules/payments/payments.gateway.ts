import Stripe from "stripe"

import { stripe } from "../../config/stripe.js"
import { ApiError } from "../../utils/ApiError.js"

/** Runs a Stripe call, hiding Stripe's own error behind a readable 502. */
export async function callStripe<T>(
  message: string,
  request: () => Promise<T>
): Promise<T> {
  try {
    return await request()
  } catch (error) {
    console.error("[stripe]", error)
    throw new ApiError(502, message)
  }
}

function isStripeError(error: unknown, code: string): boolean {
  return error instanceof Stripe.errors.StripeError && error.code === code
}

/** A Checkout session with how it was paid, or null when unknown. */
export async function retrieveSession(id: string) {
  try {
    return await stripe.checkout.sessions.retrieve(id, {
      expand: ["payment_intent.latest_charge"],
    })
  } catch (error) {
    if (isStripeError(error, "resource_missing")) return null
    console.error("[stripe]", error)
    throw new ApiError(502, "We couldn’t reach the payment service. Try again.")
  }
}

export type CheckoutSession = Omit<
  NonNullable<Awaited<ReturnType<typeof retrieveSession>>>,
  "lastResponse"
>

export function paymentIntentId(session: CheckoutSession): string | null {
  const intent = session.payment_intent
  return typeof intent === "string" ? intent : (intent?.id ?? null)
}

/** `card`, `link`, … or null before anything was charged. */
export function paymentMethod(session: CheckoutSession): string | null {
  const intent = session.payment_intent
  const charge =
    intent && typeof intent !== "string" ? intent.latest_charge : null
  return charge && typeof charge !== "string"
    ? (charge.payment_method_details?.type ?? null)
    : null
}

/** Refunds a whole payment. Asking twice is harmless. */
export async function refundPayment(intentId: string, idempotencyKey: string) {
  await callStripe("The refund didn’t go through. Please try again.", async () => {
    try {
      await stripe.refunds.create(
        { payment_intent: intentId },
        { idempotencyKey }
      )
    } catch (error) {
      if (!isStripeError(error, "charge_already_refunded")) throw error
    }
  })
}
