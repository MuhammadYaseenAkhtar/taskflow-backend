import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB } from "../helpers/db.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const REGISTER_URL = "/api/v1/auth/register";

const VALID_PAYLOAD = {
  name: "Muhammad Yaseen Akhtar",
  email: "yaseen@example.com",
  password: "securepassword123",
};

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

beforeEach(async () => {
  // Clean slate before every test — no test bleeds into another
  await truncateAll();
});

afterAll(async () => {
  await disconnectDB();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("POST /api/v1/auth/register", () => {
  // ─── Happy path ────────────────────────────────────────────────────────────

  it("should register a new user and return 201 with user data", async () => {
    const res = await request.post(REGISTER_URL).send(VALID_PAYLOAD);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBeDefined();

    // User data returned
    expect(res.body.data).toBeDefined();
    expect(res.body.data).toBeDefined();
    expect(res.body.data.email).toBe(VALID_PAYLOAD.email);
    expect(res.body.data.name).toBe(VALID_PAYLOAD.name);
    expect(res.body.data.id).toBeDefined();
  });

  it("should never return password or passwordHash in the response", async () => {
    const res = await request.post(REGISTER_URL).send(VALID_PAYLOAD);

    expect(res.status).toBe(201);

    // Check top-level and nested data
    const body = JSON.stringify(res.body);
    expect(body).not.toContain("password");
    expect(body).not.toContain("passwordHash");
  });

  // ─── Duplicate email ────────────────────────────────────────────────────────

  it("should return 409 when email is already registered", async () => {
    // First registration succeeds
    await request.post(REGISTER_URL).send(VALID_PAYLOAD).expect(201);

    // Second registration with same email must fail
    const res = await request.post(REGISTER_URL).send(VALID_PAYLOAD);

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/already/i);
  });

  // ─── Validation errors ──────────────────────────────────────────────────────

  it("should return 422 when password is shorter than 8 characters", async () => {
    const res = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      password: "short",
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeInstanceOf(Array);
    expect(res.body.errors.length).toBeGreaterThan(0);

    const passwordError = res.body.errors.find(
      (e: { path: string }) => e.path === "password",
    );
    expect(passwordError).toBeDefined();
  });

  it("should return 422 when email is missing", async () => {
    const { email: _email, ...withoutEmail } = VALID_PAYLOAD;
    const res = await request.post(REGISTER_URL).send(withoutEmail);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);

    const emailError = res.body.errors.find(
      (e: { path: string }) => e.path === "email",
    );
    expect(emailError).toBeDefined();
  });

  it("should return 422 when email format is invalid", async () => {
    const res = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      email: "not-an-email",
    });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);

    const emailError = res.body.errors.find(
      (e: { path: string }) => e.path === "email",
    );
    expect(emailError).toBeDefined();
  });

  it("should return 422 when name is missing", async () => {
    const { name: _name, ...withoutName } = VALID_PAYLOAD;
    const res = await request.post(REGISTER_URL).send(withoutName);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);

    const nameError = res.body.errors.find(
      (e: { path: string }) => e.path === "name",
    );
    expect(nameError).toBeDefined();
  });

  it("should return 422 when password is missing", async () => {
    const { password: _password, ...withoutPassword } = VALID_PAYLOAD;
    const res = await request.post(REGISTER_URL).send(withoutPassword);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);

    const passwordError = res.body.errors.find(
      (e: { path: string }) => e.path === "password",
    );
    expect(passwordError).toBeDefined();
  });

  it("should return 422 when request body is empty", async () => {
    const res = await request.post(REGISTER_URL).send({});

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.errors).toBeInstanceOf(Array);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  // ─── Edge cases ─────────────────────────────────────────────────────────────

  it("should normalize emails to lowercase (prevent duplicate registration with different case)", async () => {
    // Register with lowercase
    await request.post(REGISTER_URL).send(VALID_PAYLOAD).expect(201);

    // Try to register with same email but UPPERCASE
    const res = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      email: VALID_PAYLOAD.email.toUpperCase(),
    });

    expect(res.status).toBe(409);
  });

  it("should trim leading and trailing whitespace from name and email", async () => {
    const res = await request.post(REGISTER_URL).send({
      name: "  Trim Me  ",
      email: "  trim@example.com  ",
      password: "securepassword123",
    });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe("Trim Me");
    expect(res.body.data.email).toBe("trim@example.com");
  });

  it("should return 422 when password exceeds 72 characters", async () => {
    const res = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      password: "a".repeat(73),
    });

    expect(res.status).toBe(422);
  });

  it("should support unicode/special characters in the name", async () => {
    const unicodeName = "Mühammad 😊";
    const res = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      name: unicodeName,
      email: "unicode@example.com",
    });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe(unicodeName);
  });

  it("should return 422 when name is only whitespace", async () => {
    const res = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      name: "   ",
    });

    expect(res.status).toBe(422);
  });

  it("should allow a name of exactly 100 characters but fail at 101", async () => {
    // 100 characters - should pass
    const longName = "a".repeat(100);
    const passRes = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      name: longName,
      email: "longname@example.com",
    });
    expect(passRes.status).toBe(201);

    // 101 characters - should fail
    const tooLongName = "a".repeat(101);
    const failRes = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      name: tooLongName,
      email: "toolongname@example.com",
    });
    expect(failRes.status).toBe(422);
  });

  it("should handle malicious-looking strings safely (SQL injection attempt)", async () => {
    const maliciousName = "' OR 1=1; --";
    const res = await request.post(REGISTER_URL).send({
      ...VALID_PAYLOAD,
      name: maliciousName,
      email: "security_test@example.com",
    });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe(maliciousName);
  });
});
