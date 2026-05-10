import type { Prisma } from "@prisma/client";

export type CreateUserInput = {
  name: string;
  email: string;
  passwordHash: string;
};

export type CreatedUser = Prisma.UserGetPayload<{
  select: {
    id: true;
    name: true;
    email: true;
    avatarUrl: true;
    createdAt: true;
  };
}>;

export type UserWithPassword = Prisma.UserGetPayload<{
  select: {
    id: true;
    name: true;
    email: true;
    passwordHash: true;
    isActive: true;
    avatarUrl: true;
    deletedAt: true;
  };
}>;

export type StoreRefreshTokenInput = {
  userId: string;
  token: string;
  expiresAt: Date;
};
