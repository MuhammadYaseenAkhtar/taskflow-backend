import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

const UPDATE_PROFILE_URL = "/api/v1/users/me";
const LOGIN_URL = "/api/v1/auth/login";
const REGISTER_URL = "/api/v1/auth/register";

const VALID_USER = {
  name: "Original Name",
  email: "original@example.com",
  password: "Password123!",
};

const SECOND_USER = {
  name: "Second User",
  email: "second@example.com",
  password: "Password123!",
};

beforeEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await disconnectDB();
});

async function getAuthCookies(user = VALID_USER) {
  await request.post(REGISTER_URL).send(user).expect(201);
  const loginRes = await request.post(LOGIN_URL).send({
    email: user.email,
    password: user.password,
  });
  return loginRes.get("Set-Cookie")!;
}

describe("PATCH /api/v1/users/me (Update Profile)", () => {
  // ─── Happy Path ────────────────────────────────────────────────────────────

  it("should successfully update name and email", async () => {
    const cookies = await getAuthCookies();
    const updateData = {
      name: "Updated Name",
      email: "updated@example.com",
    };

    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send(updateData);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe(updateData.name);
    expect(res.body.data.email).toBe(updateData.email);
    expect(res.body.data).toHaveProperty("avatarUrl");

    // Verify in DB
    const userInDb = await prisma.user.findUnique({
      where: { email: updateData.email },
    });
    expect(userInDb?.name).toBe(updateData.name);
  });

  it("should successfully update only the name and preserve avatarUrl", async () => {
    const cookies = await getAuthCookies();
    const updateData = { name: "New Name Only" };

    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send(updateData);

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe(updateData.name);
    expect(res.body.data.email).toBe(VALID_USER.email);
    expect(res.body.data).toHaveProperty("avatarUrl");
  });

  it("should successfully update only the email and preserve avatarUrl", async () => {
    const cookies = await getAuthCookies();
    const updateData = { email: "newemail@example.com" };

    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send(updateData);

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(updateData.email);
    expect(res.body.data.name).toBe(VALID_USER.name);
    expect(res.body.data).toHaveProperty("avatarUrl");
  });

  it("should trim the name and normalize the email", async () => {
    const cookies = await getAuthCookies();
    const updateData = {
      name: "  Trimmed Name  ",
      email: "  NORMALIZED@EXAMPLE.COM  ",
    };

    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send(updateData);

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("Trimmed Name");
    expect(res.body.data.email).toBe("normalized@example.com");
  });

  // ─── Edge Case: No Changes ──────────────────────────────────────────────────

  it("should return success and current data when sending identical data (No-Change)", async () => {
    const cookies = await getAuthCookies();
    const updateData = {
      name: VALID_USER.name,
      email: VALID_USER.email,
    };

    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send(updateData);

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe(VALID_USER.name);
    expect(res.body.data.email).toBe(VALID_USER.email);
    expect(res.body.message).toMatch(/updated successfully/i);
  });

  it("should handle partial no-op (one field unchanged, others omitted)", async () => {
    const cookies = await getAuthCookies();

    // Send only the same name
    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({ name: VALID_USER.name });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe(VALID_USER.name);
    expect(res.body.message).toMatch(/updated successfully/i);
  });

  // ─── Validation Errors ──────────────────────────────────────────────────────

  it("should return 422 when request body is empty", async () => {
    const cookies = await getAuthCookies();
    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/validation failed/i);
    // Based on schema refine: "At least one field is required"
  });

  it("should return 422 when name is too short", async () => {
    const cookies = await getAuthCookies();
    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({ name: "a" });

    expect(res.status).toBe(422);
  });

  it("should return 422 when name contains invalid characters", async () => {
    const cookies = await getAuthCookies();
    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({ name: "John123" });

    expect(res.status).toBe(422);
    expect(res.body.message).toMatch(/validation failed/i);
  });

  it("should return 422 when email format is invalid", async () => {
    const cookies = await getAuthCookies();
    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({ email: "not-an-email" });

    expect(res.status).toBe(422);
  });

  // ─── Conflict Errors ────────────────────────────────────────────────────────

  it("should return 409 when email is already taken by another user", async () => {
    // 1. Create another user
    await request.post(REGISTER_URL).send(SECOND_USER).expect(201);

    // 2. Login with primary user
    const cookies = await getAuthCookies();

    // 3. Try to update primary user's email to second user's email
    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({ email: SECOND_USER.email });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/email is already taken/i);
  });

  // ─── Authorization & Account Status ──────────────────────────────────────────

  it("should return 401 when not authenticated", async () => {
    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .send({ name: "Unauthorized Change" });

    expect(res.status).toBe(401);
  });

  it("should return 403 when account is suspended", async () => {
    const cookies = await getAuthCookies();

    // Suspend user
    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { isActive: false },
    });

    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({ name: "Suspended Change" });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/suspended/i);
  });

  it("should return 403 when account is soft-deleted", async () => {
    const cookies = await getAuthCookies();

    // Soft-delete user
    await prisma.user.update({
      where: { email: VALID_USER.email },
      data: { deletedAt: new Date() },
    });

    const res = await request
      .patch(UPDATE_PROFILE_URL)
      .set("Cookie", cookies)
      .send({ name: "Deleted Change" });

    expect(res.status).toBe(403);
    expect(res.body.message).toMatch(/Account not found/i);
  });
});
