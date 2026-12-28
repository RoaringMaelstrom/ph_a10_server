import "dotenv/config"
import { z } from "zod"

/** `KEY=` in an env file means "not set". */
const optionalKey = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined)

/**
 * Environment variables, validated once at startup.
 * New variables are added here as each phase needs them, so a missing
 * key fails fast with a clear message instead of breaking at request time.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z
    .string()
    .min(1, "MONGODB_URI is required")
    .refine(
      (v) => v.startsWith("mongodb://") || v.startsWith("mongodb+srv://"),
      "MONGODB_URI must start with mongodb:// or mongodb+srv://"
    ),
  DB_NAME: z.string().min(1).default("bechedaw"),
  CLIENT_URL: z
    .string()
    .min(1, "CLIENT_URL is required")
    .transform((v) =>
      v
        .split(",")
        .map((origin) => origin.trim().replace(/\/$/, ""))
        .filter(Boolean)
    )
    .pipe(z.array(z.url()).min(1)),
  // The Next.js app that hosts BetterAuth: JWT issuer, audience and JWKS host.
  BETTER_AUTH_URL: z
    .url("BETTER_AUTH_URL must be the client's URL")
    .transform((v) => v.replace(/\/+$/, "")),
  CLOUDINARY_CLOUD_NAME: z.string().trim().min(1),
  CLOUDINARY_API_KEY: z.string().trim().min(1),
  CLOUDINARY_API_SECRET: z.string().trim().min(1),
  STRIPE_SECRET_KEY: z.string().trim().min(1),
  // Only exists once the webhook endpoint does, which needs a deployed
  // server. Without it the webhook answers 503 and /payments/verify fulfils.
  STRIPE_WEBHOOK_SECRET: optionalKey,
  // Without a key the assistant answers 503; everything else works.
  GEMINI_API_KEY: optionalKey,
  GEMINI_MODEL: optionalKey.transform((v) => v ?? "gemini-3.5-flash-lite"),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n")
  console.error(`Invalid environment variables:\n${issues}`)
  throw new Error("Invalid environment variables")
}

export const env = {
  ...parsed.data,
  // VERCEL is set on every deployment, even if NODE_ENV was copied from a
  // local .env: error responses there must never include stack traces.
  isProduction:
    parsed.data.NODE_ENV === "production" || Boolean(process.env.VERCEL),
  /** Allowed CORS origins (first entry is the primary client URL). */
  clientOrigins: parsed.data.CLIENT_URL,
  /** The client's main URL, for links and redirects. */
  clientUrl: parsed.data.CLIENT_URL[0]!,
}
