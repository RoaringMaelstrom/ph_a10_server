import { ObjectId } from "mongodb"
import type { z } from "zod"

import {
  collection,
  LIVE_STATUSES,
  type CategoryDoc,
} from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import { visibleTo } from "../listings/listings.visibility.js"
import {
  slugify,
  type createCategorySchema,
  type updateCategorySchema,
} from "./categories.validation.js"

const NAME_TAKEN = "A category with this name already exists"
/** Compares names without regard to case. Matches the unique index. */
const caseInsensitive = { locale: "en", strength: 2 } as const

async function publicCounts(): Promise<Map<string, number>> {
  const rows = await (
    await collection("listings")
  )
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: await visibleTo() },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ])
    .toArray()
  return new Map(rows.map((row) => [row._id.toHexString(), row.count]))
}

function toPublic(category: CategoryDoc, listingCount: number) {
  const { _id, name, slug, description, image, isActive } = category
  return { _id, name, slug, description, image, isActive, listingCount }
}

export async function listPublic() {
  const categories = await collection("categories")
  const [rows, counts] = await Promise.all([
    categories.find({ isActive: true }).sort({ name: 1 }).toArray(),
    publicCounts(),
  ])
  return rows.map((row) => toPublic(row, counts.get(row._id.toHexString()) ?? 0))
}

export async function getPublic(slug: string) {
  const category = await (
    await collection("categories")
  ).findOne({ slug, isActive: true })
  if (!category) throw ApiError.notFound("Category not found")
  const listingCount = await (
    await collection("listings")
  ).countDocuments({ ...(await visibleTo()), categoryId: category._id })
  return toPublic(category, listingCount)
}

/** Categories with their listing counts, for the admin table. */
async function adminItems(match: { _id?: ObjectId }) {
  return (await collection("categories"))
    .aggregate([
      { $match: match },
      { $sort: { name: 1 } },
      {
        $lookup: {
          from: "listings",
          localField: "_id",
          foreignField: "categoryId",
          pipeline: [
            { $match: { isDeleted: false } },
            { $project: { status: 1 } },
          ],
          as: "listings",
        },
      },
      {
        $set: {
          listingCount: { $size: "$listings" },
          liveCount: {
            $size: {
              $filter: {
                input: "$listings",
                cond: { $in: ["$$this.status", LIVE_STATUSES] },
              },
            },
          },
        },
      },
      { $unset: "listings" },
    ])
    .toArray()
}

export function listAll() {
  return adminItems({})
}

async function assertNameFree(name: string, exceptId?: ObjectId) {
  const taken = await (
    await collection("categories")
  ).findOne(
    { name, ...(exceptId ? { _id: { $ne: exceptId } } : {}) },
    { collation: caseInsensitive }
  )
  if (taken) throw ApiError.conflict(NAME_TAKEN)
}

async function freeSlug(name: string, exceptId?: ObjectId): Promise<string> {
  const base = slugify(name)
  const taken = new Set(
    await (
      await collection("categories")
    ).distinct("slug", exceptId ? { _id: { $ne: exceptId } } : {})
  )
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
  return slug
}

export async function create(input: z.output<typeof createCategorySchema>) {
  await assertNameFree(input.name)
  const now = new Date()
  const _id = new ObjectId()
  await (
    await collection("categories")
  ).insertOne({
    _id,
    ...input,
    slug: await freeSlug(input.name),
    createdAt: now,
    updatedAt: now,
  })
  return (await adminItems({ _id }))[0]
}

export async function update(
  id: ObjectId,
  input: z.output<typeof updateCategorySchema>
) {
  const categories = await collection("categories")
  const current = await categories.findOne({ _id: id })
  if (!current) throw ApiError.notFound("Category not found")

  const changes: Partial<CategoryDoc> = { updatedAt: new Date() }
  if (input.name !== undefined && input.name !== current.name) {
    await assertNameFree(input.name, id)
    changes.name = input.name
    changes.slug = await freeSlug(input.name, id)
  }
  if (input.description !== undefined) {
    changes.description = input.description || null
  }
  if (input.image !== undefined) changes.image = input.image
  if (input.isActive !== undefined) changes.isActive = input.isActive

  await categories.updateOne({ _id: id }, { $set: changes })
  return (await adminItems({ _id: id }))[0]
}

export async function remove(id: ObjectId) {
  const categories = await collection("categories")
  if (!(await categories.findOne({ _id: id }))) {
    throw ApiError.notFound("Category not found")
  }
  const inUse = await (
    await collection("listings")
  ).countDocuments({ categoryId: id, isDeleted: false }, { limit: 1 })
  if (inUse) {
    throw ApiError.conflict(
      "This category still has listings. Move or remove them first, or hide the category."
    )
  }
  await categories.deleteOne({ _id: id })
}
