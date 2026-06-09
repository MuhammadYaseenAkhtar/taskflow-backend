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
  name: "Delete Task Owner",
  email: "delete-task-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Delete Task Member",
  email: "delete-task-member@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "Delete Task Other User",
  email: "delete-task-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Delete Task Test Workspace";
const VALID_PROJECT_NAME = "Delete Task Test Project";
const VALID_TASK_TITLE = "Delete Task";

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
  workspaceId: string;
}

interface TaskData {
  id: string;
  projectId: string;
  createdById: string;
  assigneeId: string | null;
  assignedById: string | null;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueDate: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createAndLoginUser(user: TestUser): Promise<any> {
  let registerRes = await request.post(REGISTER_URL).send(user);
  if (registerRes.status === 409) {
    await truncateAll();
    registerRes = await request.post(REGISTER_URL).send(user);
  }
  expect(registerRes.status).toBe(201);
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

function taskByIdUrl(
  workspaceId: string,
  projectId: string,
  taskId: string,
): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects/${projectId}/tasks/${taskId}`;
}

function taskUrl(workspaceId: string, projectId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects/${projectId}/tasks`;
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

async function createTask(
  token: string,
  workspaceId: string,
  projectId: string,
  overrides: Record<string, any> = {},
): Promise<TaskData> {
  const res = await request
    .post(taskUrl(workspaceId, projectId))
    .set("Authorization", `Bearer ${token}`)
    .send({ title: VALID_TASK_TITLE, ...overrides })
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

describe("DELETE /api/v1/workspaces/:workspaceId/projects/:projectId/tasks/:taskId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should delete the task and return 200 with success message", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Task has been deleted successfully.");
      expect(res.body.data).toBeNull();
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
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
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(Object.is(res.body.data, null)).toBe(true);
    });
  });

  // ─── Database state ──────────────────────────────────────────────────────

  describe("database state", () => {
    it("should soft-delete the task in the database (deletedAt is set)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbTask = await prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(dbTask).toBeDefined();
      expect(dbTask!.deletedAt).not.toBeNull();
      expect(dbTask!.deletedAt!.getTime()).toBeGreaterThan(Date.now() - 5000);
    });

    it("should preserve the task fields after soft-delete", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        priority: "HIGH",
      });

      await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbTask = await prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(dbTask!.title).toBe(VALID_TASK_TITLE);
      expect(dbTask!.projectId).toBe(project.id);
      expect(dbTask!.priority).toBe("HIGH");
    });

    it("should no longer appear in the GET list endpoint after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const taskA = await createTask(token, workspace.id, project.id);
      await createTask(token, workspace.id, project.id);

      // Delete first task
      await request
        .delete(taskByIdUrl(workspace.id, project.id, taskA.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const listRes = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toBeInstanceOf(Array);
      expect(listRes.body.data.length).toBe(1);
    });

    it("should no longer appear in the GET by ID endpoint after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const getRes = await request
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(getRes.status).toBe(404);
      expect(getRes.body.success).toBe(false);
      expect(getRes.body.message).toMatch(/not found/i);
    });

    it("should not affect other tasks in the same project when deleting one task", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const taskA = await createTask(token, workspace.id, project.id, {
        title: "Task A",
      });
      const taskB = await createTask(token, workspace.id, project.id, {
        title: "Task B",
      });

      await request
        .delete(taskByIdUrl(workspace.id, project.id, taskA.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Task B should still be accessible
      const getB = await request
        .get(taskByIdUrl(workspace.id, project.id, taskB.id))
        .set("Authorization", `Bearer ${token}`);

      expect(getB.status).toBe(200);
      expect(getB.body.data.title).toBe("Task B");

      // Task B should not be soft-deleted in DB
      const dbTaskB = await prisma.task.findUnique({
        where: { id: taskB.id },
      });
      expect(dbTaskB!.deletedAt).toBeNull();
    });
  });

  // ─── Not found ───────────────────────────────────────────────────────────

  describe("not found", () => {
    it("should return 404 when the task ID does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, nonExistentId))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the task is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await prisma.task.update({
        where: { id: task.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const nonExistentProjectId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(
          taskByIdUrl(
            workspace.id,
            nonExistentProjectId,
            "00000000-0000-0000-0000-000000000000",
          ),
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when a task from a different project is accessed", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project1 = await createProject(token, workspace.id, "Project 1");
      const project2 = await createProject(token, workspace.id, "Project 2");

      const taskInProject1 = await createTask(token, workspace.id, project1.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project2.id, taskInProject1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.delete(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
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
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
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
      const task = await createTask(token, workspace.id, project.id);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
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
          `${WORKSPACE_URL}/not-a-uuid/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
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
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/not-a-uuid/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when taskId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/not-a-uuid`,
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
          `${WORKSPACE_URL}/12345/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when taskId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-00000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when all three params are invalid", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(`${WORKSPACE_URL}/bad-1/projects/bad-2/tasks/bad-3`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.errors.length).toBeGreaterThanOrEqual(3);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } = await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);
      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(
          `${WORKSPACE_URL}/${nonExistentId}/projects/${nonExistentId}/tasks/${nonExistentId}`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to delete a task", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const project = await createProject(ownerToken, workspace.id);
      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });

    it("should allow an OWNER to delete a task they did not create", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const project = await createProject(ownerToken, workspace.id);
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: memberId },
      });

      // Member creates the task
      const task = await createTask(memberToken, workspace.id, project.id);

      // Owner can delete it
      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash or token in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle deletion when task has no extra fields (minimal scenario)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("should handle concurrent deletion requests gracefully", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const [res1, res2] = await Promise.all([
        request
          .delete(taskByIdUrl(workspace.id, project.id, task.id))
          .set("Authorization", `Bearer ${token}`),
        request
          .delete(taskByIdUrl(workspace.id, project.id, task.id))
          .set("Authorization", `Bearer ${token}`),
      ]);

      const statuses = [res1.status, res2.status];
      expect(statuses).toContain(200);
      expect([200, 404]).toContain(res1.status);
      expect([200, 404]).toContain(res2.status);

      // Verify the task is still correctly soft-deleted
      const dbTask = await prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(dbTask!.deletedAt).not.toBeNull();
    });

    it("should allow the owner to delete a task and still use other features", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Owner should still be able to list tasks
      const listRes = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(listRes.status).toBe(200);
    });

    it("should allow creating a new task with the same title after deletion", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await request
        .delete(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Create another task with the same title
      const newRes = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE })
        .expect(201);

      expect(newRes.body.data.title).toBe(VALID_TASK_TITLE);
      expect(newRes.body.data.id).not.toBe(task.id);
    });
  });
});
