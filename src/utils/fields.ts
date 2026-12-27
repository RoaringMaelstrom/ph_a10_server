import { z } from "zod"

/** Field rules shared by several modules. They mirror the client's forms. */

const BD_MOBILE = /^01[3-9]\d{8}$/

/** "+880 1712-345678" → "01712345678". */
function normalizeBdPhone(value: string): string {
  const digits = value.replace(/[\s()-]/g, "")
  if (digits.startsWith("+880")) return digits.slice(3)
  if (digits.startsWith("880") && digits.length === 13) return digits.slice(2)
  return digits
}

export function bdMobile(requiredMessage: string) {
  return z
    .string({ error: requiredMessage })
    .trim()
    .min(1, requiredMessage)
    .transform(normalizeBdPhone)
    .refine(
      (value) => BD_MOBILE.test(value),
      "Enter a Bangladeshi mobile number, e.g. 01712 345678"
    )
}

export const businessName = z
  .string()
  .trim()
  .min(2, "Enter your shop or business name")
  .max(80, "Keep it under 80 characters")

export const businessDescription = z
  .string()
  .trim()
  .min(30, "Tell us a bit more: at least 30 characters")
  .max(600, "Keep it under 600 characters")

/** "" and undefined → null, so an empty optional field is stored as null. */
export const emptyToNull = (value: unknown) =>
  value === undefined || (typeof value === "string" && !value.trim())
    ? null
    : value

/** Why an admin rejected, removed, banned, suspended or refunded something. */
export const moderationReason = z
  .string({ error: "Give a reason" })
  .trim()
  .min(10, "Write at least 10 characters so they know what to fix")
  .max(500, "Keep it under 500 characters")
