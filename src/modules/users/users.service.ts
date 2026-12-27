import { collection, type UserDoc } from "../../config/collections.js"
import { ApiError } from "../../utils/ApiError.js"
import {
  updateProfileSchema,
  updateSellerProfileSchema,
} from "./users.validation.js"

export function toProfile(user: UserDoc) {
  return {
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    phone: user.phone ?? null,
    address: user.address ?? null,
    businessName: user.businessName ?? null,
    businessDescription: user.businessDescription ?? null,
  }
}

export function toMe(user: UserDoc) {
  return {
    _id: user._id,
    ...toProfile(user),
    role: user.role,
    sellerStatus: user.sellerStatus ?? null,
    isSuspended: user.isSuspended ?? false,
    createdAt: user.createdAt,
  }
}

export async function updateProfile(user: UserDoc, body: unknown) {
  const isSeller = user.role === "seller" && user.sellerStatus === "approved"
  const input = (body ?? {}) as Record<string, unknown>
  if (!isSeller && ("businessName" in input || "businessDescription" in input)) {
    throw ApiError.forbidden("Only approved sellers can edit shop details")
  }

  const values = (
    isSeller ? updateSellerProfileSchema : updateProfileSchema
  ).parse(input)
  // An omitted optional field keeps its current value.
  const changes = Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined)
  )

  const saved = await (
    await collection("users")
  ).findOneAndUpdate(
    { _id: user._id },
    { $set: { ...changes, updatedAt: new Date() } },
    { returnDocument: "after" }
  )
  if (!saved) throw ApiError.notFound("Account not found")
  return toProfile(saved)
}
