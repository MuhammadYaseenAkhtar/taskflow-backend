import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";
import { hashPassword } from "../../utils/password.js";

const REFRESH_URL = "/api/v1/auth/refresh";
const LOGIN_URL = "/api/v1/auth/login";
const REGISTER_URL = "/api/v1/auth/register";

const VALID_USER = {
  name: "Refresh User",
  email: "refresh@example.com",
  password: "securepassword123",
};

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await disconnectDB();
});

describe("POST /api/v1/auth/refresh", () => {
  it("should refresh tokens successfully with a valid refresh token", async () => {
    // 1. Register and Login to get a refresh token
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const loginCookies = loginRes.get("Set-Cookie") as string[];
    const refreshTokenCookie = loginCookies.find((c) =>
      c.startsWith("refreshToken="),
    );
    const oldRefreshToken = refreshTokenCookie?.split(";")[0].split("=")[1];

    // 2. Call refresh endpoint
    const res = await request
      .post(REFRESH_URL)
      .set("Cookie", loginCookies)
      .send();

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toMatch(/refreshed successfully/i);
    expect(res.body.data).toBeDefined();
    expect(res.body.data.email).toBe(VALID_USER.email);
    expect(res.body.data.name).toBe(VALID_USER.name);
    expect(res.body.data.id).toBeDefined();
    // and the critical one:
    expect(res.body.data).not.toHaveProperty("passwordHash");

    // 3. Verify new tokens are set in cookies
    const refreshCookies = res.get("Set-Cookie") as string[];
    expect(refreshCookies.some((c) => c.startsWith("accessToken="))).toBe(true);
    expect(refreshCookies.some((c) => c.startsWith("refreshToken="))).toBe(
      true,
    );

    const newRefreshToken = refreshCookies
      .find((c) => c.startsWith("refreshToken="))
      ?.split(";")[0]
      .split("=")[1];

    expect(newRefreshToken).not.toBe(oldRefreshToken);

    // 4. Verify old token is deleted and new token exists in DB
    const oldTokenInDb = await prisma.refreshToken.findUnique({
      where: { token: oldRefreshToken },
    });
    expect(oldTokenInDb).toBeNull();

    const newTokenInDb = await prisma.refreshToken.findUnique({
      where: { token: newRefreshToken },
    });
    expect(newTokenInDb).not.toBeNull();
  });

  it("should return 401 if refreshToken cookie is missing", async () => {
    const res = await request.post(REFRESH_URL).send();

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/authentication required/i);

    // Verify cookies are cleared
    const cookies = res.get("Set-Cookie") as string[];
    expect(cookies.some((c) => c.startsWith("accessToken=;"))).toBe(true);
    expect(cookies.some((c) => c.startsWith("refreshToken=;"))).toBe(true);
  });

  it("should return 401 if refreshToken is invalid (not in DB)", async () => {
    const res = await request
      .post(REFRESH_URL)
      .set("Cookie", ["refreshToken=invalidtoken"])
      .send();

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/invalid token/i);

    const cookies = res.get("Set-Cookie") as string[];
    expect(cookies.some((c) => c.startsWith("accessToken=;"))).toBe(true);
    expect(cookies.some((c) => c.startsWith("refreshToken=;"))).toBe(true);
  });

  it("should return 401 if refreshToken is expired", async () => {
    // 1. Register a user
    const hashedPassword = await hashPassword(VALID_USER.password);
    const user = await prisma.user.create({
      data: {
        name: VALID_USER.name,
        email: VALID_USER.email,
        passwordHash: hashedPassword,
      },
    });

    // 2. Manually create an expired refresh token
    const expiredToken = "expired-token";
    await prisma.refreshToken.create({
      data: {
        token: expiredToken,
        userId: user.id,
        expiresAt: new Date(Date.now() - 1000), // Expired 1 second ago
      },
    });

    const res = await request
      .post(REFRESH_URL)
      .set("Cookie", [`refreshToken=${expiredToken}`])
      .send();

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/expired/i);
  });

  it("should return 401 if user account is suspended", async () => {
    // 1. Register and Login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const loginCookies = loginRes.get("Set-Cookie") as string[];

    // 2. Suspend user
    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { isActive: false },
    });

    const res = await request
      .post(REFRESH_URL)
      .set("Cookie", loginCookies)
      .send();

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/suspended/i);
  });

  it("should return 401 if user account is deleted", async () => {
    // 1. Register and Login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const loginCookies = loginRes.get("Set-Cookie") as string[];

    // 2. Delete user (soft delete)
    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { deletedAt: new Date() },
    });

    const res = await request
      .post(REFRESH_URL)
      .set("Cookie", loginCookies)
      .send();

    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/invalid token/i); // Service throws "Invalid token" if user.deletedAt is set
  });

  it("should handle concurrent refresh requests (race condition)", async () => {
    // 1. Register and Login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const loginCookies = loginRes.get("Set-Cookie") as string[];

    // 2. Send multiple refresh requests simultaneously
    const requests = [
      request.post(REFRESH_URL).set("Cookie", loginCookies).send(),
      request.post(REFRESH_URL).set("Cookie", loginCookies).send(),
      request.post(REFRESH_URL).set("Cookie", loginCookies).send(),
    ];

    const results = await Promise.all(requests);

    // 3. Analyze results
    const successes = results.filter((r) => r.status === 200);
    const unauthorized = results.filter((r) => r.status === 401);
    const serverErrors = results.filter((r) => r.status === 500);

    // eslint-disable-next-line no-console
    console.log(
      `Concurrent results: ${successes.length} successes, ${unauthorized.length} 401s, ${serverErrors.length} 500s`,
    );

    // With strict delete + transaction, only the first concurrent request
    // should successfully delete the token and return 200. The others may
    // return 401 (if they fail earlier) or 500 (if P2025 bubbles up from
    // the strict delete). The key invariant is: at most 1 succeeds.
    expect(successes.length).toBe(1);
    expect(successes[0]?.body.data).toBeDefined();

    // 4. Verify the old token is gone regardless of failure mode
    const oldRefreshToken = loginCookies
      .find((c) => c.startsWith("refreshToken="))
      ?.split(";")[0]
      .split("=")[1];

    const oldTokenInDb = await prisma.refreshToken.findUnique({
      where: { token: oldRefreshToken },
    });
    expect(oldTokenInDb).toBeNull();
  });
});
