import { z } from "zod"

export type UploadFolder =
  | "avatars"
  | "listings"
  | "seller-documents"
  | "categories"

/** Where each kind of upload lives in our Cloudinary account. */
export function cloudinaryFolder(folder: UploadFolder): string {
  return `bechedaw/${folder}`
}

/** An https Cloudinary image URL, optionally from one of our folders. */
export function cloudinaryUrl(folder?: UploadFolder) {
  return z.string().refine((value) => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return (
      url.protocol === "https:" &&
      url.host === "res.cloudinary.com" &&
      (!folder || url.pathname.includes(`/${cloudinaryFolder(folder)}/`))
    )
  }, "Upload the image again")
}
