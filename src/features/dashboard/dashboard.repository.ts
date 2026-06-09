import type { Prisma, PrismaClient } from "@prisma/client";
import type { DashboardTaskItem } from "./dashboard.types.js";

export class DashboardRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getProjectCount(workspaceId: string): Promise<number> {
    return this.prisma.project.count({
      where: { workspaceId, deletedAt: null },
    });
  }

  async getMemberProjectCount(
    workspaceId: string,
    userId: string,
  ): Promise<number> {
    return this.prisma.projectMember.count({
      where: {
        userId,
        project: { workspaceId, deletedAt: null },
      },
    });
  }

  async getMemberCount(workspaceId: string): Promise<number> {
    return this.prisma.workspaceMember.count({
      where: { workspaceId },
    });
  }

  async getTaskCountsByStatus(
    workspaceId: string,
    userId?: string,
  ): Promise<Record<"TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED", number>> {
    // Build the where clause for tasks
    // For members, only count tasks assigned to them
    const baseWhere: Prisma.TaskWhereInput = {
      project: { workspaceId, deletedAt: null },
      deletedAt: null,
    };

    if (userId) {
      baseWhere.assigneeId = userId;
    }

    const results = await this.prisma.task.groupBy({
      by: ["status"],
      where: baseWhere,
      _count: { id: true },
    });

    const counts: Record<string, number> = {
      TODO: 0,
      IN_PROGRESS: 0,
      DONE: 0,
      CANCELLED: 0,
    };

    for (const row of results) {
      counts[row.status] = row._count.id;
    }

    return counts as Record<
      "TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED",
      number
    >;
  }

  async getOverdueTaskCount(
    workspaceId: string,
    userId?: string,
  ): Promise<number> {
    const now = new Date();
    const where: Prisma.TaskWhereInput = {
      project: { workspaceId, deletedAt: null },
      deletedAt: null,
      dueDate: { lt: now, not: null },
      status: { notIn: ["DONE", "CANCELLED"] },
    };

    if (userId) {
      where.assigneeId = userId;
    }

    return this.prisma.task.count({ where });
  }

  async getRecentTasks(
    workspaceId: string,
    page: number,
    limit: number,
    userId?: string,
  ): Promise<{ tasks: DashboardTaskItem[]; totalItems: number }> {
    const where: Prisma.TaskWhereInput = {
      project: { workspaceId, deletedAt: null },
      deletedAt: null,
    };

    if (userId) {
      where.assigneeId = userId;
    }

    const [tasks, totalItems] = await Promise.all([
      this.prisma.task.findMany({
        where,
        select: {
          id: true,
          projectId: true,
          title: true,
          status: true,
          priority: true,
          assigneeId: true,
          dueDate: true,
          createdAt: true,
          updatedAt: true,
          project: {
            select: { name: true },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      tasks: tasks.map((t) => ({
        id: t.id,
        projectId: t.projectId,
        projectName: t.project.name,
        title: t.title,
        status: t.status,
        priority: t.priority,
        assigneeId: t.assigneeId,
        dueDate: t.dueDate?.toISOString() ?? null,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
      totalItems,
    };
  }
}
