import { Router } from "express"

import { pingDb } from "../../config/db.js"
import { sendResponse } from "../../utils/sendResponse.js"

const router = Router()

/** GET /api/v1/health: API status plus a database ping. */
router.get("/", async (_req, res) => {
  const dbUp = await pingDb()
  const data = {
    api: "up",
    database: dbUp ? "up" : "down",
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  }

  if (!dbUp) {
    res.status(503).json({
      success: false,
      message: "API is up but the database is unreachable",
      data,
    })
    return
  }

  sendResponse(res, { message: "API is healthy", data })
})

export const healthRoutes = router
