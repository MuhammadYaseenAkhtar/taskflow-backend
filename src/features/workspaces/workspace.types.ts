import type { MemberRole } from "@prisma/client";

export type CreateWorkspaceInput = {
  name: string;
  userId: string;
};

export type WorkspaceListItem = {
  id: string;
  name: string;
  ownerId: string;
  role: MemberRole;
  createdAt: Date;
  updatedAt: Date;
};
