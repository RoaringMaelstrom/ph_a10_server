import type { RequestHandler } from "express"
import { createRemoteJWKSet, errors, jwtVerify } from "jose"

import { env } from "../config/env.js"
import { ApiError } from "../utils/ApiError.js"

// Public keys are fetched on first use, cached, and refetched when a token
// is signed with a key we haven't seen.
const jwks = createRemoteJWKSet(new URL(`${env.BETTER_AUTH_URL}/api/auth/jwks`))

/** BetterAuth uses its base URL as issuer and audience. */
const accepted = [env.BETTER_AUTH_URL, `${env.BETTER_AUTH_URL}/`]

/** The key set couldn't be read: our problem, not a bad token. */
function isKeyServerProblem(error: unknown): boolean {
  if (!(error instanceof errors.JOSEError)) return true
  return (
    error instanceof errors.JWKSTimeout ||
    error instanceof errors.JWKSInvalid ||
    error.code === "ERR_JOSE_GENERIC"
  )
}

/** Checks the Bearer token BetterAuth issued and sets `req.userId`. */
export const verifyJWT: RequestHandler = async (req, _res, next) => {
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? "")?.[1]
  if (!token) throw ApiError.unauthorized("Please log in to continue")

  let subject: unknown
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: accepted,
      audience: accepted,
    })
    subject = payload.sub ?? payload.id
  } catch (error) {
    if (isKeyServerProblem(error)) {
      console.error("[auth] could not read the JWKS:", error)
      throw new ApiError(503, "We couldn’t check your sign-in. Try again.")
    }
    throw ApiError.unauthorized("Your session has expired. Please log in again")
  }

  if (typeof subject !== "string") {
    throw ApiError.unauthorized("Please log in to continue")
  }
  req.userId = subject
  next()
}
