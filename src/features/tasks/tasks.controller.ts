import type { Request, Response } from "express";
import type { TasksService } from "./tasks.service.js";
import type {
  CreateTaskInput,
  ListTasksQueryInput,
  UpdateTaskInput,
} from "./tasks.schemas.js";

import { ApiResponse } from "../../utils/ApiResponse.js";

export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  async createTask(req: Request, res: Response) {
    const { workspaceId, userId, role } = req.workspaceMember!;
    const { projectId } = req.params as { projectId: string };
    const { title, description, priority, assigneeId, dueDate } =
      req.body as CreateTaskInput;

    const task = await this.tasksService.createTask(
      workspaceId,
      projectId,
      userId,
      role,
      title,
      description,
      priority,
      assigneeId,
      dueDate,
    );

    return res.status(201).json(
      new ApiResponse({
        data: task,
        message: "Task has been created successfully.",
      }),
    );
  }

  async listTasks(req: Request, res: Response) {
    const { workspaceId, userId, role } = req.workspaceMember!;
    const { projectId } = req.params as { projectId: string };

    const { page, limit, status, priority, assigneeId } =
      req.query as unknown as ListTasksQueryInput;

    const result = await this.tasksService.listTasks(
      workspaceId,
      projectId,
      userId,
      role,
      page,
      limit,
      status,
      priority,
      assigneeId,
    );

    return res.status(200).json(
      new ApiResponse({
        data: result.tasks,
        message: "Tasks have been fetched successfully.",
        meta: {
          page: result.page,
          limit: result.limit,
          totalItems: result.totalItems,
          totalPages: result.totalPages,
        },
      }),
    );
  }

  async getTaskById(req: Request, res: Response) {
    const { workspaceId, userId, role } = req.workspaceMember!;
    const { projectId, taskId } = req.params as {
      projectId: string;
      taskId: string;
    };

    const task = await this.tasksService.getTaskById(
      workspaceId,
      projectId,
      taskId,
      userId,
      role,
    );

    return res.status(200).json(
      new ApiResponse({
        data: task,
        message: "Task has been fetched successfully.",
      }),
    );
  }

  async deleteTask(req: Request, res: Response) {
    const { workspaceId } = req.workspaceMember!;
    const { projectId, taskId } = req.params as {
      projectId: string;
      taskId: string;
    };

    await this.tasksService.deleteTask(workspaceId, projectId, taskId);

    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: "Task has been deleted successfully.",
      }),
    );
  }

  async updateTask(req: Request, res: Response) {
    const { workspaceId, userId, role } = req.workspaceMember!;
    const { projectId, taskId } = req.params as {
      projectId: string;
      taskId: string;
    };
    const data = req.body as UpdateTaskInput;

    const task = await this.tasksService.updateTask(
      workspaceId,
      projectId,
      taskId,
      userId,
      role,
      data,
    );

    return res.status(200).json(
      new ApiResponse({
        data: task,
        message: "Task has been updated successfully.",
      }),
    );
  }
}
