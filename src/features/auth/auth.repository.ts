import type { Prisma, PrismaClient } from "@prisma/client";
import type {
  CreatedUser,
  CreateUserInput,
  StoreRefreshTokenInput,
  UserWithPassword,
} from "./auth.types.js";

export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createUser(userData: CreateUserInput): Promise<CreatedUser> {
    return await this.prisma.user.create({
      data: {
        name: userData.name,
        email: userData.email,
        passwordHash: userData.passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        createdAt: true,
      },
    });
  }

  async findByEmailWithPassword(
    email: string,
  ): Promise<UserWithPassword | null> {
    return this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        isActive: true,
        avatarUrl: true,
        deletedAt: true,
      },
    });
  }

  async storeRefreshToken(
    data: StoreRefreshTokenInput,
    tx?: Prisma.TransactionClient,
  ) {
    if (tx) {
      return tx.refreshToken.create({
        data: {
          userId: data.userId,
          token: data.token,
          expiresAt: data.expiresAt,
        },
      });
    }
    return this.prisma.refreshToken.create({
      data: {
        userId: data.userId,
        token: data.token,
        expiresAt: data.expiresAt,
      },
    });
  }

  async updateLastLogin(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  }

  async deleteRefreshToken(
    refreshToken: string,
    tx?: Prisma.TransactionClient,
  ) {
    if (tx) {
      return tx.refreshToken.deleteMany({ where: { token: refreshToken } });
    }
    // ✅ Silent success if not found
    return this.prisma.refreshToken.deleteMany({
      where: { token: refreshToken },
    });
  }

  async deleteRefreshTokenStrict(token: string, tx: Prisma.TransactionClient) {
    return tx.refreshToken.delete({ where: { token } });
  }

  async deleteAllRefreshTokens(id: string) {
    // ✅ Silent success if not found
    return this.prisma.refreshToken.deleteMany({
      where: { userId: id },
    });
  }

  async getRefreshToken(token: string) {
    return this.prisma.refreshToken.findUnique({
      where: { token },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            isActive: true,
            deletedAt: true,
          },
        },
      },
    });
  }

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }
}
