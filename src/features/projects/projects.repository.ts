import type { Prisma, PrismaClient } from "@prisma/client";
import { ApiError } from "../../utils/ApiError.js";
import type { ProjectResponse } from "./projects.types.js";

export class ProjectsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByNameAndWorkspaceId(name: string, workspaceId: string) {
    return this.prisma.project.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        workspaceId,
        deletedAt: null,
      },
      select: { id: true },
    });
  }

  async createProject(
    workspaceId: string,
    createdById: string,
    name: string,
    description?: string,
  ): Promise<ProjectResponse> {
    return this.prisma.project.create({
      data: {
        workspaceId,
        createdById,
        name,
        description: description ?? null,
      },
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getProjectsInWorkspace(
    workspaceId: string,
  ): Promise<ProjectResponse[]> {
    return this.prisma.project.findMany({
      where: { workspaceId, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getProjectsByMember(
    userId: string,
    workspaceId: string,
  ): Promise<ProjectResponse[]> {
    const memberships = await this.prisma.projectMember.findMany({
      where: {
        userId,
        project: { workspaceId, deletedAt: null },
      },
      select: {
        project: {
          select: {
            id: true,
            name: true,
            description: true,
            createdById: true,
            workspaceId: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    return memberships.map((m) => m.project);
  }

  async getProjectById(
    projectId: string,
    workspaceId: string,
  ): Promise<ProjectResponse | null> {
    return this.prisma.project.findFirst({
      where: { id: projectId, workspaceId, deletedAt: null },
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getProjectMember(projectId: string, userId: string): Promise<boolean> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { id: true },
    });
    return membership !== null;
  }

  async updateProjectDetails(
    id: string,
    name?: string,
    description?: string | null,
  ): Promise<ProjectResponse> {
    const data: Prisma.ProjectUpdateInput = {};
    if (name !== undefined) data.name = name;
    if (description !== undefined) data.description = description;

    return this.prisma.project.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
        workspaceId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async deleteProject(projectId: string, workspaceId: string) {
    await this.prisma.$transaction(async (tx) => {
      //soft delete tasks
      await tx.task.updateMany({
        where: { projectId, deletedAt: null },
        data: { deletedAt: new Date() },
      });

      //hard delete project member
      await tx.projectMember.deleteMany({ where: { projectId } });

      //soft delete project
      const { count } = await tx.project.updateMany({
        where: {
          id: projectId,
          workspaceId,
          deletedAt: null,
        },
        data: {
          deletedAt: new Date(),
        },
      });

      if (count === 0) {
        throw ApiError.notFound("Project with this ID not found");
      }
    });
  }
}
