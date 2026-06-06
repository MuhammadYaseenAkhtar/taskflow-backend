import express from "express";
import { ProjectsController } from "./projects.controller.js";
import { ProjectsService } from "./projects.service.js";
import { prisma } from "../../config/db.js";
import { ProjectsRepository } from "./projects.repository.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";
import {
  createProjectSchema,
  getProjectParamSchema,
  getWorkspaceIdSchema,
  updateProjectSchema,
} from "./projects.schemas.js";
import { requireWorkspaceMember } from "../../middlewares/requireWorkspaceMember.js";
import { requireOwner } from "../../middlewares/requireOwner.js";
import { WorkspaceRepository } from "../workspaces/workspace.repository.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";
import projectMemberRouter from "../projectMembers/projectMembers.routes.js";
import taskRouter from "../tasks/tasks.routes.js";

const router = express.Router({ mergeParams: true });

const workspaceRepository = new WorkspaceRepository(prisma);

const projectsRepository = new ProjectsRepository(prisma);
const projectsService = new ProjectsService(projectsRepository);
const projectsController = new ProjectsController(projectsService);

router.post(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  validate({ body: createProjectSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => projectsController.createProject(req, res),
);

router.get(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => projectsController.getProjects(req, res),
);

router.get(
  "/:projectId",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectParamSchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => projectsController.getProjectById(req, res),
);

router.patch(
  "/:projectId",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectParamSchema }),
  validate({ body: updateProjectSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => projectsController.updateProject(req, res),
);

router.delete(
  "/:projectId",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectParamSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => projectsController.deleteProject(req, res),
);

router.use("/:projectId/members", projectMemberRouter);
router.use("/:projectId/tasks", taskRouter);

export default router;
