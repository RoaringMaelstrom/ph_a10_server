import type { RequestHandler } from "express"

import { currentUser } from "../../middlewares/loadUser.js"
import { parseBody, parseId, parseQuery } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import { createCheckout } from "./checkout.service.js"
import * as payments from "./payments.service.js"
import {
  adminPaymentsQuerySchema,
  checkoutSchema,
  refundSchema,
  verifyQuerySchema,
} from "./payments.validation.js"

export const createSession: RequestHandler = async (req, res) => {
  const { orderId } = parseBody(checkoutSchema, req)
  sendResponse(res, { data: await createCheckout(currentUser(req), orderId) })
}

export const verify: RequestHandler = async (req, res) => {
  const { session_id } = parseQuery(verifyQuerySchema, req)
  sendResponse(res, {
    data: await payments.verify(currentUser(req), session_id),
  })
}

/** PATCH /admin/orders/:id/refund (routed with the admin orders). */
export const refund: RequestHandler = async (req, res) => {
  const { reason } = parseBody(refundSchema, req)
  const data = await payments.refund(parseId(req, "Order"), reason)
  sendResponse(res, { message: "Order refunded", data })
}

export const listForAdmin: RequestHandler = async (req, res) => {
  const { rows, meta } = await payments.listForAdmin(
    parseQuery(adminPaymentsQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
}

export const summary: RequestHandler = async (_req, res) => {
  sendResponse(res, { data: await payments.summary() })
}
