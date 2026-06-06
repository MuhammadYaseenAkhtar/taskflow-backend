import type { Prisma, PrismaClient } from "@prisma/client";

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

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }

  async unassignMemberTasks(
    projectId: string,
    userId: string,
    tx: Prisma.TransactionClient,
  ) {
    return tx.task.updateMany({
      where: {
        projectId,
        assigneeId: userId,
      },
      data: {
        assigneeId: null,
      },
    });
  }

  async removeMember(
    projectId: string,
    userId: string,
    tx: Prisma.TransactionClient,
  ) {
    // Use deleteMany so it doesn't throw P2025 when the record doesn't exist.
    // Note: deleteMany doesn't support the composite key shorthand — use individual fields.
    return tx.projectMember.deleteMany({
      where: {
        projectId,
        userId,
      },
    });
  }
}
