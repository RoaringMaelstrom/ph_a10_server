import type { ObjectId } from "mongodb"

import {
  collection,
  LIVE_STATUSES,
  type UserDoc,
} from "../../config/collections.js"
import { toApplication } from "../sellerApplications/sellerApplications.service.js"

/** Pieces shared by the admin users and admin sellers endpoints. */

export function toAdminUser(user: UserDoc) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    phone: user.phone ?? null,
    role: user.role,
    sellerStatus: user.sellerStatus ?? null,
    isBanned: user.isBanned ?? false,
    isSuspended: user.isSuspended ?? false,
    businessName: user.businessName ?? null,
    createdAt: user.createdAt,
  }
}

type SellerStats = {
  listings: number
  liveListings: number
  sales: number
  revenue: number
}

/** Listing and paid-sales totals per seller, keyed by id. */
export async function sellerStats(ids: ObjectId[]) {
  const [listings, orders] = await Promise.all([
    collection("listings"),
    collection("orders"),
  ])
  const [listingRows, salesRows] = await Promise.all([
    listings
      .aggregate<{ _id: ObjectId; listings: number; liveListings: number }>([
        { $match: { sellerId: { $in: ids }, isDeleted: false } },
        {
          $group: {
            _id: "$sellerId",
            listings: { $sum: 1 },
            liveListings: {
              $sum: { $cond: [{ $in: ["$status", LIVE_STATUSES] }, 1, 0] },
            },
          },
        },
      ])
      .toArray(),
    orders
      .aggregate<{ _id: ObjectId; sales: number; revenue: number }>([
        { $match: { sellerId: { $in: ids }, paymentStatus: "paid" } },
        {
          $group: {
            _id: "$sellerId",
            sales: { $sum: 1 },
            revenue: { $sum: "$amount" },
          },
        },
      ])
      .toArray(),
  ])

  const stats = new Map<string, SellerStats>(
    ids.map((id) => [
      id.toHexString(),
      { listings: 0, liveListings: 0, sales: 0, revenue: 0 },
    ])
  )
  for (const { _id, ...counts } of [...listingRows, ...salesRows]) {
    Object.assign(stats.get(_id.toHexString()) ?? {}, counts)
  }
  return stats
}

/** Each user's latest submitted application, keyed by user id. */
export async function latestApplications(ids: ObjectId[]) {
  const rows = await (
    await collection("sellerApplications")
  )
    .find({ userId: { $in: ids }, submittedAt: { $ne: null } })
    .sort({ submittedAt: 1 })
    .toArray()
  // Later ones overwrite earlier ones.
  return new Map(
    rows.map((row) => [row.userId.toHexString(), toApplication(row)])
  )
}
