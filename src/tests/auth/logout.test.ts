import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

const LOGIN_URL = "/api/v1/auth/login";
const REGISTER_URL = "/api/v1/auth/register";
const LOGOUT_URL = "/api/v1/auth/logout";
const LOGOUT_ALL_URL = "/api/v1/auth/logout-all";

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

describe("POST /api/v1/auth/logout-all", () => {
  it("should logout from all devices and clear all refresh tokens", async () => {
    // 1. Register
    const regRes = await request
      .post(REGISTER_URL)
      .send(VALID_USER)
      .expect(201);
    const userId = regRes.body.data.id;

    // 2. Login twice to simulate two sessions
    const loginRes1 = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });

    const cookies1 = loginRes1.get("Set-Cookie") as string[];

    // 3. Verify 2 refresh tokens in DB
    const tokensInDbBefore = await prisma.refreshToken.findMany({
      where: { userId },
    });
    expect(tokensInDbBefore.length).toBe(2);

    // 4. Logout All using session 1 cookies
    const logoutRes = await request
      .post(LOGOUT_ALL_URL)
      .set("Cookie", cookies1)
      .expect(200);

    expect(logoutRes.body.success).toBe(true);
    expect(logoutRes.body.message).toMatch(
      /logged out from all devices successfully/i,
    );

    // 5. Verify ALL refresh tokens for this user are deleted from DB
    const tokensInDbAfter = await prisma.refreshToken.findMany({
      where: { userId },
    });
    expect(tokensInDbAfter.length).toBe(0);

    // 6. Verify cookies are cleared
    const setCookies = logoutRes.get("Set-Cookie") as string[];
    expect(setCookies.some((c) => c.startsWith("accessToken=;"))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("refreshToken=;"))).toBe(true);
  });

  it("should not delete refresh tokens of other users", async () => {
    // 1. Create User A and User B
    const userA = { ...VALID_USER, email: "usera@example.com" };
    const userB = { ...VALID_USER, email: "userb@example.com" };

    const regARes = await request.post(REGISTER_URL).send(userA).expect(201);
    const userIdA = regARes.body.data.id;
    await request.post(REGISTER_URL).send(userB).expect(201);

    // 2. Login both
    const loginARes = await request.post(LOGIN_URL).send({
      email: userA.email,
      password: userA.password,
    });
    await request.post(LOGIN_URL).send({
      email: userB.email,
      password: userB.password,
    });

    const cookiesA = loginARes.get("Set-Cookie") as string[];

    // 3. Logout All for User A
    await request.post(LOGOUT_ALL_URL).set("Cookie", cookiesA).expect(200);

    // 4. Verify User A tokens are gone
    const tokensA = await prisma.refreshToken.findMany({
      where: { userId: userIdA },
    });
    expect(tokensA.length).toBe(0);

    // 5. Verify User B tokens still exist
    const tokensB = await prisma.refreshToken.findMany(); // Only User B's should remain
    expect(tokensB.length).toBe(1);
    expect(tokensB[0].userId).not.toBe(userIdA);
  });

  it("should return 401 if not authenticated", async () => {
    const res = await request.post(LOGOUT_ALL_URL).expect(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/authentication required/i);
  });

  it("should return 200 even if user has no refresh tokens in DB", async () => {
    // 1. Register and Login
    const loginRes = await request
      .post(REGISTER_URL)
      .send(VALID_USER)
      .expect(201);
    const loginData = await request.post(LOGIN_URL).send({
      email: VALID_USER.email,
      password: VALID_USER.password,
    });
    const cookies = loginData.get("Set-Cookie") as string[];
    const userId = loginRes.body.data.id;

    // 2. Manually delete refresh tokens from DB
    await prisma.refreshToken.deleteMany({ where: { userId } });

    // 3. Logout All
    const logoutRes = await request
      .post(LOGOUT_ALL_URL)
      .set("Cookie", cookies)
      .expect(200);

    expect(logoutRes.body.success).toBe(true);
    expect(logoutRes.body.message).toMatch(
      /logged out from all devices successfully/i,
    );
  });
});
