import type { PrismaClient } from "@prisma/client";

export class ProjectMembersRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async isWorkspaceMember(
    workspaceId: string,
    userId: string,
  ): Promise<boolean> {
    const member = await this.prisma.workspaceMember.findFirst({
      where: {
        userId,
        workspaceId,
        workspace: { deletedAt: null },
      },
      select: { id: true },
    });
    return member !== null;
  }

  async getProjectById(projectId: string, workspaceId: string) {
    return this.prisma.project.findFirst({
      where: { id: projectId, workspaceId, deletedAt: null },
      select: { id: true },
    });
  }

  async getProjectMember(projectId: string, userId: string): Promise<boolean> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { id: true },
    });
    return membership !== null;
  }

  async assignMember(projectId: string, userId: string) {
    return this.prisma.projectMember.create({
      data: { projectId, userId },
      select: {
        id: true,
        projectId: true,
        userId: true,
      },
    });
  }

  async listMembers(projectId: string) {
    return this.prisma.projectMember.findMany({
      where: { projectId },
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
      orderBy: { createdAt: "asc" },
    });
  }
}
