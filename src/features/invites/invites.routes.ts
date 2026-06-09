import express from "express";
import { InvitesRepository } from "./invites.repository.js";
import { prisma } from "../../config/db.js";
import { InvitesService } from "./invites.service.js";
import { InvitesController } from "./invites.controller.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";
import { requireWorkspaceMember } from "../../middlewares/requireWorkspaceMember.js";
import { WorkspaceRepository } from "../workspaces/workspace.repository.js";
import { requireOwner } from "../../middlewares/requireOwner.js";
import {
  acceptInviteBodySchema,
  acceptTokenParamSchema,
  getCancelInviteParamsSchema,
  getEmailSchema,
  getWorkspaceIdSchema,
} from "./invites.schemas.js";
import { validate } from "../../middlewares/validate.js";
import { strictLimiter } from "../../middlewares/rateLimiter.js";

const router = express.Router({ mergeParams: true });

// new public router for accept
const publicRouter = express.Router();

const workspaceRepository = new WorkspaceRepository(prisma);

const invitesRepository = new InvitesRepository(prisma);
const invitesService = new InvitesService(invitesRepository);
const invitesController = new InvitesController(invitesService);

router.post(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  validate({ body: getEmailSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => invitesController.sendInvite(req, res),
);

router.get(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => invitesController.getInvites(req, res),
);

router.delete(
  "/:inviteId",
  authenticate,
  verifyActiveUser,
  validate({ params: getCancelInviteParamsSchema }),
  requireWorkspaceMember(workspaceRepository),
  requireOwner,
  (req, res) => invitesController.cancelInvite(req, res),
);

publicRouter.post(
  "/accept/:token",
  strictLimiter,
  validate({ params: acceptTokenParamSchema, body: acceptInviteBodySchema }),
  (req, res) => invitesController.acceptInvite(req, res),
);

export { publicRouter as invitePublicRouter };
export default router;
