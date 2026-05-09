import { describe, it, expect, afterAll } from "vitest";
import supertest from "supertest";
import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import { ApiError } from "../../utils/ApiError.js";
import globalErrorHandler from "../../middlewares/globalErrorHandler.js";
import { disconnectDB } from "../helpers/db.js";

// ---------------------------------------------------------------------------
// Test app factory
// ---------------------------------------------------------------------------
// We build a minimal Express app per scenario rather than using the real app.
// Reason: we need full control over what error gets thrown. Wiring into the
// real app would require hitting real routes and hoping they throw the right
// error type — fragile and indirect.
// ---------------------------------------------------------------------------

function buildApp(
  handler: (req: Request, res: Response, next: NextFunction) => void,
) {
  const app = express();
  app.get("/test", handler);
  app.use(globalErrorHandler);
  return supertest(app);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

afterAll(async () => {
  await disconnectDB();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("globalErrorHandler", () => {
  // ─── Operational ApiError ──────────────────────────────────────────────────
  // Already covered indirectly by register tests (422, 409).
  // One explicit case here for completeness and clarity.

  it("should return correct status and body for an operational ApiError", async () => {
    const request = buildApp((_req, _res, next) => {
      next(ApiError.notFound("Resource not found"));
    });

    const res = await request.get("/test");

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe("Resource not found");
    expect(res.body.errors).toBeInstanceOf(Array);
    expect(res.body.data).toBeNull();
  });

  // ─── Non-operational ApiError ──────────────────────────────────────────────
  // isOperational = false means known but critical — treated as 500.

  it("should return 500 for a non-operational ApiError", async () => {
    const request = buildApp((_req, _res, next) => {
      next(ApiError.internal("Database connection lost"));
    });

    const res = await request.get("/test");

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeInstanceOf(Array);
    expect(res.body.data).toBeNull();
  });

  // ─── Unknown error (plain Error) ───────────────────────────────────────────
  // Anything that isn't an ApiError — unexpected throw, third-party library
  // error, etc. Must return 500 without leaking internals.

  it("should return 500 for an unknown Error instance", async () => {
    const request = buildApp((_req, _res, next) => {
      next(new Error("Something totally unexpected"));
    });

    const res = await request.get("/test");

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.data).toBeNull();
  });

  // ─── Unknown non-Error throw ───────────────────────────────────────────────
  // Someone threw a string, number, or plain object — not an Error instance.

  it("should return 500 when a non-Error value is thrown", async () => {
    const request = buildApp((_req, _res, next) => {
      next("something went very wrong");
    });

    const res = await request.get("/test");

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.data).toBeNull();
  });
});
