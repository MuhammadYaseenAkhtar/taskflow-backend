import type { PrismaClient } from "@prisma/client";

export class WorkspaceMembersRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getAllWorkspaceMembers(workspaceId: string) {
    return this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });
  }
}
