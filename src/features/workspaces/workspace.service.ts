import { Prisma } from "@prisma/client";
import { ApiError } from "../../utils/ApiError.js";
import type { WorkspaceRepository } from "./workspace.repository.js";
import type { CreateWorkspaceInput } from "./workspace.types.js";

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
}
