import { Prisma, type MemberRole } from "@prisma/client";
import { ApiError } from "../../utils/ApiError.js";
import type { WorkspaceRepository } from "./workspace.repository.js";
import type {
  CreateWorkspaceInput,
  SingleWorkspace,
  WorkspaceListItem,
} from "./workspace.types.js";

export class WorkspaceService {
  constructor(private readonly workspaceRepository: WorkspaceRepository) {}

  async createWorkspace({ name, userId }: CreateWorkspaceInput) {
    const existing = await this.workspaceRepository.findByNameAndOwnerId(
      name,
      userId,
    );

    if (existing) {
      throw ApiError.conflict(`A workspace named "${name}" already exists.`);
    }

    try {
      const workspace = await this.workspaceRepository.withTransaction(
        async (tx) => {
          const newWorkspace =
            await this.workspaceRepository.createNewWorkspace(name, userId, tx);

          await this.workspaceRepository.addWorkspaceMember(
            newWorkspace.id,
            userId,
            "OWNER",
            tx,
          );

          return newWorkspace;
        },
      );

      return { ...workspace, role: "OWNER" as const };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.conflict(`A workspace named "${name}" already exists.`);
      }
      throw error;
    }
  }

  async getAllWorkspaces(userId: string): Promise<WorkspaceListItem[]> {
    const workspaces =
      await this.workspaceRepository.getWorkspacesByUserId(userId);

    return workspaces.map((member) => ({
      id: member.workspace.id,
      name: member.workspace.name,
      ownerId: member.workspace.ownerId,
      role: member.role as MemberRole,
      createdAt: member.workspace.createdAt,
      updatedAt: member.workspace.updatedAt,
    }));
  }

  async getSingleWorkspace(workspaceId: string): Promise<SingleWorkspace> {
    const workspace =
      await this.workspaceRepository.getWorkspaceById(workspaceId);
    if (!workspace) {
      throw ApiError.notFound("Workspace with this ID doesn't exist.");
    }

    return workspace;
  }

  async updateWorkspace(workspaceId: string, ownerId: string, name: string) {
    const current =
      await this.workspaceRepository.getWorkspaceById(workspaceId);

    if (!current) {
      throw ApiError.notFound("Workspace with this ID doesn't exist.");
    }

    if (current.name.toLowerCase() === name.toLowerCase()) {
      return current;
    }

    const existing = await this.workspaceRepository.findByNameAndOwnerId(
      name,
      ownerId,
    );

    if (existing) {
      throw ApiError.conflict(`A workspace named "${name}" already exists.`);
    }

    try {
      return await this.workspaceRepository.updateWorkspaceById(
        workspaceId,
        name,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.conflict(`A workspace named "${name}" already exists.`);
      }
      throw error;
    }
  }

  async deleteWorkspace(workspaceId: string) {
    const workspace =
      await this.workspaceRepository.getWorkspaceById(workspaceId);

    if (!workspace) {
      throw ApiError.notFound("Workspace with this ID doesn't exist.");
    }

    await this.workspaceRepository.deleteWorkspace(workspaceId);
  }
}
