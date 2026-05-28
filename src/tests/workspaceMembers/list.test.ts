import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const WORKSPACE_URL = "/api/v1/workspaces";
const REGISTER_URL = "/api/v1/auth/register";
const LOGIN_URL = "/api/v1/auth/login";

const TEST_OWNER = {
  name: "Members Owner",
  email: "members-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_A = {
  name: "Members Member A",
  email: "members-member-a@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_B = {
  name: "Members Member B",
  email: "members-member-b@example.com",
  password: "securepassword123",
};

const TEST_OTHER_USER = {
  name: "Members Other User",
  email: "members-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TestUser {
  name: string;
  email: string;
  password: string;
}

interface WorkspaceData {
  id: string;
  name: string;
  ownerId: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createAndLoginUser(
  user: TestUser,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  await request.post(REGISTER_URL).send(user).expect(201);
  return request.post(LOGIN_URL).send({
    email: user.email,
    password: user.password,
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractTokenFromCookies(response: any): string {
  const cookies = response.get("Set-Cookie") as unknown as string[];
  const accessCookie = cookies.find((c: string) =>
    c.startsWith("accessToken="),
  );
  if (!accessCookie) throw new Error("No access token cookie found");
  return accessCookie.split(";")[0].replace("accessToken=", "");
}

async function getAccessToken(user: TestUser = TEST_OWNER): Promise<string> {
  const loginRes = await createAndLoginUser(user);
  return extractTokenFromCookies(loginRes);
}

async function getAccessTokenAndUserId(
  user: TestUser = TEST_OWNER,
): Promise<{ token: string; userId: string }> {
  const loginRes = await createAndLoginUser(user);
  const token = extractTokenFromCookies(loginRes);
  const userId = loginRes.body.data.id;
  return { token, userId };
}

async function createWorkspace(
  token: string,
  name: string = VALID_WORKSPACE_NAME,
): Promise<WorkspaceData> {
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

describe("GET /api/v1/workspaces/:workspaceId/members", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should return all workspace members when the requester is the owner", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      // Add member A
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe(
        "All workspace members have been fetched successfully.",
      );
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBe(2);
    });

    it("should return all workspace members when the requester is a regular member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      // Add member A
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBe(2);
    });

    it("should return members with the correct structure (id, name, email, avatarUrl, role)", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      // Add member A
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(2);

      for (const member of res.body.data) {
        expect(member).toHaveProperty("id");
        expect(member).toHaveProperty("name");
        expect(member).toHaveProperty("email");
        expect(member).toHaveProperty("avatarUrl");
        expect(member).toHaveProperty("role");
        // avatarUrl can be null
        expect(
          member.avatarUrl === null || typeof member.avatarUrl === "string",
        ).toBe(true);
      }
    });

    it("should include the requesting user in the members list", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      // Add member A
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      const ownerInList = res.body.data.find(
        (m: { id: string }) => m.id === ownerId,
      );
      expect(ownerInList).toBeDefined();
      expect(ownerInList.role).toBe("OWNER");

      const memberInList = res.body.data.find(
        (m: { id: string }) => m.id === memberId,
      );
      expect(memberInList).toBeDefined();
      expect(memberInList.role).toBe("MEMBER");
    });

    it("should return OWNERs before MEMBERs in the list", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberAId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);
      const { userId: memberBId } =
        await getAccessTokenAndUserId(TEST_MEMBER_B);

      const workspace = await createWorkspace(ownerToken);

      // Add member B first, then member A — to test that createdAt asc ordering
      // puts member A (added later) before member B within MEMBERs
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberBId,
          role: "MEMBER",
        },
      });
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberAId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.length).toBe(3);

      // OWNER should be first, then MEMBERs ordered by createdAt asc
      // (member B was added before member A, so B should come before A)
      expect(res.body.data[0].role).toBe("OWNER");
      expect(res.body.data[1].role).toBe("MEMBER");
      expect(res.body.data[1].id).toBe(memberBId);
      expect(res.body.data[2].role).toBe("MEMBER");
      expect(res.body.data[2].id).toBe(memberAId);
    });

    it("should not return members from other workspaces", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: otherUserId } =
        await getAccessTokenAndUserId(TEST_OTHER_USER);

      // Create two workspaces
      const ws1 = await createWorkspace(ownerToken, "Workspace One");
      const ws2 = await createWorkspace(ownerToken, "Workspace Two");

      // Add other user only to ws2
      await prisma.workspaceMember.create({
        data: {
          workspaceId: ws2.id,
          userId: otherUserId,
          role: "MEMBER",
        },
      });

      // Fetch members of ws1 — should only include the owner
      const res = await request
        .get(`${WORKSPACE_URL}/${ws1.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].role).toBe("OWNER");
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/members`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/members`)
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/members`)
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
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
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
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Soft-delete the user
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: workspaceId param ───────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/not-a-uuid/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/12345/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/members`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId is an invalid UUID with wrong segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Authorization: Workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: token2 } = await getAccessTokenAndUserId(TEST_OTHER_USER);

      const workspace = await createWorkspace(token1);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token2}`);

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
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token}`);

      // Middleware filters out soft-deleted workspaces → 403
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(`${WORKSPACE_URL}/${nonExistentId}/members`)
        .set("Authorization", `Bearer ${token}`);

      // Middleware checks membership first → no member record → 403
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when a user tries to access members after being removed as a member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      // Add member A
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Verify initial access works
      const resBefore = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${memberToken}`);
      expect(resBefore.status).toBe(200);

      // Remove member A
      await prisma.workspaceMember.delete({
        where: {
          workspaceId_userId: {
            workspaceId: workspace.id,
            userId: memberId,
          },
        },
      });

      // Should no longer have access
      const resAfter = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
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
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
      expect(body).not.toContain("secret");
    });

    it("should return consistent field types in the response data", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.length).toBeGreaterThan(0);
      for (const member of res.body.data) {
        expect(member).toMatchObject({
          id: expect.any(String),
          name: expect.any(String),
          email: expect.any(String),
          role: expect.any(String),
        });
        // avatarUrl can be string or null
        expect(
          member.avatarUrl === null || typeof member.avatarUrl === "string",
        ).toBe(true);
      }
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should return only the owner when the workspace has no additional members", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].role).toBe("OWNER");
      expect(res.body.data[0].id).toBe(workspace.ownerId);
    });

    it("should reflect new members immediately after they are added", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      // Check initial count (only owner)
      const resBefore = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(resBefore.body.data.length).toBe(1);

      // Add member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Check updated count
      const resAfter = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(resAfter.body.data.length).toBe(2);
    });

    it("should return member details matching the registered user data", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);

      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      const memberInList = res.body.data.find(
        (m: { id: string }) => m.id === memberId,
      );
      expect(memberInList).toBeDefined();
      expect(memberInList.name).toBe(TEST_MEMBER_A.name);
      expect(memberInList.email).toBe(TEST_MEMBER_A.email);
      expect(memberInList.role).toBe("MEMBER");
    });
  });
});
