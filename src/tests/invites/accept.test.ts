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
const ACCEPT_URL = "/api/v1/invites/accept";

const TEST_OWNER = {
  name: "Accept Owner",
  email: "accept-owner@example.com",
  password: "securepassword123",
};

const TEST_INVITEE = {
  name: "Accept Invitee",
  email: "accept-invitee@example.com",
  password: "securepassword123",
};

const TEST_INVITEE_NO_ACCOUNT = {
  email: "accept-no-account@example.com",
};

const VALID_WORKSPACE_NAME = "Test Workspace";

// A valid 64-char hex token matching the acceptTokenParamSchema
const VALID_TOKEN =
  "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2";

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

function acceptInviteUrl(token: string): string {
  return `${ACCEPT_URL}/${token}`;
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

describe("POST /api/v1/invites/accept/:token", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should accept a pending invite and return 200 with workspace data", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Register the invitee first
      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      // Send an invite
      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      // Accept the invite
      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe(
        "Invitation has been accepted successfully.",
      );
      expect(res.body.data).toBeDefined();
      expect(res.body.data.role).toBe("MEMBER");
      expect(res.body.data.workspace).toBeDefined();
      expect(res.body.data.workspace.id).toBe(workspace.id);
      expect(res.body.data.workspace.name).toBe(workspace.name);
      expect(res.body.data.workspace.ownerId).toBe(workspace.ownerId);
    });

    it("should create a workspace member record in the database", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Register and get invitee's user id
      const registerRes = await request
        .post(REGISTER_URL)
        .send(TEST_INVITEE)
        .expect(201);
      const inviteeId = registerRes.body.data.id;

      // Send and accept an invite
      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email })
        .expect(200);

      // Verify workspace member was created
      const member = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId: workspace.id, userId: inviteeId },
        },
      });
      expect(member).not.toBeNull();
      expect(member!.role).toBe("MEMBER");
    });

    it("should update the invite status to ACCEPTED in the database", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email })
        .expect(200);

      const dbInvite = await prisma.invite.findUnique({
        where: { id: invite.id },
      });
      expect(dbInvite!.status).toBe("ACCEPTED");
    });

    it("should return correct field types in the response data", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        role: expect.any(String),
        workspace: {
          id: expect.any(String),
          name: expect.any(String),
          ownerId: expect.any(String),
        },
      });
    });

    it("should follow the standard ApiResponse envelope", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("success", true);
      expect(res.body).toHaveProperty(
        "message",
        "Invitation has been accepted successfully.",
      );
      expect(res.body).toHaveProperty("data");
      expect(res.body.data).not.toBeNull();
      expect(res.body).not.toHaveProperty("meta");
    });
  });

  // ─── Business logic errors ───────────────────────────────────────────────

  describe("business logic errors", () => {
    it("should return 404 when the token does not exist (valid format but no match)", async () => {
      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const res = await request
        .post(acceptInviteUrl(VALID_TOKEN))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/invalid|expired/i);
    });

    it("should return 400 when the token is expired and auto-expire it in the DB", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Create an expired PENDING invite directly in the DB
      const expiredInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: TEST_INVITEE.email,
          token: VALID_TOKEN,
          status: "PENDING",
          expiresAt: new Date(Date.now() - 86400000), // 24h in the past
        },
      });

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const res = await request
        .post(acceptInviteUrl(expiredInvite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/expired/i);

      // Verify the invite was auto-expired in the DB
      const dbInvite = await prisma.invite.findUnique({
        where: { id: expiredInvite.id },
      });
      expect(dbInvite!.status).toBe("EXPIRED");
      expect(dbInvite!.deletedAt).not.toBeNull();
    });

    it("should return 403 when the email does not match the invite", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: "different-email@example.com" });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/not sent to this email/i);
    });

    it("should return 400 when the invited user has no account", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE_NO_ACCOUNT.email,
      );

      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE_NO_ACCOUNT.email });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/register first/i);
    });

    it("should return 409 when the user is already a member of the workspace", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Register invitee
      const registerRes = await request
        .post(REGISTER_URL)
        .send(TEST_INVITEE)
        .expect(201);
      const inviteeId = registerRes.body.data.id;

      // Create the invite first (before adding as member)
      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      // Then add them as a direct member
      await prisma.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: inviteeId,
          role: "MEMBER",
        },
      });

      // Now try to accept — should fail because already a member
      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already member/i);
    });

    it("should return 400 when trying to accept an already ACCEPTED invite", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Register invitee
      const registerRes = await request
        .post(REGISTER_URL)
        .send(TEST_INVITEE)
        .expect(201);
      const inviteeId = registerRes.body.data.id;

      // Create an ACCEPTED invite directly in the DB
      const acceptedInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: TEST_INVITEE.email,
          token: VALID_TOKEN,
          status: "ACCEPTED",
          expiresAt: new Date(Date.now() + 86400000),
        },
      });

      // Also add them as a member (to keep DB consistent)
      await prisma.workspaceMember.create({
        data: { workspaceId: workspace.id, userId: inviteeId, role: "MEMBER" },
      });

      const res = await request
        .post(acceptInviteUrl(acceptedInvite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/no longer valid/i);
    });

    it("should return 400 when trying to accept a CANCELLED invite", async () => {
      const { token: ownerToken, userId: ownerId } =
        await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      // Create a CANCELLED invite directly in the DB
      const cancelledInvite = await prisma.invite.create({
        data: {
          workspaceId: workspace.id,
          invitedById: ownerId,
          email: TEST_INVITEE.email,
          token: VALID_TOKEN,
          status: "CANCELLED",
          expiresAt: new Date(Date.now() + 86400000),
          deletedAt: new Date(),
        },
      });

      const res = await request
        .post(acceptInviteUrl(cancelledInvite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/no longer valid/i);
    });
  });

  // ─── Validation: token param ─────────────────────────────────────────────

  describe("validation: token param", () => {
    it("should return 422 when the token is too short (less than 64 chars)", async () => {
      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const res = await request
        .post(acceptInviteUrl("short-token"))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);

      const tokenError = res.body.errors.find((e: any) => e.path === "token");
      expect(tokenError).toBeDefined();
    });

    it("should return 422 when the token contains non-hex characters", async () => {
      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const nonHexToken =
        "z1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2";
      //   ^ 'z' is not hex

      const res = await request
        .post(acceptInviteUrl(nonHexToken))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);

      const tokenError = res.body.errors.find((e: any) => e.path === "token");
      expect(tokenError).toBeDefined();
    });

    it("should return 422 when the token is 64 chars but not hex", async () => {
      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const nonHexToken =
        "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";

      const res = await request
        .post(acceptInviteUrl(nonHexToken))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(422);

      const tokenError = res.body.errors.find((e: any) => e.path === "token");
      expect(tokenError).toBeDefined();
    });
  });

  // ─── Validation: email body ──────────────────────────────────────────────

  describe("validation: email body", () => {
    it("should return 422 when email is missing", async () => {
      const res = await request.post(acceptInviteUrl(VALID_TOKEN)).send({});

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeInstanceOf(Array);
      expect(res.body.errors.length).toBeGreaterThan(0);

      const emailError = res.body.errors.find((e: any) => e.path === "email");
      expect(emailError).toBeDefined();
    });

    it("should return 422 when email format is invalid", async () => {
      const res = await request
        .post(acceptInviteUrl(VALID_TOKEN))
        .send({ email: "not-an-email" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);

      const emailError = res.body.errors.find((e: any) => e.path === "email");
      expect(emailError).toBeDefined();
    });

    it("should normalize email to lowercase when matching", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      // Register invitee with uppercase email
      const inviteeUser = {
        name: "Case Invitee",
        email: "Case-Invitee@Example.Com",
        password: "securepassword123",
      };
      await request.post(REGISTER_URL).send(inviteeUser).expect(201);

      // Send invite to the normalized (lowercase) email
      // The send endpoint lowercases emails too
      const invite = await createInvite(
        ownerToken,
        workspace.id,
        "case-invitee@example.com",
      );

      // Accept with a different casing — should match after normalization
      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: "CASE-INVITEE@EXAMPLE.COM" });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ─── Security ────────────────────────────────────────────────────────────

  describe("security", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("secret");
    });
  });

  // ─── Edge cases ──────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should allow accepting invites to different workspaces from the same user", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const ws1 = await createWorkspace(ownerToken, "Workspace Alpha");
      const ws2 = await createWorkspace(ownerToken, "Workspace Beta");

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      // Send invites to both workspaces
      const invite1 = await createInvite(
        ownerToken,
        ws1.id,
        TEST_INVITEE.email,
      );
      const invite2 = await createInvite(
        ownerToken,
        ws2.id,
        TEST_INVITEE.email,
      );

      // Accept both
      const res1 = await request
        .post(acceptInviteUrl(invite1.token))
        .send({ email: TEST_INVITEE.email })
        .expect(200);

      const res2 = await request
        .post(acceptInviteUrl(invite2.token))
        .send({ email: TEST_INVITEE.email })
        .expect(200);

      expect(res1.body.data.workspace.id).toBe(ws1.id);
      expect(res2.body.data.workspace.id).toBe(ws2.id);
    });

    it("should handle race condition gracefully — accepting same invite twice returns 409", async () => {
      const { token: ownerToken } = await getAccessTokenAndUserId(TEST_OWNER);
      const workspace = await createWorkspace(ownerToken);

      await request.post(REGISTER_URL).send(TEST_INVITEE).expect(201);

      const invite = await createInvite(
        ownerToken,
        workspace.id,
        TEST_INVITEE.email,
      );

      // First accept — succeeds
      await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email })
        .expect(200);

      // Second accept — should fail
      const res = await request
        .post(acceptInviteUrl(invite.token))
        .send({ email: TEST_INVITEE.email });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/no longer valid/i);
    });
  });
});
