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
}
