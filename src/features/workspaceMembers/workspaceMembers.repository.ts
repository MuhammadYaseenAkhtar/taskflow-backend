import type { Prisma, PrismaClient } from "@prisma/client";

export class WorkspaceMembersRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getMemberRole(workspaceId: string, userId: string) {
    return this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { role: true },
    });
  }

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

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }

  async deleteWorkspaceMemberRecord(
    userId: string,
    workspaceId: string,
    tx: Prisma.TransactionClient,
  ) {
    return tx.workspaceMember.delete({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
  }

  async deleteScopedProjectMembers(
    userId: string,
    workspaceId: string,
    tx: Prisma.TransactionClient,
  ) {
    return tx.projectMember.deleteMany({
      where: {
        userId,
        project: { workspaceId },
      },
    });
  }

  async unassignMemberTasks(
    userId: string,
    workspaceId: string,
    tx: Prisma.TransactionClient,
  ) {
    return tx.task.updateMany({
      where: {
        assigneeId: userId,
        project: { workspaceId },
      },
      data: {
        assigneeId: null,
      },
    });
  }
}
