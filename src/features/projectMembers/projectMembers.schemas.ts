import z from "zod";

export const assignMemberSchema = z.object({
  userId: z.uuid("Invalid user ID format"),
});

export const getProjectMemberParamsSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
  projectId: z.uuid("Invalid project ID format"),
  userId: z.uuid("Invalid user ID format"),
});

export type AssignMemberInput = z.infer<typeof assignMemberSchema>;
export type GetProjectMemberParams = z.infer<
  typeof getProjectMemberParamsSchema
>;
