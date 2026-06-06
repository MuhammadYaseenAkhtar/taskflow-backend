import { Prisma } from "@prisma/client";
import { ApiError } from "../../utils/ApiError.js";
import type { ProjectMembersRepository } from "./projectMembers.repository.js";
import type { ProjectMemberItem } from "./projectMembers.types.js";

export class ProjectMembersService {
  constructor(
    private readonly projectMembersRepository: ProjectMembersRepository,
  ) {}

  async assignMember(
    projectId: string,
    workspaceId: string,
    userId: string,
  ): Promise<{ id: string; projectId: string; userId: string }> {
    // 1. Verify project exists and belongs to workspace (IDOR protection)
    const project = await this.projectMembersRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found");
    }

    // 2. Verify target user is a workspace member
    const isMember = await this.projectMembersRepository.isWorkspaceMember(
      workspaceId,
      userId,
    );

    if (!isMember) {
      throw ApiError.badRequest("User is not a member of this workspace.");
    }

    // 3. Check not already assigned
    const alreadyAssigned =
      await this.projectMembersRepository.getProjectMember(projectId, userId);

    if (alreadyAssigned) {
      throw ApiError.conflict("User is already assigned to this project.");
    }

    // 4. Create with P2002 race-condition guard
    try {
      return await this.projectMembersRepository.assignMember(
        projectId,
        userId,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.conflict("User is already assigned to this project.");
      }
      throw error;
    }
  }

  async listMembers(
    projectId: string,
    workspaceId: string,
  ): Promise<ProjectMemberItem[]> {
    // 1. Verify project exists and belongs to workspace (IDOR protection)
    const project = await this.projectMembersRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found");
    }

    // 2. Fetch members
    const members = await this.projectMembersRepository.listMembers(projectId);

    // 3. Map to response type
    return members.map((member) => ({
      id: member.user.id,
      name: member.user.name,
      email: member.user.email,
      avatarUrl: member.user.avatarUrl,
    }));
  }

  async removeMember(
    projectId: string,
    workspaceId: string,
    userId: string,
  ): Promise<void> {
    // 1. Verify project exists and belongs to workspace (IDOR protection)
    const project = await this.projectMembersRepository.getProjectById(
      projectId,
      workspaceId,
    );

    if (!project) {
      throw ApiError.notFound("Project with this ID not found");
    }

    // 2. Check user is actually assigned to this project
    const isAssigned = await this.projectMembersRepository.getProjectMember(
      projectId,
      userId,
    );

    if (!isAssigned) {
      throw ApiError.notFound(
        "The specified user is not a member of this project.",
      );
    }

    // 3. Perform atomic cleanup in transaction
    await this.projectMembersRepository.withTransaction(async (tx) => {
      // Unassign all tasks in this project assigned to this user
      await this.projectMembersRepository.unassignMemberTasks(
        projectId,
        userId,
        tx,
      );

      // Delete the project member record
      const result = await this.projectMembersRepository.removeMember(
        projectId,
        userId,
        tx,
      );

      // Guard against race condition: record was deleted between Check 2 and the delete
      if (result.count === 0) {
        throw ApiError.notFound(
          "The specified user is not a member of this project.",
        );
      }
    });
  }
}
