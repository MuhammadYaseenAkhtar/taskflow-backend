import type { Prisma } from "@prisma/client";

export type TaskResponse = Prisma.TaskGetPayload<{
  select: {
    id: true;
    projectId: true;
    createdById: true;
    assigneeId: true;
    assignedById: true;
    title: true;
    description: true;
    status: true;
    priority: true;
    dueDate: true;
    completedAt: true;
    cancelledAt: true;
    createdAt: true;
    updatedAt: true;
  };
}>;

export type TaskListResponse = {
  tasks: TaskResponse[];
  totalItems: number;
  page: number;
  limit: number;
  totalPages: number;
};
