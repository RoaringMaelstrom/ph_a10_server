import cors from "cors"
import express from "express"
import helmet from "helmet"

import { env } from "./config/env.js"
import { errorHandler } from "./middlewares/errorHandler.js"
import { notFound } from "./middlewares/notFound.js"
import { stripeWebhook } from "./modules/payments/payments.webhook.js"
import { apiRoutes } from "./routes/index.js"
import { sendResponse } from "./utils/sendResponse.js"

const app = express()

app.disable("x-powered-by")
app.set("trust proxy", 1) // behind Vercel's proxy: real client IP for rate limiting later

// CORS goes first so error responses also carry CORS headers.
// Auth uses a Bearer token, not cookies, so credentials are not needed.
app.use(
  cors({
    origin: env.clientOrigins,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  })
)
app.use(helmet())

// Stripe signs the exact bytes it sent, so the webhook needs the raw body
// and has to be mounted before the JSON parser.
app.post(
  "/api/v1/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  stripeWebhook
)

app.use(express.json({ limit: "1mb" }))
app.use(express.urlencoded({ extended: true, limit: "1mb" }))

// Root route: confirms the deployment is alive (no 404 on the bare URL).
app.get("/", (_req, res) => {
  sendResponse(res, {
    message: "Bechedaw.com API is running",
    data: { name: "bechedaw-server", version: "v1", docs: "/api/v1/health" },
  })
})

app.use("/api/v1", apiRoutes)

app.use(notFound)
app.use(errorHandler)

export default app
