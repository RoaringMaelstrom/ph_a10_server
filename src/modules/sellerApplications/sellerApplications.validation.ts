import { z } from "zod"

import { cloudinaryUrl } from "../../utils/cloudinaryUrl.js"
import {
  bdMobile,
  businessDescription,
  businessName,
  moderationReason,
} from "../../utils/fields.js"

export const applicationSchema = z.object({
  businessName,
  businessDescription,
  phone: bdMobile("Enter a mobile number we can reach you on"),
  nidOrDocument: cloudinaryUrl("seller-documents"),
})
export type ApplicationInput = z.output<typeof applicationSchema>

export const reviewApplicationSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({
    status: z.literal("rejected"),
    rejectionReason: moderationReason,
  }),
])
export type ApplicationReview = z.output<typeof reviewApplicationSchema>
