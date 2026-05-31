import type { Prisma } from "@prisma/client";

export type ProjectResponse = Prisma.ProjectGetPayload<{
  select: {
    id: true;
    name: true;
    description: true;
    createdById: true;
    workspaceId: true;
    createdAt: true;
    updatedAt: true;
  };
}>;
