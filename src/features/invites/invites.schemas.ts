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

export const acceptInviteBodySchema = z.object({
  email: z.email().toLowerCase().trim(),
});

export const acceptTokenParamSchema = z.object({
  token: z
    .string()
    .length(64, "Invalid token length")
    .regex(/^[a-f0-9]+$/i, "Token must be hex"),
});

export type GetWorkspaceIdParam = z.infer<typeof getWorkspaceIdSchema>;
export type GetEmail = z.infer<typeof getEmailSchema>;
