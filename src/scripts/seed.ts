/**
 * Demo data: `npm run seed`. Needs SEED_PASSWORD, the password for every
 * demo account.
 *
 * Safe to run again: accounts and categories that exist are kept as they
 * are, and only documents this script made (`isSeed: true`) are replaced.
 */
import { hashPassword } from "better-auth/crypto"
import { ObjectId } from "mongodb"

import { cloudinary } from "../config/cloudinary.js"
import {
  collection,
  type CategoryDoc,
  type ListingDoc,
  type OrderDoc,
  type SellerApplicationDoc,
  type UserDoc,
} from "../config/collections.js"
import { closeDb, getDb } from "../config/db.js"
import { env } from "../config/env.js"
import { slugify } from "../modules/categories/categories.validation.js"
import { cloudinaryFolder, type UploadFolder } from "../utils/cloudinaryUrl.js"
import { createIndexes } from "./indexes.js"
import { CATEGORIES, ITEMS, REVIEWS, type SeedItem } from "./seedData.js"

const DAY = 24 * 60 * 60 * 1000
const daysAgo = (days: number) => new Date(Date.now() - days * DAY)

const SHOP = {
  businessName: "Dhaka Resale Hub",
  businessDescription:
    "We buy, check and resell phones, laptops and home goods from around Dhaka.",
}
const SECOND_SHOP = {
  businessName: "Port City Pre-loved",
  businessDescription:
    "Second-hand furniture, fashion and sports gear from homes across Chattogram.",
}

type Person = Pick<UserDoc, "name" | "email" | "role"> & Partial<UserDoc>

const PEOPLE = {
  admin: { name: "Demo Admin", email: "admin@example.com", role: "admin" },
  seller: {
    name: "Rafiq Hasan",
    email: "seller@example.com",
    role: "seller",
    sellerStatus: "approved",
    phone: "01712345678",
    ...SHOP,
  },
  seller2: {
    name: "Tania Sultana",
    email: "seller2@example.com",
    role: "seller",
    sellerStatus: "approved",
    phone: "01812345678",
    ...SECOND_SHOP,
  },
  pending: {
    name: "Imran Kabir",
    email: "pending.seller@example.com",
    role: "seller",
    sellerStatus: "pending",
  },
  buyer: {
    name: "Nusrat Jahan",
    email: "buyer@example.com",
    role: "user",
    phone: "01912345678",
    address: "House 12, Road 5, Dhanmondi",
  },
  buyer2: { name: "Sabbir Ahmed", email: "buyer2@example.com", role: "user" },
} satisfies Record<string, Person>

function readPassword(): string {
  const password = process.env.SEED_PASSWORD ?? ""
  if (password.length < 6 || !/[A-Z]/.test(password) || !/[a-z]/.test(password)) {
    throw new Error(
      "Set SEED_PASSWORD: at least 6 characters with an uppercase and a lowercase letter"
    )
  }
  return password
}

/** Creates the account the way BetterAuth does, unless the email is taken. */
async function ensureUser(person: Person, password: string): Promise<ObjectId> {
  const users = await collection("users")
  const existing = await users.findOne({ email: person.email })
  if (existing) {
    if (existing.role !== person.role) {
      console.warn(`! ${person.email} exists with role "${existing.role}"`)
    }
    return existing._id
  }

  const _id = new ObjectId()
  const createdAt = daysAgo(360)
  await users.insertOne({
    _id,
    emailVerified: true,
    image: null,
    sellerStatus: null,
    isBanned: false,
    isSuspended: false,
    wishlist: [],
    createdAt,
    updatedAt: createdAt,
    ...person,
  })
  await (await getDb()).collection("account").insertOne({
    accountId: _id.toHexString(),
    providerId: "credential",
    userId: _id,
    password: await hashPassword(password),
    createdAt,
    updatedAt: createdAt,
  })
  return _id
}

/** Copies a photo into our Cloudinary account once and returns its URL. */
async function copyPhoto(photo: string, folder: UploadFolder, n = 1) {
  const { secure_url } = await cloudinary.uploader.upload(
    `https://cdn.dummyjson.com/product-images/${photo}/${n}.webp`,
    {
      public_id: `${cloudinaryFolder(folder)}/seed-${photo.replaceAll("/", "-")}-${n}`,
      overwrite: false,
    }
  )
  return secure_url
}

/** Runs `task` over `items`, a few at a time. */
async function mapPool<T, R>(items: T[], task: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < items.length) {
        const index = next++
        results[index] = await task(items[index]!)
      }
    })
  )
  return results
}

async function ensureCategories(): Promise<ObjectId[]> {
  const categories = await collection("categories")
  return mapPool(CATEGORIES, async ({ name, description, photo }) => {
    const slug = slugify(name)
    const existing = await categories.findOne({ slug })
    if (existing) return existing._id
    const now = new Date()
    const doc: CategoryDoc = {
      _id: new ObjectId(),
      name,
      slug,
      description,
      image: await copyPhoto(photo, "categories"),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }
    await categories.insertOne(doc)
    return doc._id
  })
}

async function main() {
  const password = readPassword()
  console.log(`Seeding "${env.DB_NAME}"`)
  await createIndexes()

  const ids = {} as Record<keyof typeof PEOPLE, ObjectId>
  for (const key of Object.keys(PEOPLE) as (keyof typeof PEOPLE)[]) {
    ids[key] = await ensureUser(PEOPLE[key], password)
  }

  console.log("Copying photos to Cloudinary…")
  const categoryIds = await ensureCategories()
  const photos = await mapPool(ITEMS, (item) => copyPhoto(item.photo, "listings"))

  const db = await getDb()
  const seedCollections = [
    "listings",
    "orders",
    "payments",
    "reviews",
    "sellerApplications",
  ]
  for (const name of seedCollections) {
    await db.collection(name).deleteMany({ isSeed: true })
  }

  const newListing = (
    item: SeedItem,
    index: number,
    changes: Partial<ListingDoc>
  ): ListingDoc & { isSeed: true } => {
    const createdAt = changes.createdAt ?? daysAgo(index * 2 + 1)
    return {
      _id: new ObjectId(),
      // Electronics from one shop, the rest from the other.
      sellerId: item.category < 3 ? ids.seller : ids.seller2,
      categoryId: categoryIds[item.category]!,
      title: item.title,
      description: item.about,
      price: item.price,
      condition: item.condition,
      location: item.location,
      images: [photos[index]!],
      status: "approved",
      rejectionReason: null,
      isFeatured: false,
      views: (index * 37) % 240,
      soldOrderId: null,
      isDeleted: false,
      deletedAt: null,
      createdAt,
      updatedAt: createdAt,
      isSeed: true,
      ...changes,
    }
  }

  // The catalogue: mostly live, a few in each other state.
  const listings = ITEMS.map((item, index) =>
    newListing(item, index, {
      isFeatured: index % 6 === 1,
      ...(index % 13 === 5 ? { status: "pending", isFeatured: false } : {}),
      ...(index === 30
        ? {
            status: "rejected",
            isFeatured: false,
            rejectionReason: "Please add a photo of the label and the collar.",
          }
        : {}),
    })
  )

  // Past sales, spread over the last year so the charts have a shape.
  const orders: (OrderDoc & { isSeed: true })[] = []
  const payments: object[] = []
  const reviews: object[] = []
  for (let n = 0; n < 18; n++) {
    const index = (n * 5) % ITEMS.length
    const placed = daysAgo(3 + n * 19)
    const later = (days: number) => new Date(placed.getTime() + days * DAY)
    const status =
      n === 0 ? "confirmed" : n === 1 ? "shipped" : n === 6 ? "refunded" : "delivered"
    const orderId = new ObjectId()
    const listing = newListing(ITEMS[index]!, index, {
      status: status === "refunded" ? "rejected" : "sold",
      ...(status === "refunded"
        ? { rejectionReason: "Returned by the buyer. Please describe the fault." }
        : { soldOrderId: orderId }),
      createdAt: later(-12),
      updatedAt: placed,
    })
    listings.push(listing)

    const buyer = n % 3 === 2 ? "buyer2" : "buyer"
    const paymentStatus = status === "refunded" ? "refunded" : "paid"
    orders.push({
      _id: orderId,
      buyerId: ids[buyer],
      sellerId: listing.sellerId,
      listingId: listing._id,
      listing: {
        title: listing.title,
        image: listing.images[0] ?? null,
        price: listing.price,
        condition: listing.condition,
        categoryId: listing.categoryId,
      },
      amount: listing.price,
      status,
      paymentStatus,
      shippingAddress: {
        fullName: PEOPLE[buyer].name,
        phone: "01912345678",
        addressLine: "House 12, Road 5, Dhanmondi",
        city: "Dhaka",
        postalCode: "1205",
        note: null,
      },
      paidAt: placed,
      shippedAt: ["shipped", "delivered"].includes(status) ? later(1) : null,
      deliveredAt: status === "delivered" ? later(2) : null,
      cancelledAt: null,
      refundedAt: status === "refunded" ? later(1) : null,
      refundReason:
        status === "refunded" ? "The item stopped working before it was sent." : null,
      createdAt: placed,
      updatedAt: later(2),
      isSeed: true,
    })
    const date = placed.toISOString().slice(0, 10).replaceAll("-", "")
    payments.push({
      _id: new ObjectId(),
      orderId,
      buyerId: ids[buyer],
      sellerId: listing.sellerId,
      listingTitle: listing.title,
      transactionId: `TXN-${date}-SEED${String(n).padStart(2, "0")}`,
      stripeSessionId: `seed_${orderId.toHexString()}`,
      // Nothing was charged, so these can't be refunded from the dashboard.
      stripePaymentIntentId: null,
      amount: listing.price,
      currency: "bdt",
      method: "card",
      status: paymentStatus,
      gatewayResponse: null,
      paidAt: placed,
      createdAt: placed,
      updatedAt: placed,
      isSeed: true,
    })
    // One delivered order is left without a review, to try the form on.
    if (status === "delivered" && n !== 2) {
      reviews.push({
        _id: new ObjectId(),
        orderId,
        reviewerId: ids[buyer],
        sellerId: listing.sellerId,
        listingId: listing._id,
        ...REVIEWS[n % REVIEWS.length]!,
        createdAt: later(3),
        isSeed: true,
      })
    }
  }

  await db.collection("listings").insertMany(listings)
  await db.collection("orders").insertMany(orders)
  await db.collection("payments").insertMany(payments)
  await db.collection("reviews").insertMany(reviews)

  const application = (
    userId: ObjectId,
    days: number,
    details: Pick<SellerApplicationDoc, "businessName" | "businessDescription">,
    approved: boolean
  ) => ({
    _id: new ObjectId(),
    userId,
    ...details,
    phone: "01712345678",
    nidOrDocument: null,
    status: approved ? "approved" : "pending",
    reviewedBy: approved ? ids.admin : null,
    reviewedAt: approved ? daysAgo(days - 1) : null,
    rejectionReason: null,
    source: "registration",
    submittedAt: daysAgo(days),
    createdAt: daysAgo(days),
    updatedAt: daysAgo(days - 1),
    isSeed: true,
  })
  const applications = [
    application(ids.seller, 350, SHOP, true),
    application(ids.seller2, 200, SECOND_SHOP, true),
  ]
  // On a second run they may have applied for real already.
  const pendingUser = await (
    await collection("users")
  ).findOne({ _id: ids.pending })
  const applied = await (
    await collection("sellerApplications")
  ).findOne({ userId: ids.pending })
  if (pendingUser?.sellerStatus === "pending" && !applied) {
    applications.push(
      application(
        ids.pending,
        2,
        {
          businessName: "Imran's Gadget Corner",
          businessDescription:
            "Used cameras, consoles and accessories, all tested before they are sold.",
        },
        false
      )
    )
  }
  await db.collection("sellerApplications").insertMany(applications)

  console.log(
    `Done: ${listings.length} listings, ${orders.length} orders, ${reviews.length} reviews.\nDemo accounts (password: SEED_PASSWORD):`
  )
  for (const { email, role } of Object.values(PEOPLE)) {
    console.log(`  ${role.padEnd(6)} ${email}`)
  }
}

try {
  await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  await closeDb()
}
