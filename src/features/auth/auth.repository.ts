import { type PrismaClient } from "@prisma/client";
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

  async storeRefreshToken(data: StoreRefreshTokenInput) {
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

  async deleteRefreshToken(refreshToken: string) {
    // ✅ Silent success if not found
    return this.prisma.refreshToken.deleteMany({
      where: { token: refreshToken },
    });
  }

  async deleteAllRefreshTokens(id: string) {
    // ✅ Silent success if not found
    return this.prisma.refreshToken.deleteMany({
      where: { userId: id },
    });
  }
}
