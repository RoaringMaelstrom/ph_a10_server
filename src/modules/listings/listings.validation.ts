import { z } from "zod"

import { LISTING_CONDITIONS } from "../../config/collections.js"
import { cloudinaryUrl } from "../../utils/cloudinaryUrl.js"
import { moderationReason } from "../../utils/fields.js"
import { pageParams } from "../../utils/pagination.js"
import { flagParam, textParam } from "../../utils/query.js"

const objectId = z
  .string({ error: "Choose a category" })
  .regex(/^[a-f\d]{24}$/i, "Choose a category")

/** Body of POST /listings and PATCH /listings/:id. */
export const listingSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Give your listing a title of at least 5 characters")
    .max(100, "Keep the title under 100 characters"),
  description: z
    .string()
    .trim()
    .min(20, "Describe the item in at least 20 characters")
    .max(2000, "Keep the description under 2000 characters"),
  price: z
    .number({ error: "Enter a price" })
    .int("Use whole taka, digits only")
    .positive("Price must be more than ৳0")
    .max(10_000_000, "Price must be ৳1,00,00,000 or less"),
  condition: z.enum(LISTING_CONDITIONS, {
    error: "Choose the item’s condition",
  }),
  category: objectId,
  location: z
    .string()
    .trim()
    .min(2, "Enter where the item is, e.g. Dhanmondi, Dhaka")
    .max(80, "Keep the location under 80 characters"),
  images: z
    .array(cloudinaryUrl())
    .min(1, "Add at least one photo")
    .max(5, "You can add up to 5 photos"),
})
export type ListingInput = z.output<typeof listingSchema>

const statusView = z
  .enum(["live", "pending", "rejected", "sold"])
  .optional()
  .catch(undefined)
export type StatusView = z.output<typeof statusView>

export const mineQuerySchema = z.object({
  status: statusView,
  ...pageParams(10),
})

export const featuredQuerySchema = z.object({
  limit: pageParams(6, 12).limit,
})

export const adminListQuerySchema = z.object({
  q: textParam,
  status: statusView,
  category: textParam,
  seller: textParam,
  featured: flagParam,
  sort: z
    .enum(["newest", "oldest", "price_desc", "price_asc", "popular"])
    .catch("newest"),
  ...pageParams(20),
})

export const reviewListingSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({
    status: z.literal("rejected"),
    rejectionReason: moderationReason,
  }),
])

export const featureSchema = z.object({ featured: z.boolean() })
export const removeSchema = z.object({ reason: moderationReason })
