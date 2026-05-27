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
  name: "Delete Test User",
  email: "delete-test@example.com",
  password: "securepassword123",
};

const TEST_USER_2 = {
  name: "Delete Other User",
  email: "delete-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "My Project";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TestUser {
  name: string;
  email: string;
  password: string;
}

interface WorkspaceResponse {
  id: string;
  name: string;
  ownerId: string;
}

// interface LoginResponse {
//   body: {
//     data: {
//       id: string;
//     };
//   };
// }

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractTokenFromCookies(response: any): string {
  const cookies = response.get("Set-Cookie") as unknown as string[];
  const accessCookie = cookies.find((c: string) =>
    c.startsWith("accessToken="),
  );
  if (!accessCookie) throw new Error("No access token cookie found");
  return accessCookie.split(";")[0].replace("accessToken=", "");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function createAndLoginUser(user: TestUser): Promise<any> {
  await request.post(REGISTER_URL).send(user).expect(201);
  return request.post(LOGIN_URL).send({
    email: user.email,
    password: user.password,
  });
}

async function getAccessToken(user: TestUser = TEST_USER): Promise<string> {
  const loginRes = await createAndLoginUser(user);
  return extractTokenFromCookies(loginRes);
}

async function getAccessTokenAndUserId(
  user: TestUser = TEST_USER,
): Promise<{ token: string; userId: string }> {
  const loginRes = await createAndLoginUser(user);
  const token = extractTokenFromCookies(loginRes);
  const userId = loginRes.body.data.id;
  return { token, userId };
}

async function createWorkspace(
  token: string,
  name: string = VALID_WORKSPACE_NAME,
): Promise<WorkspaceResponse> {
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

describe("DELETE /api/v1/workspaces/:workspaceId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should delete the workspace and return 200 with success message", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Workspace has been deleted successfully.");
      expect(res.body.data).toBeNull();
    });

    it("should soft-delete the workspace in the database (deletedAt is set)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbWorkspace = await prisma.workspace.findUnique({
        where: { id: workspace.id },
      });
      expect(dbWorkspace).toBeDefined();
      expect(dbWorkspace!.deletedAt).not.toBeNull();
      expect(dbWorkspace!.deletedAt!.getTime()).toBeGreaterThan(
        Date.now() - 5000,
      );
    });

    it("should preserve the workspace name and ownerId after soft-delete", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbWorkspace = await prisma.workspace.findUnique({
        where: { id: workspace.id },
      });
      expect(dbWorkspace!.name).toBe(VALID_WORKSPACE_NAME);
      expect(dbWorkspace!.ownerId).toBe(workspace.ownerId);
    });

    it("should no longer appear in the GET list endpoint after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const listRes = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toBeInstanceOf(Array);
      expect(listRes.body.data.length).toBe(0);
    });

    it("should no longer appear in the GET by ID endpoint after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const getRes = await request
        .get(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      // Middleware checks workspace.deletedAt === null in getMember,
      // so the owner is no longer considered a member → 403
      expect(getRes.status).toBe(403);
      expect(getRes.body.success).toBe(false);
    });

    it("should allow creating a new workspace with the same name after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Create again with the same name — should succeed
      const newRes = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME })
        .expect(201);

      expect(newRes.body.data.name).toBe(VALID_WORKSPACE_NAME);
      expect(newRes.body.data.id).not.toBe(workspace.id);
    });
  });

  // ─── Database cascade: Workspace members ─────────────────────────────────

  describe("database cascade: workspace members", () => {
    it("should hard-delete all workspace member records after deletion", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_USER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_USER_2);

      const workspace = await createWorkspace(ownerToken);

      // Add User 2 as a regular member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Verify two members exist before deletion
      const membersBefore = await prisma.workspaceMember.findMany({
        where: { workspaceId: workspace.id },
      });
      expect(membersBefore.length).toBe(2);

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      const membersAfter = await prisma.workspaceMember.findMany({
        where: { workspaceId: workspace.id },
      });
      expect(membersAfter.length).toBe(0);
    });

    it("should not affect other workspaces' members when deleting one workspace", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_USER);
      const { userId: userId2 } = await getAccessTokenAndUserId(TEST_USER_2);

      // User 1 creates two workspaces
      const ws1 = await createWorkspace(token1, "Workspace Alpha");
      const ws2 = await createWorkspace(token1, "Workspace Beta");

      // Add User 2 as a member of both workspaces
      await prisma.workspaceMember.create({
        data: {
          workspaceId: ws1.id,
          userId: userId2,
          role: "MEMBER",
        },
      });
      await prisma.workspaceMember.create({
        data: {
          workspaceId: ws2.id,
          userId: userId2,
          role: "MEMBER",
        },
      });

      // Delete ws1
      await request
        .delete(`${WORKSPACE_URL}/${ws1.id}`)
        .set("Authorization", `Bearer ${token1}`)
        .expect(200);

      // ws2 members should remain intact
      const ws2Members = await prisma.workspaceMember.findMany({
        where: { workspaceId: ws2.id },
      });
      expect(ws2Members.length).toBe(2);
    });
  });

  // ─── Database cascade: Invites ───────────────────────────────────────────

  describe("database cascade: invites", () => {
    it("should cancel and soft-delete PENDING invites after deletion", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);

      const workspace = await createWorkspace(ownerToken);

      // Create a PENDING invite
      const invite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "invited@example.com",
          token: "test-pending-token-1",
          status: "PENDING",
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      const dbInvite = await prisma.invite.findUnique({
        where: { id: invite.id },
      });
      expect(dbInvite).toBeDefined();
      expect(dbInvite!.status).toBe("CANCELLED");
      expect(dbInvite!.deletedAt).not.toBeNull();
    });

    it("should soft-delete non-PENDING invites (ACCEPTED, EXPIRED, CANCELLED) without changing status", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);

      const workspace = await createWorkspace(ownerToken);

      // Create invites with different statuses
      const acceptedInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "accepted@example.com",
          token: "test-accepted-token",
          status: "ACCEPTED",
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      const expiredInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "expired@example.com",
          token: "test-expired-token",
          status: "EXPIRED",
          expiresAt: new Date(Date.now() - 86400000),
        },
      });

      const cancelledInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "cancelled@example.com",
          token: "test-cancelled-token",
          status: "CANCELLED",
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      // ACCEPTED invite — should be soft-deleted but status unchanged
      const dbAccepted = await prisma.invite.findUnique({
        where: { id: acceptedInvite.id },
      });
      expect(dbAccepted!.deletedAt).not.toBeNull();
      expect(dbAccepted!.status).toBe("ACCEPTED");

      // EXPIRED invite — should be soft-deleted but status unchanged
      const dbExpired = await prisma.invite.findUnique({
        where: { id: expiredInvite.id },
      });
      expect(dbExpired!.deletedAt).not.toBeNull();
      expect(dbExpired!.status).toBe("EXPIRED");

      // CANCELLED invite — should be soft-deleted but status unchanged
      const dbCancelled = await prisma.invite.findUnique({
        where: { id: cancelledInvite.id },
      });
      expect(dbCancelled!.deletedAt).not.toBeNull();
      expect(dbCancelled!.status).toBe("CANCELLED");
    });
  });

  // ─── Database cascade: Projects and tasks ────────────────────────────────

  describe("database cascade: projects and tasks", () => {
    it("should soft-delete all projects in the workspace after deletion", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);

      const workspace = await createWorkspace(ownerToken);

      // Create two projects
      const project1 = await prisma.project.create({
        data: {
          workspaceId: workspace.id,
          createdById: ownerId,
          name: "Project Alpha",
        },
      });
      const project2 = await prisma.project.create({
        data: {
          workspaceId: workspace.id,
          createdById: ownerId,
          name: "Project Beta",
        },
      });

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      const dbProject1 = await prisma.project.findUnique({
        where: { id: project1.id },
      });
      const dbProject2 = await prisma.project.findUnique({
        where: { id: project2.id },
      });

      expect(dbProject1!.deletedAt).not.toBeNull();
      expect(dbProject2!.deletedAt).not.toBeNull();
    });

    it("should hard-delete all project member records after deletion", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_USER_2);

      const workspace = await createWorkspace(ownerToken);

      // Create a project and add a member
      const project = await prisma.project.create({
        data: {
          workspaceId: workspace.id,
          createdById: ownerId,
          name: "Test Project",
        },
      });

      await prisma.projectMember.create({
        data: {
          projectId: project.id,
          userId: memberId,
        },
      });

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      const projectMembers = await prisma.projectMember.findMany({
        where: { projectId: project.id },
      });
      expect(projectMembers.length).toBe(0);
    });

    it("should soft-delete all tasks in the workspace's projects after deletion", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);

      const workspace = await createWorkspace(ownerToken);

      // Create a project and tasks
      const project = await prisma.project.create({
        data: {
          workspaceId: workspace.id,
          createdById: ownerId,
          name: "Test Project",
        },
      });

      const task1 = await prisma.task.create({
        data: {
          projectId: project.id,
          createdById: ownerId,
          title: "Task 1",
        },
      });

      const task2 = await prisma.task.create({
        data: {
          projectId: project.id,
          createdById: ownerId,
          title: "Task 2",
        },
      });

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      const dbTask1 = await prisma.task.findUnique({
        where: { id: task1.id },
      });
      const dbTask2 = await prisma.task.findUnique({
        where: { id: task2.id },
      });

      expect(dbTask1!.deletedAt).not.toBeNull();
      expect(dbTask2!.deletedAt).not.toBeNull();
    });

    it("should not affect other workspaces' projects, tasks, or members when deleting one workspace", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);

      // Create two workspaces
      const ws1 = await createWorkspace(ownerToken, "Workspace One");
      const ws2 = await createWorkspace(ownerToken, "Workspace Two");

      // Create a project in each workspace
      const project2 = await prisma.project.create({
        data: {
          workspaceId: ws2.id,
          createdById: ownerId,
          name: "Protected Project",
        },
      });

      const task2 = await prisma.task.create({
        data: {
          projectId: project2.id,
          createdById: ownerId,
          title: "Protected Task",
        },
      });

      // Delete ws1
      await request
        .delete(`${WORKSPACE_URL}/${ws1.id}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      // ws2 data should remain untouched
      const dbProject2 = await prisma.project.findUnique({
        where: { id: project2.id },
      });
      expect(dbProject2!.deletedAt).toBeNull();
      expect(dbProject2!.name).toBe("Protected Project");

      const dbTask2 = await prisma.task.findUnique({
        where: { id: task2.id },
      });
      expect(dbTask2!.deletedAt).toBeNull();
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.delete(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .delete(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`)
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .delete(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000`)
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
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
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
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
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
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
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
        .delete(`${WORKSPACE_URL}/not-a-uuid`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(`${WORKSPACE_URL}/12345`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId is an invalid UUID with wrong segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Authorization: Workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_USER);
      const { token: token2 } = await getAccessTokenAndUserId(TEST_USER_2);

      const workspace = await createWorkspace(token1);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token2}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is already soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Soft-delete the workspace directly
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      // requireWorkspaceMember filters out soft-deleted workspaces
      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(`${WORKSPACE_URL}/${nonExistentId}`)
        .set("Authorization", `Bearer ${token}`);

      // Middleware checks membership first — no member record → 403
      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the user is no longer a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_USER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_USER_2);

      const workspace = await createWorkspace(ownerToken);

      // Add User 2 as a member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Remove User 2 as a member
      await prisma.workspaceMember.delete({
        where: {
          workspaceId_userId: {
            workspaceId: workspace.id,
            userId: memberId,
          },
        },
      });

      // User 2 should no longer have access
      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: Owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to delete the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_USER);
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

      // User B (MEMBER, not OWNER) tries to delete
      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });

    it("should return 403 when another workspace owner (but not the owner of this workspace) tries to delete", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_USER);
      const { token: token2, userId: userId2 } =
        await getAccessTokenAndUserId(TEST_USER_2);

      // User 1 creates a workspace
      const workspace = await createWorkspace(token1);

      // Make User 2 a member but not owner
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: userId2,
          role: "MEMBER",
        },
      });

      // User 2 (MEMBER, not OWNER) tries to delete
      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token2}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });
  });

  // ─── Response structure ──────────────────────────────────────────────────

  describe("response structure", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
      expect(body).not.toContain("secret");
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeNull();
      expect(res.body).not.toHaveProperty("errors");
      expect(res.body).not.toHaveProperty("meta");
    });

    it("should return data as null (not an empty object) in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data).toBeNull();
      // Ensure it's genuinely null, not undefined or an empty object
      expect(Object.is(res.body.data, null)).toBe(true);
    });

    it("should return appropriate error envelope on validation failure", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(`${WORKSPACE_URL}/not-a-uuid`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.body).toHaveProperty("success", false);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("errors");
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should not affect other workspaces when deleting one workspace", async () => {
      const token = await getAccessToken();

      const ws1 = await createWorkspace(token, "Workspace Alpha");
      const ws2 = await createWorkspace(token, "Workspace Beta");

      // Delete Alpha
      await request
        .delete(`${WORKSPACE_URL}/${ws1.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Beta should remain accessible
      const betaRes = await request
        .get(`${WORKSPACE_URL}/${ws2.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(betaRes.status).toBe(200);
      expect(betaRes.body.data.name).toBe("Workspace Beta");
    });

    it("should handle deletion when workspace has no projects, tasks, or invites (minimal scenario)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Delete a workspace that has no additional related data
      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("should allow the owner to delete the workspace and still keep their user account active", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // User should still be able to authenticate and make requests
      const listRes = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(listRes.status).toBe(200);
    });

    it("should handle deletion when workspace has multiple members, multiple projects, and multiple tasks", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_USER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_USER_2);

      const workspace = await createWorkspace(ownerToken);

      // Add a member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Create multiple projects with multiple tasks
      for (let p = 1; p <= 2; p++) {
        const project = await prisma.project.create({
          data: {
            workspaceId: workspace.id,
            createdById: ownerId,
            name: `Project ${p}`,
          },
        });

        // Add member to project
        await prisma.projectMember.create({
          data: {
            projectId: project.id,
            userId: memberId,
          },
        });

        // Create tasks in this project
        for (let t = 1; t <= 3; t++) {
          await prisma.task.create({
            data: {
              projectId: project.id,
              createdById: ownerId,
              title: `Task ${t} in Project ${p}`,
            },
          });
        }
      }

      // Create a PENDING invite
      await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "invited@example.com",
          token: "test-comprehensive-token",
          status: "PENDING",
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      // Delete the workspace — should succeed with all related data
      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify all data is cleaned up
      const workspaceDb = await prisma.workspace.findUnique({
        where: { id: workspace.id },
      });
      expect(workspaceDb!.deletedAt).not.toBeNull();

      const members = await prisma.workspaceMember.findMany({
        where: { workspaceId: workspace.id },
      });
      expect(members.length).toBe(0);

      const projects = await prisma.project.findMany({
        where: { workspaceId: workspace.id },
      });
      expect(projects.length).toBe(2);
      for (const project of projects) {
        expect(project.deletedAt).not.toBeNull();

        const projectMembers = await prisma.projectMember.findMany({
          where: { projectId: project.id },
        });
        expect(projectMembers.length).toBe(0);

        const tasks = await prisma.task.findMany({
          where: { projectId: project.id },
        });
        expect(tasks.length).toBe(3);
        for (const task of tasks) {
          expect(task.deletedAt).not.toBeNull();
        }
      }
    });
  });
});
