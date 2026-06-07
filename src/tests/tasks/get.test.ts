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
  name: "GetById Owner",
  email: "getbyid-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_A = {
  name: "GetById Member A",
  email: "getbyid-member-a@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_B = {
  name: "GetById Member B",
  email: "getbyid-member-b@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "GetById Other User",
  email: "getbyid-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "GetById Test Workspace";
const VALID_PROJECT_NAME = "GetById Test Project";
const VALID_TASK_TITLE = "Test Task";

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
  title: string;
  status: string;
  priority: string;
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

describe("GET /api/v1/workspaces/:workspaceId/projects/:projectId/tasks/:taskId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should fetch a task by its ID and return 200 with task data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const createdTask = await createTask(token, workspace.id, project.id, {
        title: "My Test Task",
        priority: "HIGH",
      });

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, createdTask.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/Task.*fetched/i);

      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBe(createdTask.id);
      expect(res.body.data.title).toBe("My Test Task");
      expect(res.body.data.priority).toBe("HIGH");
      expect(res.body.data.projectId).toBe(project.id);
    });

    it("should return a task with correct field types", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const createdTask = await createTask(token, workspace.id, project.id, {
        description: "A task description",
        priority: "HIGH",
      });

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, createdTask.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        projectId: expect.any(String),
        createdById: expect.any(String),
        title: expect.any(String),
        description: expect.any(String),
        status: expect.any(String),
        priority: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it("should follow the standard ApiResponse envelope without meta", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const createdTask = await createTask(token, workspace.id, project.id);

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, createdTask.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).not.toBeNull();
      expect(res.body).not.toHaveProperty("meta");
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
        .get(taskByIdUrl(workspace.id, project.id, nonExistentId))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the task is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const createdTask = await createTask(token, workspace.id, project.id);

      await prisma.task.update({
        where: { id: createdTask.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, createdTask.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const nonExistentProjectId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(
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
      const createdTask = await createTask(token, workspace.id, project.id);

      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, createdTask.id))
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
        .get(taskByIdUrl(workspace.id, project2.id, taskInProject1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Owner visibility ────────────────────────────────────────────────────

  describe("owner visibility", () => {
    it("should allow an owner to fetch any task in the project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(task.id);
    });
  });

  // ─── Member visibility ───────────────────────────────────────────────────

  describe("member visibility", () => {
    it("should allow a member to fetch a task from a project they are assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);

      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(task.id);
    });

    it("should return 404 when a member fetches a task from a project they are not assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      // Member is NOT added to this project
      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should isolate members — Member A cannot fetch Member B's project's task", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberAToken, userId: memberAId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);
      const { userId: memberBId } =
        await getAccessTokenAndUserId(TEST_MEMBER_B);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberAId, "MEMBER");
      await addMemberToWorkspace(workspace.id, memberBId, "MEMBER");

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

      await addMemberToProject(projectA.id, memberAId);
      await addMemberToProject(projectB.id, memberBId);

      const taskInProjectB = await createTask(
        ownerToken,
        workspace.id,
        projectB.id,
      );

      // Member A tries to fetch a task from Project B
      const res = await request
        .get(taskByIdUrl(workspace.id, projectB.id, taskInProjectB.id))
        .set("Authorization", `Bearer ${memberAToken}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(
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
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, task.id))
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
        .get(taskByIdUrl(workspace.id, project.id, task.id))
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
        .get(taskByIdUrl(workspace.id, project.id, task.id))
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
        .get(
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
      const workspace = await createWorkspace(token);

      const res = await request
        .get(
          `${WORKSPACE_URL}/${workspace.id}/projects/not-a-uuid/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when taskId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(
          `${WORKSPACE_URL}/${workspace.id}/projects/${project.id}/tasks/not-a-uuid`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(
          `${WORKSPACE_URL}/12345/projects/00000000-0000-0000-0000-000000000000/tasks/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when all three params are invalid", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/bad-1/projects/bad-2/tasks/bad-3`)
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
        .get(taskByIdUrl(workspace.id, project.id, task.id))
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
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(
          `${WORKSPACE_URL}/${nonExistentId}/projects/${nonExistentId}/tasks/${nonExistentId}`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: member-level access ──────────────────────────────────

  describe("authorization: member-level access", () => {
    it("should allow a regular member to access a task from a project they are assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);

      const task = await createTask(ownerToken, workspace.id, project.id);

      const res = await request
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(task.id);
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
        .get(taskByIdUrl(workspace.id, project.id, task.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });
});
