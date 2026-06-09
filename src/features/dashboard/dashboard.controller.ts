import type { Request, Response } from "express";
import type { DashboardService } from "./dashboard.service.js";
import type { DashboardQueryInput } from "./dashboard.schemas.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  async getDashboard(req: Request, res: Response) {
    const { workspaceId, userId, role } = req.workspaceMember!;
    const query = req.query as unknown as DashboardQueryInput;

    const dashboard = await this.dashboardService.getDashboard(
      workspaceId,
      userId,
      role,
      query,
    );

    return res.status(200).json(
      new ApiResponse({
        data: {
          summary: dashboard.summary,
          recentTasks: dashboard.recentTasks,
        },
        message: "Dashboard data has been fetched successfully.",
        meta: {
          page: dashboard.pagination.page,
          limit: dashboard.pagination.limit,
          totalItems: dashboard.pagination.totalItems,
          totalPages: dashboard.pagination.totalPages,
        },
      }),
    );
  }
}
