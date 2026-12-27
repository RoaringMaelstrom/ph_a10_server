import { Router } from "express"

import { authenticated } from "../../middlewares/access.js"
import { getMe, updateMe } from "./users.controller.js"

export const usersRoutes = Router()

usersRoutes.use("/me", ...authenticated)
usersRoutes.get("/me", getMe)
usersRoutes.patch("/me", updateMe)
