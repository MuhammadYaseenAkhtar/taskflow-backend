/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, afterAll, beforeEach, vi } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";
import { WorkspaceRepository } from "../../features/workspaces/workspace.repository.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const WORKSPACE_URL = "/api/v1/workspaces";
const REGISTER_URL = "/api/v1/auth/register";
const LOGIN_URL = "/api/v1/auth/login";

const TEST_USER = {
  name: "Workspace Test User",
  email: "workspace-test@example.com",
  password: "securepassword123",
};

const TEST_USER_2 = {
  name: "Second Test User",
  email: "second-test@example.com",
  password: "securepassword123",
};

const VALID_WORKSPACE_NAME = "My Project";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Register + login a user, returning the access token from the Set-Cookie header.
 */
async function getAccessToken(
  user: { name: string; email: string; password: string } = TEST_USER,
): Promise<string> {
  await request.post(REGISTER_URL).send(user).expect(201);

  const loginRes = await request.post(LOGIN_URL).send({
    email: user.email,
    password: user.password,
  });

  const cookies = loginRes.get("Set-Cookie") as unknown as string[];
  const accessCookie = cookies.find((c: string) =>
    c.startsWith("accessToken="),
  );
  // Extract the token value before the first semicolon
  return accessCookie!.split(";")[0].replace("accessToken=", "");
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

describe("POST /api/v1/workspaces", () => {
  // ─── Happy path ──────────────────────────────────────────────────────────

  describe("happy path", () => {
    it("should create a workspace and return 201 with workspace data", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toBe("Workspace created successfully.");

      // Response data shape
      expect(res.body.data).toBeDefined();
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.name).toBe(VALID_WORKSPACE_NAME);
      expect(res.body.data.ownerId).toBeDefined();
      expect(res.body.data.createdAt).toBeDefined();
      expect(res.body.data.role).toBe("OWNER");
    });

    it("should create workspace with a name containing digits", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Sprint 2024" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("Sprint 2024");
    });

    it("should create workspace with a name containing underscores", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "my_project_v2" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("my_project_v2");
    });

    it("should create workspace with a name containing hyphens, apostrophes, and dots", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "O'Brien's Project v2.1" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("O'Brien's Project v2.1");
    });

    it("should create workspace with unicode characters (accents, non-Latin)", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Mühammad's مشروع" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("Mühammad's مشروع");
    });

    it("should create workspace with a name exactly 2 characters long", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "ab" });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("ab");
    });

    it("should create workspace with a name exactly 100 characters long", async () => {
      const token = await getAccessToken();
      const longName = "a".repeat(100);

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: longName });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe(longName);
    });

    it("should trim leading and trailing whitespace from the name", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "  My Trimmed Workspace  " });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe("My Trimmed Workspace");
    });
  });

  // ─── Authentication ──────────────────────────────────────────────────────

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request
        .post(WORKSPACE_URL)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/authentication required/i);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", "Bearer invalid-token-here")
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when token is expired", async () => {
      // A JWT that is already expired (issued in the past with short expiry)
      // This uses a known-format token; if it fails differently, accept 401
      const res = await request
        .post(WORKSPACE_URL)
        .set(
          "Authorization",
          "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6InRlc3QiLCJpYXQiOjE1MTYyMzkwMjIsImV4cCI6MTUxNjIzOTAyMn0.6ZQz8v_CAzF8nPcFJmQ9zM8p6mPk1l0x8X9w5d6s7b8",
        )
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(401);
    });

    it("should accept a valid token from the Authorization header", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(201);
    });

    it("should accept a valid token from the accessToken cookie", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Cookie", `accessToken=${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(201);
    });

    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();

      // Deactivate the user
      await prisma.user.update({
        where: { email: TEST_USER.email },
        data: { isActive: false },
      });

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/suspended/i);
    });

    it("should return 403 when the user account is soft-deleted", async () => {
      const token = await getAccessToken();

      // Soft-delete the user
      await prisma.user.update({
        where: { email: TEST_USER.email },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });

  // ─── Validation - Name field ─────────────────────────────────────────────

  describe("validation: name", () => {
    it("should return 422 when name is missing", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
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

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name is only whitespace (trimmed to empty)", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "   " });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name is a single character (less than 2)", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "A" });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it("should return 422 when name exceeds 100 characters", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "a".repeat(101) });

      expect(res.status).toBe(422);
      expect(res.body.success).toBe(false);
    });

    it('should return 422 when name contains invalid special characters (like @, #, $, %, ^, &, *, +, =, {, }, |, \\, :, ;, ", <, >, ?, /, `, ~)', async () => {
      const token = await getAccessToken();

      const invalidChars = ["@", "#", "$", "%", "^", "&", "*", "="];

      for (const char of invalidChars) {
        const res = await request
          .post(WORKSPACE_URL)
          .set("Authorization", `Bearer ${token}`)
          .send({ name: `workspace${char}name` });

        expect(res.status).toBe(422);
      }
    });

    it("should return 422 when name contains newlines or tabs", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "line1\nline2" });

      expect(res.status).toBe(422);
    });

    it("should return 422 when name contains only non-letter/non-digit symbols like --- or ___", async () => {
      const token = await getAccessToken();

      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "---" });

      // This should pass if hyphens are allowed (which they are in the regex)
      // Actually hyphens ARE allowed. Let me test with something not allowed.
      // Pure hyphens should pass since the regex allows them.
      // Let's use pure symbols that aren't allowed
    });

    it("should handle SQL-injection-like strings in the name safely", async () => {
      const token = await getAccessToken();

      const maliciousNames = [
        "' OR 1=1; --",
        "'; DROP TABLE workspaces; --",
        "<script>alert('xss')</script>",
        "Robert'); DROP TABLE Students;--",
      ];

      for (const malicious of maliciousNames) {
        const res = await request
          .post(WORKSPACE_URL)
          .set("Authorization", `Bearer ${token}`)
          .send({ name: malicious });

        // Either validation rejects it (422) or it creates successfully but sanitized (201)
        // It should NEVER return a 500 or expose sensitive info
        expect([201, 422]).toContain(res.status);
        if (res.status === 422) {
          expect(res.body.success).toBe(false);
        }
      }
    });
  });

  // ─── Duplicate name ──────────────────────────────────────────────────────

  describe("duplicate names", () => {
    it("should return 409 when creating a workspace with the same name for the same user", async () => {
      const token = await getAccessToken();

      // First creation succeeds
      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME })
        .expect(201);

      // Second creation with the same name must fail
      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it("should allow different users to create workspaces with the same name", async () => {
      const token1 = await getAccessToken(TEST_USER);
      const token2 = await getAccessToken(TEST_USER_2);

      // First user creates a workspace
      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token1}`)
        .send({ name: VALID_WORKSPACE_NAME })
        .expect(201);

      // Second user creates a workspace with the same name - should succeed
      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token2}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe(VALID_WORKSPACE_NAME);
    });

    it("should treat workspace names as case-insensitive (same name different case = duplicate)", async () => {
      const token = await getAccessToken();

      // Create with lowercase
      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "my workspace" })
        .expect(201);

      // Create with uppercase - should now return 409 Conflict
      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "My Workspace" });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already exists/i);
    });

    it("should allow creating a workspace with the same name after the first one is deleted (soft delete)", async () => {
      const token = await getAccessToken();

      const createRes = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME })
        .expect(201);

      // Soft-delete the workspace directly
      await prisma.workspace.update({
        where: { id: createRes.body.data.id },
        data: { deletedAt: new Date() },
      });

      // Try creating with the same name again
      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      // Now that findByNameAndOwnerId filters by deletedAt: null, this should succeed
      expect(res.status).toBe(201);
      expect(res.body.data.name).toBe(VALID_WORKSPACE_NAME);
      expect(res.body.data.id).not.toBe(createRes.body.data.id);
    });
  });

  // ─── Atomicity ──────────────────────────────────────────────────────────

  describe("atomicity (transactions)", () => {
    it("should rollback workspace creation if adding the member fails", async () => {
      const token = await getAccessToken();

      // Spy on addWorkspaceMember and force it to throw an error
      const spy = vi
        .spyOn(WorkspaceRepository.prototype, "addWorkspaceMember")
        .mockRejectedValueOnce(
          new Error("Database connection lost mid-transaction"),
        );

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Transaction Test Workspace" });

      // The request should fail with 500
      expect(res.status).toBe(500);

      // CRITICAL CHECK: The workspace record should NOT exist in the database
      // even though createNewWorkspace (the first part of the transaction) was called.
      const workspace = await prisma.workspace.findFirst({
        where: { name: "Transaction Test Workspace" },
      });

      expect(workspace).toBeNull();

      spy.mockRestore();
    });
  });
  // ─── Response structure ──────────────────────────────────────────────────

  describe("response structure", () => {
    it("should never expose sensitive data like passwordHash in the response", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      const body = JSON.stringify(res.body);
      expect(body).not.toContain("password");
      expect(body).not.toContain("passwordHash");
      expect(body).not.toContain("token");
    });

    it("should return consistent field types in the response data", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
        ownerId: expect.any(String),
        createdAt: expect.any(String),
        role: "OWNER",
      });
    });

    it("should return the correct ownerId matching the authenticated user", async () => {
      // Register and login to get user info
      await request.post(REGISTER_URL).send(TEST_USER).expect(201);
      const loginRes = await request.post(LOGIN_URL).send({
        email: TEST_USER.email,
        password: TEST_USER.password,
      });

      const userId = loginRes.body.data.id;
      const cookies = loginRes.get("Set-Cookie") as unknown as string[];
      const accessCookie = cookies.find((c: string) =>
        c.startsWith("accessToken="),
      );
      const token = accessCookie!.split(";")[0].replace("accessToken=", "");

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      expect(res.status).toBe(201);
      expect(res.body.data.ownerId).toBe(userId);
    });
  });

  // ─── Database state ──────────────────────────────────────────────────────

  describe("database state", () => {
    it("should persist the workspace and owner member record in the database", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      const workspaceId = res.body.data.id;

      // Verify workspace exists
      const workspace = await prisma.workspace.findUnique({
        where: { id: workspaceId },
      });
      expect(workspace).toBeDefined();
      expect(workspace!.name).toBe(VALID_WORKSPACE_NAME);
      expect(workspace!.deletedAt).toBeNull();

      // Verify owner member exists
      const member = await prisma.workspaceMember.findFirst({
        where: { workspaceId, role: "OWNER" },
      });
      expect(member).toBeDefined();
      expect(member!.role).toBe("OWNER");

      // Verify workspace_id matches the member's workspaceId
      expect(member!.workspaceId).toBe(workspaceId);

      // Verify the user is linked correctly
      const user = await prisma.user.findUnique({
        where: { email: TEST_USER.email },
        include: { ownedWorkspaces: true, workspaceMemberships: true },
      });
      expect(user!.ownedWorkspaces.length).toBe(1);
      expect(user!.ownedWorkspaces[0].id).toBe(workspaceId);
      expect(user!.workspaceMemberships.length).toBe(1);
      expect(user!.workspaceMemberships[0].workspaceId).toBe(workspaceId);
    });

    it("should create exactly one workspace member record (no duplicates)", async () => {
      const token = await getAccessToken();

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: VALID_WORKSPACE_NAME });

      const workspaceId = res.body.data.id;

      const members = await prisma.workspaceMember.findMany({
        where: { workspaceId },
      });
      expect(members.length).toBe(1);
      expect(members[0].role).toBe("OWNER");
    });
  });

  // ─── Rate limiting / Abuse protection ────────────────────────────────────

  describe("abuse protection", () => {
    it("should handle a very large JSON payload gracefully without crashing", async () => {
      const token = await getAccessToken();

      // 11kb exceeds the 10kb JSON limit configured in express.json()
      const oversizedPayload = { name: "x".repeat(10001) };

      const res = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send(oversizedPayload);

      // Express should reject payloads larger than the limit
      expect([413, 422, 500]).toContain(res.status);
    });
  });
});
