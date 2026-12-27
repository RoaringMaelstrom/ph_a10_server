import type { Document, ObjectId } from "mongodb"

import { collection, type OrderDoc } from "../../config/collections.js"

/** Building blocks shared by the three dashboards. */

/** Months are calendar months in Bangladesh, which has no DST. */
export const TIMEZONE = "+06:00"
const OFFSET_MS = 6 * 60 * 60 * 1000

/** The last 12 months, oldest first, and when the first one started. */
export function last12Months(now = new Date()) {
  const local = new Date(now.getTime() + OFFSET_MS)
  const year = local.getUTCFullYear()
  const month = local.getUTCMonth()
  const keys = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(year, month - 11 + i, 1)).toISOString().slice(0, 7)
  )
  return { keys, since: new Date(Date.UTC(year, month - 11, 1) - OFFSET_MS) }
}

/** Groups by month of `dateField`, within the last 12 months. */
export function byMonth(
  dateField: string,
  match: Document,
  totals: Document
): Document[] {
  return [
    { $match: { ...match, [dateField]: { $gte: last12Months().since } } },
    {
      $group: {
        _id: {
          $dateToString: {
            date: `$${dateField}`,
            format: "%Y-%m",
            timezone: TIMEZONE,
          },
        },
        ...totals,
      },
    },
  ]
}

type MonthRow = { _id: string } & Record<string, number | string>

/** Merges month groups into 12 entries, with zero where nothing happened. */
export function fillMonths<K extends string>(
  fields: readonly K[],
  ...groups: (MonthRow[] | undefined)[]
) {
  return last12Months().keys.map((month) => {
    const entry = { month } as { month: string } & Record<K, number>
    for (const field of fields) {
      const row = groups
        .flatMap((rows) => rows ?? [])
        .find((item) => item._id === month && field in item)
      Object.assign(entry, { [field]: row?.[field] ?? 0 })
    }
    return entry
  })
}

/** Money that was paid and not refunded. */
export const PAID = { paymentStatus: "paid" } as const
export const sumIf = (cond: Document, value: unknown = 1) => ({
  $sum: { $cond: [cond, value, 0] },
})
export const isPaid = { $eq: ["$paymentStatus", "paid"] }

export async function listingStatusCounts(match: { sellerId?: ObjectId } = {}) {
  const rows = await (
    await collection("listings")
  )
    .aggregate<{ _id: string; count: number }>([
      { $match: { ...match, isDeleted: false } },
      {
        $group: {
          _id: {
            $cond: [
              { $in: ["$status", ["approved", "active"]] },
              "live",
              "$status",
            ],
          },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray()
  const counts = { live: 0, pending: 0, sold: 0, rejected: 0 }
  for (const { _id, count } of rows) {
    if (_id in counts) counts[_id as keyof typeof counts] = count
  }
  return counts
}

/** Runs several pipelines over the matching orders in one `$facet`. */
export async function facetOrders<T>(
  match: Partial<Pick<OrderDoc, "sellerId" | "buyerId">>,
  facets: Record<keyof T & string, Document[]>
): Promise<T> {
  const [row] = await (
    await collection("orders")
  )
    .aggregate([{ $match: match }, { $facet: facets }])
    .toArray()
  return row as T
}

export type { MonthRow }
