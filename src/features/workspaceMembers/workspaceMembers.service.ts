import { Prisma } from "@prisma/client";
import { ApiError } from "../../utils/ApiError.js";
import type { WorkspaceMembersRepository } from "./workspaceMembers.repository.js";
import type { WorkspaceMemberItem } from "./workspaceMembers.types.js";

export class WorkspaceMembersService {
  constructor(
    private readonly workspaceMembersRepository: WorkspaceMembersRepository,
  ) {}

  async getAllWorkspaceMembers(
    workspaceId: string,
  ): Promise<WorkspaceMemberItem[]> {
    const members =
      await this.workspaceMembersRepository.getAllWorkspaceMembers(workspaceId);

    return members.map((member) => ({
      id: member.user.id,
      name: member.user.name,
      email: member.user.email,
      avatarUrl: member.user.avatarUrl,
      role: member.role,
    }));
  }

  async removeWorkspaceMember(
    userId: string,
    workspaceId: string,
    requesterId: string,
  ) {
    // 1. Prevent owner from removing themselves
    if (userId === requesterId) {
      throw ApiError.badRequest(
        "Owners cannot remove themselves. Please delete the workspace instead.",
      );
    }

    // 2. Protect all owners from removal (guards against manually inserted OWNER records)
    const targetMember = await this.workspaceMembersRepository.getMemberRole(
      workspaceId,
      userId,
    );

    if (targetMember?.role === "OWNER") {
      throw ApiError.badRequest(
        "Workspace owners cannot be removed. Transfer ownership or delete the workspace instead.",
      );
    }

    // 3. Perform scoped cleanup in transaction
    try {
      await this.workspaceMembersRepository.withTransaction(async (tx) => {
        // Scoped unassign: Only tasks in this workspace where the user is the ASSIGNEE
        await this.workspaceMembersRepository.unassignMemberTasks(
          userId,
          workspaceId,
          tx,
        );

        // Scoped project removal: Only projects in this workspace
        await this.workspaceMembersRepository.deleteScopedProjectMembers(
          userId,
          workspaceId,
          tx,
        );

        await this.workspaceMembersRepository.deleteWorkspaceMemberRecord(
          userId,
          workspaceId,
          tx,
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      ) {
        throw ApiError.notFound(
          "The specified user is not a member of this workspace.",
        );
      }
      throw error;
    }
  }
}
