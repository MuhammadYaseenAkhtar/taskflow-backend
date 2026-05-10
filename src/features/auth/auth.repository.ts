import { type PrismaClient } from "@prisma/client";
import type { CreatedUser, CreateUserInput } from "./auth.types.js";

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
}
