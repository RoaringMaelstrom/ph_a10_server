import { Router } from "express"

import { adminOnly, sellerOnly } from "../../middlewares/access.js"
import * as controller from "./listings.controller.js"

export const listingsRoutes = Router()

listingsRoutes.get("/", controller.search)
listingsRoutes.get("/featured", controller.featured)
listingsRoutes.get("/mine", ...sellerOnly, controller.listMine)
listingsRoutes.get("/mine/:id", ...sellerOnly, controller.getMine)
listingsRoutes.get("/:id", controller.getOne)
listingsRoutes.post("/", ...sellerOnly, controller.create)
listingsRoutes.patch("/:id", ...sellerOnly, controller.update)
listingsRoutes.delete("/:id", ...sellerOnly, controller.removeMine)

/** Mounted at /admin/listings. */
export const adminListingsRoutes = Router()
adminListingsRoutes.use(...adminOnly)
adminListingsRoutes.get("/", controller.listForAdmin)
adminListingsRoutes.patch("/:id/status", controller.review)
adminListingsRoutes.patch("/:id/feature", controller.setFeatured)
adminListingsRoutes.delete("/:id", controller.removeAsAdmin)
