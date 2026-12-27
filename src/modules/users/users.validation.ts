import { z } from "zod"

import { cloudinaryUrl } from "../../utils/cloudinaryUrl.js"
import {
  bdMobile,
  businessDescription,
  businessName,
  emptyToNull,
} from "../../utils/fields.js"

const PHONE_REQUIRED = "Sellers need a mobile number our team can reach"

const personal = {
  name: z
    .string()
    .trim()
    .min(2, "Enter your name")
    .max(60, "Keep it under 60 characters"),
  address: z.preprocess(
    emptyToNull,
    z.string().trim().max(160, "Keep it under 160 characters").nullable()
  ),
  image: cloudinaryUrl("avatars").nullable().optional(),
}

/** PATCH /users/me. Unknown keys (role, email, …) are stripped by zod. */
export const updateProfileSchema = z.object({
  ...personal,
  phone: z.preprocess(emptyToNull, bdMobile("").nullable()),
})

export const updateSellerProfileSchema = z.object({
  ...personal,
  phone: bdMobile(PHONE_REQUIRED),
  businessName: businessName.optional(),
  businessDescription: businessDescription.optional(),
})
