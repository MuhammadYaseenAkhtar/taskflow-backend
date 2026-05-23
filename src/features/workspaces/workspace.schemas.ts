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

export type CreateWorkspaceBody = z.infer<typeof createWorkspaceSchema>;
