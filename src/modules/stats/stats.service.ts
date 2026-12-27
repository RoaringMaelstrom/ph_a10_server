import type { ObjectId } from "mongodb"

import { collection, type UserDoc } from "../../config/collections.js"
import { sellerRating } from "../listings/listings.service.js"
import { orderSummaries } from "../users/adminUsers.service.js"
import { wishlistFilter } from "../users/wishlist.service.js"
import {
  byMonth,
  facetOrders,
  fillMonths,
  isPaid,
  last12Months,
  listingStatusCounts,
  PAID,
  sumIf,
  TIMEZONE,
  type MonthRow,
} from "./stats.pipelines.js"

const sum = (counts: Record<string, number>) =>
  Object.values(counts).reduce((total, count) => total + count, 0)

export async function admin() {
  const [users, applications, listings] = await Promise.all([
    collection("users"),
    collection("sellerApplications"),
    collection("listings"),
  ])
  const submittedMonth = {
    $dateToString: {
      date: "$submittedAt",
      format: "%Y-%m",
      timezone: TIMEZONE,
    },
  }

  const [
    [accounts],
    pendingApplications,
    applicationRows,
    listingStatus,
    topCategories,
    orders,
  ] = await Promise.all([
    users
      .aggregate<{ users: number; sellers: number }>([
        { $match: { role: { $ne: "admin" } } },
        {
          $group: {
            _id: null,
            users: { $sum: 1 },
            sellers: sumIf({
              $and: [
                { $eq: ["$role", "seller"] },
                { $eq: ["$sellerStatus", "approved"] },
              ],
            }),
          },
        },
      ])
      .toArray(),
    applications.countDocuments({
      status: "pending",
      submittedAt: { $ne: null },
    }),
    applications
      .aggregate<MonthRow>([
        { $match: { submittedAt: { $gte: last12Months().since } } },
        {
          $group: {
            _id: submittedMonth,
            submitted: { $sum: 1 },
            approved: sumIf({ $eq: ["$status", "approved"] }),
            rejected: sumIf({ $eq: ["$status", "rejected"] }),
          },
        },
      ])
      .toArray(),
    listingStatusCounts(),
    listings
      .aggregate([
        { $match: { isDeleted: false } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 6 },
        {
          $lookup: {
            from: "categories",
            localField: "_id",
            foreignField: "_id",
            as: "category",
          },
        },
        { $unwind: "$category" },
        {
          $project: {
            _id: 0,
            categoryId: "$_id",
            name: "$category.name",
            slug: "$category.slug",
            count: 1,
          },
        },
      ])
      .toArray(),
    facetOrders<{
      totals: { orders: number; revenue: number }[]
      placed: MonthRow[]
      earned: MonthRow[]
      topSellers: {
        sellerId: ObjectId
        name: string
        businessName: string | null
        revenue: number
        orders: number
      }[]
    }>(
      {},
      {
        totals: [
          {
            $group: {
              _id: null,
              orders: { $sum: 1 },
              revenue: sumIf(isPaid, "$amount"),
            },
          },
        ],
        placed: byMonth("createdAt", {}, { orders: { $sum: 1 } }),
        earned: byMonth("paidAt", PAID, { revenue: { $sum: "$amount" } }),
        topSellers: [
          { $match: PAID },
          {
            $group: {
              _id: "$sellerId",
              revenue: { $sum: "$amount" },
              orders: { $sum: 1 },
            },
          },
          { $sort: { revenue: -1, _id: 1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: "users",
              localField: "_id",
              foreignField: "_id",
              as: "seller",
            },
          },
          { $set: { seller: { $first: "$seller" } } },
          {
            $project: {
              _id: 0,
              sellerId: "$_id",
              name: { $ifNull: ["$seller.name", "Closed account"] },
              businessName: { $ifNull: ["$seller.businessName", null] },
              revenue: 1,
              orders: 1,
            },
          },
        ],
      }
    ),
  ])

  return {
    totals: {
      users: accounts?.users ?? 0,
      sellers: accounts?.sellers ?? 0,
      pendingApplications,
      listings: sum(listingStatus),
      pendingListings: listingStatus.pending,
      orders: orders.totals[0]?.orders ?? 0,
      revenue: orders.totals[0]?.revenue ?? 0,
    },
    monthly: fillMonths(["revenue", "orders"], orders.placed, orders.earned),
    listingStatus,
    topCategories,
    sellerApplications: fillMonths(
      ["submitted", "approved", "rejected"],
      applicationRows
    ),
    topSellers: orders.topSellers,
  }
}

export async function seller({ _id: sellerId }: UserDoc) {
  const received = { paymentStatus: { $in: ["paid", "refunded"] } }
  const [listingStatus, rating, recentOrders, orders] = await Promise.all([
    listingStatusCounts({ sellerId }),
    sellerRating(sellerId),
    orderSummaries(
      { sellerId, paymentStatus: { $in: ["paid", "refunded"] } },
      "buyerId",
      5
    ),
    facetOrders<{
      totals: { orders: number; revenue: number; pendingShipments: number }[]
      monthly: MonthRow[]
    }>(
      { sellerId },
      {
        totals: [
          { $match: received },
          {
            $group: {
              _id: null,
              orders: { $sum: 1 },
              revenue: sumIf(isPaid, "$amount"),
              pendingShipments: sumIf({
                $and: [isPaid, { $eq: ["$status", "confirmed"] }],
              }),
            },
          },
        ],
        monthly: byMonth("paidAt", received, {
          orders: { $sum: 1 },
          revenue: sumIf(isPaid, "$amount"),
        }),
      }
    ),
  ])

  return {
    totals: {
      listings: sum(listingStatus),
      liveListings: listingStatus.live,
      pendingListings: listingStatus.pending,
      soldListings: listingStatus.sold,
      orders: orders.totals[0]?.orders ?? 0,
      revenue: orders.totals[0]?.revenue ?? 0,
      pendingShipments: orders.totals[0]?.pendingShipments ?? 0,
      rating,
    },
    monthly: fillMonths(["revenue", "orders"], orders.monthly),
    listingStatus,
    recentOrders,
  }
}

export async function user(caller: UserDoc) {
  const buyerId = caller._id
  const [reviews, listings] = await Promise.all([
    collection("reviews"),
    collection("listings"),
  ])
  const [reviewCount, wishlist, recentReviews, recentOrders, orders] =
    await Promise.all([
      reviews.countDocuments({ reviewerId: buyerId }),
      listings.countDocuments(await wishlistFilter(caller)),
      reviews
        .aggregate([
          { $match: { reviewerId: buyerId } },
          { $sort: { createdAt: -1, _id: -1 } },
          { $limit: 3 },
          {
            $lookup: {
              from: "orders",
              localField: "orderId",
              foreignField: "_id",
              as: "order",
            },
          },
          { $set: { order: { $first: "$order" } } },
          {
            $project: {
              orderId: 1,
              rating: 1,
              comment: 1,
              createdAt: 1,
              listing: {
                _id: "$listingId",
                title: "$order.listing.title",
                image: "$order.listing.image",
              },
            },
          },
        ])
        .toArray(),
      orderSummaries({ buyerId }, "sellerId", 5),
      facetOrders<{
        totals: { orders: number; activeOrders: number; spent: number }[]
        placed: MonthRow[]
        spent: MonthRow[]
      }>(
        { buyerId },
        {
          totals: [
            {
              $group: {
                _id: null,
                orders: { $sum: 1 },
                activeOrders: sumIf({
                  $and: [
                    isPaid,
                    { $in: ["$status", ["confirmed", "shipped"]] },
                  ],
                }),
                spent: sumIf(isPaid, "$amount"),
              },
            },
          ],
          placed: byMonth("createdAt", {}, { orders: { $sum: 1 } }),
          spent: byMonth("paidAt", PAID, { spent: { $sum: "$amount" } }),
        }
      ),
    ])

  return {
    totals: {
      orders: orders.totals[0]?.orders ?? 0,
      activeOrders: orders.totals[0]?.activeOrders ?? 0,
      spent: orders.totals[0]?.spent ?? 0,
      wishlist,
      reviews: reviewCount,
    },
    monthly: fillMonths(["spent", "orders"], orders.placed, orders.spent),
    recentOrders,
    recentReviews,
  }
}
