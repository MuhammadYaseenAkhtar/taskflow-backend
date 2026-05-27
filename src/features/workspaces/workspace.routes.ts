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

const router = express.Router();

const workspaceRepository = new WorkspaceRepository(prisma);
const workspaceService = new WorkspaceService(workspaceRepository);
const workspaceController = new WorkspaceController(workspaceService);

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

export default router;
