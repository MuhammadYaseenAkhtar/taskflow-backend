import { MemberRole, Prisma } from "@prisma/client";
import { ApiError } from "../../utils/ApiError.js";
import type { ProjectsRepository } from "./projects.repository.js";
import type { ProjectResponse } from "./projects.types.js";

export class ProjectsService {
  constructor(private readonly projectsRepository: ProjectsRepository) {}

  async createProject(
    workspaceId: string,
    createdById: string,
    name: string,
    description?: string,
  ): Promise<ProjectResponse> {
    const existing = await this.projectsRepository.findByNameAndWorkspaceId(
      name,
      workspaceId,
    );

    if (existing) {
      throw ApiError.conflict(
        `A project named "${name}" already exists in this workspace.`,
      );
    }

    try {
      return await this.projectsRepository.createProject(
        workspaceId,
        createdById,
        name,
        description,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.conflict(
          `A project named "${name}" already exists in this workspace.`,
        );
      }
      throw error;
    }
  }

  async getAllProjects(
    workspaceId: string,
    userId: string,
    role: MemberRole,
  ): Promise<ProjectResponse[]> {
    if (role === MemberRole.OWNER) {
      return this.projectsRepository.getProjectsInWorkspace(workspaceId);
    } else {
      return this.projectsRepository.getProjectsByMember(userId, workspaceId);
    }
  }
}
