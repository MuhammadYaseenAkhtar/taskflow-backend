import type {
  Prisma,
  PrismaClient,
  TaskPriority,
  TaskStatus,
} from "@prisma/client";
import type { TaskResponse, TaskListResponse } from "./tasks.types.js";

export class TasksRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getProjectById(projectId: string, workspaceId: string) {
    return this.prisma.project.findFirst({
      where: { id: projectId, workspaceId, deletedAt: null },
      select: { id: true },
    });
  }

  async isProjectMember(projectId: string, userId: string): Promise<boolean> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { id: true },
    });
    return membership !== null;
  }

  async createTask(
    projectId: string,
    createdById: string,
    title: string,
    description?: string,
    priority?: TaskPriority,
    assigneeId?: string,
    assignedById?: string,
    dueDate?: Date,
  ): Promise<TaskResponse> {
    return this.prisma.task.create({
      data: {
        projectId,
        createdById,
        title,
        description: description ?? null,
        priority: priority ?? "MEDIUM",
        assigneeId: assigneeId ?? null,
        assignedById: assignedById ?? null,
        dueDate: dueDate ?? null,
      },
      select: {
        id: true,
        projectId: true,
        createdById: true,
        assigneeId: true,
        assignedById: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        dueDate: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getTaskById(
    taskId: string,
    projectId: string,
  ): Promise<TaskResponse | null> {
    return this.prisma.task.findFirst({
      where: { id: taskId, projectId, deletedAt: null },
      select: {
        id: true,
        projectId: true,
        createdById: true,
        assigneeId: true,
        assignedById: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        dueDate: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async listTasks(
    projectId: string,
    page: number,
    limit: number,
    status?: TaskStatus,
    priority?: TaskPriority,
    assigneeId?: string,
  ): Promise<TaskListResponse> {
    const where: Prisma.TaskWhereInput = {
      projectId,
      deletedAt: null,
    };

    if (status !== undefined) where.status = status;
    if (priority !== undefined) where.priority = priority;
    if (assigneeId !== undefined) where.assigneeId = assigneeId;

    const [tasks, totalItems] = await Promise.all([
      this.prisma.task.findMany({
        where,
        select: {
          id: true,
          projectId: true,
          createdById: true,
          assigneeId: true,
          assignedById: true,
          title: true,
          description: true,
          status: true,
          priority: true,
          dueDate: true,
          createdAt: true,
          updatedAt: true,
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      tasks,
      totalItems,
      page,
      limit,
      totalPages: Math.ceil(totalItems / limit),
    };
  }
}
