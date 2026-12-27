import type { RequestHandler } from "express"

import type { UserDoc } from "../config/collections.js"
import { ApiError } from "../utils/ApiError.js"
import { currentUser } from "./loadUser.js"

export function assertCanSell(user: UserDoc) {
  if (user.role !== "seller" || user.sellerStatus !== "approved") {
    throw ApiError.forbidden("Your seller account isn’t approved yet")
  }
  if (user.isSuspended) {
    throw ApiError.forbidden("Your seller account is suspended")
  }
}

export const requireApprovedSeller: RequestHandler = (req, _res, next) => {
  assertCanSell(currentUser(req))
  next()
}
