import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

const ME_URL = "/api/v1/users/me";
const LOGIN_URL = "/api/v1/auth/login";
const REGISTER_URL = "/api/v1/auth/register";

const VALID_USER = {
  name: "Me User",
  email: "me@example.com",
  password: "securepassword123",
};

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await disconnectDB();
});

describe("GET /api/v1/users/me", () => {
  // ─── Happy path ────────────────────────────────────────────────────────────

  it("should return user profile when authenticated with valid cookies", async () => {
    // 1. Register and Login to get cookies
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    const cookies = loginRes.get("Set-Cookie");

    // 2. Access /me with cookies
    const res = await request.get(ME_URL).set("Cookie", cookies!);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.email).toBe(VALID_USER.email);
    expect(res.body.data.name).toBe(VALID_USER.name);
    expect(res.body.data).not.toHaveProperty("passwordHash");
    expect(res.body.data).not.toHaveProperty("isActive");
    expect(res.body.data).not.toHaveProperty("deletedAt");
  });

  // ─── Authentication errors ──────────────────────────────────────────────────

  it("should return 401 when no token is provided", async () => {
    const res = await request.get(ME_URL);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/authentication required/i);
  });

  it("should return 401 when an invalid token is provided", async () => {
    const res = await request
      .get(ME_URL)
      .set("Cookie", ["accessToken=invalidtoken"]);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/invalid or expired token/i);
  });

  // ─── Edge Cases (Account Status) ───────────────────────────────────────────

  it("should return 401 when the account is suspended (isActive: false)", async () => {
    // 1. Create user and login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    const cookies = loginRes.get("Set-Cookie");

    // 2. Suspend the user in DB
    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { isActive: false },
    });

    // 3. Try to access /me
    const res = await request.get(ME_URL).set("Cookie", cookies!);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/suspended/i);
  });

  it("should return 401 when the account is deleted (deletedAt is set)", async () => {
    // 1. Create user and login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    const cookies = loginRes.get("Set-Cookie");

    // 2. Soft-delete the user in DB
    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { deletedAt: new Date() },
    });

    // 3. Try to access /me
    const res = await request.get(ME_URL).set("Cookie", cookies!);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/authentication required/i);
  });

  it("should return 401 if the user was deleted from the database entirely", async () => {
    // 1. Create user and login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    const cookies = loginRes.get("Set-Cookie");

    // 2. Hard-delete the user in DB
    // First delete related refresh tokens due to FK constraint
    await prisma.refreshToken.deleteMany({
      where: {
        userId: (
          await prisma.user.findUnique({ where: { email: VALID_USER.email } })
        )?.id,
      },
    });
    await prisma.user.delete({
      where: { email: VALID_USER.email },
    });

    // 3. Try to access /me (token is still valid but user doesn't exist)
    const res = await request.get(ME_URL).set("Cookie", cookies!);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/authentication required/i);
  });
});
