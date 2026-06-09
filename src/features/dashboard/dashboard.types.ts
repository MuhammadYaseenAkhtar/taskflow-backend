export type DashboardResponse = {
  summary: DashboardSummary;
  recentTasks: DashboardTaskItem[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
};

export type DashboardSummary = {
  totalProjects: number;
  totalMembers: number;
  taskCounts: Record<"TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED", number>;
  overdueTasks: number;
};

export type DashboardTaskItem = {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
};
