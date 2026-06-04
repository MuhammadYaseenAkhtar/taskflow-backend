import z from "zod";

export const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Project name is required")
    .pipe(
      z
        .string()
        .regex(
          /^[\p{L}\p{N} \-'. _]+$/u,
          "Name must contain only letters, numbers, spaces, and common symbols (-, ', ., _)",
        )
        .min(2, "Name must be at least 2 characters")
        .max(100, "Name must be at most 100 characters"),
    ),
  description: z
    .string()
    .trim()
    .regex(
      /^[\p{L}\p{N} \-'. _,!?]+$/u,
      "Description contains invalid characters",
    )
    .min(3, "Description must be at least 3 characters")
    .max(200, "Description must be at most 200 characters")
    .optional(),
});

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Project name is required")
      .pipe(
        z
          .string()
          .regex(
            /^[\p{L}\p{N} \-'. _]+$/u,
            "Name must contain only letters, numbers, spaces, and common symbols (-, ', ., _)",
          )
          .min(2, "Name must be at least 2 characters")
          .max(100, "Name must be at most 100 characters"),
      ),
    description: z
      .string()
      .trim()
      .regex(
        /^[\p{L}\p{N} \-'. _,!?]+$/u,
        "Description contains invalid characters",
      )
      .min(3, "Description must be at least 3 characters")
      .max(200, "Description must be at most 200 characters"),
  })
  .partial();

export const getWorkspaceIdSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
});

export const getProjectParamSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
  projectId: z.uuid("Invalid project ID format"),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type GetWorkspaceIdSchema = z.infer<typeof getWorkspaceIdSchema>;
