import z from "zod";

const taskPriorityEnum = z.enum(["LOW", "MEDIUM", "HIGH"]);

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required")
    .pipe(
      z
        .string()
        .regex(
          /^[\p{L}\p{N} \-'.,!?:_()]+$/u,
          "Title must contain only letters, numbers, spaces, and common symbols (-, ', ., ,, !, ?, :, _, (, ))",
        )
        .min(2, "Title must be at least 2 characters")
        .max(200, "Title must be at most 200 characters"),
    ),
  description: z
    .string()
    .trim()
    .regex(
      /^[\p{L}\p{N} \-'.,!?:_()\n\r]+$/u,
      "Description contains invalid characters",
    )
    .min(3, "Description must be at least 3 characters")
    .max(2000, "Description must be at most 2000 characters")
    .optional(),
  priority: taskPriorityEnum.optional(),
  assigneeId: z.uuid("Invalid assignee ID format").optional(),
  dueDate: z.iso
    .date({ message: "Due date must be a valid ISO date" })
    .optional(),
});

const taskStatusEnum = z.enum(["TODO", "IN_PROGRESS", "DONE", "CANCELLED"]);

export const listTasksQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: taskStatusEnum.optional(),
  priority: taskPriorityEnum.optional(),
  assigneeId: z.uuid("Invalid assignee ID format").optional(),
});

export const getProjectTaskParamsSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
  projectId: z.uuid("Invalid project ID format"),
});

export const getTaskParamsSchema = z.object({
  workspaceId: z.uuid("Invalid workspace ID format"),
  projectId: z.uuid("Invalid project ID format"),
  taskId: z.uuid("Invalid task ID format"),
});

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title is required")
      .pipe(
        z
          .string()
          .regex(
            /^[\p{L}\p{N} \-'.,!?:_()]+$/u,
            "Title must contain only letters, numbers, spaces, and common symbols",
          )
          .min(2, "Title must be at least 2 characters")
          .max(200, "Title must be at most 200 characters"),
      ),
    description: z
      .string()
      .trim()
      .regex(
        /^[\p{L}\p{N} \-'.,!?:_()\n\r]+$/u,
        "Description contains invalid characters",
      )
      .min(3, "Description must be at least 3 characters")
      .max(2000, "Description must be at most 2000 characters")
      .nullable(),
    priority: taskPriorityEnum,
    status: taskStatusEnum,
    assigneeId: z.uuid("Invalid assignee ID format").nullable(),
    // ISO datetime string, e.g. "2025-06-08T10:00:00.000Z"
    dueDate: z.iso
      .datetime({ message: "Due date must be a valid ISO datetime" })
      .nullable(),
  })
  .partial();

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type ListTasksQueryInput = z.infer<typeof listTasksQuerySchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
