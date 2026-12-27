import type { Filter, ObjectId } from "mongodb"
import { z } from "zod"

import {
  collection,
  type OrderDoc,
  type UserDoc,
} from "../../config/collections.js"
import { getDb } from "../../config/db.js"
import { ApiError } from "../../utils/ApiError.js"
import { moderationReason } from "../../utils/fields.js"
import { pageMeta, pageParams, skipFor } from "../../utils/pagination.js"
import { containsRegex, flagParam, textParam } from "../../utils/query.js"
import { notify } from "../notifications/notify.js"
import {
  latestApplications,
  sellerStats,
  toAdminUser,
} from "../sellers/accounts.js"

export const usersQuerySchema = z.object({
  q: textParam,
  role: z.enum(["user", "seller"]).optional().catch(undefined),
  banned: flagParam,
  ...pageParams(20),
})

export const banSchema = z.discriminatedUnion("banned", [
  z.object({ banned: z.literal(true), reason: moderationReason }),
  z.object({ banned: z.literal(false) }),
])

/** Admins are never listed, opened, banned or promoted from here. */
async function findManaged(id: ObjectId): Promise<UserDoc> {
  const user = await (
    await collection("users")
  ).findOne({ _id: id, role: { $ne: "admin" } })
  if (!user) throw ApiError.notFound("User not found")
  return user
}

export async function list({
  q,
  role,
  banned,
  ...page
}: z.output<typeof usersQuerySchema>) {
  const users = await collection("users")
  const filter: Filter<UserDoc> = { role: role ?? { $ne: "admin" } }
  if (banned) filter.isBanned = true
  if (q) {
    const match = containsRegex(q)
    filter.$or = [{ name: match }, { email: match }]
  }
  const [rows, total] = await Promise.all([
    users
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(page))
      .limit(page.limit)
      .toArray(),
    users.countDocuments(filter),
  ])
  return { rows: rows.map(toAdminUser), meta: pageMeta(page, total) }
}

/** Orders as table rows, each with the other party's name. */
export async function orderSummaries(
  filter: Filter<OrderDoc>,
  counterpart: "buyerId" | "sellerId",
  limit: number
) {
  return (await collection("orders"))
    .aggregate([
      { $match: filter },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: "users",
          localField: counterpart,
          foreignField: "_id",
          pipeline: [{ $project: { name: 1 } }],
          as: "counterpart",
        },
      },
      {
        $project: {
          listing: {
            _id: "$listingId",
            title: "$listing.title",
            image: "$listing.image",
          },
          counterpart: { $ifNull: [{ $first: "$counterpart" }, null] },
          amount: 1,
          status: 1,
          paymentStatus: 1,
          createdAt: 1,
        },
      },
    ])
    .toArray()
}

export async function getDetails(id: ObjectId) {
  const user = await findManaged(id)
  const [applications, stats, [bought], orders, sales] = await Promise.all([
    latestApplications([id]),
    sellerStats([id]),
    (await collection("orders"))
      .aggregate<{ orders: number; spent: number }>([
        { $match: { buyerId: id } },
        {
          $group: {
            _id: null,
            orders: { $sum: 1 },
            spent: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0],
              },
            },
          },
        },
      ])
      .toArray(),
    orderSummaries({ buyerId: id }, "sellerId", 10),
    orderSummaries(
      { sellerId: id, paymentStatus: { $in: ["paid", "refunded"] } },
      "buyerId",
      10
    ),
  ])

  const key = id.toHexString()
  return {
    ...toAdminUser(user),
    address: user.address ?? null,
    businessDescription: user.businessDescription ?? null,
    banReason: user.banReason ?? null,
    suspendReason: user.suspendReason ?? null,
    application: applications.get(key) ?? null,
    stats: {
      ...stats.get(key),
      orders: bought?.orders ?? 0,
      spent: bought?.spent ?? 0,
    },
    orders,
    sales,
  }
}

export async function setBanned(
  id: ObjectId,
  input: z.output<typeof banSchema>
) {
  const user = await findManaged(id)

  if ((user.isBanned ?? false) !== input.banned) {
    await (
      await collection("users")
    ).updateOne(
      { _id: id },
      {
        $set: {
          isBanned: input.banned,
          banReason: input.banned ? input.reason : null,
          updatedAt: new Date(),
        },
      }
    )
    await notify(
      id,
      input.banned
        ? {
            type: "account_banned",
            title: "Your account was suspended",
            message: input.reason,
          }
        : {
            type: "account_unbanned",
            title: "Your account is active again",
            message: "Welcome back. You can buy and sell as before.",
          }
    )
  }
  if (input.banned) {
    // BetterAuth's session store: signs the user out everywhere.
    await (await getDb()).collection("session").deleteMany({ userId: id })
  }
  return toAdminUser(await findManaged(id))
}

export async function promote(admin: UserDoc, id: ObjectId) {
  await findManaged(id)
  const now = new Date()
  const saved = await (
    await collection("users")
  ).findOneAndUpdate(
    { _id: id, role: "user" },
    {
      $set: {
        role: "seller",
        sellerStatus: "approved",
        isSuspended: false,
        suspendReason: null,
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  )
  if (!saved) throw ApiError.conflict("This account is already a seller")

  await (
    await collection("sellerApplications")
  ).updateMany(
    { userId: id, status: "pending", submittedAt: { $ne: null } },
    {
      $set: {
        status: "approved",
        reviewedBy: admin._id,
        reviewedAt: now,
        updatedAt: now,
      },
    }
  )
  await notify(id, {
    type: "account_promoted",
    title: "You’re now a seller",
    message: "Our team set up your account for selling. Create your first listing.",
    link: "/dashboard/seller",
  })
  return toAdminUser(saved)
}
