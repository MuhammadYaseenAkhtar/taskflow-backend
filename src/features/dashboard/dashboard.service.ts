import type { DashboardRepository } from "./dashboard.repository.js";
import type { DashboardQueryInput } from "./dashboard.schemas.js";
import type { DashboardResponse } from "./dashboard.types.js";

export class DashboardService {
  constructor(private readonly dashboardRepository: DashboardRepository) {}

  async getDashboard(
    workspaceId: string,
    userId: string,
    role: string,
    query: DashboardQueryInput,
  ): Promise<DashboardResponse> {
    const { page, limit } = query;
    const isOwner = role === "OWNER";

    // Run all dashboard queries in parallel for efficiency
    const [projectCount, memberCount, taskCounts, overdueTasks, recentTasks] =
      await Promise.all([
        isOwner
          ? this.dashboardRepository.getProjectCount(workspaceId)
          : this.dashboardRepository.getMemberProjectCount(workspaceId, userId),
        this.dashboardRepository.getMemberCount(workspaceId),
        this.dashboardRepository.getTaskCountsByStatus(
          workspaceId,
          isOwner ? undefined : userId,
        ),
        this.dashboardRepository.getOverdueTaskCount(
          workspaceId,
          isOwner ? undefined : userId,
        ),
        this.dashboardRepository.getRecentTasks(
          workspaceId,
          page,
          limit,
          isOwner ? undefined : userId,
        ),
      ]);

    return {
      summary: {
        totalProjects: projectCount,
        totalMembers: memberCount,
        taskCounts,
        overdueTasks,
      },
      recentTasks: recentTasks.tasks,
      pagination: {
        page,
        limit,
        totalItems: recentTasks.totalItems,
        totalPages: Math.ceil(recentTasks.totalItems / limit),
      },
    };
  }
}
