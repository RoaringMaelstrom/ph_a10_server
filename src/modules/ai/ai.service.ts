import { ObjectId, type Document } from "mongodb"
import { z } from "zod"

import {
  collection,
  LISTING_CONDITIONS,
  LIVE_STATUSES,
} from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import { ownerStages } from "../listings/listings.pipeline.js"
import { searchListings, type SearchFilters } from "../listings/listings.search.js"
import { visibleTo } from "../listings/listings.visibility.js"
import { assistantEnabled, generateJson } from "./ai.gemini.js"
import { intentPrompt, replyPrompt } from "./ai.prompts.js"
import type { Turn } from "./ai.validation.js"

const MAX_LISTINGS = 6
/** For both Gemini calls together. The client gives up after 30 s. */
const TIMEOUT_MS = 20_000

const intentSchema = z.object({
  kind: z.enum(["search", "faq", "other"]),
  aboutShown: z.boolean().optional(),
  q: z.string().optional(),
  category: z.string().optional(),
  minPrice: z.number().optional(),
  maxPrice: z.number().optional(),
  condition: z.array(z.enum(LISTING_CONDITIONS)).optional(),
  location: z.string().optional(),
})
type Intent = z.output<typeof intentSchema>

const replySchema = z.object({
  reply: z.string().min(1),
  suggestions: z.array(z.string()).optional(),
})

const price = (value?: number) =>
  value !== undefined && value > 0 && value <= 100_000_000
    ? Math.round(value)
    : undefined
const text = (value?: string) => value?.trim().slice(0, 100) || undefined

/** The model's filters, checked: it can suggest them but not make them up. */
function toFilters(intent: Intent, slugs: Set<string>): SearchFilters {
  let minPrice = price(intent.minPrice)
  let maxPrice = price(intent.maxPrice)
  if (minPrice && maxPrice && minPrice > maxPrice) {
    ;[minPrice, maxPrice] = [maxPrice, minPrice]
  }
  const all: SearchFilters = {
    q: text(intent.q),
    category:
      intent.category && slugs.has(intent.category)
        ? intent.category
        : undefined,
    minPrice,
    maxPrice,
    condition: intent.condition?.length
      ? [...new Set(intent.condition)]
      : undefined,
    location: text(intent.location),
  }
  return Object.fromEntries(
    Object.entries(all).filter(([, value]) => value !== undefined)
  )
}

/** What the model may read about a listing. */
function forModel(row: Document) {
  return {
    title: row.title,
    price: row.price,
    condition: row.condition,
    location: row.location,
    category: row.category?.name ?? null,
  }
}

function toCard(row: Document) {
  return {
    _id: row._id,
    title: row.title,
    price: row.price,
    condition: row.condition,
    location: row.location,
    image: row.images?.[0] ?? null,
    category: row.category
      ? { name: row.category.name, slug: row.category.slug }
      : null,
  }
}

/** Listings from the last reply that had cards, as they are now. */
async function readShown(turns: Turn[]) {
  const ids =
    turns
      .filter((turn) => turn.role === "assistant")
      .findLast((turn) => turn.listingIds?.length)?.listingIds ?? []
  if (!ids.length) return []
  const rows = await (
    await collection("listings")
  )
    .aggregate([
      {
        $match: {
          $and: [
            { _id: { $in: ids.map((id) => new ObjectId(id)) } },
            await visibleTo([...LIVE_STATUSES, "sold"]),
          ],
        },
      },
      ...ownerStages,
    ])
    .toArray()
  // Same order as the cards, so "the second one" still works.
  return ids.map((id) => ({
    row: rows.find((row) => row._id.equals(id)) ?? null,
  }))
}

const plain = (value: string) => value.replace(/\*\*|__/g, "").trim()

export async function chat(turns: Turn[]) {
  if (!assistantEnabled) throw unavailable()

  const [shown, categories] = await Promise.all([
    readShown(turns),
    collection("categories").then((all) =>
      all
        .find({ isActive: true }, { projection: { _id: 0, name: 1, slug: 1 } })
        .sort({ name: 1 })
        .toArray()
    ),
  ])
  const signal = AbortSignal.timeout(TIMEOUT_MS)

  const intent = await ask(() =>
    generateJson(intentSchema, {
      system: intentPrompt(categories),
      turns,
      temperature: 0,
      signal,
    })
  )

  let rows: Document[] = []
  let search: (SearchFilters & { total: number }) | null = null
  if (intent.kind === "search" && !intent.aboutShown) {
    const filters = toFilters(
      intent,
      new Set(categories.map((category) => category.slug))
    )
    const found = await searchListings(filters, "newest", {
      page: 1,
      limit: MAX_LISTINGS,
    })
    rows = found.rows
    search = { ...filters, total: found.meta.total }
  } else if (intent.aboutShown) {
    rows = shown.flatMap(({ row }) =>
      row && row.status !== "sold" ? [row] : []
    )
  }

  const answer = await ask(() =>
    generateJson(replySchema, {
      system: replyPrompt({
        search,
        total: search?.total ?? 0,
        listings: rows.map(forModel),
        shown: shown.map(({ row }, index) => ({
          position: index + 1,
          ...(row
            ? {
                ...forModel(row),
                state: row.status === "sold" ? "sold" : "available",
              }
            : { state: "no longer listed" }),
        })),
      }),
      turns,
      temperature: 0.4,
      signal,
    })
  )

  const suggestions = (answer.suggestions ?? [])
    .map(plain)
    .filter((item) => item && item.length <= 60)
    .slice(0, 3)
  return {
    reply: plain(answer.reply),
    listings: rows.map(toCard),
    search,
    ...(suggestions.length ? { suggestions } : {}),
  }
}

function unavailable() {
  return new ApiError(
    503,
    "The assistant is unavailable right now. Please try again in a minute."
  )
}

/** Gemini's own errors stay in the log; message contents never get there. */
async function ask<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request()
  } catch (error) {
    const { name, status } = error as { name?: string; status?: number }
    console.error(`[ai] Gemini call failed: ${name ?? "Error"} ${status ?? ""}`)
    throw unavailable()
  }
}
