import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import { pinoHttp } from "pino-http";
import cookieParser from "cookie-parser";

import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import globalErrorHandler from "./middlewares/globalErrorHandler.js";
import { ApiError } from "./utils/ApiError.js";
import { randomUUID } from "node:crypto";
import { prisma } from "./config/db.js";

import authRouter from "./features/auth/auth.routes.js";
import userRouter from "./features/users/users.routes.js";
import workspaceRouter from "./features/workspaces/workspace.routes.js";
import { invitePublicRouter } from "./features/invites/invites.routes.js";
import { generalLimiter } from "./middlewares/rateLimiter.js";
import swaggerUi from "swagger-ui-express";
import { generateOpenApiSpec } from "./config/openapi.js";

const app = express();

// ===== OpenAPI / Swagger Docs =====
const openApiSpec = generateOpenApiSpec();
app.use("/api/v1/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
app.get("/api/v1/docs.json", (_req, res) => res.json(openApiSpec));

// Trust proxy only in production (behind Nginx, ALB, etc.)
if (env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// ===== Core =====
app.use(
  pinoHttp({
    logger,

    genReqId: (req, res) => {
      const existing = req.headers["x-request-id"];
      if (existing) return existing;

      const id = randomUUID();
      res.setHeader("x-request-id", id);
      return id;
    },

    customLogLevel: (_req, res, err) => {
      if (res.statusCode >= 500 || err) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    autoLogging: {
      ignore: (req) => req.url === "/health" || req.url === "/health/live",
    },
  }),
);

// ===== Security =====
app.use(helmet());

const allowedOrigins = env.CORS_ORIGIN.split(",").map((o) => o.trim());
app.use(
  cors({
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
  }),
);

// ===== Compression =====
app.use(compression());

// ===== Parsers =====
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));
app.use(cookieParser()); // cookies parser

// ===== Static files =====
app.use(express.static("public"));

// ===== Rate Limiting =====
// General rate limiter applied to all API routes
app.use("/api/v1", generalLimiter);

// ===== Routes =====
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/users", userRouter);
app.use("/api/v1/workspaces", workspaceRouter);
app.use("/api/v1/invites", invitePublicRouter);

// ===== Health Checks =====

// Liveness — the process is up and serving. Has no external dependencies, so
// keep-alive cron pings can hit this every 10 minutes without waking Neon.
app.get("/health/live", (_req, res) => {
  res.status(200).json({
    status: "ok",
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

// Readiness — server AND database are reachable. Use manually for
// diagnostics; NOT for automated pings (each call wakes the database).
app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      status: "ok",
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  } catch {
    res.status(503).json({
      status: "unavailable",
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  }
});

// ===== 404 =====
app.use((req, _res, next) => {
  next(new ApiError(404, `Cannot ${req.method} ${req.originalUrl}`));
});

// ===== Error Handler =====
app.use(globalErrorHandler);

export default app;
