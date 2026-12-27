import { z } from "zod"

import { moderationReason } from "../../utils/fields.js"
import { pageParams } from "../../utils/pagination.js"
import { textParam } from "../../utils/query.js"

export const checkoutSchema = z.object({
  orderId: z.string().regex(/^[a-f\d]{24}$/i, "Choose an order"),
})

export const verifyQuerySchema = z.object({
  session_id: z
    .string({ error: "session_id is required" })
    .regex(/^cs_[A-Za-z0-9_]{8,255}$/, "Unknown payment session"),
})

export const refundSchema = z.object({ reason: moderationReason })

export const adminPaymentsQuerySchema = z.object({
  q: textParam,
  status: z.enum(["paid", "refunded", "failed"]).optional(),
  ...pageParams(20),
})
export type AdminPaymentsQuery = z.output<typeof adminPaymentsQuerySchema>
