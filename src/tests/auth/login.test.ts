/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";
import { hashPassword } from "../../utils/password.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LOGIN_URL = "/api/v1/auth/login";
const REGISTER_URL = "/api/v1/auth/register";

const VALID_USER = {
  name: "Login User",
  email: "login@example.com",
  password: "securepassword123",
};

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await disconnectDB();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/v1/auth/login", () => {
  // ─── Happy path ────────────────────────────────────────────────────────────

  it("should login successfully with valid credentials and return tokens in cookies", async () => {
    // First, register a user
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);

    const res = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toMatch(/successful/i);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.email).toBe(VALID_USER.email);

    // Verify cookies
    const cookies = res.get("Set-Cookie") as string[];
    expect(cookies).toBeDefined();
    expect(cookies.some((c) => c.startsWith("accessToken="))).toBe(true);
    expect(cookies.some((c) => c.startsWith("refreshToken="))).toBe(true);
    expect(cookies.some((c) => c.includes("HttpOnly"))).toBe(true);
  });

  // ─── Validation errors ──────────────────────────────────────────────────────

  it("should return 422 when email is missing", async () => {
    const res = await request.post(LOGIN_URL).send({
      password: VALID_USER.password,
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.some((e: any) => e.path === "email")).toBe(true);
  });

  it("should return 422 when password is missing", async () => {
    const res = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.some((e: any) => e.path === "password")).toBe(true);
  });

  it("should return 422 when email format is invalid", async () => {
    const res = await request.post(LOGIN_URL).send({
      email: "invalid-email",
      password: VALID_USER.password,
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
  });

  // ─── Authentication errors ──────────────────────────────────────────────────

  it("should return 401 for non-existent user", async () => {
    const res = await request.post(LOGIN_URL).send({
      email: "nonexistent@example.com",
      password: "somepassword",
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid credentials/i);
  });

  it("should return 401 for incorrect password", async () => {
    // Register a user
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);

    const res = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: "wrongpassword",
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid credentials/i);
  });

  it("should return 401 for a suspended account (isActive: false)", async () => {
    // Manually create a suspended user
    const hashedPassword = await hashPassword(VALID_USER.password);
    await prisma.user.create({
      data: {
        name: VALID_USER.name,
        email: "suspended@example.com",
        passwordHash: hashedPassword,
        isActive: false,
      },
    });

    const res = await request.post(LOGIN_URL).send({
      email: "suspended@example.com",
      password: VALID_USER.password,
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/suspended/i);
  });

  it("should return 401 for a deleted account (deletedAt is set)", async () => {
    // Manually create a deleted user
    const hashedPassword = await hashPassword(VALID_USER.password);
    await prisma.user.create({
      data: {
        name: VALID_USER.name,
        email: "deleted@example.com",
        passwordHash: hashedPassword,
        deletedAt: new Date(),
      },
    });

    const res = await request.post(LOGIN_URL).send({
      email: "deleted@example.com",
      password: VALID_USER.password,
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid credentials/i);
  });

  // ─── Normalization & Edge Cases ─────────────────────────────────────────────

  it("should login successfully even if email is provided in different case", async () => {
    // Register with lowercase
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);

    // Login with UPPERCASE email
    const res = await request.post(LOGIN_URL).send({
      email: VALID_USER.email.toUpperCase(),
      password: VALID_USER.password,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(VALID_USER.email);
  });

  it("should handle trimming of email", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);

    const res = await request.post(LOGIN_URL).send({
      email: `  ${VALID_USER.email}  `,
      password: VALID_USER.password,
    });

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(VALID_USER.email);
  });

  it("should persist the refresh token in the database upon successful login", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);

    await request
      .post(LOGIN_URL)
      .send({
        email: VALID_USER.email,
        password: VALID_USER.password,
      })
      .expect(200);

    const user = await prisma.user.findUnique({
      where: { email: VALID_USER.email },
      include: { refreshTokens: true },
    });

    expect(user?.refreshTokens.length).toBeGreaterThan(0);
    expect(user?.refreshTokens[0].token).toBeDefined();
    expect(user?.refreshTokens[0].expiresAt.getTime()).toBeGreaterThan(
      Date.now(),
    );
  });

  it("should return 422 when password exceeds 128 characters", async () => {
    const res = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: "a".repeat(129),
    });

    expect(res.status).toBe(422);
  });

  it("should return 422 when request body is empty", async () => {
    const res = await request.post(LOGIN_URL).send({});

    expect(res.status).toBe(422);
  });

  it("should handle malicious-looking emails safely (SQL injection attempt)", async () => {
    const maliciousEmail = "admin' OR '1'='1@example.com";
    const res = await request.post(LOGIN_URL).send({
      email: maliciousEmail,
      password: "password",
    });

    // Should still return 401 (or 422 if Zod catches the format, but let's assume it's valid enough for Zod)
    expect([401, 422]).toContain(res.status);
    if (res.status === 401) {
      expect(res.body.message).toMatch(/invalid credentials/i);
    }
  });

  it("should update lastLoginAt field on successful login", async () => {
    // Register
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);

    const userBefore = await prisma.user.findUnique({
      where: { email: VALID_USER.email },
    });
    const initialLastLogin = userBefore?.lastLoginAt;

    // Login
    await request
      .post(LOGIN_URL)
      .send({
        email: VALID_USER.email,
        password: VALID_USER.password,
      })
      .expect(200);
    // Wait for fire-and-forget updateLastLoginAt to complete
    await new Promise((r) => setTimeout(r, 100));
    const userAfter = await prisma.user.findUnique({
      where: { email: VALID_USER.email },
    });

    expect(userAfter?.lastLoginAt).toBeDefined();
    if (initialLastLogin) {
      expect(userAfter?.lastLoginAt?.getTime()).toBeGreaterThan(
        initialLastLogin.getTime(),
      );
    } else {
      expect(userAfter?.lastLoginAt).not.toBeNull();
    }
  });
});
