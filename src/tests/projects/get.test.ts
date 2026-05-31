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
  name: "GET Owner",
  email: "get-owner@example.com",
  password: "securepassword123",
};

const TEST_OWNER_2 = {
  name: "GET Co-Owner",
  email: "get-co-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_A = {
  name: "GET Member A",
  email: "get-member-a@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_B = {
  name: "GET Member B",
  email: "get-member-b@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "GET Other User",
  email: "get-other@example.com",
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

describe("GET /api/v1/workspaces/:workspaceId/projects", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should return an empty list when no projects exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/All Projects.*fetched/i);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data).toHaveLength(0);
    });

    it("should return all projects for the workspace owner", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createProject(token, workspace.id, "Project Alpha");
      await createProject(token, workspace.id, "Project Beta");
      await createProject(token, workspace.id, "Project Gamma");

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);

      const names = res.body.data.map((p: any) => p.name).sort();
      expect(names).toEqual(["Project Alpha", "Project Beta", "Project Gamma"]);
    });

    it("should return projects with correct field types", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);

      const project = res.body.data[0];
      expect(project).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
        description: expect.any(String),
        workspaceId: expect.any(String),
        createdById: expect.any(String),
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it("should return description as null when project has no description", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createProject(token, workspace.id, VALID_PROJECT_NAME);

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].description).toBeNull();
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createProject(token, workspace.id, "Test Project");

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Owner visibility ────────────────────────────────────────────────────

  describe("owner visibility", () => {
    it("should allow the workspace owner to see all projects in the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Owner creates two projects
      const project1 = await createProject(
        ownerToken,
        workspace.id,
        "Project One",
      );
      const project2 = await createProject(
        ownerToken,
        workspace.id,
        "Project Two",
      );

      // Member is only added to Project One
      await addMemberToProject(project1.id, memberId);

      // Owner calls GET — should see both projects
      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);

      const ids = res.body.data.map((p: any) => p.id).sort();
      expect(ids).toEqual([project1.id, project2.id].sort());
    });

    it("should allow a second owner to see all projects created by the first owner", async () => {
      const { token: owner1Token } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: owner2Token, userId: owner2Id } =
        await getAccessTokenAndUserId(TEST_OWNER_2);

      const workspace = await createWorkspace(owner1Token);

      // Add second user as OWNER
      await addMemberToWorkspace(workspace.id, owner2Id, "OWNER");

      // Owner 1 creates a project
      await createProject(owner1Token, workspace.id, "Project by Owner 1");

      // Owner 2 calls GET — should see the project even though they didn't create it
      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${owner2Token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].name).toBe("Project by Owner 1");
    });
  });

  // ─── Member visibility ───────────────────────────────────────────────────

  describe("member visibility", () => {
    it("should only return projects the member is assigned to", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Owner creates two projects
      const project1 = await createProject(
        ownerToken,
        workspace.id,
        "Project One",
      );
      await createProject(ownerToken, workspace.id, "Project Two");

      // Member is only added to Project One
      await addMemberToProject(project1.id, memberId);

      // Member calls GET — should see only Project One
      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].id).toBe(project1.id);
      expect(res.body.data[0].name).toBe("Project One");
    });

    it("should return an empty list when a member is not assigned to any project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Owner creates a project but doesn't add the member
      await createProject(ownerToken, workspace.id, "Solo Project");

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data).toHaveLength(0);
    });

    it("should only return projects assigned to this specific member, not other members", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberAToken, userId: memberAId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);
      const { token: memberBToken, userId: memberBId } =
        await getAccessTokenAndUserId(TEST_MEMBER_B);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberAId, "MEMBER");
      await addMemberToWorkspace(workspace.id, memberBId, "MEMBER");

      // Owner creates two projects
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

      // Assign each member to a different project
      await addMemberToProject(projectA.id, memberAId);
      await addMemberToProject(projectB.id, memberBId);

      // Member A sees only Project A
      const resA = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberAToken}`);

      expect(resA.status).toBe(200);
      expect(resA.body.data).toHaveLength(1);
      expect(resA.body.data[0].id).toBe(projectA.id);

      // Member B sees only Project B
      const resB = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberBToken}`);

      expect(resB.status).toBe(200);
      expect(resB.body.data).toHaveLength(1);
      expect(resB.body.data[0].id).toBe(projectB.id);
    });

    it("should work for a member assigned to multiple projects", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      // Owner creates three projects
      const project1 = await createProject(
        ownerToken,
        workspace.id,
        "Project Alpha",
      );
      const project2 = await createProject(
        ownerToken,
        workspace.id,
        "Project Beta",
      );
      await createProject(ownerToken, workspace.id, "Project Gamma");

      // Member is added to two of them
      await addMemberToProject(project1.id, memberId);
      await addMemberToProject(project2.id, memberId);

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);

      const names = res.body.data.map((p: any) => p.name).sort();
      expect(names).toEqual(["Project Alpha", "Project Beta"]);
    });
  });

  // ─── Soft-deleted projects ───────────────────────────────────────────────

  describe("soft-deleted projects", () => {
    it("should not return soft-deleted projects for an owner", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createProject(token, workspace.id, "Active Project");
      const deletedProject = await createProject(
        token,
        workspace.id,
        "To Be Deleted",
      );

      // Soft-delete the project directly
      await prisma.project.update({
        where: { id: deletedProject.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].name).toBe("Active Project");
    });

    it("should not return soft-deleted projects for a member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      await addMemberToWorkspace(workspace.id, memberId, "MEMBER");

      const activeProject = await createProject(
        ownerToken,
        workspace.id,
        "Active Project",
      );
      const deletedProject = await createProject(
        ownerToken,
        workspace.id,
        "Deleted Project",
      );

      // Add member to both projects
      await addMemberToProject(activeProject.id, memberId);
      await addMemberToProject(deletedProject.id, memberId);

      // Soft-delete one project
      await prisma.project.update({
        where: { id: deletedProject.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].name).toBe("Active Project");
    });
  });

  // ─── Workspace scoping ───────────────────────────────────────────────────

  describe("workspace scoping", () => {
    it("should only return projects belonging to the requested workspace", async () => {
      const token = await getAccessToken();

      const ws1 = await createWorkspace(token, "Workspace One");
      const ws2 = await createWorkspace(token, "Workspace Two");

      await createProject(token, ws1.id, "WS1 Project");
      await createProject(token, ws2.id, "WS2 Project");

      const res = await request
        .get(projectUrl(ws1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].name).toBe("WS1 Project");
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects`)
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/projects`)
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        );

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Cookie", `accessToken=${token}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Active user ─────────────────────────────────────────────────────────

  describe("active user", () => {
    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: workspaceId param ───────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/not-a-uuid/projects`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/12345/projects`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has extra characters after valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/projects`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000/projects`)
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

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(`${WORKSPACE_URL}/${nonExistentId}/projects`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: member-level access ──────────────────────────────────

  describe("authorization: member-level access", () => {
    it("should allow a regular member to access the endpoint (returning assigned projects)", async () => {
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
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].name).toBe("Shared Project");
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash or token in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createProject(
        token,
        workspace.id,
        VALID_PROJECT_NAME,
        VALID_DESCRIPTION,
      );

      const res = await request
        .get(projectUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });
});
