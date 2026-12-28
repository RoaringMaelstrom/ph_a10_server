import type { RequestHandler } from "express"
import {
  createLocalJWKSet,
  errors,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose"
import { ObjectId } from "mongodb"

import { collection } from "../config/collections.js"
import { env } from "../config/env.js"
import { ApiError } from "../utils/ApiError.js"

/** How long a key is reused before it is read again. */
const KEY_CACHE_MS = 10 * 60 * 1000
/** BetterAuth keeps accepting a rotated key for 30 days after it expires. */
const KEY_GRACE_MS = 30 * 24 * 60 * 60 * 1000

type KeyGetter = ReturnType<typeof createLocalJWKSet>
const cachedKeys = new Map<string, { getKey: KeyGetter; loadedAt: number }>()

/**
 * Finds the public key a token was signed with. It is read from the database
 * BetterAuth shares with this API rather than from the site's
 * `/api/auth/jwks`: the site waits for this API while it renders, so calling
 * it back could time out when both were starting up.
 */
const signingKey: JWTVerifyGetKey = async (header, token) => {
  const { kid } = header
  if (!kid || !/^[a-f\d]{24}$/.test(kid)) throw new errors.JWKSNoMatchingKey()

  const cached = cachedKeys.get(kid)
  if (cached && Date.now() - cached.loadedAt < KEY_CACHE_MS) {
    return cached.getKey(header, token)
  }

  const row = await (
    await collection("jwks")
  ).findOne(
    { _id: new ObjectId(kid) },
    { projection: { publicKey: 1, alg: 1, expiresAt: 1 } }
  )
  if (
    !row ||
    (row.expiresAt && row.expiresAt.getTime() + KEY_GRACE_MS < Date.now())
  ) {
    cachedKeys.delete(kid)
    throw new errors.JWKSNoMatchingKey()
  }

  const getKey = createLocalJWKSet({
    keys: [
      { ...(row.alg ? { alg: row.alg } : {}), ...JSON.parse(row.publicKey), kid },
    ],
  })
  cachedKeys.set(kid, { getKey, loadedAt: Date.now() })
  return getKey(header, token)
}

/** BetterAuth uses its base URL as issuer and audience. */
const accepted = [env.BETTER_AUTH_URL, `${env.BETTER_AUTH_URL}/`]

/** The key couldn't be read: our problem, not a bad token. */
function isKeyProblem(error: unknown): boolean {
  return (
    !(error instanceof errors.JOSEError) || error instanceof errors.JWKSInvalid
  )
}

/** Checks the Bearer token BetterAuth issued and sets `req.userId`. */
export const verifyJWT: RequestHandler = async (req, _res, next) => {
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? "")?.[1]
  if (!token) throw ApiError.unauthorized("Please log in to continue")

  let subject: unknown
  try {
    const { payload } = await jwtVerify(token, signingKey, {
      issuer: accepted,
      audience: accepted,
    })
    subject = payload.sub ?? payload.id
  } catch (error) {
    if (isKeyProblem(error)) {
      console.error("[auth] could not read the signing key:", error)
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
