import { ApiError } from "../../utils/ApiError.js";
import type { TasksRepository } from "./tasks.repository.js";
import type { TaskResponse, TaskListResponse } from "./tasks.types.js";
import type { TaskPriority, TaskStatus, MemberRole } from "@prisma/client";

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
