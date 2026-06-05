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

const TEST_MEMBER_A = {
  name: "List Member A",
  email: "list-member-a@example.com",
  password: "securepassword123",
};

const TEST_MEMBER_B = {
  name: "List Member B",
  email: "list-member-b@example.com",
  password: "securepassword123",
};

const TEST_OTHER_USER = {
  name: "List Other",
  email: "list-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";
const VALID_PROJECT_NAME = "Test Project";
const NON_EXISTENT_UUID = "00000000-0000-0000-0000-000000000000";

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

async function addMemberToWorkspace(
  workspaceId: string,
  userId: string,
): Promise<void> {
  await prisma.workspaceMember.create({
    data: {
      workspaceId,
      userId,
      role: "MEMBER",
    },
  });
}

async function addMembersToProject(
  projectId: string,
  userIds: string[],
): Promise<void> {
  await prisma.projectMember.createMany({
    data: userIds.map((userId) => ({ projectId, userId })),
  });
}

function projectMembersUrl(workspaceId: string, projectId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/projects/${projectId}/members`;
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

describe("GET /api/v1/workspaces/:workspaceId/projects/:projectId/members", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should return all project members when called by the owner", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberAId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);
      const { userId: memberBId } =
        await getAccessTokenAndUserId(TEST_MEMBER_B);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberAId);
      await addMemberToWorkspace(workspace.id, memberBId);

      // Assign both to the project
      await addMembersToProject(project.id, [memberAId, memberBId]);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBe(2);
    });

    it("should return members when called by a regular workspace member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Assign the member to the project
      await addMembersToProject(project.id, [memberId]);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBe(1);
    });

    it("should return members with the correct structure (id, name, email, avatarUrl)", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await addMembersToProject(project.id, [memberId]);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);

      const member = res.body.data[0];
      expect(member).toHaveProperty("id");
      expect(member).toHaveProperty("name");
      expect(member).toHaveProperty("email");
      expect(member).toHaveProperty("avatarUrl");
      expect(
        member.avatarUrl === null || typeof member.avatarUrl === "string",
      ).toBe(true);
      // Should NOT have role or other ProjectMember fields
      expect(member).not.toHaveProperty("role");
      expect(member).not.toHaveProperty("projectId");
    });

    it("should return an empty array when the project has no assigned members", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBe(0);
    });
  });

  // ─── Not found ───────────────────────────────────────────────────────────

  describe("not found", () => {
    it("should return 404 when the project does not exist", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .get(projectMembersUrl(workspace.id, NON_EXISTENT_UUID))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Soft-delete the project
      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set("Authorization", "Bearer invalid-token-here");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        );

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Cookie", `accessToken=${ownerToken}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Active user ─────────────────────────────────────────────────────────

  describe("active user", () => {
    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Deactivate the user
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .get(projectMembersUrl(workspace.id, NON_EXISTENT_UUID))
        .set("Authorization", `Bearer ${token}`);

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
        .get(projectMembersUrl(workspace.id, NON_EXISTENT_UUID))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: params", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .get(
          `${WORKSPACE_URL}/not-a-uuid/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when projectId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .get(`${WORKSPACE_URL}/${workspace.id}/projects/not-a-uuid/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .get(`${WORKSPACE_URL}/12345/projects/${NON_EXISTENT_UUID}/members`)
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when projectId has extra characters after UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .get(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}-extra/members`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the requester is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } =
        await getAccessTokenAndUserId(TEST_OTHER_USER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${otherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .get(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when a workspace member tries to list members of a project in a different workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace1 = await createWorkspace(ownerToken, "Workspace One");
      const workspace2 = await createWorkspace(ownerToken, "Workspace Two");
      const project1 = await createProject(ownerToken, workspace1.id);

      // Member is only in workspace2, not workspace1
      await addMemberToWorkspace(workspace2.id, memberId);

      // Member tries to list members of project1 — they are NOT a member of workspace1
      const res = await request
        .get(projectMembersUrl(workspace1.id, project1.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Response structure ──────────────────────────────────────────────────

  describe("response structure", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await addMembersToProject(project.id, [memberId]);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });

    it("should return consistent field types in the response data", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await addMembersToProject(project.id, [memberId]);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.length).toBe(1);
      const member = res.body.data[0];
      expect(member).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
        email: expect.any(String),
      });
      expect(
        member.avatarUrl === null || typeof member.avatarUrl === "string",
      ).toBe(true);
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should return member details matching the registered user data", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);
      await addMembersToProject(project.id, [memberId]);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      const memberInList = res.body.data.find(
        (m: { id: string }) => m.id === memberId,
      );
      expect(memberInList).toBeDefined();
      expect(memberInList.name).toBe(TEST_MEMBER_A.name);
      expect(memberInList.email).toBe(TEST_MEMBER_A.email);
    });

    it("should not return members from other projects in the same workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberAId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);
      const { userId: memberBId } =
        await getAccessTokenAndUserId(TEST_MEMBER_B);

      const workspace = await createWorkspace(ownerToken);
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

      await addMemberToWorkspace(workspace.id, memberAId);
      await addMemberToWorkspace(workspace.id, memberBId);

      // Assign member A only to project A, member B only to project B
      await addMembersToProject(projectA.id, [memberAId]);
      await addMembersToProject(projectB.id, [memberBId]);

      // List members of project A — should only include member A
      const res = await request
        .get(projectMembersUrl(workspace.id, projectA.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].id).toBe(memberAId);
    });

    it("should reflect new assignments immediately after they are made", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER_A);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Check initial (no members)
      const resBefore = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(resBefore.body.data.length).toBe(0);

      // Assign member
      await addMembersToProject(project.id, [memberId]);

      // Check updated
      const resAfter = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(resAfter.body.data.length).toBe(1);
      expect(resAfter.body.data[0].id).toBe(memberId);
    });

    it("should return members in the order they were assigned (createdAt ascending)", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberAId } =
        await getAccessTokenAndUserId(TEST_MEMBER_A);
      const { userId: memberBId } =
        await getAccessTokenAndUserId(TEST_MEMBER_B);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberAId);
      await addMemberToWorkspace(workspace.id, memberBId);

      // Add member B first, then member A (to test ordering)
      await addMembersToProject(project.id, [memberBId]);
      await addMembersToProject(project.id, [memberAId]);

      const res = await request
        .get(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.body.data.length).toBe(2);
      // member B was added first, so should appear first
      expect(res.body.data[0].id).toBe(memberBId);
      expect(res.body.data[1].id).toBe(memberAId);
    });
  });
});
