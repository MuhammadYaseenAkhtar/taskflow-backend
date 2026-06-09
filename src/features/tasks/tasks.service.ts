import { ApiError } from "../../utils/ApiError.js";
import type { TasksRepository } from "./tasks.repository.js";
import type { TaskResponse, TaskListResponse } from "./tasks.types.js";
import { type TaskPriority, MemberRole, TaskStatus } from "@prisma/client";
import type { UpdateTaskInput } from "./tasks.schemas.js";

export class TasksService {
  constructor(private readonly tasksRepository: TasksRepository) {}

  async createTask(
    workspaceId: string,
    projectId: string,
    createdById: string,
    role: MemberRole,
    title: string,
    description?: string,
    priority?: TaskPriority,
    assigneeId?: string,
    dueDate?: string,
  ): Promise<TaskResponse> {
    // Verify project exists and belongs to the workspace
    const project = await this.tasksRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found.");
    }

    // Non-owner members must be project members themselves to create tasks
    if (role !== "OWNER") {
      const isCreatorProjectMember = await this.tasksRepository.isProjectMember(
        projectId,
        createdById,
      );

      if (!isCreatorProjectMember) {
        throw ApiError.forbidden("You are not a member of this project.");
      }
    }

    // If assigneeId is provided, verify they are a member of the project
    if (assigneeId) {
      const isAssigneeProjectMember =
        await this.tasksRepository.isProjectMember(projectId, assigneeId);

      if (!isAssigneeProjectMember) {
        throw ApiError.badRequest(
          "The specified assignee is not a member of this project.",
        );
      }
    }

    // Set assignedById when someone assigns a task to another user
    const assignedById =
      assigneeId && assigneeId !== createdById ? createdById : undefined;

    const parsedDueDate = dueDate ? new Date(dueDate) : undefined;

    return this.tasksRepository.createTask(
      projectId,
      createdById,
      title,
      description,
      priority,
      assigneeId,
      assignedById,
      parsedDueDate,
    );
  }

  async getTaskById(
    workspaceId: string,
    projectId: string,
    taskId: string,
    userId: string,
    role: MemberRole,
  ): Promise<TaskResponse> {
    // Verify project exists and belongs to the workspace
    const project = await this.tasksRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found.");
    }

    // For non-owners, verify they are a member of the project
    if (role !== "OWNER") {
      const isMember = await this.tasksRepository.isProjectMember(
        projectId,
        userId,
      );

      if (!isMember) {
        throw ApiError.notFound("Project with this ID not found.");
      }
    }

    const task = await this.tasksRepository.getTaskById(taskId, projectId);

    if (!task) {
      throw ApiError.notFound("Task with this ID not found.");
    }

    return task;
  }

  async updateTask(
    workspaceId: string,
    projectId: string,
    taskId: string,
    userId: string,
    role: MemberRole,
    data: UpdateTaskInput,
  ): Promise<TaskResponse> {
    // 1. Verify project exists and belongs to this workspace (IDOR protection)
    const project = await this.tasksRepository.getProjectById(
      projectId,
      workspaceId,
    );
    if (!project) {
      throw ApiError.notFound("Project with this ID not found.");
    }

    // 2. For non-owners, verify project membership
    if (role !== MemberRole.OWNER) {
      const isMember = await this.tasksRepository.isProjectMember(
        projectId,
        userId,
      );
      if (!isMember) {
        throw ApiError.notFound("Project with this ID not found.");
      }
    }

    // 3. Fetch existing task
    const existingTask = await this.tasksRepository.getTaskById(
      taskId,
      projectId,
    );
    if (!existingTask) {
      throw ApiError.notFound("Task with this ID not found.");
    }

    // 4. Field-level permission enforcement
    if (role !== MemberRole.OWNER) {
      const isCreator = existingTask.createdById === userId;
      const isAssignee = existingTask.assigneeId === userId;

      if (!isCreator && !isAssignee) {
        throw ApiError.forbidden(
          "You do not have permission to update this task.",
        );
      }

      // Assignee-only: can only update status
      if (!isCreator && isAssignee) {
        const forbiddenFields: (keyof UpdateTaskInput)[] = [
          "title",
          "description",
          "priority",
          "dueDate",
          "assigneeId",
        ];
        for (const field of forbiddenFields) {
          if (data[field] !== undefined) {
            throw ApiError.forbidden(
              "Assignees can only update the status of a task.",
            );
          }
        }
      }

      // Creator (not owner): cannot reassign
      if (isCreator && data.assigneeId !== undefined) {
        throw ApiError.forbidden(
          "Only workspace owners can assign or reassign tasks.",
        );
      }
    }

    // 5. Guard: assigning to same person already assigned
    if (
      data.assigneeId !== undefined &&
      data.assigneeId !== null &&
      data.assigneeId === existingTask.assigneeId
    ) {
      throw ApiError.conflict("Task is already assigned to this user.");
    }

    // 6. Validate new assignee is a project member
    let resolvedAssigneeId: string | null | undefined = undefined;
    let resolvedAssignedById: string | null | undefined = undefined;

    if (data.assigneeId !== undefined) {
      resolvedAssigneeId = data.assigneeId;

      if (data.assigneeId !== null) {
        const isAssigneeProjectMember =
          await this.tasksRepository.isProjectMember(
            projectId,
            data.assigneeId,
          );
        if (!isAssigneeProjectMember) {
          throw ApiError.badRequest(
            "The specified assignee is not a member of this project.",
          );
        }

        if (data.assigneeId !== userId) {
          resolvedAssignedById = userId;
        }
      } else {
        // Unassigning: clear assignedBy too
        resolvedAssignedById = null;
      }
    }

    // 7. Resolve dueDate
    let parsedDueDate: Date | null | undefined = undefined;
    if (data.dueDate !== undefined) {
      parsedDueDate = data.dueDate === null ? null : new Date(data.dueDate);
    }

    // 8. Resolve completedAt / cancelledAt from status transition
    let completedAt: Date | null | undefined = undefined;
    let cancelledAt: Date | null | undefined = undefined;

    if (data.status !== undefined) {
      if (data.status === TaskStatus.DONE) {
        completedAt = new Date();
        cancelledAt = null; // clear if previously cancelled
      } else if (data.status === TaskStatus.CANCELLED) {
        cancelledAt = new Date();
        completedAt = null; // clear if previously completed
      } else {
        // Transitioning away from DONE or CANCELLED
        completedAt = null;
        cancelledAt = null;
      }
    }

    // 9. No-op: if nothing changed, return existing task without a DB write
    const hasChanges =
      data.title !== undefined ||
      data.description !== undefined ||
      data.priority !== undefined ||
      data.status !== undefined ||
      data.dueDate !== undefined ||
      resolvedAssigneeId !== undefined;

    if (!hasChanges) {
      return existingTask;
    }

    return this.tasksRepository.updateTask(
      taskId,
      projectId,
      data,
      resolvedAssigneeId,
      resolvedAssignedById,
      parsedDueDate,
      completedAt,
      cancelledAt,
    );
  }

  async deleteTask(
    workspaceId: string,
    projectId: string,
    taskId: string,
  ): Promise<void> {
    // IDOR: verify the project belongs to this workspace
    const project = await this.tasksRepository.getProjectById(
      projectId,
      workspaceId,
    );
    if (!project) {
      throw ApiError.notFound("Project with this ID not found.");
    }

    const count = await this.tasksRepository.deleteTask(taskId, projectId);
    if (count === 0) {
      throw ApiError.notFound("Task with this ID not found.");
    }
  }

  async listTasks(
    workspaceId: string,
    projectId: string,
    userId: string,
    role: MemberRole,
    page: number,
    limit: number,
    status?: TaskStatus,
    priority?: TaskPriority,
    assigneeId?: string,
  ): Promise<TaskListResponse> {
    // Verify project exists and belongs to the workspace
    const project = await this.tasksRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found.");
    }

    // Non-owner members must be project members to list tasks
    if (role !== "OWNER") {
      const isMember = await this.tasksRepository.isProjectMember(
        projectId,
        userId,
      );

      if (!isMember) {
        throw ApiError.forbidden("You are not a member of this project.");
      }
    }

    return this.tasksRepository.listTasks(
      projectId,
      page,
      limit,
      status,
      priority,
      assigneeId,
    );
  }
}
