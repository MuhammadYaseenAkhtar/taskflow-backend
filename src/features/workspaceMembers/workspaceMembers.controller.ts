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
}
