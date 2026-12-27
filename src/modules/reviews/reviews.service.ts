import { MongoServerError, ObjectId, type Document } from "mongodb"
import { z } from "zod"

import { collection, type UserDoc } from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import {
  pageMeta,
  pageParams,
  skipFor,
  type Page,
} from "../../utils/pagination.js"
import { sellerRating } from "../listings/listings.service.js"
import { notify } from "../notifications/notify.js"
import { SALES_LINK } from "../orders/orders.links.js"

export const createReviewSchema = z.object({
  orderId: z.string().regex(/^[a-f\d]{24}$/i, "Choose an order"),
  rating: z
    .number({ error: "Choose a rating from 1 to 5 stars" })
    .int("Choose a rating from 1 to 5 stars")
    .min(1, "Choose a rating from 1 to 5 stars")
    .max(5, "Choose a rating from 1 to 5 stars"),
  comment: z
    .string()
    .trim()
    .min(10, "Tell other buyers a little more (at least 10 characters)")
    .max(1000, "Keep it under 1000 characters"),
})

export const reviewsQuerySchema = z.object(pageParams(10))
export const testimonialsQuerySchema = z.object({
  limit: pageParams(3, 6).limit,
})

const ALREADY = "You’ve already reviewed this order"

/** One review per order, by its buyer, after delivery. */
export async function create(
  buyer: UserDoc,
  { orderId, rating, comment }: z.output<typeof createReviewSchema>
) {
  const order = await (
    await collection("orders")
  ).findOne({ _id: new ObjectId(orderId), buyerId: buyer._id })
  if (!order) throw ApiError.notFound("Order not found")
  if (order.status !== "delivered") {
    throw ApiError.conflict("You can review an order once it’s delivered")
  }

  const reviews = await collection("reviews")
  if (await reviews.findOne({ orderId: order._id })) {
    throw ApiError.conflict(ALREADY)
  }
  const review = {
    _id: new ObjectId(),
    orderId: order._id,
    reviewerId: buyer._id,
    sellerId: order.sellerId,
    listingId: order.listingId,
    rating,
    comment,
    createdAt: new Date(),
  }
  try {
    await reviews.insertOne(review)
  } catch (error) {
    // The unique index on orderId caught a double submit.
    if (error instanceof MongoServerError && error.code === 11000) {
      throw ApiError.conflict(ALREADY)
    }
    throw error
  }

  await notify(order.sellerId, {
    type: "review_received",
    title: `You got a ${rating}-star review`,
    message: `“${order.listing.title}”: ${comment}`,
    link: SALES_LINK,
  })
  return {
    _id: review._id,
    orderId: review.orderId,
    rating,
    comment,
    createdAt: review.createdAt,
  }
}

const joinOrder: Document[] = [
  {
    $lookup: {
      from: "orders",
      localField: "orderId",
      foreignField: "_id",
      as: "order",
    },
  },
  { $set: { order: { $first: "$order" } } },
]

const joinPerson = (field: string, as: string, project: Document) => [
  {
    $lookup: {
      from: "users",
      localField: field,
      foreignField: "_id",
      pipeline: [{ $project: project }],
      as,
    },
  },
  { $set: { [as]: { $ifNull: [{ $first: `$${as}` }, null] } } },
]

const sellerFields = {
  name: 1,
  businessName: { $ifNull: ["$businessName", null] },
}

/** The reviewed item, from the order's snapshot. */
const listingFields = {
  _id: "$listingId",
  title: "$order.listing.title",
  image: "$order.listing.image",
}

async function page(match: Document, paging: Page, stages: Document[]) {
  const reviews = await collection("reviews")
  const [rows, total] = await Promise.all([
    reviews
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1, _id: -1 } },
        { $skip: skipFor(paging) },
        { $limit: paging.limit },
        ...stages,
      ])
      .toArray(),
    reviews.countDocuments(match),
  ])
  return { rows, meta: pageMeta(paging, total) }
}

export function listMine(user: UserDoc, paging: Page) {
  return page({ reviewerId: user._id }, paging, [
    ...joinOrder,
    ...joinPerson("sellerId", "seller", sellerFields),
    {
      $lookup: {
        from: "listings",
        localField: "listingId",
        foreignField: "_id",
        pipeline: [{ $match: { isDeleted: false } }, { $project: { _id: 1 } }],
        as: "live",
      },
    },
    {
      $project: {
        orderId: 1,
        rating: 1,
        comment: 1,
        createdAt: 1,
        listing: { ...listingFields, isDeleted: { $eq: ["$live", []] } },
        seller: 1,
      },
    },
  ])
}

/** "Nusrat Jahan" → "Nusrat J." for public pages. */
function shortName(name: string): string {
  const [first = "", ...rest] = name.trim().split(/\s+/)
  const last = rest.at(-1)
  return last ? `${first} ${[...last][0]!.toUpperCase()}.` : first
}

/** A seller's public reviews, with their average. */
export async function listForSeller(sellerId: ObjectId, paging: Page) {
  const [{ rows, meta }, rating] = await Promise.all([
    page({ sellerId }, paging, [
      ...joinPerson("reviewerId", "reviewer", { _id: 0, name: 1, image: 1 }),
      { $project: { rating: 1, comment: 1, createdAt: 1, reviewer: 1 } },
    ]),
    sellerRating(sellerId),
  ])
  return {
    data: {
      rating,
      reviews: rows.map((row) => ({
        ...row,
        reviewer: {
          name: shortName(row.reviewer?.name ?? "Bechedaw buyer"),
          image: row.reviewer?.image ?? null,
        },
      })),
    },
    meta,
  }
}

/** Recent, detailed, high-rated reviews for the home page. */
export async function testimonials(limit: number) {
  const rows = await (
    await collection("reviews")
  )
    .aggregate([
      {
        $match: {
          rating: { $gte: 4 },
          $expr: { $gte: [{ $strLenCP: "$comment" }, 40] },
        },
      },
      { $sort: { createdAt: -1, _id: -1 } },
      { $group: { _id: "$reviewerId", review: { $first: "$$ROOT" } } },
      { $replaceRoot: { newRoot: "$review" } },
      ...joinPerson("reviewerId", "reviewer", {
        name: 1,
        image: 1,
        isBanned: 1,
      }),
      { $match: { reviewer: { $ne: null }, "reviewer.isBanned": { $ne: true } } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $limit: limit },
      ...joinOrder,
      {
        $lookup: {
          from: "categories",
          localField: "order.listing.categoryId",
          foreignField: "_id",
          as: "category",
        },
      },
      { $set: { category: { $ifNull: [{ $first: "$category.name" }, null] } } },
    ])
    .toArray()

  return rows.map((row) => ({
    _id: row._id,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.createdAt,
    reviewer: {
      name: shortName(row.reviewer.name),
      image: row.reviewer.image ?? null,
    },
    listing: row.order
      ? { title: row.order.listing.title, category: row.category }
      : null,
  }))
}

export function listForAdmin(paging: Page) {
  return page({}, paging, [
    ...joinOrder,
    ...joinPerson("reviewerId", "reviewer", { name: 1, email: 1 }),
    ...joinPerson("sellerId", "seller", sellerFields),
    {
      $project: {
        orderId: 1,
        rating: 1,
        comment: 1,
        createdAt: 1,
        listing: listingFields,
        reviewer: 1,
        seller: 1,
      },
    },
  ])
}

export async function remove(id: ObjectId) {
  const { deletedCount } = await (
    await collection("reviews")
  ).deleteOne({ _id: id })
  if (!deletedCount) throw ApiError.notFound("Review not found")
}
