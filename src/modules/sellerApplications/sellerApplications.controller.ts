import type { RequestHandler } from "express"

import { currentUser } from "../../middlewares/loadUser.js"
import { parseBody, parseId } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import * as applications from "./sellerApplications.service.js"
import {
  applicationSchema,
  reviewApplicationSchema,
} from "./sellerApplications.validation.js"

export const getMine: RequestHandler = async (req, res) => {
  sendResponse(res, { data: await applications.getMine(currentUser(req)) })
}

export const getDocument: RequestHandler = async (req, res) => {
  const data = await applications.getDocumentLink(
    currentUser(req),
    parseId(req, "Document")
  )
  res.set("Cache-Control", "no-store")
  sendResponse(res, { data })
}

export const submit: RequestHandler = async (req, res) => {
  const data = await applications.submit(
    currentUser(req),
    parseBody(applicationSchema, req)
  )
  sendResponse(res, { statusCode: 201, message: "Application sent", data })
}

export const review: RequestHandler = async (req, res) => {
  const data = await applications.review(
    currentUser(req),
    parseId(req, "Application"),
    parseBody(reviewApplicationSchema, req)
  )
  sendResponse(res, { message: "Application reviewed", data })
}
