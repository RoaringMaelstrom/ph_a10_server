import { Router } from "express"

import {
  adminOnly,
  authenticated,
  buyerOnly,
} from "../../middlewares/access.js"
import * as controller from "./sellerApplications.controller.js"

export const sellerApplicationsRoutes = Router()
sellerApplicationsRoutes.get("/me", ...authenticated, controller.getMine)
sellerApplicationsRoutes.get(
  "/:id/document",
  ...authenticated,
  controller.getDocument
)
sellerApplicationsRoutes.post("/", ...buyerOnly, controller.submit)

/** Mounted at /admin/seller-applications. */
export const adminSellerApplicationsRoutes = Router()
adminSellerApplicationsRoutes.patch("/:id", ...adminOnly, controller.review)
