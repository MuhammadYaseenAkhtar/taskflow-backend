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
  name: "Project Owner",
  email: "project-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Project Member",
  email: "project-member@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";
const VALID_PROJECT_NAME = "My Project";
const VALID_DESCRIPTION = "A project for testing purposes";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WorkspaceData {
  id: string;
  name: string;
  ownerId: string;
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

function projectUrl(workspaceId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects`;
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

describe("POST /api/v1/workspaces/:workspaceId/projects", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should create a project and return 201 with project data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Project has been created successfully.");

      // Response data shape
      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.name).toBe(VALID_PROJECT_NAME);
      expect(res.body.data.workspaceId).toBe(workspace.id);
      expect(res.body.data.createdById).toBe(workspace.ownerId);
      expect(res.body.data.description).toBeNull();
      expect(res.body.data.createdAt).toBeDefined();
      expect(res.body.data.updatedAt).toBeDefined();
    });

    it("should create a project with an optional description", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME, description: VALID_DESCRIPTION });

      expect(res.status).toBe(201);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
    });

    it("should create a project with a name exactly 2 characters long", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "ab" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("ab");
    });

    it("should create a project with a name exactly 100 characters long", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const longName = "a".repeat(100);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: longName });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe(longName);
    });

    it("should trim leading and trailing whitespace from the name", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "  My Trimmed Project  " });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("My Trimmed Project");
    });

    it("should create a project with a name containing digits, hyphens, apostrophes, and dots", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "O'Brien's Sprint v2.1" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("O'Brien's Sprint v2.1");
    });

    it("should create a project with a name containing unicode characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Mühammad's مشروع" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("Mühammad's مشروع");
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects`)
        .set("Authorization", "Bearer invalid-token-here")
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects`)
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(201);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Cookie", `accessToken=${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(201);
    });

    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Deactivate the user
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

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
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: workspaceId param ───────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(`${WORKSPACE_URL}/not-a-uuid/projects`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(`${WORKSPACE_URL}/12345/projects`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/projects`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000/projects`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: name ────────────────────────────────────────────────────

  describe("validation: name", () => {
    it("should return 422 when name is missing", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);

      const nameError = res.body.errors.find((e: any) => e.path === "name");
      expect(nameError).toBeDefined();
    });

    it("should return 422 when name is an empty string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name is only whitespace (trimmed to empty)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "   " });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name is a single character (less than 2)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "A" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name exceeds 100 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "a".repeat(101) });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it('should return 422 when name contains invalid special characters (like @, #, $, %, ^, &, *, +, =, {, }, |, \\, :, ;, ", <, >, ?, /, `, ~)', async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const invalidChars = ["@", "#", "$", "%", "^", "&", "*", "="];

      for (const char of invalidChars) {
        const res = await request
          .post(projectUrl(workspace.id))
          .set("Authorization", `Bearer ${token}`)
          .send({ name: `project${char}name` });

        expect(res.status).toBe(422);
      }
    });

    it("should return 422 when name contains newlines or tabs", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "line1\nline2" });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: description ─────────────────────────────────────────────

  describe("validation: description", () => {
    it("should return 422 when description contains invalid characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({
          name: VALID_PROJECT_NAME,
          description: "description with @#$",
        });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description is too short (less than 3 characters)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME, description: "ab" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when description exceeds 200 characters", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME, description: "a".repeat(201) });

      expect(res.status).toBe(422);
    });
  });

  // ─── Duplicate names ─────────────────────────────────────────────────────

  describe("duplicate names", () => {
    it("should return 409 when creating a project with the same name in the same workspace", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // First creation succeeds
      await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME })
        .expect(201);

      // Second creation with the same name must fail
      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it("should allow different workspaces to have projects with the same name", async () => {
      const token = await getAccessToken();

      const ws1 = await createWorkspace(token, "Workspace Alpha");
      const ws2 = await createWorkspace(token, "Workspace Beta");

      // Create project in first workspace
      await request
        .post(projectUrl(ws1.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME })
        .expect(201);

      // Create project with same name in second workspace — should succeed
      const res = await request
        .post(projectUrl(ws2.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe(VALID_PROJECT_NAME);
    });

    it("should treat project names as case-insensitive (same name different case = duplicate)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Create with lowercase
      await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "my project" })
        .expect(201);

      // Create with uppercase — should return 409 Conflict
      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "My Project" });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it("should allow creating a project with the same name after the first one is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const createRes = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME })
        .expect(201);

      // Soft-delete the project directly
      await prisma.project.update({
        where: { id: createRes.body.data.id },
        data: { deletedAt: new Date() },
      });

      // Try creating with the same name again — should succeed
      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe(VALID_PROJECT_NAME);
      expect(res.body.data.id).not.toBe(createRes.body.data.id);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${otherToken}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .post(`${WORKSPACE_URL}/${nonExistentId}/projects`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to create a project", async () => {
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

      // Member tries to create a project
      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });
  });

  // ─── Response structure ──────────────────────────────────────────────────

  describe("response structure", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });

    it("should return consistent field types in the response data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME, description: VALID_DESCRIPTION });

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

    it("should return description as null when not provided", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.body.data.description).toBeNull();
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty(
        "message",
        "Project has been created successfully.",
      );
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).not.toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Database state ──────────────────────────────────────────────────────

  describe("database state", () => {
    it("should persist the project in the database", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME, description: VALID_DESCRIPTION });

      const projectId = res.body.data.id;

      const project = await prisma.project.findUnique({
        where: { id: projectId },
      });
      expect(project).toBeDefined();
      expect(project!.name).toBe(VALID_PROJECT_NAME);
      expect(project!.description).toBe(VALID_DESCRIPTION);
      expect(project!.workspaceId).toBe(workspace.id);
      expect(project!.deletedAt).toBeNull();
    });

    it("should link the project to the correct workspace and creator", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_PROJECT_NAME });

      // Verify workspace relation
      const workspaceWithProjects = await prisma.workspace.findUnique({
        where: { id: workspace.id },
        include: { projects: { where: { deletedAt: null } } },
      });
      expect(workspaceWithProjects!.projects.length).toBe(1);
      expect(workspaceWithProjects!.projects[0].id).toBe(res.body.data.id);

      // Verify creator relation
      const creator = await prisma.user.findUnique({
        where: { email: TEST_OWNER.email },
        include: { createdProjects: { where: { deletedAt: null } } },
      });
      expect(creator!.createdProjects.length).toBe(1);
      expect(creator!.createdProjects[0].id).toBe(res.body.data.id);
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle SQL-injection-like strings in the project name safely", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const maliciousNames = [
        "' OR 1=1; --",
        "'; DROP TABLE projects; --",
        "<script>alert('xss')</script>",
        "Robert'); DROP TABLE Students;--",
      ];

      for (const malicious of maliciousNames) {
        const res = await request
          .post(projectUrl(workspace.id))
          .set("Authorization", `Bearer ${token}`)
          .send({ name: malicious });

        // Either validation rejects it (422) or it creates successfully (201)
        // It should NEVER return a 500 or expose sensitive info
        expect([201, 422]).toContain(res.status);
        if (res.status === 422) {
          expect(res.body.success).toBe(false);
        }
      }
    });
  });
});
