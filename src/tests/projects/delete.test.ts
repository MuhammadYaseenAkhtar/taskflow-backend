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
  name: "Delete Owner",
  email: "delete-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Delete Member",
  email: "delete-member@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "Delete Other User",
  email: "delete-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";
const VALID_PROJECT_NAME = "My Project";
const VALID_DESCRIPTION = "A project for testing purposes";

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

interface ProjectData {
  id: string;
  name: string;
  description: string | null;
  workspaceId: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createAndLoginUser(user: TestUser): Promise<any> {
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

function projectUrl(workspaceId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects`;
}

function projectByIdUrl(workspaceId: string, projectId: string): string {
  return `${projectUrl(workspaceId)}/${projectId}`;
}

async function createProject(
  token: string,
  workspaceId: string,
  name: string = VALID_PROJECT_NAME,
  description?: string,
): Promise<ProjectData> {
  const body: Record<string, string> = { name };
  if (description !== undefined) {
    body.description = description;
  }

  const res = await request
    .post(projectUrl(workspaceId))
    .set("Authorization", `Bearer ${token}`)
    .send(body)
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

describe("DELETE /api/v1/workspaces/:workspaceId/projects/:projectId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should delete the project and return 200 with success message", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Project has been deleted successfully.");
      expect(res.body.data).toBeNull();
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeNull();
      expect(res.body).not.toHaveProperty("errors");
      expect(res.body).not.toHaveProperty("meta");
    });

    it("should return data as null in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(Object.is(res.body.data, null)).toBe(true);
    });
  });

  // ─── Database state ──────────────────────────────────────────────────────

  describe("database state", () => {
    it("should soft-delete the project in the database (deletedAt is set)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbProject = await prisma.project.findUnique({
        where: { id: project.id },
      });
      expect(dbProject).toBeDefined();
      expect(dbProject!.deletedAt).not.toBeNull();
      expect(dbProject!.deletedAt!.getTime()).toBeGreaterThan(
        Date.now() - 5000,
      );
    });

    it("should preserve the project name, description, workspaceId, and createdById after soft-delete", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbProject = await prisma.project.findUnique({
        where: { id: project.id },
      });
      expect(dbProject!.name).toBe(VALID_PROJECT_NAME);
      expect(dbProject!.description).toBe(VALID_DESCRIPTION);
      expect(dbProject!.workspaceId).toBe(workspace.id);
      expect(dbProject!.createdById).toBe(workspace.ownerId);
    });

    it("should no longer appear in the GET list endpoint after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const projectAlpha = await createProject(
        token,
        workspace.id,
        "Project Alpha",
      );
      await createProject(token, workspace.id, "Project Beta");

      // Delete Project Alpha
      await request
        .delete(projectByIdUrl(workspace.id, projectAlpha.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const listRes = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toBeInstanceOf(Array);
      expect(listRes.body.data.length).toBe(1);
      expect(listRes.body.data[0].name).toBe("Project Beta");
    });

    it("should no longer appear in the GET by ID endpoint after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const getRes = await request
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(getRes.status).toBe(404);
      expect(getRes.body.success).toBe(false);
      expect(getRes.body.message).toMatch(/not found/i);
    });

    it("should allow creating a new project with the same name after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
      );

      await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Create again with the same name — should succeed
      const newRes = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME })
        .expect(201);

      expect(newRes.body.data.name).toBe(VALID_PROJECT_NAME);
      expect(newRes.body.data.id).not.toBe(project.id);
    });
  });

  // ─── Database cascade: tasks ─────────────────────────────────────────────

  describe("database cascade: tasks", () => {
    it("should soft-delete all tasks belonging to the project", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Create tasks in the project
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
        .delete(projectByIdUrl(workspace.id, project.id))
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

    it("should not affect tasks in other projects when deleting one project", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);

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

      // Create a task in Project A
      const taskA = await prisma.task.create({
        data: {
          projectId: projectA.id,
          createdById: ownerId,
          title: "Task in Project A",
        },
      });

      // Create a task in Project B
      const taskB = await prisma.task.create({
        data: {
          projectId: projectB.id,
          createdById: ownerId,
          title: "Task in Project B",
        },
      });

      // Delete Project A
      await request
        .delete(projectByIdUrl(workspace.id, projectA.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      // Project A's task should be soft-deleted
      const dbTaskA = await prisma.task.findUnique({
        where: { id: taskA.id },
      });
      expect(dbTaskA!.deletedAt).not.toBeNull();

      // Project B's task should remain untouched
      const dbTaskB = await prisma.task.findUnique({
        where: { id: taskB.id },
      });
      expect(dbTaskB!.deletedAt).toBeNull();
    });
  });

  // ─── Database cascade: project members ───────────────────────────────────

  describe("database cascade: project members", () => {
    it("should hard-delete all project member records after deletion", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Add a member to the project
      await prisma.projectMember.create({
        data: {
          projectId: project.id,
          userId: memberId,
        },
      });

      // Verify member exists before deletion
      const membersBefore = await prisma.projectMember.findMany({
        where: { projectId: project.id },
      });
      expect(membersBefore.length).toBe(1);

      await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      const membersAfter = await prisma.projectMember.findMany({
        where: { projectId: project.id },
      });
      expect(membersAfter.length).toBe(0);
    });

    it("should not affect members of other projects when deleting one project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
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

      // Add member to both projects
      await prisma.projectMember.create({
        data: { projectId: projectA.id, userId: memberId },
      });
      await prisma.projectMember.create({
        data: { projectId: projectB.id, userId: memberId },
      });

      // Delete Project A
      await request
        .delete(projectByIdUrl(workspace.id, projectA.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      // Project A members should be gone
      const membersA = await prisma.projectMember.findMany({
        where: { projectId: projectA.id },
      });
      expect(membersA.length).toBe(0);

      // Project B members should remain intact
      const membersB = await prisma.projectMember.findMany({
        where: { projectId: projectB.id },
      });
      expect(membersB.length).toBe(1);
    });
  });

  // ─── Not found ───────────────────────────────────────────────────────────

  describe("not found", () => {
    it("should return 404 when the project ID does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(projectByIdUrl(workspace.id, nonExistentId))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      // Soft-delete the project
      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when a project from a different workspace is accessed", async () => {
      const token = await getAccessToken();
      const ws1 = await createWorkspace(token, "Workspace One");
      const ws2 = await createWorkspace(token, "Workspace Two");

      const projectInWs1 = await createProject(token, ws1.id, "WS1 Project");

      const res = await request
        .delete(projectByIdUrl(ws2.id, projectInWs1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.delete(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        );

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Cookie", `accessToken=${token}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Active user ─────────────────────────────────────────────────────────

  describe("active user", () => {
    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: params", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/not-a-uuid/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when projectId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/not-a-uuid`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/12345/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when projectId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-00000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when both workspaceId and projectId are invalid", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(`${WORKSPACE_URL}/bad-uuid/projects/bad-uuid-2`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } = await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(`${WORKSPACE_URL}/${nonExistentId}/projects/${nonExistentId}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to delete a project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      // Add member as a regular MEMBER
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash or token in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle deletion when project has no tasks or members (minimal scenario)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("should handle deletion when project has multiple members, multiple tasks", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Add multiple members to the project
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: ownerId },
      });

      // Create multiple tasks in the project
      for (let t = 1; t <= 3; t++) {
        await prisma.task.create({
          data: {
            projectId: project.id,
            createdById: ownerId,
            title: `Task ${t}`,
          },
        });
      }

      const res = await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify all data is cleaned up
      const dbProject = await prisma.project.findUnique({
        where: { id: project.id },
      });
      expect(dbProject!.deletedAt).not.toBeNull();

      const members = await prisma.projectMember.findMany({
        where: { projectId: project.id },
      });
      expect(members.length).toBe(0);

      const tasks = await prisma.task.findMany({
        where: { projectId: project.id },
      });
      expect(tasks.length).toBe(3);
      for (const task of tasks) {
        expect(task.deletedAt).not.toBeNull();
      }
    });

    it("should not affect other projects in the same workspace when deleting one project", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      // Create two projects
      const projectToDelete = await createProject(
        ownerToken,
        workspace.id,
        "Project To Delete",
      );
      const projectToKeep = await createProject(
        ownerToken,
        workspace.id,
        "Project To Keep",
      );

      // Add member and tasks to both projects
      await prisma.projectMember.create({
        data: { projectId: projectToDelete.id, userId: memberId },
      });
      await prisma.projectMember.create({
        data: { projectId: projectToKeep.id, userId: memberId },
      });

      await prisma.task.create({
        data: {
          projectId: projectToDelete.id,
          createdById: ownerId,
          title: "Task in delete project",
        },
      });
      await prisma.task.create({
        data: {
          projectId: projectToKeep.id,
          createdById: ownerId,
          title: "Task in keep project",
        },
      });

      // Delete one project
      await request
        .delete(projectByIdUrl(workspace.id, projectToDelete.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .expect(200);

      // Deleted project should have deletedAt set
      const dbDeleted = await prisma.project.findUnique({
        where: { id: projectToDelete.id },
      });
      expect(dbDeleted!.deletedAt).not.toBeNull();

      // Kept project should remain untouched
      const dbKept = await prisma.project.findUnique({
        where: { id: projectToKeep.id },
      });
      expect(dbKept!.deletedAt).toBeNull();
      expect(dbKept!.name).toBe("Project To Keep");

      // Kept project's members should remain
      const keptMembers = await prisma.projectMember.findMany({
        where: { projectId: projectToKeep.id },
      });
      expect(keptMembers.length).toBe(1);

      // Kept project's tasks should remain
      const keptTasks = await prisma.task.findMany({
        where: { projectId: projectToKeep.id },
      });
      expect(keptTasks.length).toBe(1);
      expect(keptTasks[0].deletedAt).toBeNull();
    });

    it("should handle concurrent deletion requests gracefully", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      // Fire two delete requests simultaneously
      const [res1, res2] = await Promise.all([
        request
          .delete(projectByIdUrl(workspace.id, project.id))
          .set("Authorization", `Bearer ${token}`),
        request
          .delete(projectByIdUrl(workspace.id, project.id))
          .set("Authorization", `Bearer ${token}`),
      ]);

      // At least one must succeed with 200.
      // The other will either be 200 (if both passed the existence check before either committed)
      // or 404 (if the second one was late enough to see the first one's soft-delete).
      const statuses = [res1.status, res2.status];
      expect(statuses).toContain(200);
      expect([200, 404]).toContain(res1.status);
      expect([200, 404]).toContain(res2.status);

      // Verify the project is still correctly soft-deleted
      const dbProject = await prisma.project.findUnique({
        where: { id: project.id },
      });
      expect(dbProject!.deletedAt).not.toBeNull();
    });

    it("should allow the owner to delete a project and still use other features", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await request
        .delete(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Owner should still be able to list projects
      const listRes = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(listRes.status).toBe(200);
    });
  });
});
