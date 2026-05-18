import type { PrismaClient } from "@prisma/client";
import type { FetchedUser } from "./users.types.js";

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
}
