import { Router } from "express"
import { z } from "zod"

import { collection } from "../../config/collections.js"
import { authenticated } from "../../middlewares/access.js"
import { currentUser } from "../../middlewares/loadUser.js"
import { parseId, parseQuery } from "../../middlewares/validate.js"
import { ApiError } from "../../utils/ApiError.js"
import { pageMeta, pageParams, skipFor } from "../../utils/pagination.js"
import { flagParam } from "../../utils/query.js"
import { sendResponse } from "../../utils/sendResponse.js"

const listQuerySchema = z.object({ unread: flagParam, ...pageParams(20) })

/** Every query here is scoped to the caller. */
export const notificationsRoutes = Router()
notificationsRoutes.use(...authenticated)

notificationsRoutes.get("/", async (req, res) => {
  const { unread, ...page } = parseQuery(listQuerySchema, req)
  const notifications = await collection("notifications")
  const filter = {
    userId: currentUser(req)._id,
    ...(unread ? { isRead: false } : {}),
  }
  const [data, total] = await Promise.all([
    notifications
      .find(filter, { projection: { userId: 0 } })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(page))
      .limit(page.limit)
      .toArray(),
    notifications.countDocuments(filter),
  ])
  sendResponse(res, { data, meta: pageMeta(page, total) })
})

notificationsRoutes.get("/unread-count", async (req, res) => {
  const count = await (
    await collection("notifications")
  ).countDocuments({ userId: currentUser(req)._id, isRead: false })
  sendResponse(res, { data: { count } })
})

notificationsRoutes.patch("/read-all", async (req, res) => {
  const { modifiedCount } = await (
    await collection("notifications")
  ).updateMany(
    { userId: currentUser(req)._id, isRead: false },
    { $set: { isRead: true } }
  )
  sendResponse(res, { data: { updated: modifiedCount } })
})

notificationsRoutes.patch("/:id/read", async (req, res) => {
  const { matchedCount } = await (
    await collection("notifications")
  ).updateOne(
    { _id: parseId(req, "Notification"), userId: currentUser(req)._id },
    { $set: { isRead: true } }
  )
  if (!matchedCount) throw ApiError.notFound("Notification not found")
  sendResponse(res, { message: "Marked as read" })
})
