import type { RequestHandler } from "express"
import { rateLimit } from "express-rate-limit"

import { ApiError } from "../utils/ApiError.js"

/**
 * Per-IP limit. Counts live in memory, so on Vercel each warm instance
 * keeps its own: a brake on bursts, not an exact quota.
 */
export function limitPerMinute(limit: number, message: string): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, message)),
  })
}
