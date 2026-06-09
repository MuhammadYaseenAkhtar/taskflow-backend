import { rateLimit, type RateLimitRequestHandler } from "express-rate-limit";
import { env } from "../config/env.js";

/**
 * Create a rate limiter middleware with the given options.
 *
 * In test mode, rate limiting is skipped entirely so that test suites
 * don't hit artificial caps.
 *
 * NOTE: We omit the `keyGenerator` option so that express-rate-limit v8
 * uses its built-in default which properly handles both IPv4 and IPv6
 * via its internal `defaultKeyGenerator`. A custom keyGenerator would
 * need the `ipKeyGenerator` wrapper from the library.
 */
function createLimiter(
  windowMs: number,
  max: number,
  message = "Too many requests, please try again later.",
): RateLimitRequestHandler {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: "draft-7",
    legacyHeaders: false,

    // Skip rate limiting in test mode
    skip: () => env.NODE_ENV === "test",

    handler: (_req, res, _next, options) => {
      res.status(options.statusCode).json({
        success: false,
        message,
        errors: [],
        data: null,
      });
    },
  });
}

/**
 * General API rate limiter — applied globally to all /api/v1/* routes.
 */
export const generalLimiter = createLimiter(
  env.RATE_LIMIT_WINDOW_MS,
  env.RATE_LIMIT_MAX,
  "Too many requests. Please slow down.",
);

/**
 * Strict rate limiter — applied to auth endpoints that are prone to
 * brute-force attacks (login, register).
 */
export const strictLimiter = createLimiter(
  env.RATE_LIMIT_WINDOW_MS,
  env.AUTH_RATE_LIMIT_MAX,
  "Too many authentication attempts. Please try again later.",
);
