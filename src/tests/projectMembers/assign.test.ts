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
  name: "Assign Owner",
  email: "assign-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Assign Member",
  email: "assign-member@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "Assign Other",
  email: "assign-other@example.com",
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

describe("POST /api/v1/workspaces/:workspaceId/projects/:projectId/members", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should assign a workspace member to a project and return 201", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Add member to workspace first
      await addMemberToWorkspace(workspace.id, memberId);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe(
        "Member has been assigned to the project successfully.",
      );
      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.projectId).toBe(project.id);
      expect(res.body.data.userId).toBe(memberId);
      expect(res.body).not.toHaveProperty("meta");
    });

    it("should persist the project member record in the database", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId })
        .expect(201);

      const record = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: memberId,
          },
        },
      });
      expect(record).toBeDefined();
      expect(record!.id).toBe(res.body.data.id);
      expect(record!.projectId).toBe(project.id);
      expect(record!.userId).toBe(memberId);
    });
  });

  // ─── Already assigned ────────────────────────────────────────────────────

  describe("already assigned", () => {
    it("should return 409 when the user is already assigned to the project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // First assignment succeeds
      await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId })
        .expect(201);

      // Second assignment fails with 409
      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already assigned/i);
    });

    it("should allow assigning the same user to a different project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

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

      await addMemberToWorkspace(workspace.id, memberId);

      // Assign to first project
      await request
        .post(projectMembersUrl(workspace.id, projectA.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId })
        .expect(201);

      // Assign to second project — should succeed
      const res = await request
        .post(projectMembersUrl(workspace.id, projectB.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(201);
      expect(res.body.data.projectId).toBe(projectB.id);
    });
  });

  // ─── Not found / Bad request ─────────────────────────────────────────────

  describe("not found & bad request", () => {
    it("should return 404 when the project does not exist", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      await addMemberToWorkspace(workspace.id, memberId);

      const res = await request
        .post(projectMembersUrl(workspace.id, NON_EXISTENT_UUID))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 404 when the project is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Soft-delete the project
      await prisma.project.update({
        where: { id: project.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not found/i);
    });

    it("should return 400 when the target user is not a workspace member", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: otherUserId } = await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // otherUser is NOT added as a workspace member

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: otherUserId });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not a member of this workspace/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request
        .post(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
        )
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .post(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set("Authorization", "Bearer invalid-token-here")
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .post(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(201);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Cookie", `accessToken=${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(201);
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
        .post(projectMembersUrl(workspace.id, NON_EXISTENT_UUID))
        .set("Authorization", `Bearer ${token}`)
        .send({ userId: NON_EXISTENT_UUID });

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
        .post(projectMembersUrl(workspace.id, NON_EXISTENT_UUID))
        .set("Authorization", `Bearer ${token}`)
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: params ──────────────────────────────────────────────────

  describe("validation: params", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .post(
          `${WORKSPACE_URL}/not-a-uuid/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when projectId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .post(`${WORKSPACE_URL}/${workspace.id}/projects/not-a-uuid/members`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .post(`${WORKSPACE_URL}/12345/projects/${NON_EXISTENT_UUID}/members`)
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(422);
    });

    it("should return 422 when projectId has extra characters after UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);

      const res = await request
        .post(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}-extra/members`,
        )
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: NON_EXISTENT_UUID });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: body ────────────────────────────────────────────────────

  describe("validation: body", () => {
    it("should return 422 when userId is not a valid UUID", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: "not-a-uuid" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when userId is missing from the body", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({});

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the requester is not a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: otherToken } = await getAccessTokenAndUserId(TEST_OTHER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // other user tries to assign — they are not a workspace member
      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${otherToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const res = await request
        .post(
          `${WORKSPACE_URL}/${NON_EXISTENT_UUID}/projects/${NON_EXISTENT_UUID}/members`,
        )
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to assign a user to a project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Member tries to assign themselves (or anyone) — should fail
      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should allow the same user to be assigned to multiple projects in the same workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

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
      const projectC = await createProject(
        ownerToken,
        workspace.id,
        "Project C",
      );

      await addMemberToWorkspace(workspace.id, memberId);

      // Assign to all three projects
      await request
        .post(projectMembersUrl(workspace.id, projectA.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId })
        .expect(201);

      await request
        .post(projectMembersUrl(workspace.id, projectB.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId })
        .expect(201);

      const res = await request
        .post(projectMembersUrl(workspace.id, projectC.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(201);

      // Verify all three records exist
      const count = await prisma.projectMember.count({
        where: { userId: memberId },
      });
      expect(count).toBe(3);
    });

    it("should allow the owner to assign themselves to a project", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: ownerId });

      expect(res.status).toBe(201);
      expect(res.body.data.userId).toBe(ownerId);
      expect(res.body.data.projectId).toBe(project.id);
    });

    it("should allow assigning multiple different members to the same project", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberAId } = await getAccessTokenAndUserId(TEST_MEMBER);
      const { userId: otherId } = await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      // Add both members to workspace
      await addMemberToWorkspace(workspace.id, memberAId);
      await addMemberToWorkspace(workspace.id, otherId);

      // Assign owner
      await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: ownerId })
        .expect(201);

      // Assign member A
      await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberAId })
        .expect(201);

      // Assign member B
      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: otherId });

      expect(res.status).toBe(201);

      // Verify all three records exist
      const count = await prisma.projectMember.count({
        where: { projectId: project.id },
      });
      expect(count).toBe(3);
    });

    it("should allow assigning a workspace member after being removed from the project", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Assign initially
      await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId })
        .expect(201);

      // Remove from project
      await prisma.projectMember.delete({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: memberId,
          },
        },
      });

      // Re-assign — should succeed
      const res = await request
        .post(projectMembersUrl(workspace.id, project.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ userId: memberId });

      expect(res.status).toBe(201);
      expect(res.body.data.userId).toBe(memberId);
      expect(res.body.data.projectId).toBe(project.id);

      // Verify new record in DB
      const record = await prisma.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: project.id,
            userId: memberId,
          },
        },
      });
      expect(record).toBeDefined();
      expect(record!.id).toBe(res.body.data.id);
    });

    it("should handle concurrent assignment requests gracefully", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const project = await createProject(ownerToken, workspace.id);

      await addMemberToWorkspace(workspace.id, memberId);

      // Fire two assignment requests simultaneously
      const [res1, res2] = await Promise.all([
        request
          .post(projectMembersUrl(workspace.id, project.id))
          .set("Authorization", `Bearer ${ownerToken}`)
          .send({ userId: memberId }),
        request
          .post(projectMembersUrl(workspace.id, project.id))
          .set("Authorization", `Bearer ${ownerToken}`)
          .send({ userId: memberId }),
      ]);

      // At least one must succeed with 201.
      // The other will either be 201 (if both checked before either committed)
      // or 409 (if the second one hit the race-condition guard in the service).
      // Note: In practice, Prisma/Postgres unique constraint will often trigger the 409 catch.
      const statuses = [res1.status, res2.status];
      expect(statuses).toContain(201);
      expect([201, 409]).toContain(res1.status);
      expect([201, 409]).toContain(res2.status);

      // Verify only ONE record exists in the database
      const count = await prisma.projectMember.count({
        where: {
          projectId: project.id,
          userId: memberId,
        },
      });
      expect(count).toBe(1);
    });
  });
});
