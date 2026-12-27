import { z } from "zod"

const turnSchema = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("user"),
    content: z
      .string()
      .trim()
      .min(1, "Write a message")
      .max(500, "Keep your message under 500 characters"),
  }),
  z.object({
    role: z.literal("assistant"),
    content: z.string().max(2000),
    /** The cards shown with this reply, for follow-up questions. */
    listingIds: z
      .array(z.string().regex(/^[a-f\d]{24}$/i))
      .max(6)
      .optional(),
  }),
])
export type Turn = z.output<typeof turnSchema>

export const chatSchema = z.object({
  messages: z
    .array(turnSchema)
    .min(1)
    .max(12)
    .refine((turns) => turns.at(-1)?.role === "user", "Write a message"),
})
