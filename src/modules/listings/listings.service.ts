import { ObjectId, type Filter } from "mongodb"
import type { z } from "zod"

import {
  collection,
  LIVE_STATUSES,
  type ListingDoc,
  type UserDoc,
} from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import { pageMeta, type Page } from "../../utils/pagination.js"
import { containsRegex } from "../../utils/query.js"
import { notify } from "../notifications/notify.js"
import {
  adminStages,
  findPage,
  ownerStages,
  summaryStages,
} from "./listings.pipeline.js"
import type {
  adminListQuerySchema,
  ListingInput,
  reviewListingSchema,
  StatusView,
} from "./listings.validation.js"
import { visibleTo } from "./listings.visibility.js"

const NOT_FOUND = "Listing not found"
const SELLER_LISTINGS = "/dashboard/seller/listings"

function statusFilter(view: StatusView): Filter<ListingDoc> {
  if (!view) return {}
  return { status: view === "live" ? { $in: LIVE_STATUSES } : view }
}

// ------------------------------------------------------------------ Public

export async function featured(limit: number) {
  const { rows } = await findPage(
    { ...(await visibleTo()), isFeatured: true },
    { createdAt: -1 },
    { page: 1, limit },
    summaryStages
  )
  return rows
}

/** The seller's average rating, computed from their reviews on every read. */
export async function sellerRating(sellerId: ObjectId) {
  const [row] = await (
    await collection("reviews")
  )
    .aggregate<{ average: number; count: number }>([
      { $match: { sellerId } },
      {
        $group: {
          _id: null,
          average: { $avg: "$rating" },
          count: { $sum: 1 },
        },
      },
      { $project: { _id: 0, average: { $round: ["$average", 1] }, count: 1 } },
    ])
    .toArray()
  return row ?? { average: 0, count: 0 }
}

/** A public listing with its seller. Counts one view. Sold ones stay up. */
export async function getDetails(id: ObjectId) {
  const listings = await collection("listings")
  const found = await listings.findOneAndUpdate(
    { $and: [{ _id: id }, await visibleTo([...LIVE_STATUSES, "sold"])] },
    { $inc: { views: 1 } },
    { projection: { sellerId: 1 } }
  )
  if (!found) throw ApiError.notFound(NOT_FOUND)

  const [[listing], seller, rating] = await Promise.all([
    listings.aggregate([{ $match: { _id: id } }, ...ownerStages]).toArray(),
    (await collection("users")).findOne({ _id: found.sellerId }),
    sellerRating(found.sellerId),
  ])
  if (!listing || !seller) throw ApiError.notFound(NOT_FOUND)

  delete listing.rejectionReason
  return {
    ...listing,
    seller: {
      _id: seller._id,
      name: seller.name,
      image: seller.image ?? null,
      businessName: seller.businessName ?? null,
      createdAt: seller.createdAt,
      rating,
    },
  }
}

// ------------------------------------------------------------------ Seller

export async function listMine(
  seller: UserDoc,
  { status, ...page }: Page & { status?: StatusView }
) {
  const { rows, total } = await findPage(
    { sellerId: seller._id, isDeleted: false, ...statusFilter(status) },
    { createdAt: -1 },
    page,
    ownerStages
  )
  return { rows, meta: pageMeta(page, total) }
}

export async function getMine(seller: UserDoc, id: ObjectId) {
  const [listing] = await (
    await collection("listings")
  )
    .aggregate([
      { $match: { _id: id, sellerId: seller._id, isDeleted: false } },
      ...ownerStages,
    ])
    .toArray()
  if (!listing) throw ApiError.notFound(NOT_FOUND)
  return listing
}

/** Hidden categories take no new listings; staying in one is fine. */
async function resolveCategory(id: string, current?: ObjectId) {
  const categoryId = new ObjectId(id)
  if (current?.equals(categoryId)) return categoryId
  const category = await (
    await collection("categories")
  ).findOne({ _id: categoryId, isActive: true })
  if (!category) {
    throw ApiError.badRequest("Validation failed", [
      { path: "category", message: "Choose another category" },
    ])
  }
  return categoryId
}

export async function create(seller: UserDoc, input: ListingInput) {
  const { category, ...fields } = input
  const now = new Date()
  const _id = new ObjectId()
  await (
    await collection("listings")
  ).insertOne({
    _id,
    ...fields,
    categoryId: await resolveCategory(category),
    sellerId: seller._id,
    status: "pending",
    rejectionReason: null,
    isFeatured: false,
    views: 0,
    soldOrderId: null,
    isDeleted: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  })
  return getMine(seller, _id)
}

/** Any edit sends the listing back to the review queue. */
export async function update(
  seller: UserDoc,
  id: ObjectId,
  input: ListingInput
) {
  const listings = await collection("listings")
  const owned = { _id: id, sellerId: seller._id, isDeleted: false }
  const current = await listings.findOne(owned)
  if (!current) throw ApiError.notFound(NOT_FOUND)

  const inProgress = await (
    await collection("orders")
  ).countDocuments(
    { listingId: id, status: { $in: ["confirmed", "shipped"] } },
    { limit: 1 }
  )
  if (inProgress) {
    throw ApiError.conflict(
      "This listing has an order in progress, so it can’t be edited"
    )
  }

  const { category, ...fields } = input
  const { matchedCount } = await listings.updateOne(
    { ...owned, status: { $ne: "sold" } },
    {
      $set: {
        ...fields,
        categoryId: await resolveCategory(category, current.categoryId),
        status: "pending",
        rejectionReason: null,
        updatedAt: new Date(),
      },
    }
  )
  if (!matchedCount) throw ApiError.conflict("Sold listings can’t be edited")
  return getMine(seller, id)
}

/** Soft delete: the document stays, so past orders can still refer to it. */
async function softDelete(filter: Filter<ListingDoc>) {
  const now = new Date()
  const deleted = await (
    await collection("listings")
  ).findOneAndUpdate(
    { ...filter, isDeleted: false },
    {
      $set: {
        isDeleted: true,
        deletedAt: now,
        isFeatured: false,
        updatedAt: now,
      },
    }
  )
  if (!deleted) throw ApiError.notFound(NOT_FOUND)
  return deleted
}

export async function removeMine(seller: UserDoc, id: ObjectId) {
  await softDelete({ _id: id, sellerId: seller._id })
}

// ------------------------------------------------------------------- Admin

export async function listForAdmin({
  q,
  status,
  category,
  seller,
  featured: onlyFeatured,
  sort,
  ...page
}: z.output<typeof adminListQuerySchema>) {
  const filter: Filter<ListingDoc> = {
    isDeleted: false,
    ...statusFilter(status),
  }
  if (onlyFeatured) filter.isFeatured = true
  if (seller) {
    if (!/^[a-f\d]{24}$/i.test(seller)) return { rows: [], meta: pageMeta(page, 0) }
    filter.sellerId = new ObjectId(seller)
  }
  if (category) {
    const found = await (
      await collection("categories")
    ).findOne({ slug: category })
    if (!found) return { rows: [], meta: pageMeta(page, 0) }
    filter.categoryId = found._id
  }
  if (q) {
    const match = containsRegex(q)
    const sellerIds = await (
      await collection("users")
    ).distinct("_id", {
      $or: [{ name: match }, { email: match }, { businessName: match }],
    })
    filter.$or = [{ title: match }, { sellerId: { $in: sellerIds } }]
  }

  const sorts = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    price_desc: { price: -1 },
    price_asc: { price: 1 },
    popular: { views: -1 },
  } as const
  const { rows, total } = await findPage(filter, sorts[sort], page, adminStages)
  return { rows, meta: pageMeta(page, total) }
}

async function adminItem(id: ObjectId) {
  const [listing] = await (
    await collection("listings")
  )
    .aggregate([{ $match: { _id: id } }, ...adminStages])
    .toArray()
  return listing
}

/** 404 when the listing is gone, 409 when it is in the wrong state. */
async function assertExists(id: ObjectId, conflict: string): Promise<never> {
  const exists = await (
    await collection("listings")
  ).findOne({ _id: id, isDeleted: false })
  throw exists ? ApiError.conflict(conflict) : ApiError.notFound(NOT_FOUND)
}

export async function review(
  id: ObjectId,
  input: z.output<typeof reviewListingSchema>
) {
  const approved = input.status === "approved"
  const listing = await (
    await collection("listings")
  ).findOneAndUpdate(
    { _id: id, isDeleted: false, status: "pending" },
    {
      $set: {
        status: input.status,
        rejectionReason: approved ? null : input.rejectionReason,
        ...(approved ? {} : { isFeatured: false }),
        updatedAt: new Date(),
      },
    }
  )
  if (!listing) return assertExists(id, "This listing was already reviewed")

  await notify(
    listing.sellerId,
    approved
      ? {
          type: "listing_approved",
          title: "Your listing is live",
          message: `“${listing.title}” was approved and buyers can now see it.`,
          link: `/listings/${id.toHexString()}`,
        }
      : {
          type: "listing_rejected",
          title: "Your listing needs changes",
          message: `“${listing.title}” wasn’t approved: ${input.rejectionReason}`,
          link: `${SELLER_LISTINGS}/${id.toHexString()}/edit`,
        }
  )
  return adminItem(id)
}

export async function setFeatured(id: ObjectId, isFeatured: boolean) {
  const { matchedCount } = await (
    await collection("listings")
  ).updateOne(
    { _id: id, isDeleted: false, status: { $in: LIVE_STATUSES } },
    { $set: { isFeatured } }
  )
  if (!matchedCount) {
    return assertExists(id, "Only live listings can be featured")
  }
  return adminItem(id)
}

export async function removeAsAdmin(id: ObjectId, reason: string) {
  const listing = await softDelete({ _id: id })
  await notify(listing.sellerId, {
    type: "listing_removed",
    title: "Your listing was removed",
    message: `“${listing.title}” was removed by our team: ${reason}`,
    link: SELLER_LISTINGS,
  })
}
