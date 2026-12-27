import type { Filter } from "mongodb"

import {
  collection,
  LIVE_STATUSES,
  type ListingDoc,
} from "../../config/collections.js"

/**
 * What the public can see. Listings of banned or suspended sellers are
 * hidden without touching their status, so they come back on reinstatement.
 */
export async function visibleTo(
  statuses: ListingDoc["status"][] = LIVE_STATUSES
): Promise<Filter<ListingDoc>> {
  const hiddenSellers = await (
    await collection("users")
  ).distinct("_id", { $or: [{ isBanned: true }, { isSuspended: true }] })
  return {
    isDeleted: false,
    status: { $in: statuses },
    sellerId: { $nin: hiddenSellers },
  }
}
