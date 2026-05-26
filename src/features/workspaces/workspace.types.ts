import type { MemberRole, Prisma } from "@prisma/client";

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

export type SingleWorkspace = Prisma.WorkspaceGetPayload<{
  select: {
    id: true;
    name: true;
    ownerId: true;
    createdAt: true;
    updatedAt: true;
  };
}>;
