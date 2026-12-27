import { Router } from "express"

import { adminOnly, authenticated, buyerOnly } from "../../middlewares/access.js"
import * as controller from "./payments.controller.js"

// POST /payments/webhook is mounted in app.ts: it needs the raw body.
export const paymentsRoutes = Router()
paymentsRoutes.post("/checkout-session", ...buyerOnly, controller.createSession)
paymentsRoutes.get("/verify", ...authenticated, controller.verify)

/** Mounted at /admin/payments. */
export const adminPaymentsRoutes = Router()
adminPaymentsRoutes.use(...adminOnly)
adminPaymentsRoutes.get("/", controller.listForAdmin)
adminPaymentsRoutes.get("/summary", controller.summary)
