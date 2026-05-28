import z from "zod";

export const getMemberParamsSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
  userId: z.uuid("Invalid user ID format"),
});

export type GetMemberParams = z.infer<typeof getMemberParamsSchema>;
