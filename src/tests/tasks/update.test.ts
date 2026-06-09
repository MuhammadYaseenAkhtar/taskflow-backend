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
  name: "Update Owner",
  email: "update-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Update Member",
  email: "update-member@example.com",
  password: "securepassword123",
};

const TEST_ASSIGNEE = {
  name: "Update Assignee",
  email: "update-assignee@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "Update Other User",
  email: "update-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Update Test Workspace";
const VALID_PROJECT_NAME = "Update Test Project";
const VALID_TASK_TITLE = "Original Task Title";
const UPDATED_TITLE = "Updated Task Title";
const VALID_DESCRIPTION = "A description for testing";
const UPDATED_DESCRIPTION = "An updated description for the task";
const UPDATED_DATE = "2026-12-31T00:00:00.000Z";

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

async function addMemberToWorkspace(
  workspaceId: string,
  userId: string,
  role: "MEMBER" | "OWNER" = "MEMBER",
): Promise<void> {
  await prisma.workspaceMember.create({
    data: { workspaceId, userId, role },
  });
}

async function addMemberToProject(
  projectId: string,
  userId: string,
): Promise<void> {
  await prisma.projectMember.create({
    data: { projectId, userId },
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

describe("PATCH /api/v1/workspaces/:workspaceId/projects/:projectId/tasks/:taskId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should update title and return 200 with updated task", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/Task.*updated/i);
      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBe(task.id);
      expect(res.body.data.title).toBe(UPDATED_TITLE);
    });

    it("should update multiple fields at once", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
        priority: "LOW",
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: UPDATED_TITLE,
          description: UPDATED_DESCRIPTION,
          priority: "HIGH",
          status: "IN_PROGRESS",
          dueDate: UPDATED_DATE,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe(UPDATED_TITLE);
      expect(res.body.data.description).toBe(UPDATED_DESCRIPTION);
      expect(res.body.data.priority).toBe("HIGH");
      expect(res.body.data.status).toBe("IN_PROGRESS");
      expect(res.body.data.dueDate).toContain("2026-12-31");
    });

    it("should update only the description when title is omitted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: UPDATED_DESCRIPTION });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe(VALID_TASK_TITLE);
      expect(res.body.data.description).toBe(UPDATED_DESCRIPTION);
    });

    it("should update only the priority when other fields are omitted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ priority: "HIGH" });

      expect(res.status).toBe(200);
      expect(res.body.data.priority).toBe("HIGH");
      expect(res.body.data.title).toBe(VALID_TASK_TITLE);
    });

    it("should update the status field", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ status: "DONE" });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("DONE");
    });

    it("should return the task unchanged when no fields are provided (empty body)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
        priority: "HIGH",
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe(VALID_TASK_TITLE);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
      expect(res.body.data.priority).toBe("HIGH");
      expect(res.body.data.status).toBe("TODO");
    });

    it("should return the task unchanged when fields match existing values", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
        priority: "HIGH",
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          description: VALID_DESCRIPTION,
          priority: "HIGH",
        });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe(VALID_TASK_TITLE);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
      expect(res.body.data.priority).toBe("HIGH");
    });

    it("should update the updatedAt timestamp", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const originalUpdatedAt = task.updatedAt;

      await new Promise((r) => setTimeout(r, 100));

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(200);
      expect(res.body.data.updatedAt).not.toBe(originalUpdatedAt);
    });

    it("should return the task with correct field types after update", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
        priority: "HIGH",
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: UPDATED_TITLE,
          description: UPDATED_DESCRIPTION,
          priority: "HIGH",
          status: "DONE",
        });

      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        title: expect.any(String),
        description: expect.any(String),
        projectId: expect.any(String),
        createdById: expect.any(String),
        status: expect.any(String),
        priority: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).not.toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Clearable fields ────────────────────────────────────────────────────

  describe("clearable fields", () => {
    it("should clear the description when set to null", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: null });

      expect(res.status).toBe(200);
      expect(res.body.data.description).toBeNull();
    });

    it("should clear the assignee when set to null", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: assigneeId } =
        await getAccessTokenAndUserId(TEST_ASSIGNEE);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToProject(project.id, assigneeId);

      const task = await createTask(ownerToken, workspace.id, project.id, {
        assigneeId,
      });
      expect(task.assigneeId).toBe(assigneeId);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ assigneeId: null });

      expect(res.status).toBe(200);
      expect(res.body.data.assigneeId).toBeNull();
    });

    it("should clear the dueDate when set to null", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        dueDate: "2026-07-15",
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ dueDate: null });

      expect(res.status).toBe(200);
      expect(res.body.data.dueDate).toBeNull();
    });
  });

  // ─── Assignee / assignedBy logic ─────────────────────────────────────────

  describe("assignee / assignedBy logic", () => {
    it("should set assignedById when assigning to another user", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: assigneeId } =
        await getAccessTokenAndUserId(TEST_ASSIGNEE);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, assigneeId);

      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ assigneeId });

      expect(res.status).toBe(200);
      expect(res.body.data.assigneeId).toBe(assigneeId);
      expect(res.body.data.assignedById).toBe(ownerId);
    });

    it("should not set assignedById when self-assigning", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const ownerId = workspace.ownerId;
      await addMemberToProject(project.id, ownerId);

      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ assigneeId: ownerId });

      expect(res.status).toBe(200);
      expect(res.body.data.assigneeId).toBe(ownerId);
      // assignedById should remain null (unchanged from creation)
      expect(res.body.data.assignedById).toBeNull();
    });

    it("should return 400 when assigning to a non-project-member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: nonMemberId } = await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);
      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ assigneeId: nonMemberId });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/not a member of this project/i);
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
        .patch(taskByIdUrl(workspace.id, project.id, nonExistentId))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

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
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const nonExistentProjectId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .patch(
          taskByIdUrl(
            workspace.id,
            nonExistentProjectId,
            "00000000-0000-0000-0000-000000000000",
          ),
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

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
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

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
        .patch(taskByIdUrl(workspace.id, project2.id, taskInProject1.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.patch(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token")
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Cookie", `accessToken=${token}`)
        .send({ title: UPDATED_TITLE });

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
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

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
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: params", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(
          `${WORKSPACE_URL}/not-a-uuid/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when projectId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/not-a-uuid/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when taskId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/not-a-uuid`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });
  });

  // ─── Validation: body ────────────────────────────────────────────────────

  describe("validation: body", () => {
    it("should return 422 when title is an empty string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when title is only whitespace", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "   " });

      expect(res.status).toBe(422);
    });

    it("should return 422 when title is a single character", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "A" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when title exceeds 200 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "a".repeat(201) });

      expect(res.status).toBe(422);
    });

    it("should return 422 when title contains invalid special characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "task@name" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description is too short (less than 3 characters)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "ab" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description exceeds 2000 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "a".repeat(2001) });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description contains invalid characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "description with @#%" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when priority is an invalid enum value", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ priority: "URGENT" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when status is an invalid enum value", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ status: "INVALID" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when assigneeId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ assigneeId: "not-a-uuid" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when dueDate is not a valid ISO date", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ dueDate: "not-a-date" });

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
      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${otherToken}`)
        .send({ title: UPDATED_TITLE });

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
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .patch(
          `${WORKSPACE_URL}/${nonExistentId}/projects/${nonExistentId}/tasks/${nonExistentId}`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: member-level access ──────────────────────────────────

  describe("authorization: member-level access", () => {
    it("should allow an OWNER to update any task in the project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);

      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe(UPDATED_TITLE);
    });

    it("should allow a regular member to update a task in a project they belong to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);

      const task = await createTask(memberToken, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(200);
      expect(res.body.data.title).toBe(UPDATED_TITLE);
    });

    it("should return 404 when a member updates a task from a project they are not assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      // Member is NOT added to this project
      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Field-level permissions ────────────────────────────────────────────

  describe("field-level permissions", () => {
    it("should return 403 when an assignee tries to update a non-status field (title)", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: assigneeToken, userId: assigneeId } =
        await getAccessTokenAndUserId(TEST_ASSIGNEE);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, assigneeId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, assigneeId);

      // Owner creates the task, assigns it to assignee
      const task = await createTask(ownerToken, workspace.id, project.id, {
        assigneeId,
      });

      // Assignee tries to update title (non-status field) → 403
      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${assigneeToken}`)
        .send({ title: UPDATED_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Assignees can only update the status/i);
    });

    it("should allow an assignee to update the status field", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: assigneeToken, userId: assigneeId } =
        await getAccessTokenAndUserId(TEST_ASSIGNEE);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, assigneeId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, assigneeId);

      const task = await createTask(ownerToken, workspace.id, project.id, {
        assigneeId,
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${assigneeToken}`)
        .send({ status: "DONE" });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("DONE");
    });

    it("should return 403 when a creator (non-owner) tries to reassign", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);
      const { userId: assigneeId } =
        await getAccessTokenAndUserId(TEST_ASSIGNEE);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");
      await addMemberToWorkspace(workspace.id, assigneeId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);
      await addMemberToProject(project.id, assigneeId);

      // Member creates the task (so they're the creator, not the owner)
      const task = await createTask(memberToken, workspace.id, project.id);

      // Creator tries to reassign → 403 (only owners can reassign)
      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ assigneeId });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Only workspace owners can assign/i);
    });

    it("should return 403 when a user is neither creator nor assignee", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);
      const { token: otherToken, userId: otherId } =
        await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");
      await addMemberToWorkspace(workspace.id, otherId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);
      await addMemberToProject(project.id, otherId);

      // Owner creates the task, assigned to member
      const task = await createTask(ownerToken, workspace.id, project.id, {
        assigneeId: memberId,
      });

      // Other user is a project member but neither creator nor assignee → 403
      const resOther = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${otherToken}`)
        .send({ title: UPDATED_TITLE });

      expect(resOther.status).toBe(403);
      expect(resOther.body.message).toMatch(/You do not have permission/i);
    });
  });

  // ─── Same-assignee conflict ──────────────────────────────────────────────

  describe("same-assignee conflict", () => {
    it("should return 409 when assigning to the same user already assigned", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, ownerId);

      const task = await createTask(ownerToken, workspace.id, project.id, {
        assigneeId: ownerId,
      });

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ assigneeId: ownerId });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already assigned/i);
    });
  });

  // ─── Lifecycle timestamps ────────────────────────────────────────────────

  describe("lifecycle timestamps", () => {
    it("should set completedAt when status changes to DONE", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ status: "DONE" });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("DONE");
      expect(res.body.data.completedAt).toBeTruthy();
      expect(res.body.data.cancelledAt).toBeNull();
    });

    it("should set cancelledAt when status changes to CANCELLED", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ status: "CANCELLED" });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe("CANCELLED");
      expect(res.body.data.cancelledAt).toBeTruthy();
      expect(res.body.data.completedAt).toBeNull();
    });

    it("should clear completedAt and cancelledAt when transitioning away from DONE or CANCELLED", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      // Set to DONE first
      const res1 = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ status: "DONE" });
      expect(res1.status).toBe(200);
      expect(res1.body.data.completedAt).toBeTruthy();

      // Transition back to TODO — both timestamps should be cleared
      const res2 = await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ status: "TODO" });

      expect(res2.status).toBe(200);
      expect(res2.body.data.status).toBe("TODO");
      expect(res2.body.data.completedAt).toBeNull();
      expect(res2.body.data.cancelledAt).toBeNull();
    });

    it("should persist completedAt in the database", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ status: "DONE" });

      const dbTask = await prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(dbTask!.completedAt).toBeInstanceOf(Date);
      expect(dbTask!.cancelledAt).toBeNull();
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
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });

  // ─── Database state ──────────────────────────────────────────────────────

  describe("database state", () => {
    it("should persist the updated values in the database", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
        priority: "LOW",
      });

      await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: UPDATED_TITLE,
          description: UPDATED_DESCRIPTION,
          priority: "HIGH",
          status: "IN_PROGRESS",
        });

      const dbTask = await prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(dbTask).toBeDefined();
      expect(dbTask!.title).toBe(UPDATED_TITLE);
      expect(dbTask!.description).toBe(UPDATED_DESCRIPTION);
      expect(dbTask!.priority).toBe("HIGH");
      expect(dbTask!.status).toBe("IN_PROGRESS");
      expect(dbTask!.deletedAt).toBeNull();
    });

    it("should not affect other fields when only title is updated", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id, {
        description: VALID_DESCRIPTION,
        priority: "HIGH",
      });

      await request
        .patch(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: UPDATED_TITLE });

      const dbTask = await prisma.task.findUnique({
        where: { id: task.id },
      });
      expect(dbTask!.title).toBe(UPDATED_TITLE);
      expect(dbTask!.description).toBe(VALID_DESCRIPTION);
      expect(dbTask!.priority).toBe("HIGH");
      expect(dbTask!.status).toBe("TODO");
      expect(dbTask!.projectId).toBe(project.id);
    });
  });
});
