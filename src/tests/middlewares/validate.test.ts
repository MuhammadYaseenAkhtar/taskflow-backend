import { describe, it, expect, afterAll } from "vitest";
import supertest from "supertest";
import express, { type Request, type Response } from "express";
import z from "zod";
import { validate } from "../../middlewares/validate.js";
import globalErrorHandler from "../../middlewares/globalErrorHandler.js";
import { disconnectDB } from "../helpers/db.js";

// ---------------------------------------------------------------------------
// Test app factory
// ---------------------------------------------------------------------------

const testSchema = {
  body: z.object({
    name: z.string().min(1),
    age: z.number().int().positive(),
  }),
  params: z.object({
    id: z.string().uuid(),
  }),
  query: z.object({
    page: z.coerce.number().int().positive().optional(),
  }),
};

function buildApp() {
  const app = express();
  app.use(express.json());

  app.post(
    "/test/:id",
    validate({
      body: testSchema.body,
      params: testSchema.params,
      query: testSchema.query,
    }),
    (_req: Request, res: Response) => {
      res.status(200).json({ success: true });
    },
  );

  // Route without body schema — only params
  app.get(
    "/no-body/:id",
    validate({ params: testSchema.params }),
    (_req: Request, res: Response) => {
      res.status(200).json({ success: true });
    },
  );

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

describe("validate middleware", () => {
  const request = buildApp();

  // ─── Happy path ────────────────────────────────────────────────────────────

  it("should call next with no error when all inputs are valid", async () => {
    const res = await request
      .post("/test/550e8400-e29b-41d4-a716-446655440000")
      .send({ name: "Yaseen", age: 25 });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  // ─── Body validation ───────────────────────────────────────────────────────

  it("should return 422 with field errors when body is invalid", async () => {
    const res = await request
      .post("/test/550e8400-e29b-41d4-a716-446655440000")
      .send({ name: "", age: -1 });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeInstanceOf(Array);
    expect(res.body.errors.length).toBeGreaterThan(0);

    const sources = res.body.errors.map((e: { source: string }) => e.source);
    expect(sources.every((s: string) => s === "body")).toBe(true);
  });

  // ─── Missing body (line 40 — the uncovered branch) ─────────────────────────
  // When Content-Type is not set and no body is sent, req.body is undefined.
  // The validate middleware has a specific check for this case.

  it("should return 422 when body schema is defined but body is absent", async () => {
    const res = await request
      .post("/test/550e8400-e29b-41d4-a716-446655440000")
      // Deliberately send no body and no Content-Type
      .set("Content-Type", "text/plain")
      .send("");

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);

    const bodyError = res.body.errors.find(
      (e: { source: string }) => e.source === "body",
    );
    expect(bodyError).toBeDefined();
  });

  // ─── Params validation ─────────────────────────────────────────────────────

  it("should return 422 when params are invalid", async () => {
    const res = await request
      .post("/test/not-a-uuid")
      .send({ name: "Yaseen", age: 25 });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);

    const paramError = res.body.errors.find(
      (e: { source: string }) => e.source === "params",
    );
    expect(paramError).toBeDefined();
  });

  // ─── Multiple sources fail simultaneously ──────────────────────────────────
  // Client gets ALL errors at once — not one at a time.

  it("should return all errors across body and params in one response", async () => {
    const res = await request
      .post("/test/not-a-uuid")
      .send({ name: "", age: -1 });

    expect(res.status).toBe(422);

    const sources = res.body.errors.map((e: { source: string }) => e.source);
    expect(sources).toContain("body");
    expect(sources).toContain("params");
  });

  // ─── No body schema — body absence should not error ────────────────────────

  it("should pass when no body schema is defined and no body is sent", async () => {
    const res = await request.get(
      "/no-body/550e8400-e29b-41d4-a716-446655440000",
    );

    expect(res.status).toBe(200);
  });
});
