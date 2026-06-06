import type { Request, Response } from "express";
import type { TasksService } from "./tasks.service.js";
import type { CreateTaskInput } from "./tasks.schemas.js";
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
}
