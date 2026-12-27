import type { RequestHandler } from "express"

import { collection } from "../../config/collections.js"
import { currentUser } from "../../middlewares/loadUser.js"
import { parseId, parseQuery } from "../../middlewares/validate.js"
import { ApiError } from "../../utils/ApiError.js"
import { sendResponse } from "../../utils/sendResponse.js"
import { listWishlist, wishlistQuerySchema } from "./wishlist.service.js"

const listingId = (req: Parameters<RequestHandler>[0]) =>
  parseId(req, "Listing", "listingId")

export const list: RequestHandler = async (req, res) => {
  const { rows, meta } = await listWishlist(
    currentUser(req),
    parseQuery(wishlistQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
}

export const status: RequestHandler = (req, res) => {
  const id = listingId(req).toHexString()
  const saved = currentUser(req).wishlist?.includes(id) ?? false
  sendResponse(res, { data: { saved } })
}

export const add: RequestHandler = async (req, res) => {
  const id = listingId(req)
  const exists = await (
    await collection("listings")
  ).findOne({ _id: id, isDeleted: false })
  if (!exists) throw ApiError.notFound("Listing not found")
  await (
    await collection("users")
  ).updateOne(
    { _id: currentUser(req)._id },
    { $addToSet: { wishlist: id.toHexString() } }
  )
  sendResponse(res, { message: "Saved to your wishlist", data: { saved: true } })
}

export const remove: RequestHandler = async (req, res) => {
  await (
    await collection("users")
  ).updateOne(
    { _id: currentUser(req)._id },
    { $pull: { wishlist: listingId(req).toHexString() } }
  )
  sendResponse(res, {
    message: "Removed from your wishlist",
    data: { saved: false },
  })
}
