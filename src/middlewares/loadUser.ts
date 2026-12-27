import type { Request, RequestHandler } from "express"
import { ObjectId } from "mongodb"

import { collection, type UserDoc } from "../config/collections.js"
import { ApiError } from "../utils/ApiError.js"

declare global {
  namespace Express {
    interface Request {
      /** Set by verifyJWT. */
      userId?: string
      /** Set by loadUser: always fresh from MongoDB. */
      user?: UserDoc
    }
  }
}

/**
 * Loads the caller from MongoDB. The token can be up to 15 minutes old, so
 * role, seller status and bans always come from here, never from its claims.
 */
export const loadUser: RequestHandler = async (req, _res, next) => {
  const id = req.userId
  const user =
    id && ObjectId.isValid(id)
      ? await (await collection("users")).findOne({ _id: new ObjectId(id) })
      : null
  if (!user) throw ApiError.unauthorized("Please log in to continue")
  if (user.isBanned) {
    throw ApiError.forbidden(
      "This account has been suspended. Contact support for help."
    )
  }
  req.user = user
  next()
}

/** The signed-in user, on routes behind `loadUser`. */
export function currentUser(req: Request): UserDoc {
  if (!req.user) throw ApiError.unauthorized("Please log in to continue")
  return req.user
}
