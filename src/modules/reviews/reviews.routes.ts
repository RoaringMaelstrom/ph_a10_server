import { Router } from "express"

import { adminOnly, authenticated } from "../../middlewares/access.js"
import { currentUser } from "../../middlewares/loadUser.js"
import { parseBody, parseId, parseQuery } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import * as reviews from "./reviews.service.js"

export const reviewsRoutes = Router()

reviewsRoutes.get("/testimonials", async (req, res) => {
  const { limit } = parseQuery(reviews.testimonialsQuerySchema, req)
  sendResponse(res, { data: await reviews.testimonials(limit) })
})

reviewsRoutes.get("/seller/:sellerId", async (req, res) => {
  const { data, meta } = await reviews.listForSeller(
    parseId(req, "Seller", "sellerId"),
    parseQuery(reviews.reviewsQuerySchema, req)
  )
  sendResponse(res, { data, meta })
})

reviewsRoutes.get("/mine", ...authenticated, async (req, res) => {
  const { rows, meta } = await reviews.listMine(
    currentUser(req),
    parseQuery(reviews.reviewsQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
})

reviewsRoutes.post("/", ...authenticated, async (req, res) => {
  const data = await reviews.create(
    currentUser(req),
    parseBody(reviews.createReviewSchema, req)
  )
  sendResponse(res, { statusCode: 201, message: "Review posted", data })
})

/** Mounted at /admin/reviews. */
export const adminReviewsRoutes = Router()
adminReviewsRoutes.use(...adminOnly)

adminReviewsRoutes.get("/", async (req, res) => {
  const { rows, meta } = await reviews.listForAdmin(
    parseQuery(reviews.reviewsQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
})

adminReviewsRoutes.delete("/:id", async (req, res) => {
  await reviews.remove(parseId(req, "Review"))
  sendResponse(res, { message: "Review removed" })
})
