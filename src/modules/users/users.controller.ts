import type { RequestHandler } from "express"

import { currentUser } from "../../middlewares/loadUser.js"
import { sendResponse } from "../../utils/sendResponse.js"
import * as users from "./users.service.js"

export const getMe: RequestHandler = (req, res) => {
  sendResponse(res, { data: users.toMe(currentUser(req)) })
}

export const updateMe: RequestHandler = async (req, res) => {
  const data = await users.updateProfile(currentUser(req), req.body)
  sendResponse(res, { message: "Profile saved", data })
}
