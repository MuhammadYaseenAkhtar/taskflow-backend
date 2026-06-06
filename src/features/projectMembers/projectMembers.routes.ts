import express from "express";
import { ProjectMembersController } from "./projectMembers.controller.js";
import { ProjectMembersService } from "./projectMembers.service.js";
import { ProjectMembersRepository } from "./projectMembers.repository.js";
import { prisma } from "../../config/db.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";
import { validate } from "../../middlewares/validate.js";
import { requireWorkspaceMember } from "../../middlewares/requireWorkspaceMember.js";
import { requireOwner } from "../../middlewares/requireOwner.js";
import { WorkspaceRepository } from "../workspaces/workspace.repository.js";
import { getProjectParamSchema } from "../projects/projects.schemas.js";
import {
  assignMemberSchema,
  getProjectMemberParamsSchema,
} from "./projectMembers.schemas.js";

const router = express.Router({ mergeParams: true });

const workspaceRepository = new WorkspaceRepository(prisma);

const projectMembersRepository = new ProjectMembersRepository(prisma);
const projectMembersService = new ProjectMembersService(
  projectMembersRepository,
);
const projectMembersController = new ProjectMembersController(
  projectMembersService,
);

router.post(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectParamSchema }),
  validate({ body: assignMemberSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => projectMembersController.assignMember(req, res),
);

router.get(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectParamSchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => projectMembersController.listMembers(req, res),
);

router.delete(
  "/:userId",
  authenticate,
  verifyActiveUser,
  validate({ params: getProjectMemberParamsSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => projectMembersController.removeMember(req, res),
);

export default router;
