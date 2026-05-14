import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

const LOGIN_URL = "/api/v1/auth/login";
const REGISTER_URL = "/api/v1/auth/register";
const LOGOUT_URL = "/api/v1/auth/logout";

const VALID_USER = {
  name: "Logout User",
  email: "logout@example.com",
  password: "securepassword123",
};

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await disconnectDB();
});

describe("POST /api/v1/auth/logout", () => {
  it("should logout successfully and clear cookies", async () => {
    // 1. Register and Login
    await request.post(REGISTER_URL).send(VALID_USER).expect(201);
    const loginRes = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const cookies = loginRes.get("Set-Cookie") as string[];
    const refreshTokenCookie = cookies.find((c) =>
      c.startsWith("refreshToken="),
    );
    const refreshToken = refreshTokenCookie?.split(";")[0].split("=")[1];

    // 2. Verify refreshToken is in DB
    const tokenInDbBefore = await prisma.refreshToken.findFirst({
      where: { token: refreshToken },
    });
    expect(tokenInDbBefore).not.toBeNull();

    // 3. Logout
    const logoutRes = await request
      .post(LOGOUT_URL)
      .set("Cookie", cookies)
      .expect(200);

    expect(logoutRes.body.success).toBe(true);
    expect(logoutRes.body.message).toMatch(/logout successfully/i);

    // 4. Verify cookies are cleared
    const setCookies = logoutRes.get("Set-Cookie") as string[];
    expect(setCookies.some((c) => c.startsWith("accessToken=;"))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("refreshToken=;"))).toBe(true);

    // 5. Verify refreshToken is deleted from DB
    const tokenInDbAfter = await prisma.refreshToken.findFirst({
      where: { token: refreshToken },
    });
    expect(tokenInDbAfter).toBeNull();
  });

  it("should return 401 if not authenticated", async () => {
    const res = await request.post(LOGOUT_URL).expect(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/authentication required/i);
  });

  it("should return 401 if token is invalid", async () => {
    const res = await request
      .post(LOGOUT_URL)
      .set("Cookie", ["accessToken=invalidtoken"])
      .expect(401);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/invalid or expired token/i);
  });
});
