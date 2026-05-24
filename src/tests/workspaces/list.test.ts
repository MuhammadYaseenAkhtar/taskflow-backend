import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { request } from "../helpers/app.js";
import { truncateAll, disconnectDB, prisma } from "../helpers/db.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const WORKSPACE_URL = "/api/v1/workspaces";
const REGISTER_URL = "/api/v1/auth/register";
const LOGIN_URL = "/api/v1/auth/login";

const TEST_USER = {
  name: "List Test User",
  email: "list-test@example.com",
  password: "securepassword123",
};

const TEST_USER_2 = {
  name: "Other User",
  email: "other@example.com",
  password: "securepassword123",
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

describe("GET /api/v1/workspaces", () => {
  describe("happy path", () => {
    it("should return an empty list if the user has no workspaces", async () => {
      const token = await getAccessToken();

      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeInstanceOf(Array);
      expect(res.body.data.length).toBe(0);
    });

    it("should return all workspaces the user is a member of", async () => {
      const token = await getAccessToken();

      // Create two workspaces
      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Workspace 1" })
        .expect(201);

      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Workspace 2" })
        .expect(201);

      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(2);
      expect(res.body.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: "Workspace 1", role: "OWNER" }),
          expect.objectContaining({ name: "Workspace 2", role: "OWNER" }),
        ]),
      );

      // Each workspace item should have the complete shape
      for (const item of res.body.data) {
        expect(item).toHaveProperty("id");
        expect(item).toHaveProperty("name");
        expect(item).toHaveProperty("ownerId");
        expect(item).toHaveProperty("role");
        expect(item).toHaveProperty("createdAt");
        expect(item).toHaveProperty("updatedAt");
      }
    });

    it("should not return workspaces belonging to other users", async () => {
      const token1 = await getAccessToken(TEST_USER);
      const token2 = await getAccessToken(TEST_USER_2);

      // User 1 creates a workspace
      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token1}`)
        .send({ name: "User 1 Workspace" })
        .expect(201);

      // User 2 fetches their workspaces
      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token2}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it("should not return soft-deleted workspaces", async () => {
      const token = await getAccessToken();

      const createRes = await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "To Be Deleted" })
        .expect(201);

      const workspaceId = createRes.body.data.id;

      // Soft delete the workspace
      await prisma.workspace.update({
        where: { id: workspaceId },
        data: { deletedAt: new Date() },
      });

      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it("should return the correct role for the user in the workspace", async () => {
      const token = await getAccessToken();

      // Create a workspace (user will be OWNER)
      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "My Owned Workspace" })
        .expect(201);

      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data[0].role).toBe("OWNER");
    });

    it("should return workspaces ordered by createdAt descending (most recent first)", async () => {
      const token = await getAccessToken();

      // Create three workspaces sequentially
      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Alpha" })
        .expect(201);

      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Beta" })
        .expect(201);

      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Gamma" })
        .expect(201);

      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(3);

      // Most recently created should come first
      expect(res.body.data[0].name).toBe("Gamma");
      expect(res.body.data[1].name).toBe("Beta");
      expect(res.body.data[2].name).toBe("Alpha");

      // Timestamps should be non-increasing
      const timestamps = res.body.data.map(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (w: any) => new Date(w.createdAt).getTime(),
      );
      for (let i = 1; i < timestamps.length; i++) {
        expect(timestamps[i - 1]).toBeGreaterThanOrEqual(timestamps[i]);
      }
    });

    it("should return updatedAt as a valid date string in each workspace", async () => {
      const token = await getAccessToken();

      await request
        .post(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Test Workspace" })
        .expect(201);

      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);

      const workspace = res.body.data[0];
      expect(workspace).toHaveProperty("updatedAt");

      // Validate it's a parseable date string
      const updatedAt = new Date(workspace.updatedAt);
      expect(updatedAt.toISOString()).toBe(workspace.updatedAt);
    });
  });

  describe("authentication", () => {
    it("should return 401 when no token is provided", async () => {
      const res = await request.get(WORKSPACE_URL);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it("should return 401 when an invalid token is provided", async () => {
      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", "Bearer invalid-token");

      expect(res.status).toBe(401);
    });

    it("should return 403 when the user account is suspended (isActive: false)", async () => {
      const token = await getAccessToken();

      // Deactivate the user
      await prisma.user.update({
        where: { email: TEST_USER.email },
        data: { isActive: false },
      });

      const res = await request
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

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
        .get(WORKSPACE_URL)
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Account not found/i);
    });
  });
});
