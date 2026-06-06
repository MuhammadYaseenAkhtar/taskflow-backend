/* eslint-disable @typescript-eslint/no-explicit-any */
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

const TEST_OTHER_USER = {
  name: "Remove Other",
  email: "remove-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";
const VALID_PROJECT_NAME = "Test Project";
const NON_EXISTENT_UUID = "00000000-0000-0000-0000-000000000000";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WorkspaceData {
  id: string;
  name: string;
  ownerId: string;
}

interface ProjectData {
  id: string;
  name: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createAndLoginUser(user: {
  name: string;
  email: string;
  password: string;
}): Promise<any> {
  await request.post(REGISTER_URL).send(user).expect(201);
  return request.post(LOGIN_URL).send({
    email: user.email,
    password: user.password,
  });
}

function extractTokenFromCookies(response: any): string {
  const cookies = response.get("Set-Cookie") as unknown as string[];
  const accessCookie = cookies.find((c: string) =>
    c.startsWith("accessToken="),
  );
  if (!accessCookie) throw new Error("No access token cookie found");
  return accessCookie.split(";")[0].replace("accessToken=", "");
}

async function getAccessToken(
  user: { name: string; email: string; password: string } = TEST_OWNER,
): Promise<string> {
  const loginRes = await createAndLoginUser(user);
  return extractTokenFromCookies(loginRes);
}

async function getAccessTokenAndUserId(
  user: { name: string; email: string; password: string } = TEST_OWNER,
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

async function createProject(
  token: string,
  workspaceId: string,
  name: string = VALID_PROJECT_NAME,
): Promise<ProjectData> {
  const res = await request
    .post(`${WORKSPACE_URL}/${workspaceId}/projects`)
    .set("Authorization", `Bearer ${token}`)
    .send({ name })
    .expect(201);

  return res.body.data;
}

async function addMemberToWorkspace(
  workspaceId: string,
  userId: string,
): Promise<void> {
  await prisma.workspaceMember.create({
    data: {
      workspaceId,
      userId,
      role: "MEMBER",
    },
  });
}

function projectMembersUrl(workspaceId: string, projectId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects/${projectId}/members`;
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

describe("DELETE /api/v1/workspaces/:workspaceId/projects/:projectId/members/:userId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should remove a member from a project successfully", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Assign the member to the project
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeNull();
      expect(res.body.message).toContain(memberId);

      // Verify the member is removed from the project in DB
      const membership = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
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
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });

    it("should unassign tasks in the project that were assigned to the removed member", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      // Create a task assigned to the member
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
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Verify the task's assigneeId is null
      const tasks = await prisma.task.findMany({
        where: { projectId: project.id },
      });
      expect(tasks.length).toBe(1);
      expect(tasks[0].assigneeId).toBeNull();
    });

    it("should not affect tasks assigned to the same user in other projects", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const projectA = await createProject(
        ownerToken,
        workspace.id,
        "Project A",
      );
      const projectB = await createProject(
        ownerToken,
        workspace.id,
        "Project B",
      );

      await addMemberToWorkspace(workspace.id, memberId);

      // Assign member to both projects
      await prisma.projectMember.createMany({
        data: [
          { projectId: projectA.id, userId: memberId },
          { projectId: projectB.id, userId: memberId },
        ],
      });

      // Create tasks in both projects assigned to the member
      await prisma.task.create({
        data: {
          projectId: projectA.id,
          createdById: ownerId,
          assigneeId: memberId,
          title: "Task in Project A",
        },
      });
      await prisma.task.create({
        data: {
          projectId: projectB.id,
          createdById: ownerId,
          assigneeId: memberId,
          title: "Task in Project B",
        },
      });

      // Remove member from projectA only
      await request
        .delete(`${projectMembersUrl(workspace.id, projectA.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Verify member is removed from projectA
      const memberInA = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: projectA.id,
            userId: memberId,
          },
        },
      });
      expect(memberInA).toBeNull();

      // Verify member still exists in projectB
      const memberInB = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: projectB.id,
            userId: memberId,
          },
        },
      });
      expect(memberInB).not.toBeNull();

      // Verify task in projectA is unassigned
      const tasksA = await prisma.task.findMany({
        where: { projectId: projectA.id },
      });
      expect(tasksA[0].assigneeId).toBeNull();

      // Verify task in projectB is still assigned
      const tasksB = await prisma.task.findMany({
        where: { projectId: projectB.id },
      });
      expect(tasksB[0].assigneeId).toBe(memberId);
    });
  });

  // ─── Not found ───────────────────────────────────────────────────────────

  describe("not found", () => {
    it("should return 404 when the project does not exist", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .delete(
          `${WORKSPACE_URL}/${workspace.id}/projects/${NON_EXISTENT_UUID}/members/${memberId}`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      // Soft-delete the project
      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the user is not assigned to the project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Member exists in workspace but is NOT assigned to the project
      await addMemberToWorkspace(workspace.id, memberId);

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not a member of this project/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.delete(
        `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members/${NON_EXISTENT_UUID}`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members/${NON_EXISTENT_UUID}`,
        )
        .set("Authorization", "Bearer invalid-token-here");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members/${NON_EXISTENT_UUID}`,
        )
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        );

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Cookie", `accessToken=${ownerToken}`);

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
        .delete(
          `${projectMembersUrl(workspace.id, NON_EXISTENT_UUID)}/${NON_EXISTENT_UUID}`,
        )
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
        .delete(
          `${projectMembersUrl(workspace.id, NON_EXISTENT_UUID)}/${NON_EXISTENT_UUID}`,
        )
        .set("Authorization", `Bearer ${token}`);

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
        .delete(
          `${WORKSPACE_URL}/not-a-uuid/projects/${NON_EXISTENT_UUID}/members/${memberId}`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when projectId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);
      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .delete(
          `${WORKSPACE_URL}/${workspace.id}/projects/not-a-uuid/members/${memberId}`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when userId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/not-a-uuid`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .delete(
          `${WORKSPACE_URL}/12345/projects/${NON_EXISTENT_UUID}/members/${NON_EXISTENT_UUID}`,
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
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const res = await request
        .delete(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members/${memberId}`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to remove another member from a project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      // Member tries to remove themselves — should fail (not owner)
      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied|Forbidden|not .*owner/i);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should allow the owner to remove themselves from a project", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Owner assigns themselves to the project
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: ownerId },
      });

      const res = await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${ownerId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify owner is no longer a project member
      const membership = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: ownerId,
          },
        },
      });
      expect(membership).toBeNull();
    });

    it("should reflect the removal in the members list immediately", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      // Verify member is in the list before removal
      const beforeRes = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(beforeRes.body.data.length).toBe(1);

      // Remove the member
      await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      // Verify member is no longer in the list
      const afterRes = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);
      expect(afterRes.body.data.length).toBe(0);
    });

    it("should allow reassigning a removed member back to the project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      // Remove
      await request
        .delete(`${projectMembersUrl(workspace.id, project.id)}/${memberId}`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      // Reassign — should succeed
      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(201);
    });
  });
});
