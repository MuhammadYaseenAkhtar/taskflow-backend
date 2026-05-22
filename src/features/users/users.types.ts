import type { Prisma } from "@prisma/client";

export type FetchedUser = Prisma.UserGetPayload<{
  select: {
    id: true;
    name: true;
    email: true;
    avatarUrl: true;
    isActive: true;
    deletedAt: true;
  };
}>;

export type FetchedUserWithPassword = Prisma.UserGetPayload<{
  select: {
    id: true;
    passwordHash: true;
    isActive: true;
    deletedAt: true;
  };
}>;

export type UpdatedUser = Prisma.UserGetPayload<{
  select: {
    id: true;
    name: true;
    email: true;
    avatarUrl: true;
  };
}>;
