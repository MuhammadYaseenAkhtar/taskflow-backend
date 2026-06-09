import express from "express";
import { DashboardRepository } from "./dashboard.repository.js";
import { prisma } from "../../config/db.js";
import { DashboardService } from "./dashboard.service.js";
import { DashboardController } from "./dashboard.controller.js";
import { authenticate } from "../../middlewares/authenticate.js";
import { verifyActiveUser } from "../../middlewares/verifyActiveUser.js";
import { requireWorkspaceMember } from "../../middlewares/requireWorkspaceMember.js";
import { WorkspaceRepository } from "../workspaces/workspace.repository.js";
import { validate } from "../../middlewares/validate.js";
import { dashboardQuerySchema } from "./dashboard.schemas.js";
import { getWorkspaceIdSchema } from "../workspaces/workspace.schemas.js";

const router = express.Router({ mergeParams: true });

const workspaceRepository = new WorkspaceRepository(prisma);

const dashboardRepository = new DashboardRepository(prisma);
const dashboardService = new DashboardService(dashboardRepository);
const dashboardController = new DashboardController(dashboardService);

router.get(
  "/",
  authenticate,
  verifyActiveUser,
  validate({ params: getWorkspaceIdSchema }),
  validate({ query: dashboardQuerySchema }),
  requireWorkspaceMember(workspaceRepository),
  (req, res) => dashboardController.getDashboard(req, res),
);

export default router;
