export type ErrorDetail = {
  path: string
  message: string
}

/**
 * An expected, client-facing error. Throw it from any handler or service;
 * the global error handler turns it into a JSON response with this status.
 * (Express 5 forwards rejected promises to the error handler on its own,
 * so async handlers don't need a catchAsync wrapper.)
 */
export class ApiError extends Error {
  readonly statusCode: number
  readonly details?: ErrorDetail[]

  constructor(statusCode: number, message: string, details?: ErrorDetail[]) {
    super(message)
    this.name = "ApiError"
    this.statusCode = statusCode
    this.details = details
  }

  static badRequest(message = "Bad request", details?: ErrorDetail[]) {
    return new ApiError(400, message, details)
  }

  static unauthorized(message = "Authentication required") {
    return new ApiError(401, message)
  }

  static forbidden(message = "You do not have permission to do this") {
    return new ApiError(403, message)
  }

  static notFound(message = "Resource not found") {
    return new ApiError(404, message)
  }

  static conflict(message = "Resource already exists") {
    return new ApiError(409, message)
  }
}
