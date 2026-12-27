import type { Document, Filter, ObjectId } from "mongodb"
import { z } from "zod"

import { collection, type UserDoc } from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import { moderationReason } from "../../utils/fields.js"
import { pageMeta, pageParams, skipFor } from "../../utils/pagination.js"
import { containsRegex, textParam } from "../../utils/query.js"
import { notify } from "../notifications/notify.js"
import { latestApplications, sellerStats, toAdminUser } from "./accounts.js"

export const sellersQuerySchema = z.object({
  q: textParam,
  status: z
    .enum(["pending", "approved", "suspended", "rejected"])
    .catch("pending"),
  ...pageParams(20),
})

export const suspendSchema = z.discriminatedUnion("suspended", [
  z.object({ suspended: z.literal(true), reason: moderationReason }),
  z.object({ suspended: z.literal(false) }),
])

const approvedSeller = { role: "seller", sellerStatus: "approved" } as const

export async function list({
  q,
  status,
  ...page
}: z.output<typeof sellersQuerySchema>) {
  const users = await collection("users")
  const search: Filter<UserDoc> = {}
  if (q) {
    const match = containsRegex(q)
    search.$or = [{ name: match }, { email: match }, { businessName: match }]
  }

  // Both kinds of view end up as a sorted pipeline over `users`.
  let stages: Document[]
  if (status === "approved" || status === "suspended") {
    stages = [
      {
        $match: {
          ...search,
          ...approvedSeller,
          isSuspended: status === "suspended" ? true : { $ne: true },
        },
      },
      { $sort: { createdAt: -1, _id: -1 } },
    ]
  } else {
    const candidates = await (
      await collection("sellerApplications")
    ).distinct("userId", { status, submittedAt: { $ne: null } })
    stages = [
      {
        $match: {
          ...search,
          _id: { $in: candidates },
          role: { $ne: "admin" },
          ...(status === "rejected" ? { $nor: [approvedSeller] } : {}),
        },
      },
      {
        $lookup: {
          from: "sellerApplications",
          localField: "_id",
          foreignField: "userId",
          pipeline: [
            { $match: { submittedAt: { $ne: null } } },
            { $sort: { submittedAt: -1 } },
            { $limit: 1 },
          ],
          as: "latest",
        },
      },
      { $match: { "latest.0.status": status } },
      // The queue is first come, first served; decisions are newest first.
      {
        $sort:
          status === "pending"
            ? { "latest.submittedAt": 1, _id: 1 }
            : { "latest.reviewedAt": -1, _id: -1 },
      },
    ]
  }

  const [result] = await users
    .aggregate<{ rows: UserDoc[]; count: { total: number }[] }>([
      ...stages,
      {
        $facet: {
          rows: [{ $skip: skipFor(page) }, { $limit: page.limit }],
          count: [{ $count: "total" }],
        },
      },
    ])
    .toArray()

  const rows = result?.rows ?? []
  const ids = rows.map((row) => row._id)
  const [applications, stats] = await Promise.all([
    latestApplications(ids),
    sellerStats(ids),
  ])
  return {
    rows: rows.map((row) => ({
      ...toAdminUser(row),
      application: applications.get(row._id.toHexString()) ?? null,
      stats: stats.get(row._id.toHexString()),
    })),
    meta: pageMeta(page, result?.count[0]?.total ?? 0),
  }
}

export async function setSuspended(
  id: ObjectId,
  input: z.output<typeof suspendSchema>
) {
  const users = await collection("users")
  const user = await users.findOne({ _id: id, role: { $ne: "admin" } })
  if (!user) throw ApiError.notFound("Seller not found")
  if (user.role !== "seller" || user.sellerStatus !== "approved") {
    throw ApiError.conflict("Only approved sellers can be suspended")
  }

  const saved = await users.findOneAndUpdate(
    { _id: id },
    {
      $set: {
        isSuspended: input.suspended,
        suspendReason: input.suspended ? input.reason : null,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  )
  if (!saved) throw ApiError.notFound("Seller not found")

  if ((user.isSuspended ?? false) !== input.suspended) {
    await notify(
      id,
      input.suspended
        ? {
            type: "seller_suspended",
            title: "Your selling is paused",
            message: `Your listings are hidden for now: ${input.reason}`,
          }
        : {
            type: "seller_reinstated",
            title: "You can sell again",
            message: "Your seller account is active and your listings are back.",
            link: "/dashboard/seller",
          }
    )
  }
  return toAdminUser(saved)
}
