import type { Collection, ObjectId } from "mongodb"

import { getDb } from "./db.js"

/** Document types for every collection, and one typed accessor for them. */

export const USER_ROLES = ["user", "seller", "admin"] as const
export type UserRole = (typeof USER_ROLES)[number]
export type SellerStatus = "pending" | "approved" | "rejected"

/** BetterAuth's user document (created by the Next.js app). */
export type UserDoc = {
  _id: ObjectId
  name: string
  email: string
  emailVerified?: boolean
  image?: string | null
  role: UserRole
  sellerStatus?: SellerStatus | null
  isBanned?: boolean
  banReason?: string | null
  isSuspended?: boolean
  suspendReason?: string | null
  phone?: string | null
  address?: string | null
  businessName?: string | null
  businessDescription?: string | null
  /** Listing ids as strings. */
  wishlist?: string[]
  createdAt: Date
  updatedAt: Date
}

export type CategoryDoc = {
  _id: ObjectId
  name: string
  slug: string
  description: string | null
  image: string | null
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

export const LISTING_CONDITIONS = [
  "new",
  "like-new",
  "used",
  "refurbished",
] as const
export type ListingCondition = (typeof LISTING_CONDITIONS)[number]

export type ListingStatus =
  | "pending"
  | "approved"
  | "active"
  | "rejected"
  | "sold"

/** Statuses a buyer can find and buy. */
export const LIVE_STATUSES: ListingStatus[] = ["approved", "active"]

export type ListingDoc = {
  _id: ObjectId
  sellerId: ObjectId
  categoryId: ObjectId
  title: string
  description: string
  price: number
  condition: ListingCondition
  location: string
  images: string[]
  status: ListingStatus
  rejectionReason: string | null
  isFeatured: boolean
  views: number
  /** The paid order that took this listing off the market. */
  soldOrderId?: ObjectId | null
  isDeleted: boolean
  deletedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export type SellerApplicationDoc = {
  _id: ObjectId
  userId: ObjectId
  businessName: string | null
  businessDescription: string | null
  phone: string | null
  /** Private file reference, not a link: see sellerDocuments.ts. */
  nidOrDocument: string | null
  status: "pending" | "approved" | "rejected"
  reviewedBy: ObjectId | null
  reviewedAt: Date | null
  rejectionReason: string | null
  source: "registration" | "application"
  /** Null while it is only a draft made by a Sell sign-up. */
  submittedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export type NotificationDoc = {
  _id: ObjectId
  userId: ObjectId
  type: string
  title: string
  message: string
  link: string | null
  isRead: boolean
  createdAt: Date
}

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
  "refunded",
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const PAYMENT_STATUSES = [
  "unpaid",
  "paid",
  "failed",
  "refunded",
] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

export type ShippingAddress = {
  fullName: string
  phone: string
  addressLine: string
  city: string
  postalCode: string | null
  note: string | null
}

export type OrderDoc = {
  _id: ObjectId
  buyerId: ObjectId
  sellerId: ObjectId
  listingId: ObjectId
  /** The listing as it was when the order was placed. */
  listing: {
    title: string
    image: string | null
    price: number
    condition: ListingCondition
    categoryId: ObjectId
  }
  amount: number
  status: OrderStatus
  paymentStatus: PaymentStatus
  shippingAddress: ShippingAddress
  /** The latest Stripe Checkout session, and the `updatedAt` it was made for. */
  checkoutSessionId?: string | null
  checkoutVersion?: Date | null
  paidAt: Date | null
  shippedAt: Date | null
  deliveredAt: Date | null
  cancelledAt: Date | null
  refundedAt: Date | null
  refundReason: string | null
  createdAt: Date
  updatedAt: Date
}

/** One Stripe Checkout attempt. */
export type PaymentDoc = {
  _id: ObjectId
  orderId: ObjectId
  buyerId: ObjectId
  sellerId: ObjectId
  listingTitle: string
  /** `TXN-YYYYMMDD-XXXXXX`, set once Stripe confirms the charge. */
  transactionId?: string
  stripeSessionId: string
  stripePaymentIntentId: string | null
  amount: number
  currency: string
  method: string | null
  status: "pending" | "paid" | "failed" | "refunded"
  /** Charged, but the item couldn't be sold: refunded straight away. */
  autoRefunded?: boolean
  gatewayResponse: Record<string, unknown> | null
  paidAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export type ReviewDoc = {
  _id: ObjectId
  orderId: ObjectId
  reviewerId: ObjectId
  sellerId: ObjectId
  listingId: ObjectId
  rating: number
  comment: string
  createdAt: Date
}

/**
 * A key BetterAuth signs tokens with. The site creates and owns these; the
 * API only reads the public half. (`privateKey` is left out on purpose.)
 */
export type JwkDoc = {
  _id: ObjectId
  /** The public JWK, as JSON. */
  publicKey: string
  alg?: string | null
  expiresAt?: Date | null
}

type CollectionMap = {
  jwks: JwkDoc
  users: UserDoc
  categories: CategoryDoc
  listings: ListingDoc
  orders: OrderDoc
  payments: PaymentDoc
  reviews: ReviewDoc
  sellerApplications: SellerApplicationDoc
  notifications: NotificationDoc
}

export async function collection<K extends keyof CollectionMap>(
  name: K
): Promise<Collection<CollectionMap[K]>> {
  return (await getDb()).collection<CollectionMap[K]>(name)
}
