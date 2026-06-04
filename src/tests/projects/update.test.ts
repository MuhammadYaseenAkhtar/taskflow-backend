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

const TEST_OTHER = {
  name: "Update Other User",
  email: "update-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";
const VALID_PROJECT_NAME = "My Project";
const VALID_DESCRIPTION = "A project for testing purposes";
const UPDATED_NAME = "Updated Project";
const UPDATED_DESCRIPTION = "An updated description for the project";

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

describe("PATCH /api/v1/workspaces/:workspaceId/projects/:projectId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should update both name and description and return 200 with updated project", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME, description: UPDATED_DESCRIPTION });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe(
        "Project details have been updated successfully.",
      );

      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBe(project.id);
      expect(res.body.data.name).toBe(UPDATED_NAME);
      expect(res.body.data.description).toBe(UPDATED_DESCRIPTION);
      expect(res.body.data.workspaceId).toBe(workspace.id);
    });

    it("should update only the name when description is omitted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(UPDATED_NAME);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
    });

    it("should update only the description when name is omitted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: UPDATED_DESCRIPTION });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(VALID_PROJECT_NAME);
      expect(res.body.data.description).toBe(UPDATED_DESCRIPTION);
    });

    it("should return the project unchanged when no fields are provided (empty body)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(VALID_PROJECT_NAME);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
    });

    it("should return the project unchanged when name and description match existing values", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME, description: VALID_DESCRIPTION });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(VALID_PROJECT_NAME);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
    });

    it("should allow changing the name casing (case-only rename)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        "my project",
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "My Project" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("My Project");
    });

    it("should update the updatedAt timestamp", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
      );

      const originalUpdatedAt = project.updatedAt;

      // Wait briefly so the timestamp differs
      await new Promise((r) => setTimeout(r, 100));

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(200);
      expect(res.body.data.updatedAt).not.toBe(originalUpdatedAt);
    });

    it("should return the project with correct field types after update", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME, description: UPDATED_DESCRIPTION });

      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
        description: expect.any(String),
        workspaceId: expect.any(String),
        createdById: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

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
    it("should return 404 when the project ID does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .patch(projectByIdUrl(workspace.id, nonExistentId))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
      );

      // Soft-delete the project
      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when a project from a different workspace is accessed", async () => {
      const token = await getAccessToken();
      const ws1 = await createWorkspace(token, "Workspace One");
      const ws2 = await createWorkspace(token, "Workspace Two");

      const projectInWs1 = await createProject(token, ws1.id, "WS1 Project");

      // Try to update WS1's project via WS2's URL
      const res = await request
        .patch(projectByIdUrl(ws2.id, projectInWs1.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.patch(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token")
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Cookie", `accessToken=${token}`)
        .send({ name: UPDATED_NAME });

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
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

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
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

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
          `${WORKSPACE_URL}/not-a-uuid/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when projectId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/not-a-uuid`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(422);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(
          `${WORKSPACE_URL}/12345/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(422);
    });

    it("should return 422 when projectId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-00000000000`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(422);
    });

    it("should return 422 when both workspaceId and projectId are invalid", async () => {
      const token = await getAccessToken();

      const res = await request
        .patch(`${WORKSPACE_URL}/bad-uuid/projects/bad-uuid-2`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(422);
      expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
    });
  });

  // ─── Validation: body ────────────────────────────────────────────────────

  describe("validation: body", () => {
    it("should return 422 when name is an empty string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name is only whitespace (trimmed to empty)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "   " });

      expect(res.status).toBe(422);
    });

    it("should return 422 when name is a single character (less than 2)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "A" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when name exceeds 100 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "a".repeat(101) });

      expect(res.status).toBe(422);
    });

    it("should return 422 when name contains invalid special characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const invalidChars = ["@", "#", "$", "%", "^", "&", "*", "="];

      for (const char of invalidChars) {
        const res = await request
          .patch(projectByIdUrl(workspace.id, project.id))
          .set("Authorization", `Bearer ${token}`)
          .send({ name: `project${char}name` });

        expect(res.status).toBe(422);
      }
    });

    it("should return 422 when description is too short (less than 3 characters)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "ab" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description exceeds 200 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "a".repeat(201) });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description contains invalid characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "description with @#$" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description is null", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: null });

      expect(res.status).toBe(422);
    });
  });

  // ─── Duplicate names ─────────────────────────────────────────────────────

  describe("duplicate names", () => {
    it("should return 409 when renaming to a name that already exists in the same workspace", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Create two projects
      await createProject(token, workspace.id, "Existing Project");
      const projectToUpdate = await createProject(
        token,
        workspace.id,
        "Project To Update",
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, projectToUpdate.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Existing Project" });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it("should allow renaming to a name that exists in a different workspace", async () => {
      const token = await getAccessToken();

      const ws1 = await createWorkspace(token, "Workspace Alpha");
      const ws2 = await createWorkspace(token, "Workspace Beta");

      // Same name in both workspaces
      await createProject(token, ws1.id, "Shared Name");
      const projectInWs2 = await createProject(token, ws2.id, "Original Name");

      // Rename WS2's project to match WS1's
      const res = await request
        .patch(projectByIdUrl(ws2.id, projectInWs2.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Shared Name" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("Shared Name");
    });

    it("should allow updating description without triggering a duplicate name error", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createProject(token, workspace.id, "First Project");
      const secondProject = await createProject(
        token,
        workspace.id,
        "Second Project",
      );

      // Only update description — should not trigger name conflict
      const res = await request
        .patch(projectByIdUrl(workspace.id, secondProject.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ description: "Updated description for second project" });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("Second Project");
      expect(res.body.data.description).toBe(
        "Updated description for second project",
      );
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
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${otherToken}`)
        .send({ name: UPDATED_NAME });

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
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .patch(`${WORKSPACE_URL}/${nonExistentId}/projects/${nonExistentId}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to update a project", async () => {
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
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ name: UPDATED_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash or token in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME, description: UPDATED_DESCRIPTION });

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
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME, description: UPDATED_DESCRIPTION });

      const dbProject = await prisma.project.findUnique({
        where: { id: project.id },
      });
      expect(dbProject).toBeDefined();
      expect(dbProject!.name).toBe(UPDATED_NAME);
      expect(dbProject!.description).toBe(UPDATED_DESCRIPTION);
      expect(dbProject!.deletedAt).toBeNull();
    });

    it("should not affect other fields when only name is updated", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      await request
        .patch(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: UPDATED_NAME });

      const dbProject = await prisma.project.findUnique({
        where: { id: project.id },
      });
      expect(dbProject!.name).toBe(UPDATED_NAME);
      expect(dbProject!.description).toBe(VALID_DESCRIPTION);
      expect(dbProject!.workspaceId).toBe(workspace.id);
      expect(dbProject!.createdById).toBe(workspace.ownerId);
    });
  });
});
