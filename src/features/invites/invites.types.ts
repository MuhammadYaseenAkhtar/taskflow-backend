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
