import { Router } from "express"

import {
  adminOnly,
  authenticated,
  sellerOnly,
} from "../../middlewares/access.js"
import { currentUser } from "../../middlewares/loadUser.js"
import { sendResponse } from "../../utils/sendResponse.js"
import * as stats from "./stats.service.js"

export const statsRoutes = Router()

statsRoutes.get("/admin", ...adminOnly, async (_req, res) => {
  sendResponse(res, { data: await stats.admin() })
})

statsRoutes.get("/seller", ...sellerOnly, async (req, res) => {
  sendResponse(res, { data: await stats.seller(currentUser(req)) })
})

statsRoutes.get("/user", ...authenticated, async (req, res) => {
  sendResponse(res, { data: await stats.user(currentUser(req)) })
})
