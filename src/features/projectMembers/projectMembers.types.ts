import type { Prisma } from "@prisma/client";

export type ProjectMemberItem = Prisma.UserGetPayload<{
  select: {
    id: true;
    name: true;
    email: true;
    avatarUrl: true;
  };
}>;
