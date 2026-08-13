/* eslint-disable no-console */
import z from "zod";

/**
 * Step 1: Define schema
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),

  NODE_ENV: z
    .enum(["development", "production", "test", "staging"])
    .default("development"),

  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  CORS_ORIGIN: z.string().default("http://localhost:5173"),

  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .regex(/^postgresql:\/\/.+$/, "Invalid PostgreSQL connection string"),

  // Neon: set this to the pooled (-pooler) connection string so the runtime
  // keeps the compute suspendable (scale to zero). DATABASE_URL stays direct
  // for migrations. Falls back to DATABASE_URL when unset (local dev).
  POOLED_DATABASE_URL: z
    .string()
    .regex(/^postgresql:\/\/.+$/, "Invalid pooled PostgreSQL connection string")
    .optional(),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),

  JWT_EXPIRY: z
    .string()
    .regex(/^\d+(ms|s|m|h|d)$/, "Invalid JWT_EXPIRY format (e.g. 15m, 1h, 7d)")
    .default("15m"),

  REFRESH_TOKEN_EXPIRY_DAYS: z.coerce.number().int().positive().default(7),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),

  RATE_LIMIT_MAX: z.coerce.number().int().positive().max(10_000).default(200),

  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().max(500).default(50),

  RESEND_API_KEY: z.string().default(""),

  INVITE_BASE_URL: z
    .url("INVITE_BASE_URL must be a valid URL")
    .default("http://localhost:5173/invites/accept"),

  EMAIL_FROM: z
    .string()
    .regex(/^.+<.+@.+\..+>$/, 'EMAIL_FROM must be in format "Name <email>"')
    .default("TaskFlow <noreply@taskflow.app>"),
});

/**
 * Step 2: Validate at startup
 */
const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables");
  console.error(parsed.error.issues);
  process.exit(1);
}

/**
 * Step 3: Export typed env
 */
export const env = parsed.data;
