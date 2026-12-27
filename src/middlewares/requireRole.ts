import type { RequestHandler } from "express"

import type { UserRole } from "../config/collections.js"
import { ApiError } from "../utils/ApiError.js"
import { currentUser } from "./loadUser.js"

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(currentUser(req).role)) throw ApiError.forbidden()
    next()
  }
}
