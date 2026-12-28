import { GoogleGenAI, type Content } from "@google/genai"
import { z } from "zod"

import { env } from "../../config/env.js"
import type { Turn } from "./ai.validation.js"

const client = env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: env.GEMINI_API_KEY,
      // Gemini is briefly overloaded now and then (503): try once more. The
      // caller's abort signal still limits the total time.
      httpOptions: { retryOptions: { attempts: 2 } },
    })
  : null

export const assistantEnabled = client !== null

/** Gemini conversations start with a user turn. */
function toContents(turns: Turn[]): Content[] {
  const start = turns.findIndex((turn) => turn.role === "user")
  return turns.slice(start).map((turn) => ({
    role: turn.role === "user" ? "user" : "model",
    parts: [{ text: turn.content }],
  }))
}

/** One Gemini call that answers with JSON matching `schema`. */
export async function generateJson<T extends z.ZodType>(
  schema: T,
  {
    system,
    turns,
    temperature,
    signal,
  }: {
    system: string
    turns: Turn[]
    temperature: number
    signal: AbortSignal
  }
): Promise<z.output<T>> {
  if (!client) throw new Error("GEMINI_API_KEY is not set")
  const response = await client.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: toContents(turns),
    config: {
      systemInstruction: system,
      temperature,
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(schema, { io: "input" }),
      abortSignal: signal,
    },
  })
  return schema.parse(JSON.parse(response.text ?? ""))
}
