import { Router } from "express"

import { authenticated } from "../../middlewares/access.js"
import { limitPerMinute } from "../../middlewares/rateLimit.js"
import { createSignature } from "./uploads.controller.js"

export const uploadsRoutes = Router()

uploadsRoutes.post(
  "/signature",
  limitPerMinute(60, "Too many uploads. Wait a minute and try again."),
  ...authenticated,
  createSignature
)
