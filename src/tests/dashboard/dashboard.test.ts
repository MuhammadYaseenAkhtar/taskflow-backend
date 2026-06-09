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
  name: "Dashboard Owner",
  email: "dashboard-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Dashboard Member",
  email: "dashboard-member@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "Dashboard Other User",
  email: "dashboard-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Dashboard Test Workspace";
const VALID_PROJECT_NAME = "Dashboard Project";
const VALID_TASK_TITLE = "Dashboard Task";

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
  assigneeId: string | null;
  dueDate: string | null;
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

function dashboardUrl(workspaceId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/dashboard`;
}

function projectUrl(workspaceId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects`;
}

function taskUrl(workspaceId: string, projectId: string): string {
  return `${projectUrl(workspaceId)}/${projectId}/tasks`;
}

async function createProject(
  token: string,
  workspaceId: string,
  name: string = VALID_PROJECT_NAME,
): Promise<ProjectData> {
  const res = await request
    .post(projectUrl(workspaceId))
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

// Create a date-only string (YYYY-MM-DD) relative to today
function daysFromNow(days: number): string {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().split("T")[0];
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

describe("GET /api/v1/workspaces/:workspaceId/dashboard", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should return 200 with dashboard data for the workspace owner", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/Dashboard.*fetched/i);
      expect(res.body.data).toBeDefined();
      expect(res.body.data).toHaveProperty("summary");
      expect(res.body.data).toHaveProperty("recentTasks");
      expect(res.body.data).toHaveProperty("pagination");
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).not.toBeNull();
      expect(res.body).not.toHaveProperty("errors");
    });

    it("should return correct summary structure", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      await createTask(token, workspace.id, project.id, {
        status: "IN_PROGRESS",
      });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const summary = res.body.data.summary;
      expect(summary).toHaveProperty("totalProjects");
      expect(summary).toHaveProperty("totalMembers");
      expect(summary).toHaveProperty("taskCounts");
      expect(summary).toHaveProperty("overdueTasks");
      expect(summary.taskCounts).toHaveProperty("TODO");
      expect(summary.taskCounts).toHaveProperty("IN_PROGRESS");
      expect(summary.taskCounts).toHaveProperty("DONE");
      expect(summary.taskCounts).toHaveProperty("CANCELLED");
    });

    it("should return correct pagination structure", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const pagination = res.body.data.pagination;
      expect(pagination).toHaveProperty("page");
      expect(pagination).toHaveProperty("limit");
      expect(pagination).toHaveProperty("totalItems");
      expect(pagination).toHaveProperty("totalPages");
    });
  });

  // ─── Summary counts ──────────────────────────────────────────────────────

  describe("summary counts", () => {
    it("should return correct totalProjects count", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      await createProject(token, workspace.id, "Project A");
      await createProject(token, workspace.id, "Project B");
      await createProject(token, workspace.id, "Project C");

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.summary.totalProjects).toBe(3);
    });

    it("should return correct totalMembers count", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      // Owner is auto-added as member, plus the added member
      expect(res.body.data.summary.totalMembers).toBe(2);
    });

    it("should return correct taskCounts by status", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      // Create tasks via API (defaults to TODO)
      await createTask(token, workspace.id, project.id);
      const task2 = await createTask(token, workspace.id, project.id);
      const task3 = await createTask(token, workspace.id, project.id);
      const task4 = await createTask(token, workspace.id, project.id);

      // Update statuses via direct DB update (schema has no status on create)
      await prisma.task.update({
        where: { id: task2.id },
        data: { status: "IN_PROGRESS" },
      });
      await prisma.task.update({
        where: { id: task3.id },
        data: { status: "DONE" },
      });
      await prisma.task.update({
        where: { id: task4.id },
        data: { status: "CANCELLED" },
      });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const counts = res.body.data.summary.taskCounts;
      expect(counts.TODO).toBe(1);
      expect(counts.IN_PROGRESS).toBe(1);
      expect(counts.DONE).toBe(1);
      expect(counts.CANCELLED).toBe(1);
    });

    it("should return correct overdueTasks count", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Overdue task (past due date, not DONE/CANCELLED)
      const pastDate = daysFromNow(-1);
      await createTask(ownerToken, workspace.id, project.id, {
        dueDate: pastDate,
      });

      // Future task (not overdue)
      const futureDate = daysFromNow(1);
      await createTask(ownerToken, workspace.id, project.id, {
        dueDate: futureDate,
      });

      // Completed task with past date (should not count as overdue)
      const task3 = await createTask(ownerToken, workspace.id, project.id, {
        dueDate: pastDate,
      });
      await prisma.task.update({
        where: { id: task3.id },
        data: { status: "DONE" },
      });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.summary.overdueTasks).toBe(1);
    });
  });

  // ─── Recent tasks ────────────────────────────────────────────────────────

  describe("recent tasks", () => {
    it("should return paginated recent tasks ordered by createdAt desc", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await createTask(token, workspace.id, project.id, { title: "Task A" });
      await createTask(token, workspace.id, project.id, { title: "Task B" });
      await createTask(token, workspace.id, project.id, { title: "Task C" });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const tasks = res.body.data.recentTasks;
      expect(tasks.length).toBe(3);
      expect(tasks[0].title).toBe("Task C");
      expect(tasks[1].title).toBe("Task B");
      expect(tasks[2].title).toBe("Task A");
    });

    it("should include projectName in each task", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id, "My Project");
      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.recentTasks[0].projectName).toBe("My Project");
    });

    it("should respect the page and limit query params", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      for (let i = 0; i < 5; i++) {
        await createTask(token, workspace.id, project.id, {
          title: `Task ${i}`,
        });
      }

      const res = await request
        .get(`${dashboardUrl(workspace.id)}?page=1&limit=2`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.recentTasks.length).toBe(2);
      expect(res.body.data.pagination.page).toBe(1);
      expect(res.body.data.pagination.limit).toBe(2);
      expect(res.body.data.pagination.totalItems).toBe(5);
      expect(res.body.data.pagination.totalPages).toBe(3);
    });

    it("should return empty array when no tasks exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.recentTasks).toEqual([]);
      expect(res.body.data.pagination.totalItems).toBe(0);
      expect(res.body.data.pagination.totalPages).toBe(0);
    });
  });

  // ─── Access control: owner vs member ─────────────────────────────────────

  describe("access control: owner vs member", () => {
    it("should return all tasks in the workspace for an owner", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);

      // All tasks created by owner
      await createTask(ownerToken, workspace.id, project.id, {
        title: "Owner Task",
      });
      await createTask(ownerToken, workspace.id, project.id, {
        title: "Member Task 1",
        assigneeId: memberId,
      });
      await createTask(ownerToken, workspace.id, project.id, {
        title: "Member Task 2",
        assigneeId: memberId,
      });

      // Owner should see all 3 tasks
      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.summary.taskCounts.TODO).toBe(3);
      expect(res.body.data.recentTasks.length).toBe(3);
    });

    it("should return only assigned tasks for a workspace member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);

      // Owner creates an unassigned task
      await createTask(ownerToken, workspace.id, project.id, {
        title: "Unassigned Task",
      });

      // Owner creates a task assigned to the member
      await createTask(ownerToken, workspace.id, project.id, {
        title: "Assigned To Member",
        assigneeId: memberId,
      });

      // Member should see only their assigned task
      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.body.data.summary.taskCounts.TODO).toBe(1);
      expect(res.body.data.recentTasks.length).toBe(1);
      expect(res.body.data.recentTasks[0].title).toBe("Assigned To Member");
    });

    it("should return only member's overdue tasks for a workspace member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(ownerToken, workspace.id);
      await addMemberToProject(project.id, memberId);

      const pastDate = daysFromNow(-1);

      // Overdue task assigned to member
      await createTask(ownerToken, workspace.id, project.id, {
        title: "Member Overdue",
        assigneeId: memberId,
        dueDate: pastDate,
      });

      // Overdue task NOT assigned to member
      await createTask(ownerToken, workspace.id, project.id, {
        title: "Unassigned Overdue",
        dueDate: pastDate,
      });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.body.data.summary.overdueTasks).toBe(1);
    });

    it("should return only member's projects count for a workspace member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Create two projects, member is only in one
      const projectA = await createProject(
        ownerToken,
        workspace.id,
        "Project A",
      );
      await createProject(ownerToken, workspace.id, "Project B");
      await addMemberToProject(projectA.id, memberId);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.body.data.summary.totalProjects).toBe(1);
    });

    it("should return the full project count for an owner even if not a project member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Owner creates two projects but doesn't add themselves as member
      await createProject(ownerToken, workspace.id, "Project A");
      await createProject(ownerToken, workspace.id, "Project B");

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.summary.totalProjects).toBe(2);
    });
  });

  // ─── Not found ───────────────────────────────────────────────────────────

  describe("not found", () => {
    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(dashboardUrl(nonExistentId))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/dashboard`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/dashboard`)
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Active user ─────────────────────────────────────────────────────────

  describe("active user", () => {
    it("should return 403 when the user account is suspended", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });
  });

  // ─── Workspace membership ────────────────────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } = await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: params", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/not-a-uuid/dashboard`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });
  });

  // ─── Validation: query params ────────────────────────────────────────────

  describe("validation: query params", () => {
    it("should use default page=1 and limit=20 when no query params provided", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.pagination.page).toBe(1);
      expect(res.body.data.pagination.limit).toBe(20);
    });

    it("should return 422 when page is negative", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${dashboardUrl(workspace.id)}?page=-1`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when limit exceeds 100", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${dashboardUrl(workspace.id)}?limit=200`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when limit is zero", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${dashboardUrl(workspace.id)}?limit=0`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when page is zero", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(`${dashboardUrl(workspace.id)}?page=0`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should return zeros and empty arrays for a workspace with no projects or tasks", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.summary.totalProjects).toBe(0);
      expect(res.body.data.summary.totalMembers).toBe(1); // owner is a member
      expect(res.body.data.summary.taskCounts.TODO).toBe(0);
      expect(res.body.data.summary.overdueTasks).toBe(0);
      expect(res.body.data.recentTasks).toEqual([]);
    });

    it("should not include soft-deleted tasks in counts", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      const task = await createTask(token, workspace.id, project.id);

      // Soft-delete the task
      await prisma.task.update({
        where: { id: task.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.summary.taskCounts.TODO).toBe(0);
      expect(res.body.data.recentTasks.length).toBe(0);
    });

    it("should not include soft-deleted projects in counts", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.body.data.summary.totalProjects).toBe(0);
    });

    it("should handle member with no project memberships gracefully", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Owner creates a project but member is not added
      await createProject(ownerToken, workspace.id);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.summary.totalProjects).toBe(0);
      expect(res.body.data.summary.totalMembers).toBe(2);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash or token in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });

    it("should not expose internal database fields in task items", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);
      await createTask(token, workspace.id, project.id);

      const res = await request
        .get(dashboardUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const task = res.body.data.recentTasks[0];
      expect(task).not.toHaveProperty("deletedAt");
      expect(task).not.toHaveProperty("createdById");
      expect(task).not.toHaveProperty("assignedById");
    });
  });
});
