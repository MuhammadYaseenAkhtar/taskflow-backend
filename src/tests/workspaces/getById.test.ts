import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const WORKSPACE_URL = "/api/v1/workspaces";
const REGISTER_URL = "/api/v1/auth/register";
const LOGIN_URL = "/api/v1/auth/login";

const TEST_USER = {
  name: "GetById Test User",
  email: "getbyid-test@example.com",
  password: "securepassword123",
};

const TEST_USER_2 = {
  name: "GetById Other User",
  email: "getbyid-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function getAccessToken(
  user: { name: string; email: string; password: string } = TEST_USER,
): Promise<string> {
  await request.post(REGISTER_URL).send(user).expect(201);

  const loginRes = await request.post(LOGIN_URL).send({
    email: user.email,
    password: user.password,
  });

  const cookies = loginRes.get("Set-Cookie") as unknown as string[];
  const accessCookie = cookies.find((c: string) =>
    c.startsWith("accessToken="),
  );
  return accessCookie!.split(";")[0].replace("accessToken=", "");
}

async function getAccessTokenAndUserId(user: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token: string; userId: string }> {
  await request.post(REGISTER_URL).send(user).expect(201);

  const loginRes = await request.post(LOGIN_URL).send({
    email: user.email,
    password: user.password,
  });

  const userId = loginRes.body.data.id;
  const cookies = loginRes.get("Set-Cookie") as unknown as string[];
  const accessCookie = cookies.find((c: string) =>
    c.startsWith("accessToken="),
  );
  const token = accessCookie!.split(";")[0].replace("accessToken=", "");

  return { token, userId };
}

async function createWorkspace(token: string): Promise<{
  id: string;
  name: string;
  ownerId: string;
}> {
  const res = await request
    .post(WORKSPACE_URL)
    .set("Authorization", `Bearer ${token}`)
    .send({ name: VALID_WORKSPACE_NAME })
    .expect(201);

  return res.body.data;
}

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

describe("GET /api/v1/workspaces/:workspaceId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should return the workspace details with role OWNER when the requester is the owner", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(
        new RegExp(`Workspace with ID ${workspace.id}`, "i"),
      );
      expect(res.body.data).toMatchObject({
        id: workspace.id,
        name: VALID_WORKSPACE_NAME,
        ownerId: workspace.ownerId,
        role: "OWNER",
      });
    });

    it("should return the workspace details with role MEMBER when the requester is a regular member", async () => {
      // User A creates the workspace
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);
      const workspace = await createWorkspace(ownerToken);

      // User B registers and logs in
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_USER_2);

      // Manually add User B as a MEMBER of the workspace
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        id: workspace.id,
        name: VALID_WORKSPACE_NAME,
        ownerId,
        role: "MEMBER",
      });
    });

    it("should return all expected fields in the response data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty("id");
      expect(res.body.data).toHaveProperty("name");
      expect(res.body.data).toHaveProperty("ownerId");
      expect(res.body.data).toHaveProperty("role");
      expect(res.body.data).toHaveProperty("createdAt");
      expect(res.body.data).toHaveProperty("updatedAt");
    });

    it("should return updatedAt as a valid ISO date string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      const updatedAt = new Date(res.body.data.updatedAt);
      expect(updatedAt.toISOString()).toBe(res.body.data.updatedAt);
    });

    it("should return createdAt as a valid ISO date string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      const createdAt = new Date(res.body.data.createdAt);
      expect(createdAt.toISOString()).toBe(res.body.data.createdAt);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`)
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`)
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        );

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Cookie", `accessToken=${token}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Active user ─────────────────────────────────────────────────────────

  describe("active user", () => {
    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Deactivate the user
      await prisma.user.update({
        where: { email: TEST_USER.email },
        data: { isActive: false },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Soft-delete the user
      await prisma.user.update({
        where: { email: TEST_USER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation ──────────────────────────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/not-a-uuid`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 200 from the list endpoint when workspaceId is a trailing slash (routes to GET /)", async () => {
      const token = await getAccessToken();

      // A trailing slash after /workspaces/ matches GET / (list endpoint)
      // instead of GET /:workspaceId
      const res = await request
        .get(`${WORKSPACE_URL}/`)
        .set("Authorization", `Bearer ${token}`);

      // Returns the workspace list, not a 404 or a validation error
      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/12345`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId is an invalid UUID with wrong segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Authorization ───────────────────────────────────────────────────────

  describe("authorization (workspace membership)", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: user1Token } = await getAccessTokenAndUserId(TEST_USER);
      const { token: user2Token } = await getAccessTokenAndUserId(TEST_USER_2);

      // User A creates a workspace
      const workspace = await createWorkspace(user1Token);

      // User B (not a member) tries to access it
      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${user2Token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      // The middleware checks workspace.deletedAt === null in getMember,
      // so the owner is no longer considered a member → 403
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(`${WORKSPACE_URL}/${nonExistentId}`)
        .set("Authorization", `Bearer ${token}`);

      // The middleware checks membership first — no member record exists → 403
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when a user tries to access a workspace after being removed as a member", async () => {
      // User A creates workspace
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_USER);
      const workspace = await createWorkspace(ownerToken);

      // User B registers
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_USER_2);

      // Add User B as a member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Verify User B can access it
      const resBefore = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${memberToken}`);
      expect(resBefore.status).toBe(200);

      // Remove User B as a member
      await prisma.workspaceMember.delete({
        where: {
          workspaceId_userId: {
            workspaceId: workspace.id,
            userId: memberId,
          },
        },
      });

      // User B should no longer have access
      const resAfter = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${memberToken}`);

      expect(resAfter.status).toBe(403);
      expect(resAfter.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Response structure ──────────────────────────────────────────────────

  describe("response structure", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
      expect(body).not.toContain("secret");
    });

    it("should return consistent field types in the response data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
        ownerId: expect.any(String),
        role: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle multiple workspaces — correct workspace returned for each ID", async () => {
      const token = await getAccessToken();

      // Create two workspaces
      const ws1 = await createWorkspace(token);

      const ws2Res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Second Workspace" })
        .expect(201);
      const ws2 = ws2Res.body.data;

      // Fetch first workspace
      const res1 = await request
        .get(`${WORKSPACE_URL}/${ws1.id}`)
        .set("Authorization", `Bearer ${token}`);
      expect(res1.status).toBe(200);
      expect(res1.body.data.name).toBe(VALID_WORKSPACE_NAME);

      // Fetch second workspace
      const res2 = await request
        .get(`${WORKSPACE_URL}/${ws2.id}`)
        .set("Authorization", `Bearer ${token}`);
      expect(res2.status).toBe(200);
      expect(res2.body.data.name).toBe("Second Workspace");
    });

    it("should return the correct role when the user is both owner and member of the workspace", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      // The owner should see their role as "OWNER"
      expect(res.body.data.role).toBe("OWNER");
    });
  });
});
