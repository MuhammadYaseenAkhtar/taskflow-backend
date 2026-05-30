import z from "zod";

export const getWorkspaceIdSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
});

export const getInviteIdSchema = z.object({
  inviteId: z.uuid("Invalid invite ID format"),
});

export const getCancelInviteParamsSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
  inviteId: z.uuid("Invalid invite ID format"),
});

export const getEmailSchema = z.object({
  email: z.email().toLowerCase(),
});

export type GetWorkspaceIdParam = z.infer<typeof getWorkspaceIdSchema>;
export type GetEmail = z.infer<typeof getEmailSchema>;
