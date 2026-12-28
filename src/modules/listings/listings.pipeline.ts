import type { Document, Filter, Sort } from "mongodb"

import { collection, type ListingDoc } from "../../config/collections.js"
import { skipFor, type Page } from "../../utils/pagination.js"

const joinCategory: Document[] = [
  {
    $lookup: {
      from: "categories",
      localField: "categoryId",
      foreignField: "_id",
      pipeline: [{ $project: { name: 1, slug: 1 } }],
      as: "category",
    },
  },
  { $set: { category: { $ifNull: [{ $first: "$category" }, null] } } },
]

const SUMMARY = {
  title: 1,
  description: 1,
  images: 1,
  price: 1,
  condition: 1,
  location: 1,
  category: 1,
  isFeatured: 1,
  views: 1,
  createdAt: 1,
}

const OWNER = { ...SUMMARY, status: 1, rejectionReason: 1, updatedAt: 1 }

/** What GET /listings returns: nothing about the seller. */
export const summaryStages: Document[] = [
  ...joinCategory,
  { $project: SUMMARY },
]

/** Saved listings: buyers need to see which ones have been sold. */
export const savedStages: Document[] = [
  ...joinCategory,
  { $project: { ...SUMMARY, status: 1 } },
]

/** A seller's own listing. */
export const ownerStages: Document[] = [...joinCategory, { $project: OWNER }]

/** Admin table rows: the seller with their email. */
export const adminStages: Document[] = [
  ...joinCategory,
  {
    $lookup: {
      from: "users",
      localField: "sellerId",
      foreignField: "_id",
      pipeline: [
        {
          $project: {
            name: 1,
            email: 1,
            image: 1,
            businessName: { $ifNull: ["$businessName", null] },
          },
        },
      ],
      as: "seller",
    },
  },
  { $set: { seller: { $ifNull: [{ $first: "$seller" }, null] } } },
  { $project: { ...OWNER, seller: 1 } },
]

/** One page of listings (joined after paging) and the total. */
export async function findPage(
  filter: Filter<ListingDoc>,
  sort: Sort,
  page: Page,
  stages: Document[]
) {
  const listings = await collection("listings")
  const [rows, total] = await Promise.all([
    listings
      .aggregate([
        { $match: filter },
        // _id breaks ties, so a listing never shows up on two pages.
        { $sort: { ...(sort as Record<string, 1 | -1>), _id: -1 } },
        { $skip: skipFor(page) },
        { $limit: page.limit },
        ...stages,
      ])
      .toArray(),
    listings.countDocuments(filter),
  ])
  return { rows, total }
}
