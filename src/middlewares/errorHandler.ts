import type { ErrorRequestHandler } from "express"
import { MongoServerError } from "mongodb"
import { ZodError } from "zod"

import { env } from "../config/env.js"
import { ApiError, type ErrorDetail } from "../utils/ApiError.js"

type NormalizedError = {
  statusCode: number
  message: string
  details?: ErrorDetail[]
}

function hasStatus(error: unknown): error is { status: number; type?: string } {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof (error as { status: unknown }).status === "number"
  )
}

function normalize(error: unknown): NormalizedError {
  if (error instanceof ApiError) {
    return {
      statusCode: error.statusCode,
      message: error.message,
      details: error.details,
    }
  }

  if (error instanceof ZodError) {
    return {
      statusCode: 400,
      message: "Validation failed",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    }
  }

  // Unique index violation, e.g. duplicate transactionId or review per order.
  if (error instanceof MongoServerError && error.code === 11000) {
    const fields = Object.keys(error.keyValue ?? {})
    return {
      statusCode: 409,
      message: fields.length
        ? `Duplicate value for: ${fields.join(", ")}`
        : "Duplicate value",
    }
  }

  // body-parser errors (malformed JSON, payload too large) carry a status.
  if (hasStatus(error) && error.status >= 400 && error.status < 500) {
    const message =
      error.type === "entity.parse.failed"
        ? "Malformed JSON in request body"
        : error.type === "entity.too.large"
          ? "Request body is too large"
          : "Bad request"
    return { statusCode: error.status, message }
  }

  return { statusCode: 500, message: "Something went wrong on our side" }
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error)
    return
  }

  const { statusCode, message, details } = normalize(error)

  if (statusCode >= 500) {
    console.error(`[${req.method} ${req.originalUrl}]`, error)
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(details?.length ? { errors: details } : {}),
    ...(!env.isProduction && statusCode >= 500 && error instanceof Error
      ? { stack: error.stack }
      : {}),
  })
}
