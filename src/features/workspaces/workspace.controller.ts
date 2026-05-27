import type { Request, Response } from "express";
import type { WorkspaceService } from "./workspace.service.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import type {
  CreateWorkspaceBody,
  UpdateWorkspaceBody,
} from "./workspace.schemas.js";

export class WorkspaceController {
  constructor(private readonly workspaceService: WorkspaceService) {}

  async createWorkspace(req: Request, res: Response) {
    //get user id
    const { id: userId } = req.user!;

    //get workspace name from body
    const { name } = req.body as CreateWorkspaceBody;

    const workspace = await this.workspaceService.createWorkspace({
      name,
      userId,
    });

    return res.status(201).json(
      new ApiResponse({
        data: workspace,
        message: "Workspace created successfully.",
      }),
    );
  }

  async getWorkspaces(req: Request, res: Response) {
    //get user id
    const { id: userId } = req.user!;

    //call the service
    const workspaces = await this.workspaceService.getAllWorkspaces(userId);

    //response
    return res.status(200).json(
      new ApiResponse({
        data: workspaces,
        message: "All workspaces have been fetched successfully.",
      }),
    );
  }

  async getWorkspaceById(req: Request, res: Response) {
    const { workspaceId, role } = req.workspaceMember!;

    const workspace =
      await this.workspaceService.getSingleWorkspace(workspaceId);

    return res.status(200).json(
      new ApiResponse({
        data: { ...workspace, role },
        message: `Workspace with ID ${workspace.id} has been fetched successfully.`,
      }),
    );
  }

  async updateWorkspace(req: Request, res: Response) {
    //get name and workspace id from request object
    const { name } = req.body as UpdateWorkspaceBody;

    const { workspaceId, userId, role } = req.workspaceMember!;

    const updatedWorkspace = await this.workspaceService.updateWorkspace(
      workspaceId,
      userId,
      name,
    );

    return res.status(200).json(
      new ApiResponse({
        data: { ...updatedWorkspace, role },
        message: "Workspace has been updated successfully.",
      }),
    );
  }

  async deleteWorkspace(req: Request, res: Response) {
    //get the workspace's id
    const { workspaceId } = req.workspaceMember!;

    //call the service
    await this.workspaceService.deleteWorkspace(workspaceId);

    //response
    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: "Workspace has been deleted successfully.",
      }),
    );
  }
}
