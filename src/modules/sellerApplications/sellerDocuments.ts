import type { ObjectId } from "mongodb"

import { cloudinary } from "../../config/cloudinary.js"
import { cloudinaryFolder } from "../../utils/cloudinaryUrl.js"

/**
 * ID documents are stored in Cloudinary as `authenticated` images: neither
 * the original nor any resized version opens without a signature. The
 * database keeps a reference ("<public id>.<format>"), never a link.
 */
export const DOCUMENT_DELIVERY = "authenticated"

/** How long a link to a document works. */
const LINK_SECONDS = 5 * 60

/** Each user uploads into their own folder; the upload signature fixes it. */
export function sellerDocumentFolder(userId: ObjectId): string {
  return `${cloudinaryFolder("seller-documents")}/${userId.toHexString()}`
}

/** A reference to a document this user uploaded, so nobody can claim another's. */
export function isOwnDocument(reference: string, userId: ObjectId): boolean {
  const folder = `${sellerDocumentFolder(userId)}/`
  return (
    reference.startsWith(folder) &&
    /^[\w-]+\.(jpg|png|webp)$/.test(reference.slice(folder.length))
  )
}

/** A link to the document that expires after a few minutes. */
export function documentLink(reference: string): string {
  // Applications from before documents were private hold a full URL.
  if (reference.startsWith("https://")) return reference

  const dot = reference.lastIndexOf(".")
  return cloudinary.utils.private_download_url(
    reference.slice(0, dot),
    reference.slice(dot + 1),
    {
      resource_type: "image",
      type: DOCUMENT_DELIVERY,
      expires_at: Math.floor(Date.now() / 1000) + LINK_SECONDS,
    }
  )
}
