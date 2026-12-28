import type { RequestHandler } from "express"
import { z } from "zod"

import { cloudinary } from "../../config/cloudinary.js"
import { env } from "../../config/env.js"
import { currentUser } from "../../middlewares/loadUser.js"
import { parseBody } from "../../middlewares/validate.js"
import { ApiError } from "../../utils/ApiError.js"
import { cloudinaryFolder } from "../../utils/cloudinaryUrl.js"
import { sendResponse } from "../../utils/sendResponse.js"
import {
  DOCUMENT_DELIVERY,
  sellerDocumentFolder,
} from "../sellerApplications/sellerDocuments.js"

const signatureSchema = z.object({
  folder: z.enum(["avatars", "listings", "seller-documents", "categories"]),
})

/** Signs one direct browser → Cloudinary upload. The secret stays here. */
export const createSignature: RequestHandler = (req, res) => {
  const { folder: kind } = parseBody(signatureSchema, req)
  const user = currentUser(req)
  if (kind === "categories" && user.role !== "admin") {
    throw ApiError.forbidden()
  }

  const timestamp = Math.round(Date.now() / 1000)
  // Everything signed here has to be sent to Cloudinary unchanged, so the
  // browser can't turn a private document into a public image.
  const signed =
    kind === "seller-documents"
      ? { folder: sellerDocumentFolder(user._id), type: DOCUMENT_DELIVERY }
      : { folder: cloudinaryFolder(kind) }
  sendResponse(res, {
    data: {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      signature: cloudinary.utils.api_sign_request(
        { timestamp, ...signed },
        env.CLOUDINARY_API_SECRET
      ),
      ...signed,
    },
  })
}
