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

const TEST_OWNER_2 = {
  name: "GetById Co-Owner",
  email: "getbyid-co-owner@example.com",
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

describe("GET /api/v1/workspaces/:workspaceId/projects/:projectId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should fetch a project by its ID and return 200 with project data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const createdProject = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .get(projectByIdUrl(workspace.id, createdProject.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/Project.*fetched/i);

      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBe(createdProject.id);
      expect(res.body.data.name).toBe(VALID_PROJECT_NAME);
      expect(res.body.data.description).toBe(VALID_DESCRIPTION);
      expect(res.body.data.workspaceId).toBe(workspace.id);
      expect(res.body.data.createdById).toBe(workspace.ownerId);
    });

    it("should return a project with null description when it has none", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const createdProject = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
      );

      const res = await request
        .get(projectByIdUrl(workspace.id, createdProject.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.description).toBeNull();
    });

    it("should return a project with correct field types", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const createdProject = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .get(projectByIdUrl(workspace.id, createdProject.id))
        .set("Authorization", `Bearer ${token}`);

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
      const createdProject = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
      );

      const res = await request
        .get(projectByIdUrl(workspace.id, createdProject.id))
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
    it("should return 404 when the project ID does not exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(projectByIdUrl(workspace.id, nonExistentId))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const createdProject = await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
      );

      // Soft-delete the project
      await prisma.project.update({
        where: { id: createdProject.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(projectByIdUrl(workspace.id, createdProject.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when a project from a different workspace is accessed", async () => {
      const token = await getAccessToken();
      const ws1 = await createWorkspace(token, "Workspace One");
      const ws2 = await createWorkspace(token, "Workspace Two");

      const projectInWs1 = await createProject(token, ws1.id, "WS1 Project");

      // Try to access WS1's project via WS2's URL
      const res = await request
        .get(projectByIdUrl(ws2.id, projectInWs1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Owner visibility ────────────────────────────────────────────────────

  describe("owner visibility", () => {
    it("should allow an owner to fetch any project in the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(
        ownerToken,
        workspace.id,
        "Owner Created Project",
      );

      // Owner can fetch it
      const res = await request
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(project.id);
    });

    it("should allow a co-owner to fetch a project created by another owner", async () => {
      const { token: owner1Token } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: owner2Token, userId: owner2Id } =
        await getAccessTokenAndUserId(TEST_OWNER_2);

      const workspace = await createWorkspace(owner1Token);
      await addMemberToWorkspace(workspace.id, owner2Id, "OWNER");

      const project = await createProject(
        owner1Token,
        workspace.id,
        "Project by Owner 1",
      );

      // Co-owner fetches it
      const res = await request
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${owner2Token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(project.id);
      expect(res.body.data.name).toBe("Project by Owner 1");
    });
  });

  // ─── Member visibility ───────────────────────────────────────────────────

  describe("member visibility", () => {
    it("should allow a member to fetch a project they are assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(
        ownerToken,
        workspace.id,
        "Shared Project",
      );
      await addMemberToProject(project.id, memberId);

      const res = await request
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(project.id);
      expect(res.body.data.name).toBe("Shared Project");
    });

    it("should return 404 when a member fetches a project they are not assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(
        ownerToken,
        workspace.id,
        "Restricted Project",
      );
      // Member is NOT added to this project

      const res = await request
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should isolate members — Member A cannot fetch Member B's assigned project", async () => {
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

      // Member A tries to fetch Project B
      const res = await request
        .get(projectByIdUrl(workspace.id, projectB.id))
        .set("Authorization", `Bearer ${memberAToken}`);

      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(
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
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const project = await createProject(token, workspace.id);

      const res = await request
        .get(projectByIdUrl(workspace.id, project.id))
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
        .get(projectByIdUrl(workspace.id, project.id))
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
        .get(projectByIdUrl(workspace.id, project.id))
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
        .get(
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
        .get(
          `${WORKSPACE_URL}/12345/projects/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when projectId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects/00000000-0000-0000-0000-00000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when both workspaceId and projectId are invalid", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/bad-uuid/projects/bad-uuid-2`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      // Should have errors for both params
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
        .get(projectByIdUrl(workspace.id, project.id))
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
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(`${WORKSPACE_URL}/${nonExistentId}/projects/${nonExistentId}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: member-level access ──────────────────────────────────

  describe("authorization: member-level access", () => {
    it("should allow a regular member to access a project they are assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const project = await createProject(
        ownerToken,
        workspace.id,
        "Member Accessible Project",
      );
      await addMemberToProject(project.id, memberId);

      const res = await request
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe("Member Accessible Project");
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
        .get(projectByIdUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });
});
