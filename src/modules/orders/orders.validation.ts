import { z } from "zod"

import { ORDER_STATUSES, PAYMENT_STATUSES } from "../../config/collections.js"
import { bdMobile, emptyToNull } from "../../utils/fields.js"
import { pageParams } from "../../utils/pagination.js"
import { listParam, textParam } from "../../utils/query.js"

export const createOrderSchema = z.object({
  listingId: z.string().regex(/^[a-f\d]{24}$/i, "Choose a listing"),
  shippingAddress: z.object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter the name of the person receiving the item")
      .max(80, "Keep it under 80 characters"),
    phone: bdMobile("Enter a mobile number the courier can call"),
    addressLine: z
      .string()
      .trim()
      .min(8, "Enter the house, road and area")
      .max(160, "Keep it under 160 characters"),
    city: z
      .string()
      .trim()
      .min(2, "Enter the city or district")
      .max(60, "Keep it under 60 characters"),
    postalCode: z.preprocess(
      emptyToNull,
      z
        .string()
        .trim()
        .regex(/^\d{4}$/, "Postcodes in Bangladesh have 4 digits")
        .nullable()
    ),
    note: z.preprocess(
      emptyToNull,
      z.string().trim().max(300, "Keep it under 300 characters").nullable()
    ),
  }),
})
export type CreateOrderInput = z.output<typeof createOrderSchema>

export const ordersQuerySchema = z.object({
  status: listParam(ORDER_STATUSES),
  ...pageParams(10),
})
export type OrdersQuery = z.output<typeof ordersQuerySchema>

const day = z.iso.date("Use a date like 2026-01-31").optional()

export const adminOrdersQuerySchema = z.object({
  q: textParam,
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  from: day,
  to: day,
  ...pageParams(20),
})
export type AdminOrdersQuery = z.output<typeof adminOrdersQuerySchema>
