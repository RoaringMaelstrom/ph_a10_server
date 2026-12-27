import { Router } from "express"

import { authenticated } from "../../middlewares/access.js"
import { requireRole } from "../../middlewares/requireRole.js"
import { getMe, updateMe } from "./users.controller.js"
import * as wishlist from "./wishlist.controller.js"

export const usersRoutes = Router()

usersRoutes.use("/me", ...authenticated)
usersRoutes.get("/me", getMe)
usersRoutes.patch("/me", updateMe)

usersRoutes.use("/me/wishlist", requireRole("user", "seller"))
usersRoutes.get("/me/wishlist", wishlist.list)
usersRoutes.get("/me/wishlist/:listingId", wishlist.status)
usersRoutes.post("/me/wishlist/:listingId", wishlist.add)
usersRoutes.delete("/me/wishlist/:listingId", wishlist.remove)
