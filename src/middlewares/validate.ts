import type { Request } from "express"
import { ObjectId } from "mongodb"
import type { z } from "zod"

import { ApiError } from "../utils/ApiError.js"

/**
 * Typed request parsing. These are functions rather than middleware because
 * Express 5 makes `req.query` read-only, and a returned value keeps its type.
 * A failure throws a ZodError, which the error handler turns into a 400.
 */
export function parseBody<T extends z.ZodType>(
  schema: T,
  req: Request
): z.output<T> {
  return schema.parse(req.body ?? {})
}

export function parseQuery<T extends z.ZodType>(
  schema: T,
  req: Request
): z.output<T> {
  return schema.parse(req.query)
}

/** A route id. A malformed one can't exist, so it is a 404 like any other. */
export function parseId(
  req: Request,
  what = "Resource",
  name = "id"
): ObjectId {
  const value = req.params[name]
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) {
    throw ApiError.notFound(`${what} not found`)
  }
  return new ObjectId(value)
}
