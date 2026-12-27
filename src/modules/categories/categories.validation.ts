import { z } from "zod"

import { cloudinaryUrl } from "../../utils/cloudinaryUrl.js"
import { emptyToNull } from "../../utils/fields.js"

/** `Home & Kitchen` → `home-and-kitchen`. The client previews the same rule. */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .transform((value) => value.replace(/\s+/g, " "))
    .pipe(
      z
        .string()
        .min(2, "Give the category a name")
        .max(40, "Keep the name under 40 characters")
        .refine((name) => slugify(name) !== "", "Use at least one letter or number")
    ),
  description: z.preprocess(
    emptyToNull,
    z.string().trim().max(200, "Keep it under 200 characters").nullable()
  ),
  image: z.preprocess(emptyToNull, cloudinaryUrl("categories").nullable()),
  isActive: z.boolean().default(true),
})

// Not `.partial()`: the preprocess/default fields would fill in missing keys
// and wipe values the request never mentioned.
export const updateCategorySchema = z.object({
  name: createCategorySchema.shape.name.optional(),
  description: z.string().trim().max(200, "Keep it under 200 characters").nullable().optional(),
  image: cloudinaryUrl("categories").nullable().optional(),
  isActive: z.boolean().optional(),
})
