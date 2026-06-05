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

  async getProjectById(
    workspaceId: string,
    userId: string,
    role: MemberRole,
    projectId: string,
  ): Promise<ProjectResponse> {
    // For non-owner members, verify they have access to this specific project
    if (role !== MemberRole.OWNER) {
      const isMember = await this.projectsRepository.getProjectMember(
        projectId,
        userId,
      );

      if (!isMember) {
        throw ApiError.notFound("Project with this ID not found");
      }
    }

    const project = await this.projectsRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found");
    }
    return project;
  }

  async updateProject(
    workspaceId: string,
    projectId: string,
    name?: string,
    description?: string,
  ): Promise<ProjectResponse> {
    const project = await this.projectsRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found");
    }

    if (name !== undefined) {
      if (name !== project.name) {
        const existing = await this.projectsRepository.findByNameAndWorkspaceId(
          name,
          workspaceId,
        );

        if (existing && existing.id !== projectId) {
          throw ApiError.conflict(
            `A project named "${name}" already exists in this workspace.`,
          );
        }
      }
    }

    const nameChanged = name !== undefined && name !== project.name;
    const descriptionChanged =
      description !== undefined && description !== project.description;

    if (!nameChanged && !descriptionChanged) {
      return project;
    }

    try {
      return await this.projectsRepository.updateProjectDetails(
        projectId,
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

  async deleteProject(projectId: string, workspaceId: string) {
    //check if project exists
    const project = await this.projectsRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found.");
    }

    await this.projectsRepository.deleteProject(projectId, workspaceId);
  }
}
