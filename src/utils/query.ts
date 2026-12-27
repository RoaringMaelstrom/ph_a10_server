import { z } from "zod"

/** A free-text query param: trimmed, capped, and undefined when empty. */
export const textParam = z
  .string()
  .optional()
  .transform((value) => value?.trim().slice(0, 100) || undefined)

/** `?flag=true` */
export const flagParam = z
  .string()
  .optional()
  .transform((value) => value === "true" || value === "1")

/** `?status=a,b`: unknown values are a 400. Undefined when empty. */
export function listParam<const T extends readonly [string, ...string[]]>(
  values: T
) {
  return z
    .string()
    .optional()
    .transform((raw) =>
      raw
        ?.split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    )
    .pipe(z.array(z.enum(values)).optional())
    .transform((list) => (list?.length ? list : undefined))
}

/** Case-insensitive "contains", with the user's text taken literally. */
export function containsRegex(text: string): RegExp {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
}
