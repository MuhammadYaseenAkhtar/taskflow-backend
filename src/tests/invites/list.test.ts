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

const TEST_MEMBER = {
  name: "List Member",
  email: "list-member@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "List Other User",
  email: "list-other@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "Test Workspace";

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

function inviteUrl(workspaceId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/invites`;
}

async function createInvite(
  token: string,
  workspaceId: string,
  email: string,
): Promise<any> {
  const res = await request
    .post(inviteUrl(workspaceId))
    .set("Authorization", `Bearer ${token}`)
    .send({ email })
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

describe("GET /api/v1/workspaces/:workspaceId/invites", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should return an empty list when no invites exist", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/all invites.*fetched/i);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data).toHaveLength(0);
    });

    it("should return all invites for the workspace with correct field types", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createInvite(token, workspace.id, "invitee1@example.com");
      await createInvite(token, workspace.id, "invitee2@example.com");

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);

      res.body.data.forEach((invite: any) => {
        expect(invite).toMatchObject({
          id: expect.any(String),
          email: expect.any(String),
          status: expect.any(String),
          expiresAt: expect.any(String),
          createdAt: expect.any(String),
        });
      });
    });

    it("should order invites by createdAt descending (newest first)", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Create invites with different timestamps manually
      const firstInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "oldest@example.com",
          token: "oldest-token",
          expiresAt: new Date(Date.now() + 86400000),
          createdAt: new Date("2025-01-01T00:00:00Z"),
        },
      });

      const secondInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "middle@example.com",
          token: "middle-token",
          expiresAt: new Date(Date.now() + 86400000),
          createdAt: new Date("2025-06-01T00:00:00Z"),
        },
      });

      const thirdInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "newest@example.com",
          token: "newest-token",
          expiresAt: new Date(Date.now() + 86400000),
          createdAt: new Date("2025-12-01T00:00:00Z"),
        },
      });

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(3);

      // Newest first
      expect(res.body.data[0].id).toBe(thirdInvite.id);
      expect(res.body.data[1].id).toBe(secondInvite.id);
      expect(res.body.data[2].id).toBe(firstInvite.id);
    });

    it("should not expose the invite token in the list response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createInvite(token, workspace.id, "invitee@example.com");

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);

      const body = JSON.stringify(res.body.data);
      expect(body).not.toContain("token");
    });

    it("should return different statuses (PENDING, ACCEPTED, CANCELLED, EXPIRED) when they exist", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Create invites with different statuses
      await prisma.invite.createMany({
        data: [
          {
            workspaceId: workspace.id,
            invitedById: ownerId,
            email: "pending@example.com",
            token: "pending-token",
            status: "PENDING",
            expiresAt: new Date(Date.now() + 86400000),
          },
          {
            workspaceId: workspace.id,
            invitedById: ownerId,
            email: "accepted@example.com",
            token: "accepted-token",
            status: "ACCEPTED",
            expiresAt: new Date(Date.now() + 86400000),
          },
          {
            workspaceId: workspace.id,
            invitedById: ownerId,
            email: "cancelled@example.com",
            token: "cancelled-token",
            status: "CANCELLED",
            expiresAt: new Date(Date.now() + 86400000),
          },
          {
            workspaceId: workspace.id,
            invitedById: ownerId,
            email: "expired@example.com",
            token: "expired-token",
            status: "EXPIRED",
            expiresAt: new Date(Date.now() - 86400000),
          },
        ],
      });

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(4);

      const statuses = res.body.data.map((i: any) => i.status).sort();
      expect(statuses).toEqual(["ACCEPTED", "CANCELLED", "EXPIRED", "PENDING"]);
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Workspace scoping ───────────────────────────────────────────────────

  describe("workspace scoping", () => {
    it("should only return invites belonging to the requested workspace", async () => {
      const token = await getAccessToken();
      const ws1 = await createWorkspace(token, "Workspace One");
      const ws2 = await createWorkspace(token, "Workspace Two");

      await createInvite(token, ws1.id, "ws1-invitee@example.com");
      await createInvite(token, ws2.id, "ws2-invitee@example.com");

      const res = await request
        .get(inviteUrl(ws1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].email).toBe("ws1-invitee@example.com");
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites`)
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites`)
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
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .get(inviteUrl(workspace.id))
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
        .get(inviteUrl(workspace.id))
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
        .get(inviteUrl(workspace.id))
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
        .get(`${WORKSPACE_URL}/not-a-uuid/invites`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/12345/invites`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has extra characters after valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/invites`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000/invites`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: token2 } = await getAccessTokenAndUserId(TEST_OTHER);

      const workspace = await createWorkspace(token1);

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token2}`);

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
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .get(`${WORKSPACE_URL}/${nonExistentId}/invites`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to list invites", async () => {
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

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash or token in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      await createInvite(token, workspace.id, "invitee@example.com");

      const res = await request
        .get(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("secret");
    });
  });
});
