import {
  OpenApiGeneratorV3,
  OpenAPIRegistry,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

// ─── Reusable Components ─────────────────────────────────────────────────────

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.string().datetime();

// ─── Response Envelope ───────────────────────────────────────────────────────

function ApiResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    success: z.literal(true),
    message: z.string(),
    data: dataSchema.nullable(),
    meta: z
      .object({
        page: z.number().int().optional(),
        limit: z.number().int().optional(),
        totalItems: z.number().int().optional(),
        totalPages: z.number().int().optional(),
      })
      .optional(),
  });
}

const ApiErrorSchema = z.object({
  success: z.literal(false),
  message: z.string(),
  errors: z
    .array(
      z.object({
        source: z.enum(["body", "params", "query"]).optional(),
        path: z.string(),
        message: z.string(),
      }),
    )
    .optional(),
  data: z.null(),
});

// ─── Shared Models ───────────────────────────────────────────────────────────

const UserResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string().email(),
  avatarUrl: z.string().nullable(),
  isActive: z.boolean(),
  lastLoginAt: isoDatetimeSchema.nullable(),
  createdAt: isoDatetimeSchema,
  updatedAt: isoDatetimeSchema,
});

const WorkspaceResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  ownerId: uuidSchema,
  createdAt: isoDatetimeSchema,
  updatedAt: isoDatetimeSchema,
});

const WorkspaceWithRoleSchema = WorkspaceResponseSchema.extend({
  role: z.enum(["OWNER", "MEMBER"]),
});

const WorkspaceListItemSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  ownerId: uuidSchema,
  role: z.enum(["OWNER", "MEMBER"]),
  createdAt: isoDatetimeSchema,
  updatedAt: isoDatetimeSchema,
});

const ProjectResponseSchema = z.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  createdById: uuidSchema,
  name: z.string(),
  description: z.string().nullable(),
  createdAt: isoDatetimeSchema,
  updatedAt: isoDatetimeSchema,
});

const TaskResponseSchema = z.object({
  id: uuidSchema,
  projectId: uuidSchema,
  createdById: uuidSchema,
  assigneeId: uuidSchema.nullable(),
  assignedById: uuidSchema.nullable(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "CANCELLED"]),
  priority: z.enum(["LOW", "MEDIUM", "HIGH"]),
  dueDate: isoDatetimeSchema.nullable(),
  completedAt: isoDatetimeSchema.nullable(),
  cancelledAt: isoDatetimeSchema.nullable(),
  createdAt: isoDatetimeSchema,
  updatedAt: isoDatetimeSchema,
});

const MemberResponseSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string().email(),
  role: z.enum(["OWNER", "MEMBER"]),
  joinedAt: isoDatetimeSchema,
});

const InviteResponseSchema = z.object({
  id: uuidSchema,
  workspaceId: uuidSchema,
  email: z.string().email(),
  status: z.enum(["PENDING", "ACCEPTED", "EXPIRED", "CANCELLED"]),
  token: z.string(),
  expiresAt: isoDatetimeSchema,
  createdAt: isoDatetimeSchema,
});

const DashboardSummarySchema = z.object({
  totalProjects: z.number().int(),
  totalTasks: z.number().int(),
  tasksByStatus: z.object({
    TODO: z.number().int(),
    IN_PROGRESS: z.number().int(),
    DONE: z.number().int(),
    CANCELLED: z.number().int(),
  }),
  overdueTasks: z.number().int(),
  membersCount: z.number().int(),
  role: z.enum(["OWNER", "MEMBER"]),
});

const HealthResponseSchema = z.object({
  status: z.string(),
  environment: z.string(),
  timestamp: z.string(),
});

// ─── Request Schemas (imported & re-usable) ──────────────────────────────────

// Auth
const RegisterInputSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(72),
});

const LoginInputSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});

// Workspaces
const CreateWorkspaceInputSchema = z.object({
  name: z.string().min(2).max(100),
});

const UpdateWorkspaceInputSchema = z.object({
  name: z.string().min(2).max(100),
});

// Projects
const CreateProjectInputSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().min(3).max(200).optional(),
});

const UpdateProjectInputSchema = z
  .object({
    name: z.string().min(2).max(100),
    description: z.string().min(3).max(200),
  })
  .partial();

// Tasks
const TaskStatusEnum = z.enum(["TODO", "IN_PROGRESS", "DONE", "CANCELLED"]);
const TaskPriorityEnum = z.enum(["LOW", "MEDIUM", "HIGH"]);

const CreateTaskInputSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().min(3).max(2000).optional(),
  priority: TaskPriorityEnum.optional(),
  assigneeId: uuidSchema.optional(),
  dueDate: z.string().optional(),
});

const UpdateTaskInputSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().nullable().optional(),
  priority: TaskPriorityEnum.optional(),
  status: TaskStatusEnum.optional(),
  assigneeId: uuidSchema.nullable().optional(),
  dueDate: isoDatetimeSchema.nullable().optional(),
});

// Invites
const SendInviteInputSchema = z.object({
  email: z.string().email(),
});

const AcceptInviteBodySchema = z.object({
  email: z.string().email(),
});

// Project Members
const AssignMemberInputSchema = z.object({
  userId: uuidSchema,
});

// Users
const UpdateProfileInputSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    email: z.string().email().optional(),
  })
  .refine((d) => d.name !== undefined || d.email !== undefined, {
    message: "At least one field is required",
  });

const UpdatePasswordInputSchema = z.object({
  oldPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(72),
});

// Dashboard
const DashboardQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

const TaskListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: TaskStatusEnum.optional(),
  priority: TaskPriorityEnum.optional(),
  assigneeId: uuidSchema.optional(),
});

// ─── Registry ────────────────────────────────────────────────────────────────

const registry = new OpenAPIRegistry();

// =============================================================================
// AUTH
// =============================================================================

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/register",
  summary: "Register a new user account",
  description:
    "Creates a new user account with name, email, and password. Returns the created user.",
  tags: ["Authentication"],
  request: {
    body: {
      content: { "application/json": { schema: RegisterInputSchema } },
    },
  },
  responses: {
    201: {
      description: "User registered successfully",
      content: {
        "application/json": {
          schema: ApiResponseSchema(UserResponseSchema),
        },
      },
    },
    409: {
      description: "Email already in use",
      content: {
        "application/json": { schema: ApiErrorSchema },
      },
    },
    422: {
      description: "Validation failed",
      content: {
        "application/json": { schema: ApiErrorSchema },
      },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/login",
  summary: "Login with email and password",
  description:
    "Authenticates a user and returns httpOnly cookies with access and refresh tokens.",
  tags: ["Authentication"],
  request: {
    body: {
      content: { "application/json": { schema: LoginInputSchema } },
    },
  },
  responses: {
    200: {
      description:
        "Login successful. Access and refresh tokens set as httpOnly cookies.",
      content: {
        "application/json": {
          schema: ApiResponseSchema(
            z.object({
              id: uuidSchema,
              name: z.string(),
              email: z.string().email(),
              avatarUrl: z.string().nullable(),
            }),
          ),
        },
      },
    },
    401: {
      description: "Invalid credentials",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/logout",
  summary: "Logout current session",
  description: "Invalidates the current refresh token and clears auth cookies.",
  tags: ["Authentication"],
  responses: {
    200: {
      description: "Logout successful",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/logout-all",
  summary: "Logout from all devices",
  description: "Invalidates all refresh tokens for the authenticated user.",
  tags: ["Authentication"],
  responses: {
    200: {
      description: "Logged out from all devices",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/auth/refresh",
  summary: "Refresh access token",
  description:
    "Uses the refresh token cookie to issue a new access token and rotated refresh token.",
  tags: ["Authentication"],
  responses: {
    200: {
      description: "Token refreshed successfully",
      content: {
        "application/json": {
          schema: ApiResponseSchema(
            z.object({
              id: uuidSchema,
              name: z.string(),
              email: z.string().email(),
              avatarUrl: z.string().nullable(),
            }),
          ),
        },
      },
    },
    401: {
      description: "Invalid or expired refresh token",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// USERS
// =============================================================================

registry.registerPath({
  method: "get",
  path: "/api/v1/users/me",
  summary: "Get current user profile",
  tags: ["Users"],
  responses: {
    200: {
      description: "Current user profile",
      content: {
        "application/json": {
          schema: ApiResponseSchema(UserResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/users/me",
  summary: "Update user profile",
  description: "Update name and/or email of the authenticated user.",
  tags: ["Users"],
  request: {
    body: {
      content: { "application/json": { schema: UpdateProfileInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Profile updated",
      content: {
        "application/json": {
          schema: ApiResponseSchema(UserResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    409: {
      description: "Email already in use",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/users/me/password",
  summary: "Change password",
  description:
    "Changes the user's password. Clears all sessions (logs out from all devices).",
  tags: ["Users"],
  request: {
    body: {
      content: { "application/json": { schema: UpdatePasswordInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Password changed, all sessions cleared",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    400: {
      description: "Current password is incorrect",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// WORKSPACES
// =============================================================================

registry.registerPath({
  method: "post",
  path: "/api/v1/workspaces",
  summary: "Create workspace",
  description: "Creates a new workspace and sets the user as the owner.",
  tags: ["Workspaces"],
  request: {
    body: {
      content: { "application/json": { schema: CreateWorkspaceInputSchema } },
    },
  },
  responses: {
    201: {
      description: "Workspace created",
      content: {
        "application/json": {
          schema: ApiResponseSchema(WorkspaceResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    409: {
      description: "Workspace name already exists for this user",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces",
  summary: "List user's workspaces",
  description:
    "Returns all workspaces where the authenticated user is a member or owner.",
  tags: ["Workspaces"],
  responses: {
    200: {
      description: "List of workspaces",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.array(WorkspaceListItemSchema)),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}",
  summary: "Get workspace by ID",
  tags: ["Workspaces"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
  },
  responses: {
    200: {
      description: "Workspace details with member role",
      content: {
        "application/json": {
          schema: ApiResponseSchema(WorkspaceWithRoleSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Workspace not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/workspaces/{workspaceId}",
  summary: "Update workspace",
  description: "Update workspace name. Only workspace owners can update.",
  tags: ["Workspaces"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
    body: {
      content: { "application/json": { schema: UpdateWorkspaceInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Workspace updated",
      content: {
        "application/json": {
          schema: ApiResponseSchema(WorkspaceWithRoleSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Workspace not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    409: {
      description: "Workspace name already exists",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/workspaces/{workspaceId}",
  summary: "Delete workspace",
  description: "Soft-deletes a workspace. Only the workspace owner can delete.",
  tags: ["Workspaces"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
  },
  responses: {
    200: {
      description: "Workspace deleted",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Workspace not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// WORKSPACE MEMBERS
// =============================================================================

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/members",
  summary: "List workspace members",
  tags: ["Workspace Members"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
  },
  responses: {
    200: {
      description: "List of workspace members",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.array(MemberResponseSchema)),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/workspaces/{workspaceId}/members/{userId}",
  summary: "Remove workspace member",
  description:
    "Removes a member from the workspace. Only workspace owners can remove members.",
  tags: ["Workspace Members"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      userId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "Member removed from workspace",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Member not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// INVITES
// =============================================================================

registry.registerPath({
  method: "post",
  path: "/api/v1/workspaces/{workspaceId}/invites",
  summary: "Send invite",
  description:
    "Sends an email invitation to join a workspace. Only workspace owners can send invites.",
  tags: ["Invites"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
    body: {
      content: { "application/json": { schema: SendInviteInputSchema } },
    },
  },
  responses: {
    201: {
      description: "Invitation sent",
      content: {
        "application/json": {
          schema: ApiResponseSchema(InviteResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    409: {
      description: "User already member or invite already pending",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/invites",
  summary: "List workspace invites",
  tags: ["Invites"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
  },
  responses: {
    200: {
      description: "List of invites",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.array(InviteResponseSchema)),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/workspaces/{workspaceId}/invites/{inviteId}",
  summary: "Cancel invite",
  description:
    "Cancels a pending invitation. Only workspace owners can cancel invites.",
  tags: ["Invites"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      inviteId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "Invitation cancelled",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Invite not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "post",
  path: "/api/v1/invites/accept/{token}",
  summary: "Accept invite",
  description:
    "Accepts a workspace invitation using the invite token. No authentication required.",
  tags: ["Invites"],
  request: {
    params: z.object({
      token: z.string().length(64),
    }),
    body: {
      content: { "application/json": { schema: AcceptInviteBodySchema } },
    },
  },
  responses: {
    200: {
      description: "Invitation accepted, user added to workspace",
      content: {
        "application/json": {
          schema: ApiResponseSchema(WorkspaceResponseSchema),
        },
      },
    },
    400: {
      description: "Invalid or expired token",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    409: {
      description: "Email mismatch or already a member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// PROJECTS
// =============================================================================

registry.registerPath({
  method: "post",
  path: "/api/v1/workspaces/{workspaceId}/projects",
  summary: "Create project",
  description:
    "Creates a new project within a workspace. Only workspace owners can create projects.",
  tags: ["Projects"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
    body: {
      content: { "application/json": { schema: CreateProjectInputSchema } },
    },
  },
  responses: {
    201: {
      description: "Project created",
      content: {
        "application/json": {
          schema: ApiResponseSchema(ProjectResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    409: {
      description: "Project name already exists in this workspace",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/projects",
  summary: "List projects",
  description: "Lists all projects in a workspace.",
  tags: ["Projects"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
  },
  responses: {
    200: {
      description: "List of projects",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.array(ProjectResponseSchema)),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}",
  summary: "Get project by ID",
  tags: ["Projects"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "Project details",
      content: {
        "application/json": {
          schema: ApiResponseSchema(ProjectResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Project not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}",
  summary: "Update project",
  description:
    "Update project name and/or description. Only workspace owners can update.",
  tags: ["Projects"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
    }),
    body: {
      content: { "application/json": { schema: UpdateProjectInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Project updated",
      content: {
        "application/json": {
          schema: ApiResponseSchema(ProjectResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Project not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}",
  summary: "Delete project",
  description:
    "Soft-deletes a project. Only workspace owners can delete projects.",
  tags: ["Projects"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "Project deleted",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Project not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// PROJECT MEMBERS
// =============================================================================

registry.registerPath({
  method: "post",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/members",
  summary: "Assign member to project",
  description:
    "Assigns a workspace member to a project. Only workspace owners can assign members.",
  tags: ["Project Members"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
    }),
    body: {
      content: { "application/json": { schema: AssignMemberInputSchema } },
    },
  },
  responses: {
    201: {
      description: "Member assigned to project",
      content: {
        "application/json": {
          schema: ApiResponseSchema(
            z.object({
              id: uuidSchema,
              projectId: uuidSchema,
              userId: uuidSchema,
              createdAt: isoDatetimeSchema,
            }),
          ),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "User not found in workspace",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    409: {
      description: "User already assigned to project",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/members",
  summary: "List project members",
  tags: ["Project Members"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "List of project members",
      content: {
        "application/json": {
          schema: ApiResponseSchema(
            z.array(
              z.object({
                id: uuidSchema,
                name: z.string(),
                email: z.string().email(),
              }),
            ),
          ),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/members/{userId}",
  summary: "Remove project member",
  description:
    "Removes a member from a project. Only workspace owners can remove project members.",
  tags: ["Project Members"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
      userId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "Member removed from project",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Member not found in project",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// TASKS
// =============================================================================

registry.registerPath({
  method: "post",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/tasks",
  summary: "Create task",
  description:
    "Creates a new task within a project. Available to workspace members.",
  tags: ["Tasks"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
    }),
    body: {
      content: { "application/json": { schema: CreateTaskInputSchema } },
    },
  },
  responses: {
    201: {
      description: "Task created",
      content: {
        "application/json": {
          schema: ApiResponseSchema(TaskResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/tasks",
  summary: "List tasks",
  description:
    "Lists tasks in a project with optional filtering by status, priority, and assignee. Supports pagination.",
  tags: ["Tasks"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
    }),
    query: TaskListQuerySchema,
  },
  responses: {
    200: {
      description: "Paginated list of tasks",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.array(TaskResponseSchema)),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/tasks/{taskId}",
  summary: "Get task by ID",
  tags: ["Tasks"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
      taskId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "Task details",
      content: {
        "application/json": {
          schema: ApiResponseSchema(TaskResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Task not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "patch",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/tasks/{taskId}",
  summary: "Update task",
  description:
    "Updates task fields. Permission depends on the field and user role: assignees can update status, creators can update description, owners can update everything.",
  tags: ["Tasks"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
      taskId: uuidSchema,
    }),
    body: {
      content: { "application/json": { schema: UpdateTaskInputSchema } },
    },
  },
  responses: {
    200: {
      description: "Task updated",
      content: {
        "application/json": {
          schema: ApiResponseSchema(TaskResponseSchema),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Insufficient permissions",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Task not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

registry.registerPath({
  method: "delete",
  path: "/api/v1/workspaces/{workspaceId}/projects/{projectId}/tasks/{taskId}",
  summary: "Delete task",
  description: "Soft-deletes a task. Only workspace owners can delete tasks.",
  tags: ["Tasks"],
  request: {
    params: z.object({
      workspaceId: uuidSchema,
      projectId: uuidSchema,
      taskId: uuidSchema,
    }),
  },
  responses: {
    200: {
      description: "Task deleted",
      content: {
        "application/json": {
          schema: ApiResponseSchema(z.null()),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not workspace owner",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    404: {
      description: "Task not found",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// DASHBOARD
// =============================================================================

registry.registerPath({
  method: "get",
  path: "/api/v1/workspaces/{workspaceId}/dashboard",
  summary: "Get workspace dashboard",
  description:
    "Returns aggregated workspace statistics: project/task counts, task status breakdown, overdue tasks, and recent tasks.",
  tags: ["Dashboard"],
  request: {
    params: z.object({ workspaceId: uuidSchema }),
    query: DashboardQuerySchema,
  },
  responses: {
    200: {
      description: "Dashboard data",
      content: {
        "application/json": {
          schema: ApiResponseSchema(
            z.object({
              summary: DashboardSummarySchema,
              recentTasks: z.array(TaskResponseSchema),
            }),
          ),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
    403: {
      description: "Not a workspace member",
      content: { "application/json": { schema: ApiErrorSchema } },
    },
  },
});

// =============================================================================
// HEALTH
// =============================================================================

registry.registerPath({
  method: "get",
  path: "/health/live",
  summary: "Liveness check",
  description:
    "Returns 200 if the server process is up and serving. Has no external dependencies — safe for automated keep-alive pings without waking the database.",
  tags: ["Health"],
  responses: {
    200: {
      description: "Server is alive",
      content: {
        "application/json": {
          schema: HealthResponseSchema,
        },
      },
    },
  },
});

registry.registerPath({
  method: "get",
  path: "/health",
  summary: "Readiness check",
  description:
    "Returns 200 if the server and database are reachable. Performs a database query, so it is NOT suitable for frequent automated pings (each call wakes the database compute).",
  tags: ["Health"],
  responses: {
    200: {
      description: "Server is healthy",
      content: {
        "application/json": {
          schema: HealthResponseSchema,
        },
      },
    },
    503: {
      description: "Database unavailable",
      content: {
        "application/json": {
          schema: HealthResponseSchema,
        },
      },
    },
  },
});

// ─── Generate OpenAPI Spec ───────────────────────────────────────────────────

export function generateOpenApiSpec() {
  const generator = new OpenApiGeneratorV3(registry.definitions);

  return generator.generateDocument({
    openapi: "3.0.3",
    info: {
      title: "TaskFlow API",
      version: "1.0.0",
      description:
        "Multi-tenant team task management API. Users create workspaces, invite members, organize projects, assign tasks, and track progress through a dashboard.\n\n### Authentication\nAccess tokens are sent as httpOnly cookies (`accessToken`) or `Authorization: Bearer <token>` headers. Refresh tokens are sent as httpOnly cookies (`refreshToken`).",
      contact: {
        name: "YA_Muhammad",
      },
    },
    servers: [
      {
        url: "http://localhost:3000",
        description: "Development server",
      },
    ],
    tags: [
      {
        name: "Authentication",
        description: "Register, login, logout, token refresh",
      },
      { name: "Users", description: "User profile management" },
      { name: "Workspaces", description: "Workspace CRUD operations" },
      {
        name: "Workspace Members",
        description: "Workspace membership management",
      },
      { name: "Invites", description: "Invitation system" },
      { name: "Projects", description: "Project CRUD within workspaces" },
      { name: "Project Members", description: "Project membership management" },
      {
        name: "Tasks",
        description: "Task CRUD with filtering and field-level permissions",
      },
      { name: "Dashboard", description: "Aggregated workspace statistics" },
      {
        name: "Health",
        description:
          "Liveness (/health/live, no dependencies) and readiness (/health, includes database) checks",
      },
    ],
  });
}
