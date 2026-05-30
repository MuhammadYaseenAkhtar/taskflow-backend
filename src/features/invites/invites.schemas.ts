import z from "zod";

export const getWorkspaceIdSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
});

export const getEmailSchema = z.object({
  email: z.email().toLowerCase(),
});

export type GetWorkspaceIdParam = z.infer<typeof getWorkspaceIdSchema>;
export type GetEmail = z.infer<typeof getEmailSchema>;
