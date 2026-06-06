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
  name: "Task Owner",
  email: "task-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Task Member",
  email: "task-member@example.com",
  password: "securepassword123",
};

const TEST_ASSIGNEE = {
  name: "Task Assignee",
  email: "task-assignee@example.com",
  password: "securepassword123",
};

const TEST_NON_MEMBER = {
  name: "Non Member",
  email: "non-member@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Task Test Workspace";
const VALID_PROJECT_NAME = "Task Test Project";
const VALID_TASK_TITLE = "My Task";
const VALID_DESCRIPTION = "A task for testing purposes";
const VALID_DATE = "2026-07-15";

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

describe("POST /api/v1/workspaces/:workspaceId/projects/:projectId/tasks", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should create a task and return 201 with task data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Task has been created successfully.");

      // Response data shape
      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.title).toBe(VALID_TASK_TITLE);
      expect(res.body.data.projectId).toBe(project.id);
      expect(res.body.data.createdById).toBe(workspace.ownerId);
      expect(res.body.data.assigneeId).toBeNull();
      expect(res.body.data.assignedById).toBeNull();
      expect(res.body.data.description).toBeNull();
      expect(res.body.data.status).toBe("TODO");
      expect(res.body.data.priority).toBe("MEDIUM");
      expect(res.body.data.dueDate).toBeNull();
      expect(res.body.data.createdAt).toBeDefined();
      expect(res.body.data.updatedAt).toBeDefined();
    });

    it("should create a task with all optional fields", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          description: VALID_DESCRIPTION,
          priority: "HIGH",
          dueDate: VALID_DATE,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
      expect(res.body.data.priority).toBe("HIGH");
      expect(res.body.data.dueDate).toContain("2026-07-15");
    });

    it("should create a task with LOW priority", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE, priority: "LOW" });

      expect(res.status).toBe(201);
      expect(res.body.data.priority).toBe("LOW");
    });

    it("should default to MEDIUM priority when not provided", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
      expect(res.body.data.priority).toBe("MEDIUM");
    });

    it("should default to TODO status", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe("TODO");
    });

    it("should create a task with a title exactly 2 characters long", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "ab" });

      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe("ab");
    });

    it("should create a task with a title exactly 200 characters long", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const longTitle = "a".repeat(200);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: longTitle });

      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe(longTitle);
    });

    it("should trim leading and trailing whitespace from the title", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "  My Task  " });

      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe("My Task");
    });

    it("should create a task with a title containing digits, hyphens, apostrophes, and dots", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "O'Brien's Task v2.1 - Review: Fix" });

      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe("O'Brien's Task v2.1 - Review: Fix");
    });

    it("should create a task with a title containing unicode characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "Mühammad's مهمة" });

      expect(res.status).toBe(201);
      expect(res.body.data.title).toBe("Mühammad's مهمة");
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request
        .post(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks`,
        )
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .post(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks`,
        )
        .set("Authorization", "Bearer invalid-token-here")
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .post(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000/tasks`,
        )
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Cookie", `accessToken=${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
    });

    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      // Deactivate the user
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      // Soft-delete the user
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(`${WORKSPACE_URL}/not-a-uuid/projects/${project.id}/tasks`)
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/projects/${project.id}/tasks`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000/projects/${project.id}/tasks`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(422);
    });
  });

  describe("validation: projectId param", () => {
    it("should return 422 when projectId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(`${WORKSPACE_URL}/${workspace.id}/projects/not-a-uuid/tasks`)
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
    });

    it("should return 422 when projectId is a numeric string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(`${WORKSPACE_URL}/${workspace.id}/projects/12345/tasks`)
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: title ───────────────────────────────────────────────────

  describe("validation: title", () => {
    it("should return 422 when title is missing", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);

      const titleError = res.body.errors.find((e: any) => e.path === "title");
      expect(titleError).toBeDefined();
    });

    it("should return 422 when title is an empty string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when title is only whitespace (trimmed to empty)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "   " });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when title is a single character (less than 2)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "A" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when title exceeds 200 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "a".repeat(201) });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when title contains invalid special characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const invalidChars = ["@", "#", "$", "%", "^", "&", "*", "=", "<", ">"];

      for (const char of invalidChars) {
        const res = await request
          .post(taskUrl(workspace.id, project.id))
          .set("Authorization", `Bearer ${token}`)
          .send({ title: `task${char}name` });

        expect(res.status).toBe(422);
      }
    });

    it("should return 422 when title contains newlines or tabs", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: "line1\nline2" });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: description ─────────────────────────────────────────────

  describe("validation: description", () => {
    it("should return 422 when description contains invalid characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          description: "description with @#$",
        });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description is too short (less than 3 characters)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          description: "ab",
        });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description exceeds 2000 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          description: "a".repeat(2001),
        });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: priority ────────────────────────────────────────────────

  describe("validation: priority", () => {
    it("should return 422 when priority is an invalid enum value", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE, priority: "URGENT" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when priority is a number", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE, priority: 1 });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: assigneeId ──────────────────────────────────────────────

  describe("validation: assigneeId", () => {
    it("should return 422 when assigneeId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          assigneeId: "not-a-uuid",
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });
  });

  // ─── Validation: dueDate ─────────────────────────────────────────────────

  describe("validation: dueDate", () => {
    it("should return 422 when dueDate is not a valid ISO date", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          dueDate: "not-a-date",
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when dueDate is an empty string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          dueDate: "",
        });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when dueDate is a number", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          dueDate: 1234567890,
        });

      expect(res.status).toBe(422);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } =
        await getAccessTokenAndUserId(TEST_NON_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${otherToken}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";
      const projectId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .post(`${WORKSPACE_URL}/${nonExistentId}/projects/${projectId}/tasks`)
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: project membership for members ───────────────────────

  describe("authorization: project membership for MEMBER role", () => {
    it("should allow an OWNER to create a task without being a project member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      // Add member as a workspace MEMBER
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Owner creates a project (owner is NOT a project member)
      const project = await createProject(ownerToken, workspace.id);

      // Owner creates a task — should succeed even without being a project member
      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
    });

    it("should allow a MEMBER who is a project member to create a task", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      // Add member as a workspace MEMBER
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Owner creates a project
      const project = await createProject(ownerToken, workspace.id);

      // Add member to the project
      await prisma.projectMember.create({
        data: {
          projectId: project.id,
          userId: memberId,
        },
      });

      // Member is now a project member — should be able to create tasks
      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
      expect(res.body.data.createdById).toBe(memberId);
    });

    it("should return 403 when a MEMBER is not a project member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      // Add member as a workspace MEMBER but NOT a project member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not a member of this project/i);
    });
  });

  // ─── Assignee logic ──────────────────────────────────────────────────────

  describe("assignee logic", () => {
    it("should set assignedById when assignee is different from creator", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: assigneeId } =
        await getAccessTokenAndUserId(TEST_ASSIGNEE);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Add assignee as a project member
      await prisma.projectMember.create({
        data: {
          projectId: project.id,
          userId: assigneeId,
        },
      });

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ title: VALID_TASK_TITLE, assigneeId });

      expect(res.status).toBe(201);
      expect(res.body.data.assigneeId).toBe(assigneeId);
      expect(res.body.data.assignedById).toBe(ownerId);
    });

    it("should not set assignedById when user assigns to themselves", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const ownerId = workspace.ownerId;

      // Add the owner as a project member so they can self-assign
      await prisma.projectMember.create({
        data: { projectId: project.id, userId: ownerId },
      });

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE, assigneeId: ownerId });

      expect(res.status).toBe(201);
      expect(res.body.data.assigneeId).toBe(ownerId);
      expect(res.body.data.assignedById).toBeNull();
    });

    it("should return 400 when assignee is not a project member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: nonMemberId } =
        await getAccessTokenAndUserId(TEST_NON_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ title: VALID_TASK_TITLE, assigneeId: nonMemberId });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/not a member of this project/i);
    });

    it("should not set assignee fields when assigneeId is not provided", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
      expect(res.body.data.assigneeId).toBeNull();
      expect(res.body.data.assignedById).toBeNull();
    });
  });

  // ─── Project existence ───────────────────────────────────────────────────

  describe("project existence", () => {
    it("should return 404 when the project does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const fakeProjectId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .post(taskUrl(workspace.id, fakeProjectId))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(404);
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
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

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

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });

    it("should return consistent field types in the response data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          description: VALID_DESCRIPTION,
          priority: "HIGH",
          dueDate: VALID_DATE,
        });

      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        title: expect.any(String),
        description: expect.any(String),
        projectId: expect.any(String),
        createdById: expect.any(String),
        status: expect.any(String),
        priority: expect.any(String),
        dueDate: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(res.body.data.assigneeId).toBeNull();
      expect(res.body.data.assignedById).toBeNull();
    });

    it("should return description as null when not provided", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.body.data.description).toBeNull();
    });

    it("should return dueDate as null when not provided", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.body.data.dueDate).toBeNull();
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty(
        "message",
        "Task has been created successfully.",
      );
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).not.toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Database state ──────────────────────────────────────────────────────

  describe("database state", () => {
    it("should persist the task in the database", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          title: VALID_TASK_TITLE,
          description: VALID_DESCRIPTION,
          priority: "HIGH",
        });

      const taskId = res.body.data.id;

      const task = await prisma.task.findUnique({
        where: { id: taskId },
      });
      expect(task).toBeDefined();
      expect(task!.title).toBe(VALID_TASK_TITLE);
      expect(task!.description).toBe(VALID_DESCRIPTION);
      expect(task!.priority).toBe("HIGH");
      expect(task!.status).toBe("TODO");
      expect(task!.projectId).toBe(project.id);
      expect(task!.createdById).toBe(workspace.ownerId);
      expect(task!.deletedAt).toBeNull();
    });

    it("should link the task to the correct project and creator", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: VALID_TASK_TITLE });

      // Verify project relation
      const projectWithTasks = await prisma.project.findUnique({
        where: { id: project.id },
        include: { tasks: { where: { deletedAt: null } } },
      });
      expect(projectWithTasks!.tasks.length).toBe(1);
      expect(projectWithTasks!.tasks[0].id).toBe(res.body.data.id);

      // Verify creator relation
      const creator = await prisma.user.findUnique({
        where: { email: TEST_OWNER.email },
        include: { createdTasks: { where: { deletedAt: null } } },
      });
      expect(creator!.createdTasks.length).toBe(1);
      expect(creator!.createdTasks[0].id).toBe(res.body.data.id);
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle SQL-injection-like strings in the task title safely", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const maliciousTitles = [
        "' OR 1=1; --",
        "'; DROP TABLE tasks; --",
        "<script>alert('xss')</script>",
        "Robert'); DROP TABLE Students;--",
      ];

      for (const malicious of maliciousTitles) {
        const res = await request
          .post(taskUrl(workspace.id, project.id))
          .set("Authorization", `Bearer ${token}`)
          .send({ title: malicious });

        // Either validation rejects it (422) or it creates successfully (201)
        // It should NEVER return a 500 or expose sensitive info
        expect([201, 422]).toContain(res.status);
        if (res.status === 422) {
          expect(res.body.success).toBe(false);
        }
      }
    });

    it("should handle a title with multi-byte unicode characters safely", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const emojiTitle = "🔥🔥🔥";

      const res = await request
        .post(taskUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ title: emojiTitle });

      // Emojis may or may not pass validation — either is acceptable
      // The key is it should never crash
      expect([201, 422]).toContain(res.status);
    });
  });
});
