import { Router } from "express"

import { adminOnly } from "../../middlewares/access.js"
import { currentUser } from "../../middlewares/loadUser.js"
import { parseBody, parseId, parseQuery } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import * as users from "./adminUsers.service.js"

/** Mounted at /admin/users. */
export const adminUsersRoutes = Router()
adminUsersRoutes.use(...adminOnly)

adminUsersRoutes.get("/", async (req, res) => {
  const { rows, meta } = await users.list(
    parseQuery(users.usersQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
})

adminUsersRoutes.get("/:id", async (req, res) => {
  sendResponse(res, { data: await users.getDetails(parseId(req, "User")) })
})

adminUsersRoutes.patch("/:id/ban", async (req, res) => {
  const data = await users.setBanned(
    parseId(req, "User"),
    parseBody(users.banSchema, req)
  )
  sendResponse(res, { data })
})

adminUsersRoutes.patch("/:id/promote", async (req, res) => {
  const data = await users.promote(currentUser(req), parseId(req, "User"))
  sendResponse(res, { data })
})
