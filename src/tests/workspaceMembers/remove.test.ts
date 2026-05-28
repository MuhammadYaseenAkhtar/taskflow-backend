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
  name: "Remove Owner",
  email: "remove-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Remove Member",
  email: "remove-member@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_TWO = {
  name: "Remove Member Two",
  email: "remove-member-two@example.com",
  password: "securepassword123",
};

const TEST_OTHER_USER = {
  name: "Remove Other",
  email: "remove-other@example.com",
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

async function addMemberToWorkspace(
  workspaceId: string,
  userId: string,
  role: "OWNER" | "MEMBER" = "MEMBER",
) {
  return prisma.workspaceMember.create({
    data: {
      workspaceId,
      userId,
      role,
    },
  });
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

describe("DELETE /api/v1/workspaces/:workspaceId/members/:userId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should remove a member successfully when the requester is the owner", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeNull();
      expect(res.body.message).toContain(memberId);

      // Verify the member is actually removed from the DB
      const membership = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: workspace.id,
            userId: memberId,
          },
        },
      });
      expect(membership).toBeNull();
    });

    it("should return the correct ApiResponse envelope on success", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });

    it("should remove the member's project memberships scoped to the workspace", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Create a project in the workspace and add the member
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

      // Verify the project member exists before removal
      const beforeProjectMember = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: memberId,
          },
        },
      });
      expect(beforeProjectMember).not.toBeNull();

      // Remove the member
      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Verify project membership is removed
      const afterProjectMember = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: memberId,
          },
        },
      });
      expect(afterProjectMember).toBeNull();
    });

    it("should unassign tasks assigned to the removed member (scoped to workspace)", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Create a project and a task assigned to the member
      const project = await prisma.project.create({
        data: {
          workspaceId: workspace.id,
          createdById: ownerId,
          name: "Test Project",
        },
      });

      await prisma.task.create({
        data: {
          projectId: project.id,
          createdById: ownerId,
          assigneeId: memberId,
          title: "Task assigned to member",
        },
      });

      // Remove the member
      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Verify the task's assigneeId is null
      const tasks = await prisma.task.findMany({
        where: { projectId: project.id },
      });
      expect(tasks.length).toBe(1);
      expect(tasks[0].assigneeId).toBeNull();
    });

    it("should not affect the member's data in other workspaces", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      // Create two workspaces — add the member to both
      const ws1 = await createWorkspace(ownerToken, "Workspace One");
      await addMemberToWorkspace(ws1.id, memberId, "MEMBER");

      const ws2 = await createWorkspace(ownerToken, "Workspace Two");
      await addMemberToWorkspace(ws2.id, memberId, "MEMBER");

      // Create a project in each workspace with the member
      const project1 = await prisma.project.create({
        data: {
          workspaceId: ws1.id,
          createdById: ownerId,
          name: "Project 1",
        },
      });
      await prisma.projectMember.create({
        data: { projectId: project1.id, userId: memberId },
      });

      const project2 = await prisma.project.create({
        data: {
          workspaceId: ws2.id,
          createdById: ownerId,
          name: "Project 2",
        },
      });
      await prisma.projectMember.create({
        data: { projectId: project2.id, userId: memberId },
      });

      // Create tasks in both workspaces assigned to the member
      await prisma.task.create({
        data: {
          projectId: project1.id,
          createdById: ownerId,
          assigneeId: memberId,
          title: "Task 1",
        },
      });
      await prisma.task.create({
        data: {
          projectId: project2.id,
          createdById: ownerId,
          assigneeId: memberId,
          title: "Task 2",
        },
      });

      // Remove member from ws1 only
      await request
        .delete(`${WORKSPACE_URL}/${ws1.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Verify member is removed from ws1
      const memberInWs1 = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: ws1.id,
            userId: memberId,
          },
        },
      });
      expect(memberInWs1).toBeNull();

      // Verify member still exists in ws2
      const memberInWs2 = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: ws2.id,
            userId: memberId,
          },
        },
      });
      expect(memberInWs2).not.toBeNull();

      // Verify project membership in ws1 is removed
      const pm1 = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project1.id,
            userId: memberId,
          },
        },
      });
      expect(pm1).toBeNull();

      // Verify project membership in ws2 is still intact
      const pm2 = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project2.id,
            userId: memberId,
          },
        },
      });
      expect(pm2).not.toBeNull();

      // Verify task in ws1 is unassigned
      const tasks1 = await prisma.task.findMany({
        where: { projectId: project1.id },
      });
      expect(tasks1[0].assigneeId).toBeNull();

      // Verify task in ws2 is still assigned
      const tasks2 = await prisma.task.findMany({
        where: { projectId: project2.id },
      });
      expect(tasks2[0].assigneeId).toBe(memberId);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.delete(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/members/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/members/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Cookie", `accessToken=${ownerToken}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Active user ─────────────────────────────────────────────────────────

  describe("active user", () => {
    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Suspend the owner's account
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Soft-delete the owner's account
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: params", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const res = await request
        .delete(`${WORKSPACE_URL}/not-a-uuid/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when userId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/not-a-uuid`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when both IDs are invalid", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .delete(`${WORKSPACE_URL}/bad-id-1/members/bad-id-2`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      // Should have at least 2 validation errors (one for each param)
      expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const res = await request
        .delete(`${WORKSPACE_URL}/12345/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/members/${memberId}`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when userId has valid UUID format but extra characters", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .delete(
          `${WORKSPACE_URL}/${workspace.id}/members/00000000-0000-0000-0000-000000000000-extra`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the requester is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } =
        await getAccessTokenAndUserId(TEST_OTHER_USER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Other user (not a member) tries to remove a member
      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(`${WORKSPACE_URL}/${nonExistentId}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner only ───────────────────────────────────────────

  describe("authorization: owner only", () => {
    it("should return 403 when a regular member tries to remove another member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);
      const { userId: memberTwoId } =
        await getAccessTokenAndUserId(TEST_MEMBER_TWO);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");
      await addMemberToWorkspace(workspace.id, memberTwoId, "MEMBER");

      // Member (not owner) tries to remove another member
      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberTwoId}`)
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied|Forbidden|not .*owner/i);
    });
  });

  // ─── Owner protection ────────────────────────────────────────────────────

  describe("owner protection", () => {
    it("should return 400 when the owner tries to remove themselves", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);

      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${ownerId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/cannot remove themselves/i);
    });

    it("should return 400 when the owner tries to remove another owner (DB-injected OWNER record)", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: fakeOwnerId } =
        await getAccessTokenAndUserId(TEST_OTHER_USER);

      const workspace = await createWorkspace(ownerToken);

      // Inject a second OWNER record directly via the DB
      await addMemberToWorkspace(workspace.id, fakeOwnerId, "OWNER");

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${fakeOwnerId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/owner.*cannot.*removed/i);

      // Verify the second owner still exists in the DB
      const membership = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: workspace.id,
            userId: fakeOwnerId,
          },
        },
      });
      expect(membership).not.toBeNull();
      expect(membership!.role).toBe("OWNER");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should return 404 when the target user is not a workspace member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: nonMemberId } =
        await getAccessTokenAndUserId(TEST_OTHER_USER);

      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${nonMemberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not a member/i);
    });

    it("should reflect the removal in the members list immediately", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Verify member is in the list before removal
      const beforeRes = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(beforeRes.body.data.length).toBe(2);

      // Remove the member
      await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Verify member is no longer in the list
      const afterRes = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(afterRes.body.data.length).toBe(1);
      expect(afterRes.body.data[0].role).toBe("OWNER");
    });

    it("should not expose sensitive data like passwordHash in the response", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const res = await request
        .delete(`${WORKSPACE_URL}/${workspace.id}/members/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });
});
