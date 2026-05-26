import z from "zod";

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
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
});

export const getWorkspaceIdSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
});

export const updateWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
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
});

export type UpdateWorkspaceBody = z.infer<typeof updateWorkspaceSchema>;

export type CreateWorkspaceBody = z.infer<typeof createWorkspaceSchema>;
export type GetWorkspaceIdParam = z.infer<typeof getWorkspaceIdSchema>;
