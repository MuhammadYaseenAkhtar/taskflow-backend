import express from "express";
import { TasksRepository } from "./tasks.repository.js";
import { prisma } from "../../config/db.js";
import { TasksService } from "./tasks.service.js";
import { TasksController } from "./tasks.controller.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";
import { requireWorkspaceMember } from "../../middlewares/requireWorkspaceMember.js";
import { WorkspaceRepository } from "../workspaces/workspace.repository.js";
import { validate } from "../../middlewares/validate.js";
import {
  createTaskSchema,
  getProjectTaskParamsSchema,
  listTasksQuerySchema,
} from "./tasks.schemas.js";

const router = express.Router({ mergeParams: true });

const workspaceRepository = new WorkspaceRepository(prisma);

const tasksRepository = new TasksRepository(prisma);
const tasksService = new TasksService(tasksRepository);
const tasksController = new TasksController(tasksService);

router.post(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectTaskParamsSchema }),
  validate({ body: createTaskSchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => tasksController.createTask(req, res),
);

router.get(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectTaskParamsSchema }),
  validate({ query: listTasksQuerySchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => tasksController.listTasks(req, res),
);
export default router;
