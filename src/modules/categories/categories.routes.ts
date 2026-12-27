import { Router } from "express"

import { adminOnly } from "../../middlewares/access.js"
import * as controller from "./categories.controller.js"

export const categoriesRoutes = Router()

categoriesRoutes.get("/", controller.list)
categoriesRoutes.get("/:slug", controller.getBySlug)
categoriesRoutes.post("/", ...adminOnly, controller.create)
categoriesRoutes.patch("/:id", ...adminOnly, controller.update)
categoriesRoutes.delete("/:id", ...adminOnly, controller.remove)

/** Mounted at /admin/categories. */
export const adminCategoriesRoutes = Router()
adminCategoriesRoutes.get("/", ...adminOnly, controller.listForAdmin)
