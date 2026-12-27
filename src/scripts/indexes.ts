import { collection } from "../config/collections.js"

/**
 * Creates every index the API relies on. Safe to run again. The unique ones
 * are part of the rules (one review per order, one open order per buyer and
 * listing, …), so run this before the first real traffic.
 */
export async function createIndexes(): Promise<void> {
  const [
    users,
    categories,
    listings,
    orders,
    payments,
    reviews,
    applications,
    notifications,
  ] = await Promise.all([
    collection("users"),
    collection("categories"),
    collection("listings"),
    collection("orders"),
    collection("payments"),
    collection("reviews"),
    collection("sellerApplications"),
    collection("notifications"),
  ])

  await Promise.all([
    // `users.email` already has BetterAuth's unique index.
    users.createIndexes([
      { key: { role: 1, sellerStatus: 1, createdAt: -1 } },
      { key: { isBanned: 1 } },
      { key: { isSuspended: 1 } },
    ]),
    categories.createIndexes([
      { key: { slug: 1 }, unique: true },
      {
        key: { name: 1 },
        unique: true,
        collation: { locale: "en", strength: 2 },
      },
    ]),
    listings.createIndexes([
      { key: { title: "text", description: "text" } },
      { key: { isDeleted: 1, status: 1, createdAt: -1 } },
      { key: { isDeleted: 1, status: 1, price: 1 } },
      { key: { isDeleted: 1, status: 1, views: -1 } },
      { key: { categoryId: 1, isDeleted: 1, status: 1 } },
      { key: { sellerId: 1, isDeleted: 1, createdAt: -1 } },
      { key: { location: 1 } },
    ]),
    orders.createIndexes([
      { key: { buyerId: 1, createdAt: -1 } },
      { key: { sellerId: 1, paymentStatus: 1, createdAt: -1 } },
      { key: { listingId: 1, status: 1 } },
      { key: { createdAt: -1 } },
      {
        name: "one_open_order_per_listing",
        key: { buyerId: 1, listingId: 1 },
        unique: true,
        partialFilterExpression: { status: "pending" },
      },
    ]),
    payments.createIndexes([
      { key: { stripeSessionId: 1 }, unique: true },
      {
        key: { transactionId: 1 },
        unique: true,
        // Attempts get an id only once they are charged.
        partialFilterExpression: { transactionId: { $type: "string" } },
      },
      { key: { orderId: 1 } },
      { key: { status: 1, createdAt: -1 } },
    ]),
    reviews.createIndexes([
      { key: { orderId: 1 }, unique: true },
      { key: { sellerId: 1, createdAt: -1 } },
      { key: { reviewerId: 1, createdAt: -1 } },
      { key: { rating: 1, createdAt: -1 } },
    ]),
    applications.createIndexes([
      { key: { userId: 1, createdAt: -1 } },
      { key: { status: 1, submittedAt: 1 } },
      {
        name: "one_pending_application",
        key: { userId: 1 },
        unique: true,
        partialFilterExpression: { status: "pending" },
      },
    ]),
    notifications.createIndexes([
      { key: { userId: 1, createdAt: -1 } },
      { key: { userId: 1, isRead: 1 } },
    ]),
  ])
}
