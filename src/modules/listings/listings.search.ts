import type { Filter } from "mongodb"
import { z } from "zod"

import {
  collection,
  LISTING_CONDITIONS,
  type ListingCondition,
  type ListingDoc,
} from "../../config/collections.js"
import { pageMeta, pageParams, type Page } from "../../utils/pagination.js"
import { containsRegex, listParam, textParam } from "../../utils/query.js"
import { findPage, summaryStages } from "./listings.pipeline.js"
import { visibleTo } from "./listings.visibility.js"

/** Public search: shared by GET /listings and the assistant. */

const priceParam = z.preprocess(
  (value) => (typeof value === "string" && value.trim()) || undefined,
  z.coerce.number().int().min(0).max(100_000_000).optional()
)

export const searchQuerySchema = z.object({
  q: textParam,
  category: textParam,
  minPrice: priceParam,
  maxPrice: priceParam,
  condition: listParam(LISTING_CONDITIONS),
  location: textParam,
  sort: z
    .enum(["newest", "price_asc", "price_desc", "popular"])
    .catch("newest"),
  ...pageParams(12),
})

export type SearchFilters = {
  q?: string
  /** Category slug. */
  category?: string
  minPrice?: number
  maxPrice?: number
  condition?: ListingCondition[]
  location?: string
}

const SORTS = {
  newest: { createdAt: -1 },
  price_asc: { price: 1 },
  price_desc: { price: -1 },
  popular: { views: -1 },
} as const

/** Null when nothing can match (an unknown category). */
async function buildFilter(
  filters: SearchFilters
): Promise<Filter<ListingDoc> | null> {
  const filter: Filter<ListingDoc> = await visibleTo()

  if (filters.category) {
    const category = await (
      await collection("categories")
    ).findOne({ slug: filters.category.toLowerCase() })
    if (!category) return null
    filter.categoryId = category._id
  }
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    filter.price = {
      ...(filters.minPrice !== undefined ? { $gte: filters.minPrice } : {}),
      ...(filters.maxPrice !== undefined ? { $lte: filters.maxPrice } : {}),
    }
  }
  if (filters.condition?.length) filter.condition = { $in: filters.condition }
  if (filters.location) filter.location = containsRegex(filters.location)
  if (filters.q) {
    // Every word has to appear somewhere. Regex rather than $text, so
    // part of a word ("iphon") matches too.
    filter.$and = filters.q
      .split(/\s+/)
      .slice(0, 8)
      .map((word) => {
        const match = containsRegex(word)
        return { $or: [{ title: match }, { description: match }] }
      })
  }
  return filter
}

export async function searchListings(
  filters: SearchFilters,
  sort: keyof typeof SORTS,
  page: Page
) {
  const filter = await buildFilter(filters)
  if (!filter) return { rows: [], meta: pageMeta(page, 0) }
  const { rows, total } = await findPage(
    filter,
    SORTS[sort],
    page,
    summaryStages
  )
  return { rows, meta: pageMeta(page, total) }
}
