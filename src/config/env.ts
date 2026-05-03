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

  CORS_ORIGIN: z.string().default("*"),

  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .regex(/^postgresql:\/\/.+$/, "Invalid PostgreSQL connection string"),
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
