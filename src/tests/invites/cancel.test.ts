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
  name: "Cancel Owner",
  email: "cancel-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Cancel Member",
  email: "cancel-member@example.com",
  password: "securepassword123",
};

const TEST_OTHER = {
  name: "Cancel Other User",
  email: "cancel-other@example.com",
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

function cancelInviteUrl(workspaceId: string, inviteId: string): string {
  return `${WORKSPACE_URL}/${workspaceId}/invites/${inviteId}`;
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

describe("DELETE /api/v1/workspaces/:workspaceId/invites/:inviteId", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should cancel a PENDING invite and return 200", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toMatch(/cancelled/i);
      expect(res.body.data).toBeNull();
    });

    it("should set the invite status to CANCELLED in the database", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbInvite = await prisma.invite.findUnique({
        where: { id: invite.id },
      });
      expect(dbInvite!.status).toBe("CANCELLED");
    });

    it("should set the deletedAt timestamp in the database", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      const dbInvite = await prisma.invite.findUnique({
        where: { id: invite.id },
      });
      expect(dbInvite!.deletedAt).not.toBeNull();
      expect(new Date(dbInvite!.deletedAt!).getTime()).toBeLessThanOrEqual(
        Date.now(),
      );
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message");
      expect(res.body.message).toMatch(/cancelled/i);
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Business logic errors ───────────────────────────────────────────────

  describe("business logic errors", () => {
    it("should return 400 when trying to cancel a non-existent invite (valid UUID)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const nonExistentInviteId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(cancelInviteUrl(workspace.id, nonExistentInviteId))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not pending/i);
    });

    it("should return 400 when trying to cancel an already CANCELLED invite", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      // Cancel once — succeeds
      await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      // Cancel again — should fail
      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/not pending/i);
    });

    it("should return 400 when trying to cancel an ACCEPTED invite", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Create an ACCEPTED invite directly in the database
      const acceptedInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "accepted@example.com",
          token: "accepted-token",
          status: "ACCEPTED",
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      const res = await request
        .delete(cancelInviteUrl(workspace.id, acceptedInvite.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/not pending/i);
    });

    it("should return 400 when trying to cancel an EXPIRED invite", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Create an EXPIRED invite directly in the database
      const expiredInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "expired@example.com",
          token: "expired-token",
          status: "EXPIRED",
          expiresAt: new Date(Date.now() - 86400000),
        },
      });

      const res = await request
        .delete(cancelInviteUrl(workspace.id, expiredInvite.id))
        .set("Authorization", `Bearer ${ownerToken}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/not pending/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.delete(
        `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites/00000000-0000-0000-0000-000000000000`,
      );

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites/00000000-0000-0000-0000-000000000000`,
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
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Cookie", `accessToken=${token}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Active user ─────────────────────────────────────────────────────────

  describe("active user", () => {
    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      // Deactivate the user
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { isActive: false },
      });

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      // Soft-delete the user
      await prisma.user.update({
        where: { email: TEST_OWNER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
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
        .delete(
          `${WORKSPACE_URL}/not-a-uuid/invites/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/12345/invites/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has extra characters after valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/invites/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .delete(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000/invites/00000000-0000-0000-0000-000000000000`,
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: inviteId param ──────────────────────────────────────────

  describe("validation: inviteId param", () => {
    it("should return 422 when inviteId is not a valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(cancelInviteUrl(workspace.id, "not-a-uuid"))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      const inviteIdError = res.body.errors.find(
        (e: any) => e.path === "inviteId",
      );
      expect(inviteIdError).toBeDefined();
    });

    it("should return 422 when inviteId is a numeric string", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(cancelInviteUrl(workspace.id, "12345"))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when inviteId has extra characters after valid UUID", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(
          cancelInviteUrl(
            workspace.id,
            "00000000-0000-0000-0000-000000000000-extra",
          ),
        )
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(422);
    });

    it("should return 422 when inviteId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .delete(
          cancelInviteUrl(workspace.id, "00000000-0000-0000-0000-00000000000"),
        )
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
      const invite = await createInvite(
        token1,
        workspace.id,
        "invitee@example.com",
      );

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token2}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });

    it("should return 403 when the workspace is soft-deleted", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      // Soft-delete the workspace
      await prisma.workspace.update({
        where: { id: workspace.id },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .delete(`${WORKSPACE_URL}/${nonExistentId}/invites/${nonExistentId}`)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to cancel an invite", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: memberToken, userId: memberId } =
        await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);
      const invite = await createInvite(
        ownerToken,
        workspace.id,
        "invitee@example.com",
      );

      // Add member as a regular MEMBER
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${memberToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/not the owner/i);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);
      const invite = await createInvite(
        token,
        workspace.id,
        "invitee@example.com",
      );

      const res = await request
        .delete(cancelInviteUrl(workspace.id, invite.id))
        .set("Authorization", `Bearer ${token}`);

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("secret");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should cancel an invite from a different workspace by inviteId (scoped by ID, not workspace)", async () => {
      const token = await getAccessToken();
      const ws1 = await createWorkspace(token, "Workspace One");
      const ws2 = await createWorkspace(token, "Workspace Two");

      const inviteInWs1 = await createInvite(
        token,
        ws1.id,
        "invitee@example.com",
      );

      // Cancel invite from ws1 while hitting ws2's endpoint
      const res = await request
        .delete(cancelInviteUrl(ws2.id, inviteInWs1.id))
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);

      // Verify the invite was cancelled in the database
      const dbInvite = await prisma.invite.findUnique({
        where: { id: inviteInWs1.id },
      });
      expect(dbInvite!.status).toBe("CANCELLED");
    });
  });
});
