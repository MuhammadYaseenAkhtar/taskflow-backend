import express from "express";
import { WorkspaceController } from "./workspace.controller.js";
import { WorkspaceRepository } from "./workspace.repository.js";
import { prisma } from "../../config/db.js";
import { WorkspaceService } from "./workspace.service.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { validate } from "../../middlewares/validate.js";
import {
  createWorkspaceSchema,
  getWorkspaceIdSchema,
  updateWorkspaceSchema,
} from "./workspace.schemas.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";
import { requireWorkspaceMember } from "../../middlewares/requireWorkspaceMember.js";
import { requireOwner } from "../../middlewares/requireOwner.js";
import { WorkspaceMembersRepository } from "../workspaceMembers/workspaceMembers.repository.js";
import { WorkspaceMembersService } from "../workspaceMembers/workspaceMembers.service.js";
import { WorkspaceMembersController } from "../workspaceMembers/workspaceMembers.controller.js";
import { getMemberParamsSchema } from "../workspaceMembers/workspaceMembers.schemas.js";

import inviteRouter from "../invites/invites.routes.js";
import projectRouter from "../projects/projects.routes.js";
import dashboardRouter from "../dashboard/dashboard.routes.js";

const router = express.Router();

// ─── Workspace DI ─────────────────────────────────────────────────────────────
const workspaceRepository = new WorkspaceRepository(prisma);
const workspaceService = new WorkspaceService(workspaceRepository);
const workspaceController = new WorkspaceController(workspaceService);

// ─── Workspace Members DI ─────────────────────────────────────────────────────
const workspaceMembersRepository = new WorkspaceMembersRepository(prisma);
const workspaceMembersService = new WorkspaceMembersService(
  workspaceMembersRepository,
);
const workspaceMembersController = new WorkspaceMembersController(
  workspaceMembersService,
);

// ─── Workspace Routes ───────────────────────────────────────────────────────

router.post(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ body: createWorkspaceSchema }),
  (req, res) => workspaceController.createWorkspace(req, res),
);

router.get("/", authenticate, verifyActiveUser, (req, res) =>
  workspaceController.getWorkspaces(req, res),
);

router.get(
  "/:workspaceId",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => workspaceController.getWorkspaceById(req, res),
);

router.patch(
  "/:workspaceId",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  validate({ body: updateWorkspaceSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => workspaceController.updateWorkspace(req, res),
);

router.delete(
  "/:workspaceId",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => workspaceController.deleteWorkspace(req, res),
);

// ─── Workspace Members Routes ─────────────────────────────────────────────────
router.get(
  "/:workspaceId/members",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => workspaceMembersController.getAllWorkspaceMembers(req, res),
);

router.delete(
  "/:workspaceId/members/:userId",
  authenticate,
  verifyActiveUser,
  validate({ params: getMemberParamsSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => workspaceMembersController.removeWorkspaceMember(req, res),
);

router.use("/:workspaceId/invites", inviteRouter);
router.use("/:workspaceId/projects", projectRouter);
router.use("/:workspaceId/dashboard", dashboardRouter);

export default router;
