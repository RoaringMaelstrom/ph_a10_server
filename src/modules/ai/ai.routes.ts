import { Router } from "express"

import { limitPerMinute } from "../../middlewares/rateLimit.js"
import { parseBody } from "../../middlewares/validate.js"
import { sendResponse } from "../../utils/sendResponse.js"
import { chat } from "./ai.service.js"
import { chatSchema } from "./ai.validation.js"

export const aiRoutes = Router()

aiRoutes.post(
  "/chat",
  limitPerMinute(
    10,
    "You’re sending messages too quickly. Wait a minute and try again."
  ),
  async (req, res) => {
    const { messages } = parseBody(chatSchema, req)
    sendResponse(res, { data: await chat(messages) })
  }
)
