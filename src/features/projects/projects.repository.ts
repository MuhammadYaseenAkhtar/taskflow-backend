import type { PrismaClient } from "@prisma/client";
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
}
