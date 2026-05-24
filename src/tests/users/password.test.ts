import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

const PASSWORD_URL = "/api/v1/users/me/password";
const LOGIN_URL = "/api/v1/auth/login";
const REGISTER_URL = "/api/v1/auth/register";

const VALID_USER = {
  name: "Password User",
  email: "password@example.com",
  password: "old-secure-password",
};

const NEW_PASSWORD = "new-secure-password";

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await disconnectDB();
});

describe("PATCH /api/v1/users/me/password", () => {
  // ─── Happy path ────────────────────────────────────────────────────────────

  it("should successfully change password and clear session cookies", async () => {
    // 1. Setup: Register and Login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    const cookies = loginRes.get("Set-Cookie");

    // 2. Action: Change Password
    const res = await request.patch(PASSWORD_URL).set("Cookie", cookies!).send({
      oldPassword: VALID_USER.password,
      newPassword: NEW_PASSWORD,
    });

    // 3. Assertions: Response
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toMatch(/successfully/i);

    // 4. Assertions: Cookies Cleared
    const setCookies = res.get("Set-Cookie") || [];
    expect(setCookies.some((c) => c.includes("accessToken=;"))).toBe(true);
    expect(setCookies.some((c) => c.includes("refreshToken=;"))).toBe(true);

    // 5. Assertions: DB Updated
    const user = await prisma.user.findUnique({
      where: { email: VALID_USER.email },
    });
    expect(user?.passwordHash).not.toBe(VALID_USER.password);

    // 6. Assertions: Old password no longer works, new one does
    await request
      .post(LOGIN_URL)
      .send({ email: VALID_USER.email, password: VALID_USER.password })
      .expect(401);
    await request
      .post(LOGIN_URL)
      .send({ email: VALID_USER.email, password: NEW_PASSWORD })
      .expect(200);
  });

  it("should invalidate all other sessions (refresh tokens) on password change", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    const cookies = loginRes.get("Set-Cookie");
    const user = await prisma.user.findUnique({
      where: { email: VALID_USER.email },
    });

    // Verify a refresh token exists
    const tokenCountBefore = await prisma.refreshToken.count({
      where: { userId: user!.id },
    });
    expect(tokenCountBefore).toBeGreaterThan(0);

    await request
      .patch(PASSWORD_URL)
      .set("Cookie", cookies!)
      .send({
        oldPassword: VALID_USER.password,
        newPassword: NEW_PASSWORD,
      })
      .expect(200);

    // Verify all refresh tokens are gone
    const tokenCountAfter = await prisma.refreshToken.count({
      where: { userId: user!.id },
    });
    expect(tokenCountAfter).toBe(0);
  });

  // ─── Validation errors ──────────────────────────────────────────────────

  it("should return 422 when oldPassword is missing", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const res = await request
      .patch(PASSWORD_URL)
      .set("Cookie", loginRes.get("Set-Cookie")!)
      .send({ newPassword: NEW_PASSWORD });

    expect(res.status).toBe(422);
  });

  it("should return 422 when newPassword is too short (< 8 chars)", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const res = await request
      .patch(PASSWORD_URL)
      .set("Cookie", loginRes.get("Set-Cookie")!)
      .send({
        oldPassword: VALID_USER.password,
        newPassword: "short",
      });

    expect(res.status).toBe(422);
    expect(res.body.errors[0].message).toMatch(/at least 8 characters/i);
  });

  it("should return 422 when newPassword is same as oldPassword", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const res = await request
      .patch(PASSWORD_URL)
      .set("Cookie", loginRes.get("Set-Cookie")!)
      .send({
        oldPassword: VALID_USER.password,
        newPassword: VALID_USER.password,
      });

    expect(res.status).toBe(422);
    expect(res.body.errors[0].message).toMatch(/must be different/i);
  });

  // ─── Authentication/Authorization errors ─────────────────────────────────────

  it("should return 401 when no token is provided", async () => {
    const res = await request.patch(PASSWORD_URL).send({
      oldPassword: "any",
      newPassword: "any",
    });
    expect(res.status).toBe(401);
  });

  it("should return 401 when oldPassword is incorrect", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const res = await request
      .patch(PASSWORD_URL)
      .set("Cookie", loginRes.get("Set-Cookie")!)
      .send({
        oldPassword: "wrong-password",
        newPassword: NEW_PASSWORD,
      });

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/incorrect/i);
  });

  // ─── Edge Cases (Account Status) ───────────────────────────────────────────

  it("should return 403 when account is suspended", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { isActive: false },
    });

    const res = await request
      .patch(PASSWORD_URL)
      .set("Cookie", loginRes.get("Set-Cookie")!)
      .send({
        oldPassword: VALID_USER.password,
        newPassword: NEW_PASSWORD,
      });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/suspended/i);
  });

  it("should return 403 when account is soft-deleted", async () => {
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { deletedAt: new Date() },
    });

    const res = await request
      .patch(PASSWORD_URL)
      .set("Cookie", loginRes.get("Set-Cookie")!)
      .send({
        oldPassword: VALID_USER.password,
        newPassword: NEW_PASSWORD,
      });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/Account not found/i);
  });
});
