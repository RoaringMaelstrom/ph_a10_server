import { Router } from "express"

import {
  adminOnly,
  authenticated,
  buyerOnly,
  sellerOnly,
} from "../../middlewares/access.js"
import { refund } from "../payments/payments.controller.js"
import * as controller from "./orders.controller.js"

export const ordersRoutes = Router()

ordersRoutes.post("/", ...buyerOnly, controller.create)
ordersRoutes.get("/mine", ...authenticated, controller.listPurchases)
ordersRoutes.get("/sales", ...sellerOnly, controller.listSales)
ordersRoutes.get("/:id", ...authenticated, controller.getOne)
ordersRoutes.patch("/:id/ship", ...sellerOnly, controller.ship)
ordersRoutes.patch("/:id/deliver", ...authenticated, controller.deliver)
ordersRoutes.patch("/:id/cancel", ...authenticated, controller.cancel)

/** Mounted at /admin/orders. */
export const adminOrdersRoutes = Router()
adminOrdersRoutes.use(...adminOnly)
adminOrdersRoutes.get("/", controller.listForAdmin)
adminOrdersRoutes.get("/:id", controller.getOne)
adminOrdersRoutes.patch("/:id/refund", refund)
