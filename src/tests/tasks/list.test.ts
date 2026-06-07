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
  name: "List Owner",
  email: "list-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "List Member",
  email: "list-member@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "List Other",
  email: "list-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "List Test Workspace";
const VALID_PROJECT_NAME = "List Test Project";
const VALID_TASK_TITLE = "Test Task";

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
  workspaceId: string;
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

async function createTask(
  token: string,
  workspaceId: string,
  projectId: string,
  overrides: Record<string, any> = {},
): Promise<any> {
  const res = await request
    .post(`${WORKSPACE_URL}/${workspaceId}/projects/${projectId}/tasks`)
    .set("Authorization", `Bearer ${token}`)
    .send({ title: VALID_TASK_TITLE, ...overrides })
    .expect(201);

  return res.body.data;
}

function taskUrl(workspaceId: string, projectId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects/${projectId}/tasks`;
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

describe("GET /api/v1/workspaces/:workspaceId/projects/:projectId/tasks", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should return an empty list when no tasks exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/Tasks.*fetched/i);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data).toHaveLength(0);
      expect(res.body.meta.totalItems).toBe(0);
    });

    it("should return all tasks with default pagination", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id, {
        title: "Task A",
      });
      await createTask(token, workspace.id, project.id, {
        title: "Task B",
      });
      await createTask(token, workspace.id, project.id, {
        title: "Task C",
      });

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.meta.totalItems).toBe(3);
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta.limit).toBe(20);

      const titles = res.body.data.map((t: any) => t.title);
      expect(titles).toEqual(["Task C", "Task B", "Task A"]); // desc createdAt
    });

    it("should return tasks with correct field types", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);

      const task = res.body.data[0];
      expect(task).toMatchObject({
        id: expect.any(String),
        projectId: expect.any(String),
        createdById: expect.any(String),
        title: expect.any(String),
        status: expect.any(String),
        priority: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });
  });

  // ─── Pagination ──────────────────────────────────────────────────────────

  describe("pagination", () => {
    it("should respect the limit parameter", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      for (let i = 0; i < 10; i++) {
        await createTask(token, workspace.id, project.id, {
          title: `Task ${i}`,
        });
      }

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?limit=3`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.meta.limit).toBe(3);
      expect(res.body.meta.totalItems).toBe(10);
      expect(res.body.meta.totalPages).toBe(4);
    });

    it("should respect the page parameter", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      for (let i = 0; i < 10; i++) {
        await createTask(token, workspace.id, project.id, {
          title: `Task ${i}`,
        });
      }

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?limit=3&page=2`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);
      expect(res.body.meta.page).toBe(2);
      // Page 2 should return tasks in positions 4-6 (0-indexed: 3, 4, 5)
      expect(res.body.data[0].title).toBe("Task 6");
    });

    it("should return remaining items on the last page", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      for (let i = 0; i < 10; i++) {
        await createTask(token, workspace.id, project.id, {
          title: `Task ${i}`,
        });
      }

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?limit=4&page=3`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2); // tasks 9 and 8 (0-indexed: 8, 9)
      expect(res.body.meta.totalPages).toBe(3);
    });

    it("should return an empty array when page exceeds total pages", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?page=100`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
      expect(res.body.meta.page).toBe(100);
      expect(res.body.meta.totalPages).toBe(1);
    });

    it("should default to page 1 and limit 20 when not provided", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.meta.page).toBe(1);
      expect(res.body.meta.limit).toBe(20);
    });
  });

  // ─── Filtering ───────────────────────────────────────────────────────────

  describe("filtering", () => {
    it("should filter tasks by status", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id);

      // Update task2 status to IN_PROGRESS
      const task2 = await createTask(token, workspace.id, project.id);
      await prisma.task.update({
        where: { id: task2.id },
        data: { status: "IN_PROGRESS" },
      });

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?status=IN_PROGRESS`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].id).toBe(task2.id);
      expect(res.body.data[0].status).toBe("IN_PROGRESS");
    });

    it("should filter tasks by priority", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id); // MEDIUM default
      const highTask = await createTask(token, workspace.id, project.id, {
        priority: "HIGH",
      });

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?priority=HIGH`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].id).toBe(highTask.id);
      expect(res.body.data[0].priority).toBe("HIGH");
    });

    it("should filter tasks by assigneeId", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: assigneeId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Add assignee as project member
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: assigneeId },
      });

      // Task without assignee
      await createTask(ownerToken, workspace.id, project.id);
      // Task with assignee
      const assignedTask = await createTask(
        ownerToken,
        workspace.id,
        project.id,
        { assigneeId },
      );

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?assigneeId=${assigneeId}`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].id).toBe(assignedTask.id);
      expect(res.body.data[0].assigneeId).toBe(assigneeId);
    });

    it("should combine multiple filters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const task1 = await createTask(token, workspace.id, project.id, {
        priority: "HIGH",
      });
      await prisma.task.update({
        where: { id: task1.id },
        data: { status: "IN_PROGRESS" },
      });

      await createTask(token, workspace.id, project.id, {
        priority: "LOW",
      });
      await createTask(token, workspace.id, project.id, {
        priority: "HIGH",
      });

      const res = await request
        .get(
          `${taskUrl(workspace.id, project.id)}?status=IN_PROGRESS&priority=HIGH`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].id).toBe(task1.id);
    });

    it("should return an empty list when no tasks match the filter", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?status=DONE`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
      expect(res.body.meta.totalItems).toBe(0);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks`,
        )
        .set("Authorization", "Bearer invalid-token-here");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks`,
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
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Cookie", `accessToken=${token}`);

      expect(res.status).toBe(200);
    });

    it("should return 403 when the user account is suspended", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .get(taskUrl(workspace.id, project.id))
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
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(
          `${WORKSPACE_URL}/not-a-uuid/projects/00000000-0000-0000-0000-000000000000/tasks`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
    });
  });

  describe("validation: projectId param", () => {
    it("should return 422 when projectId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/projects/not-a-uuid/tasks`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });
  });

  // ─── Validation: query params ────────────────────────────────────────────

  describe("validation: query params", () => {
    it("should return 422 when page is negative", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?page=-1`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when page is zero", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?page=0`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when limit is negative", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?limit=-1`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when limit exceeds maximum (100)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?limit=101`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when status is an invalid enum value", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?status=INVALID`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when priority is an invalid enum value", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?priority=URGENT`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when assigneeId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(`${taskUrl(workspace.id, project.id)}?assigneeId=not-a-uuid`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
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
        .get(taskUrl(workspace.id, project.id))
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
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: project membership for members ───────────────────────

  describe("authorization: project membership for MEMBER role", () => {
    it("should allow an OWNER to list tasks without being a project member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const project = await createProject(ownerToken, workspace.id);
      await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
    });

    it("should allow a MEMBER who is a project member to list tasks", async () => {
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
        data: {
          projectId: project.id,
          userId: memberId,
        },
      });

      await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
    });

    it("should return 403 when a MEMBER is not a project member", async () => {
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
      await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not a member of this project/i);
    });
  });

  // ─── Project existence ───────────────────────────────────────────────────

  describe("project existence", () => {
    it("should return 404 when the project does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(
          `${WORKSPACE_URL}/${workspace.id}/projects/00000000-0000-0000-0000-000000000000/tasks`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Response structure ──────────────────────────────────────────────────

  describe("response structure", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });

    it("should follow the standard ApiResponse envelope with meta", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body).toHaveProperty("meta");
      expect(res.body.meta).toMatchObject({
        page: expect.any(Number),
        limit: expect.any(Number),
        totalItems: expect.any(Number),
        totalPages: expect.any(Number),
      });
    });
  });

  // ─── Soft-deleted tasks ──────────────────────────────────────────────────

  describe("soft-deleted tasks", () => {
    it("should not return soft-deleted tasks", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id, {
        title: "Active Task",
      });
      const deletedTask = await createTask(token, workspace.id, project.id, {
        title: "Deleted Task",
      });

      await prisma.task.update({
        where: { id: deletedTask.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].title).toBe("Active Task");
    });
  });

  // ─── Workspace scoping ───────────────────────────────────────────────────

  describe("workspace scoping", () => {
    it("should only return tasks belonging to the requested project", async () => {
      const token = await getAccessToken();

      const workspace = await createWorkspace(token);
      const project1 = await createProject(token, workspace.id, "Project 1");
      const project2 = await createProject(token, workspace.id, "Project 2");

      await createTask(token, workspace.id, project1.id, {
        title: "Task in Project 1",
      });
      await createTask(token, workspace.id, project2.id, {
        title: "Task in Project 2",
      });

      const res = await request
        .get(taskUrl(workspace.id, project1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].title).toBe("Task in Project 1");
    });
  });

  // ─── Ordering ────────────────────────────────────────────────────────────

  describe("ordering", () => {
    it("should return tasks in descending order of creation (newest first)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const task1 = await createTask(token, workspace.id, project.id, {
        title: "First",
      });
      const task2 = await createTask(token, workspace.id, project.id, {
        title: "Second",
      });
      const task3 = await createTask(token, workspace.id, project.id, {
        title: "Third",
      });

      const res = await request
        .get(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      const ids = res.body.data.map((t: any) => t.id);
      expect(ids).toEqual([task3.id, task2.id, task1.id]);
    });
  });
});
