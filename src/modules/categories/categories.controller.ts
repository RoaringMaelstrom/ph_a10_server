import type { RequestHandler } from "express"

import { parseBody, parseId } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import * as categories from "./categories.service.js"
import {
  createCategorySchema,
  updateCategorySchema,
} from "./categories.validation.js"

export const list: RequestHandler = async (_req, res) => {
  sendResponse(res, { data: await categories.listPublic() })
}

export const getBySlug: RequestHandler = async (req, res) => {
  sendResponse(res, { data: await categories.getPublic(String(req.params.slug)) })
}

export const listForAdmin: RequestHandler = async (_req, res) => {
  sendResponse(res, { data: await categories.listAll() })
}

export const create: RequestHandler = async (req, res) => {
  const data = await categories.create(parseBody(createCategorySchema, req))
  sendResponse(res, { statusCode: 201, message: "Category created", data })
}

export const update: RequestHandler = async (req, res) => {
  const data = await categories.update(
    parseId(req, "Category"),
    parseBody(updateCategorySchema, req)
  )
  sendResponse(res, { message: "Category saved", data })
}

export const remove: RequestHandler = async (req, res) => {
  await categories.remove(parseId(req, "Category"))
  sendResponse(res, { message: "Category deleted" })
}
