import { Prisma, type PrismaClient } from "@prisma/client";
import type { CreatedUser, CreateUserInput } from "./auth.types.js";
import { ApiError } from "../../utils/ApiError.js";

export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createUser(userData: CreateUserInput): Promise<CreatedUser> {
    try {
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
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.conflict("User with this email already registered.");
      }
      throw error;
    }
  }
}
