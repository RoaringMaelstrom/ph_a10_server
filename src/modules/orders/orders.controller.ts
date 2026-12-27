import type { RequestHandler } from "express"

import { currentUser } from "../../middlewares/loadUser.js"
import { parseBody, parseId, parseQuery } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import * as orders from "./orders.service.js"
import {
  adminOrdersQuerySchema,
  createOrderSchema,
  ordersQuerySchema,
} from "./orders.validation.js"

export const create: RequestHandler = async (req, res) => {
  const { created, order } = await orders.create(
    currentUser(req),
    parseBody(createOrderSchema, req)
  )
  sendResponse(res, { statusCode: created ? 201 : 200, data: order })
}

export const listPurchases: RequestHandler = async (req, res) => {
  const { rows, meta } = await orders.listPurchases(
    currentUser(req),
    parseQuery(ordersQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
}

export const listSales: RequestHandler = async (req, res) => {
  const { rows, meta } = await orders.listSales(
    currentUser(req),
    parseQuery(ordersQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
}

/** Also serves GET /admin/orders/:id, behind the admin check. */
export const getOne: RequestHandler = async (req, res) => {
  const data = await orders.getOne(currentUser(req), parseId(req, "Order"))
  sendResponse(res, { data })
}

export const ship: RequestHandler = async (req, res) => {
  const data = await orders.ship(currentUser(req), parseId(req, "Order"))
  sendResponse(res, { message: "Order marked as shipped", data })
}

export const deliver: RequestHandler = async (req, res) => {
  const data = await orders.deliver(currentUser(req), parseId(req, "Order"))
  sendResponse(res, { message: "Order marked as delivered", data })
}

export const cancel: RequestHandler = async (req, res) => {
  const data = await orders.cancel(currentUser(req), parseId(req, "Order"))
  sendResponse(res, { message: "Order cancelled", data })
}

export const listForAdmin: RequestHandler = async (req, res) => {
  const { rows, meta } = await orders.listForAdmin(
    parseQuery(adminOrdersQuerySchema, req)
  )
  sendResponse(res, { data: rows, meta })
}
