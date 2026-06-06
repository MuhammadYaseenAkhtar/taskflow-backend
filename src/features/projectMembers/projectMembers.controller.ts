import type { Request, Response } from "express";
import type { ProjectMembersService } from "./projectMembers.service.js";
import type { AssignMemberInput } from "./projectMembers.schemas.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export class ProjectMembersController {
  constructor(private readonly projectMembersService: ProjectMembersService) {}

  async assignMember(req: Request, res: Response) {
    const { userId } = req.body as AssignMemberInput;
    const { projectId } = req.params as { projectId: string };
    const { workspaceId } = req.workspaceMember!;

    const member = await this.projectMembersService.assignMember(
      projectId,
      workspaceId,
      userId,
    );

    return res.status(201).json(
      new ApiResponse({
        data: member,
        message: "Member has been assigned to the project successfully.",
      }),
    );
  }

  async listMembers(req: Request, res: Response) {
    const { projectId } = req.params as { projectId: string };
    const { workspaceId } = req.workspaceMember!;

    const members = await this.projectMembersService.listMembers(
      projectId,
      workspaceId,
    );

    return res.status(200).json(
      new ApiResponse({
        data: members,
        message: "Project members have been fetched successfully.",
      }),
    );
  }

  async removeMember(req: Request, res: Response) {
    const userId = req.params["userId"] as string;
    const { projectId } = req.params as { projectId: string };
    const { workspaceId } = req.workspaceMember!;

    await this.projectMembersService.removeMember(
      projectId,
      workspaceId,
      userId,
    );

    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: `User ${userId} has been removed from the project.`,
      }),
    );
  }
}
