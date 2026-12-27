import type { RequestHandler } from "express"

import { currentUser } from "../../middlewares/loadUser.js"
import { parseBody, parseId, parseQuery } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import { searchListings, searchQuerySchema } from "./listings.search.js"
import * as listings from "./listings.service.js"
import {
  adminListQuerySchema,
  featuredQuerySchema,
  featureSchema,
  listingSchema,
  mineQuerySchema,
  removeSchema,
  reviewListingSchema,
} from "./listings.validation.js"

export const search: RequestHandler = async (req, res) => {
  const { sort, page, limit, ...filters } = parseQuery(searchQuerySchema, req)
  const { rows, meta } = await searchListings(filters, sort, { page, limit })
  sendResponse(res, { data: rows, meta })
}

export const featured: RequestHandler = async (req, res) => {
  const { limit } = parseQuery(featuredQuerySchema, req)
  sendResponse(res, { data: await listings.featured(limit) })
}

export const getOne: RequestHandler = async (req, res) => {
  sendResponse(res, { data: await listings.getDetails(parseId(req, "Listing")) })
}

export const listMine: RequestHandler = async (req, res) => {
  const { rows, meta } = await listings.listMine(
    currentUser(req),
    parseQuery(mineQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
}

export const getMine: RequestHandler = async (req, res) => {
  const data = await listings.getMine(currentUser(req), parseId(req, "Listing"))
  sendResponse(res, { data })
}

export const create: RequestHandler = async (req, res) => {
  const data = await listings.create(
    currentUser(req),
    parseBody(listingSchema, req)
  )
  sendResponse(res, { statusCode: 201, message: "Listing sent for review", data })
}

export const update: RequestHandler = async (req, res) => {
  const data = await listings.update(
    currentUser(req),
    parseId(req, "Listing"),
    parseBody(listingSchema, req)
  )
  sendResponse(res, { message: "Listing sent for review", data })
}

export const removeMine: RequestHandler = async (req, res) => {
  await listings.removeMine(currentUser(req), parseId(req, "Listing"))
  sendResponse(res, { message: "Listing deleted" })
}

export const listForAdmin: RequestHandler = async (req, res) => {
  const { rows, meta } = await listings.listForAdmin(
    parseQuery(adminListQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
}

export const review: RequestHandler = async (req, res) => {
  const data = await listings.review(
    parseId(req, "Listing"),
    parseBody(reviewListingSchema, req)
  )
  sendResponse(res, { message: "Listing reviewed", data })
}

export const setFeatured: RequestHandler = async (req, res) => {
  const { featured: isFeatured } = parseBody(featureSchema, req)
  const data = await listings.setFeatured(parseId(req, "Listing"), isFeatured)
  sendResponse(res, { data })
}

export const removeAsAdmin: RequestHandler = async (req, res) => {
  const { reason } = parseBody(removeSchema, req)
  await listings.removeAsAdmin(parseId(req, "Listing"), reason)
  sendResponse(res, { message: "Listing removed" })
}
