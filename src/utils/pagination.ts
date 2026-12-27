import { z } from "zod"

import type { PaginationMeta } from "./sendResponse.js"

/** `page` and `limit` query params. Bad values fall back to the defaults. */
export function pageParams(defaultLimit: number, maxLimit = 50) {
  return {
    page: z.coerce.number().int().min(1).max(10_000).catch(1),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .catch(defaultLimit)
      .transform((value) => Math.min(value, maxLimit)),
  }
}

export type Page = { page: number; limit: number }

export function skipFor({ page, limit }: Page): number {
  return (page - 1) * limit
}

export function pageMeta({ page, limit }: Page, total: number): PaginationMeta {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}
