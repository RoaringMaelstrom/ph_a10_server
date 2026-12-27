import { ObjectId } from "mongodb"
import { z } from "zod"

import { LIVE_STATUSES, type UserDoc } from "../../config/collections.js"
import { pageMeta, pageParams, type Page } from "../../utils/pagination.js"
import { findPage, summaryStages } from "../listings/listings.pipeline.js"
import { visibleTo } from "../listings/listings.visibility.js"

export const wishlistQuerySchema = z.object(pageParams(12))

/** Saved listings that are still public (sold ones included). */
export async function wishlistFilter(user: UserDoc) {
  return {
    ...(await visibleTo([...LIVE_STATUSES, "sold"])),
    _id: { $in: (user.wishlist ?? []).map((id) => new ObjectId(id)) },
  }
}

export async function listWishlist(user: UserDoc, page: Page) {
  const { rows, total } = await findPage(
    await wishlistFilter(user),
    { createdAt: -1 },
    page,
    [...summaryStages]
  )
  return { rows, meta: pageMeta(page, total) }
}
