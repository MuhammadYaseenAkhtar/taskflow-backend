import type { Prisma } from "@prisma/client";

export type InviteResponse = Prisma.InviteGetPayload<{
  select: {
    id: true;
    email: true;
    token: true;
    status: true;
    expiresAt: true;
  };
}>;

export type GetAllInvitesResponse = Prisma.InviteGetPayload<{
  select: {
    id: true;
    email: true;
    status: true;
    expiresAt: true;
    createdAt: true;
  };
}>;

export type FindByTokenResponse = Prisma.InviteGetPayload<{
  select: {
    id: true;
    workspaceId: true;
    email: true;
    status: true;
    expiresAt: true;
  };
}>;
