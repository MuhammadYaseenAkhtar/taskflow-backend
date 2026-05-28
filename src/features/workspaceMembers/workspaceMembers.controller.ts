import type { Request, Response } from "express";
import type { WorkspaceMembersService } from "./workspaceMembers.service.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export class WorkspaceMembersController {
  constructor(
    private readonly workspaceMembersService: WorkspaceMembersService,
  ) {}

  async getAllWorkspaceMembers(req: Request, res: Response) {
    //get workspace id
    const { workspaceId } = req.workspaceMember!;

    //call the service
    const members =
      await this.workspaceMembersService.getAllWorkspaceMembers(workspaceId);

    //response
    return res.status(200).json(
      new ApiResponse({
        data: members,
        message: "All workspace members have been fetched successfully.",
      }),
    );
  }

  async removeWorkspaceMember(req: Request, res: Response) {
    //get workspace id and member id
    const userId = req.params["userId"] as string;
    const { id: requesterId } = req.user!;
    const { workspaceId } = req.workspaceMember!;

    //call service
    await this.workspaceMembersService.removeWorkspaceMember(
      userId,
      workspaceId,
      requesterId,
    );
    //response
    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: `User ${userId} has been removed from the workspace`,
      }),
    );
  }
}
