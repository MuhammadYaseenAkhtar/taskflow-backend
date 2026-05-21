import type { Prisma, PrismaClient } from "@prisma/client";
import type { FetchedUser, FetchedUserWithPassword } from "./users.types.js";

export class UserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<FetchedUser | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        isActive: true,
        deletedAt: true,
      },
    });
  }

  async findByIdWithPassword(
    id: string,
  ): Promise<FetchedUserWithPassword | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        passwordHash: true,
        isActive: true,
        deletedAt: true,
      },
    });
  }

  async updatePassword(
    id: string,
    newPasswordHash: string,
    tx: Prisma.TransactionClient,
  ) {
    await tx.user.update({
      where: { id },
      data: { passwordHash: newPasswordHash },
    });
  }

  async deleteAllRefreshTokens(userId: string, tx: Prisma.TransactionClient) {
    await tx.refreshToken.deleteMany({ where: { userId } });
  }

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }
}
