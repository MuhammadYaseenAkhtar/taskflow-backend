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
  name: "Update Test User",
  email: "update-test@example.com",
  password: "securepassword123",
};

const TEST_USER_2 = {
  name: "Update Other User",
  email: "update-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "My Project";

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

async function getAccessTokenAndUserId(
  user: { name: string; email: string; password: string } = TEST_USER,
): Promise<{ token: string; userId: string }> {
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

async function createWorkspace(
  token: string,
  name: string = VALID_WORKSPACE_NAME,
): Promise<{ id: string; name: string; ownerId: string; updatedAt: string }> {
  const res = await request
    .post(WORKSPACE_URL)
    .set("Authorization", `Bearer ${token}`)
    .send({ name })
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

describe("PATCH /api/v1/workspaces/:workspaceId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should update the workspace name successfully and return 200", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const newName = "Updated Project Name";
      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: newName });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Workspace has been updated successfully.");
      expect(res.body.data.name).toBe(newName);
      expect(res.body.data.id).toBe(workspace.id);
      expect(res.body.data.role).toBe("OWNER");
    });

    it("should return updatedAt changed after a successful update", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Fetch the workspace via GET to get the current updatedAt
      const getRes = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);
      const oldUpdatedAt = new Date(getRes.body.data.updatedAt).getTime();

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Renamed Workspace" });

      expect(res.status).toBe(200);

      const newUpdatedAt = new Date(res.body.data.updatedAt).getTime();
      expect(newUpdatedAt).toBeGreaterThanOrEqual(oldUpdatedAt);
    });

    it("should trim leading and trailing whitespace from the name", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "  Trimmed Name  " });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("Trimmed Name");
    });

    it("should update with a name containing digits", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Version 2.0" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("Version 2.0");
    });

    it("should update with a name containing hyphens, apostrophes, and dots", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "O'Brien's Update v2.1" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("O'Brien's Update v2.1");
    });

    it("should update with a name containing unicode characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Mühammad's مشروع" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("Mühammad's مشروع");
    });

    it("should update with a name exactly 2 characters long", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "ab" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("ab");
    });

    it("should update with a name exactly 100 characters long", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const longName = "a".repeat(100);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: longName });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(longName);
    });
  });

  // ─── No-change detection ─────────────────────────────────────────────────

  describe("no-change detection", () => {
    it("should return 200 and current data when sending the exact same name (no-op)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Fetch the workspace via GET to get the current updatedAt
      const getRes = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);
      const originalUpdatedAt = getRes.body.data.updatedAt;

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe(VALID_WORKSPACE_NAME);
      // updatedAt should remain the same (no write to DB)
      expect(res.body.data.updatedAt).toBe(originalUpdatedAt);
    });

    it("should return 200 and current data when sending the same name with different case (case-insensitive)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Fetch the workspace via GET to get the current updatedAt
      const getRes = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);
      const originalUpdatedAt = getRes.body.data.updatedAt;

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "my project" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(VALID_WORKSPACE_NAME);
      // No write to DB — updatedAt stays the same
      expect(res.body.data.updatedAt).toBe(originalUpdatedAt);
    });
  });

  // ─── Conflict / Duplicate names ──────────────────────────────────────────

  describe("duplicate names", () => {
    it("should return 409 when updating to a name that already exists for the same user", async () => {
      const token = await getAccessToken();

      // Create first workspace
      const ws1 = await createWorkspace(token, "Alpha");

      // Create second workspace with a different name
      await createWorkspace(token, "Beta");

      // Try to update Alpha → Beta (which already exists)
      const res = await request
        .patch(`${WORKSPACE_URL}/${ws1.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Beta" });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it("should allow updating to a name that belongs to a soft-deleted workspace", async () => {
      const token = await getAccessToken();

      // Create a workspace
      const ws1 = await createWorkspace(token, "Original Name");

      // Create a second workspace with a different name, then soft-delete it
      const ws2 = await createWorkspace(token, "To Be Deleted");
      await prisma.workspace.update({
        where: { id: ws2.id },
        data: { deletedAt: new Date() },
      });

      // Update Original Name → To Be Deleted (should succeed since deleted workspace is excluded)
      const res = await request
        .patch(`${WORKSPACE_URL}/${ws1.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "To Be Deleted" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("To Be Deleted");
    });

    it("should allow updating to a name that exists for a different user", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_USER);
      const { token: token2 } = await getAccessTokenAndUserId(TEST_USER_2);

      // User 1 creates a workspace named "Shared Name"
      await createWorkspace(token1, "Shared Name");

      // User 2 creates a workspace with a different name
      const ws2 = await createWorkspace(token2, "User 2 Workspace");

      // User 2 updates their workspace to "Shared Name" — should succeed
      const res = await request
        .patch(`${WORKSPACE_URL}/${ws2.id}`)
        .set("Authorization", `Bearer ${token2}`)
        .send({ name: "Shared Name" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("Shared Name");
    });

    it("should treat names as case-insensitive for conflict detection", async () => {
      const token = await getAccessToken();

      // Create a workspace named "Alpha"
      await createWorkspace(token, "Alpha");

      // Create a second workspace with a different name
      const ws2 = await createWorkspace(token, "Beta");

      // Try updating Beta → "alpha" (uppercase version of existing workspace)
      const res = await request
        .patch(`${WORKSPACE_URL}/${ws2.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "alpha" });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already exists/i);
    });
  });

  // ─── Validation: name body ───────────────────────────────────────────────

  describe("validation: name body", () => {
    it("should return 422 when name is missing", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
    });

    it("should return 422 when name is an empty string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name is only whitespace (trimmed to empty)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "   " });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name is a single character (less than 2)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "A" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name exceeds 100 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "a".repeat(101) });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name contains invalid special characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const invalidChars = ["@", "#", "$", "%", "^", "&", "*", "="];
      for (const char of invalidChars) {
        const res = await request
          .patch(`${WORKSPACE_URL}/${workspace.id}`)
          .set("Authorization", `Bearer ${token}`)
          .send({ name: `workspace${char}name` });

        expect(res.status).toBe(422);
      }
    });

    it("should return 422 when name contains newlines or tabs", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "line1\nline2" });

      expect(res.status).toBe(422);
    });

    it("should handle SQL-injection-like strings in the name safely", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const maliciousNames = [
        "' OR 1=1; --",
        "'; DROP TABLE workspaces; --",
        "<script>alert('xss')</script>",
        "Robert'); DROP TABLE Students;--",
      ];

      for (const malicious of maliciousNames) {
        const res = await request
          .patch(`${WORKSPACE_URL}/${workspace.id}`)
          .set("Authorization", `Bearer ${token}`)
          .send({ name: malicious });

        // Either validation rejects it (422) or it updates successfully (200)
        // It should NEVER return a 500 or expose sensitive info
        expect([200, 422]).toContain(res.status);
        if (res.status === 422) {
          expect(res.body.success).toBe(false);
        }
      }
    });
  });

  // ─── Validation: workspaceId param ───────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(`${WORKSPACE_URL}/not-a-uuid`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Updated Name" });

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(`${WORKSPACE_URL}/12345`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Updated Name" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Updated Name" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId is an invalid UUID with wrong segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Updated Name" });

      expect(res.status).toBe(422);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request
        .patch(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`)
        .send({ name: "Updated Name" });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .patch(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`)
        .set("Authorization", "Bearer invalid-token")
        .send({ name: "Updated Name" });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .patch(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`)
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ name: "Updated Name" });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Header Auth Update" });

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Cookie", `accessToken=${token}`)
        .send({ name: "Cookie Auth Update" });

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
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Should Fail" });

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
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Should Fail" });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Authorization: Workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_USER);
      const { token: token2 } = await getAccessTokenAndUserId(TEST_USER_2);

      const workspace = await createWorkspace(token1);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token2}`)
        .send({ name: "Should Fail" });

      expect(res.status).toBe(403);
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
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Should Fail" });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .patch(`${WORKSPACE_URL}/${nonExistentId}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Should Fail" });

      // Middleware checks membership first — no member record → 403
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: Owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to update the workspace", async () => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_USER_2);

      // Owner creates a workspace
      const workspace = await createWorkspace(ownerToken);

      // Add User B as a regular MEMBER
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // User B (MEMBER, not OWNER) tries to update
      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ name: "Hacker Update" });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });

    it("should persist the new name in the database after a successful update", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const newName = "Persisted Name";

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: newName });

      expect(res.status).toBe(200);

      // Verify the database was actually updated
      const dbWorkspace = await prisma.workspace.findUnique({
        where: { id: workspace.id },
      });
      expect(dbWorkspace!.name).toBe(newName);
    });
  });

  // ─── Response structure ──────────────────────────────────────────────────

  describe("response structure", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Safe Update" });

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
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Type Check" });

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
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Envelope Check" });

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body).not.toHaveProperty("errors");
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should not affect other workspaces when updating one workspace", async () => {
      const token = await getAccessToken();

      const ws1 = await createWorkspace(token, "Workspace Alpha");
      const ws2 = await createWorkspace(token, "Workspace Beta");

      // Update Alpha
      await request
        .patch(`${WORKSPACE_URL}/${ws1.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Workspace Alpha Updated" })
        .expect(200);

      // Beta should remain unchanged
      const betaRes = await request
        .get(`${WORKSPACE_URL}/${ws2.id}`)
        .set("Authorization", `Bearer ${token}`);
      expect(betaRes.body.data.name).toBe("Workspace Beta");
    });

    it("should always set role to OWNER in the response for the requester", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .patch(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Owner Role Check" });

      expect(res.status).toBe(200);
      expect(res.body.data.role).toBe("OWNER");
    });
  });
});
