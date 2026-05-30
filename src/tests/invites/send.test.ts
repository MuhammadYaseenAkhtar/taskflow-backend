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
  name: "Invite Owner",
  email: "invite-owner@example.com",
  password: "securepassword123",
};

const TEST_MEMBER = {
  name: "Invite Member Existing",
  email: "invite-member-existing@example.com",
  password: "securepassword123",
};

const TEST_INVITEE_NO_ACCOUNT = {
  email: "invitee-new@example.com",
};

const TEST_INVITEE_WITH_ACCOUNT = {
  name: "Invitee With Account",
  email: "invitee-has-account@example.com",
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

describe("POST /api/v1/workspaces/:workspaceId/invites", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should send an invite to a user without an account and return 201 with invite data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Invitation has been sent");
      expect(res.body.data).toBeDefined();
      expect(res.body.data.email).toBe(TEST_INVITEE_NO_ACCOUNT.email);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.status).toBe("PENDING");
      expect(res.body.data.expiresAt).toBeDefined();

      // Verify the invite exists in the database
      const dbInvite = await prisma.invite.findUnique({
        where: { id: res.body.data.id },
      });
      expect(dbInvite).toBeDefined();
      expect(dbInvite!.email).toBe(TEST_INVITEE_NO_ACCOUNT.email);
      expect(dbInvite!.status).toBe("PENDING");
      expect(dbInvite!.workspaceId).toBe(workspace.id);
      expect(dbInvite!.token).toBe(res.body.data.token);
    });

    it("should send an invite to a user with an account (not a member) and return 201", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Register the invitee first (they have an account but aren't a member)
      await request
        .post(REGISTER_URL)
        .send(TEST_INVITEE_WITH_ACCOUNT)
        .expect(201);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_WITH_ACCOUNT.email });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(TEST_INVITEE_WITH_ACCOUNT.email);
      expect(res.body.data.status).toBe("PENDING");
    });

    it("should return consistent field types in the invite response data", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        email: expect.any(String),
        token: expect.any(String),
        status: expect.any(String),
        expiresAt: expect.any(String),
      });
    });

    it("should set the invite status to PENDING in the database", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      const dbInvite = await prisma.invite.findUnique({
        where: { id: res.body.data.id },
      });
      expect(dbInvite!.status).toBe("PENDING");
    });

    it("should set the invite expiry to ~48 hours in the future", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      const expiresAt = new Date(res.body.data.expiresAt).getTime();
      const now = Date.now();
      const fortySevenHoursMs = 47 * 60 * 60 * 1000;
      const fortyNineHoursMs = 49 * 60 * 60 * 1000;

      // Should be roughly 48 hours from now (between 47h and 49h)
      expect(expiresAt - now).toBeGreaterThan(fortySevenHoursMs);
      expect(expiresAt - now).toBeLessThan(fortyNineHoursMs);
    });
  });

  // ─── Resend flow ─────────────────────────────────────────────────────────

  describe("resend (duplicate pending invite)", () => {
    it("should cancel the old pending invite and create a new one when resending", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      // Send first invite
      const firstRes = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email })
        .expect(201);

      const firstInviteId = firstRes.body.data.id;
      const firstToken = firstRes.body.data.token;

      // Resend to the same email
      const secondRes = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email })
        .expect(201);

      const secondInviteId = secondRes.body.data.id;
      const secondToken = secondRes.body.data.token;

      // Should create a NEW invite — different ID, different token
      expect(secondInviteId).not.toBe(firstInviteId);
      expect(secondToken).not.toBe(firstToken);

      // Verify the old invite is now CANCELLED in the database
      const oldInvite = await prisma.invite.findUnique({
        where: { id: firstInviteId },
      });
      expect(oldInvite!.status).toBe("CANCELLED");
      expect(oldInvite!.deletedAt).not.toBeNull();

      // Verify the new invite is PENDING
      const newInvite = await prisma.invite.findUnique({
        where: { id: secondInviteId },
      });
      expect(newInvite!.status).toBe("PENDING");
      expect(newInvite!.deletedAt).toBeNull();
    });

    it("should still succeed when resending to an email that has a non-PENDING invite (already expired)", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Create an EXPIRED invite directly in the database
      const expiredInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: "expired-invitee@example.com",
          token: "expired-token-123",
          status: "EXPIRED",
          expiresAt: new Date(Date.now() - 86400000), // 24h in the past
        },
      });

      // Send a new invite to the same email — should succeed (no conflict)
      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ email: "expired-invitee@example.com" })
        .expect(201);

      // The expired invite should remain unchanged (no resend path triggered)
      const dbExpired = await prisma.invite.findUnique({
        where: { id: expiredInvite.id },
      });
      expect(dbExpired!.status).toBe("EXPIRED");

      // A new PENDING invite should exist
      expect(res.body.data.status).toBe("PENDING");
      expect(res.body.data.id).not.toBe(expiredInvite.id);
    });
  });

  // ─── Business logic errors ───────────────────────────────────────────────

  describe("business logic errors", () => {
    it("should return 400 when the owner tries to invite themselves (same email)", async () => {
      const { token: ownerToken, userId: _ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ email: TEST_OWNER.email });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/cannot send.*invitation.*yourself/i);
    });

    it("should return 409 when the user is already a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const { userId: memberId } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(ownerToken);

      // Add TEST_MEMBER as a direct member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: memberId,
          role: "MEMBER",
        },
      });

      // Try to invite the already-member
      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${ownerToken}`)
        .send({ email: TEST_MEMBER.email });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already a member/i);
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites`)
        .set("Authorization", "Bearer invalid-token")
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000/invites`)
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(201);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Cookie", `accessToken=${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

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
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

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
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation: workspaceId param ───────────────────────────────────────

  describe("validation: workspaceId param", () => {
    it("should return 422 when workspaceId is not a valid UUID", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(`${WORKSPACE_URL}/not-a-uuid/invites`)
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it("should return 422 when workspaceId is a numeric string", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(`${WORKSPACE_URL}/12345/invites`)
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has valid UUID format but extra characters", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(
          `${WORKSPACE_URL}/00000000-0000-0000-0000-000000000000-extra/invites`,
        )
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(422);
    });

    it("should return 422 when workspaceId has wrong UUID segment lengths", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(`${WORKSPACE_URL}/00000000-0000-0000-0000-00000000000/invites`)
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(422);
    });
  });

  // ─── Validation: email body ──────────────────────────────────────────────

  describe("validation: email body", () => {
    it("should return 422 when email is missing", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);

      const emailError = res.body.errors.find((e: any) => e.path === "email");
      expect(emailError).toBeDefined();
    });

    it("should return 422 when email format is invalid", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: "not-an-email" });

      expect(res.status).toBe(422);

      const emailError = res.body.errors.find((e: any) => e.path === "email");
      expect(emailError).toBeDefined();
    });

    it("should normalize email to lowercase", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: "UPPERCASE-INVITEE@EXAMPLE.COM" });

      expect(res.status).toBe(201);
      expect(res.body.data.email).toBe("uppercase-invitee@example.com");
    });
  });

  // ─── Authorization: workspace membership ─────────────────────────────────

  describe("authorization: workspace membership", () => {
    it("should return 403 when the user is not a member of the workspace", async () => {
      const { token: token1 } = await getAccessTokenAndUserId(TEST_OWNER);
      const { token: token2 } = await getAccessTokenAndUserId(TEST_MEMBER);

      const workspace = await createWorkspace(token1);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token2}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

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
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it("should return 403 when the workspace does not exist (valid UUID but no record)", async () => {
      const token = await getAccessToken();
      const nonExistentId = "00000000-0000-0000-0000-000000000000";

      const res = await request
        .post(`${WORKSPACE_URL}/${nonExistentId}/invites`)
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Access Denied/i);
    });
  });

  // ─── Authorization: owner-only ───────────────────────────────────────────

  describe("authorization: owner-only", () => {
    it("should return 403 when a regular member tries to send an invite", async () => {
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

      // Member tries to send an invite
      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${memberToken}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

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
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("secret");
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const res = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty("message", "Invitation has been sent");
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).not.toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should allow inviting multiple different emails to the same workspace", async () => {
      const token = await getAccessToken();
      const workspace = await createWorkspace(token);

      const email1 = "first-invitee@example.com";
      const email2 = "second-invitee@example.com";

      const res1 = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: email1 })
        .expect(201);

      const res2 = await request
        .post(inviteUrl(workspace.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: email2 })
        .expect(201);

      expect(res1.body.data.email).toBe(email1);
      expect(res2.body.data.email).toBe(email2);
      expect(res1.body.data.id).not.toBe(res2.body.data.id);

      // Both should be PENDING
      expect(res1.body.data.status).toBe("PENDING");
      expect(res2.body.data.status).toBe("PENDING");
    });

    it("should allow inviting the same email to different workspaces", async () => {
      const token = await getAccessToken();
      const ws1 = await createWorkspace(token, "Workspace Alpha");
      const ws2 = await createWorkspace(token, "Workspace Beta");

      const res1 = await request
        .post(inviteUrl(ws1.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email })
        .expect(201);

      const res2 = await request
        .post(inviteUrl(ws2.id))
        .set("Authorization", `Bearer ${token}`)
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email })
        .expect(201);

      expect(res1.body.data.status).toBe("PENDING");
      expect(res2.body.data.status).toBe("PENDING");
      expect(res1.body.data.id).not.toBe(res2.body.data.id);
    });
  });
});
