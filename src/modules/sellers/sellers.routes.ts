import { Router } from "express"

import { adminOnly } from "../../middlewares/access.js"
import { parseBody, parseId, parseQuery } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import {
  list,
  sellersQuerySchema,
  setSuspended,
  suspendSchema,
} from "./sellers.service.js"

/** Mounted at /admin/sellers. */
export const adminSellersRoutes = Router()
adminSellersRoutes.use(...adminOnly)

adminSellersRoutes.get("/", async (req, res) => {
  const { rows, meta } = await list(parseQuery(sellersQuerySchema, req))
  sendResponse(res, { data: rows, meta })
})

adminSellersRoutes.patch("/:id/suspend", async (req, res) => {
  const data = await setSuspended(
    parseId(req, "Seller"),
    parseBody(suspendSchema, req)
  )
  sendResponse(res, { data })
})
