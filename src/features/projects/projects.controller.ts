import type { Request, Response } from "express";
import type { ProjectsService } from "./projects.service.js";
import type {
  CreateProjectInput,
  UpdateProjectInput,
} from "./projects.schemas.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  async createProject(req: Request, res: Response) {
    //get workspace id
    const { workspaceId, userId } = req.workspaceMember!;

    //get project name and description from body
    const { name, description } = req.body as CreateProjectInput;

    //call the service
    const project = await this.projectsService.createProject(
      workspaceId,
      userId,
      name,
      description,
    );
    //send response
    return res.status(201).json(
      new ApiResponse({
        data: project,
        message: "Project has been created successfully.",
      }),
    );
  }

  async getProjects(req: Request, res: Response) {
    //get workspace id, userId, role
    const { workspaceId, userId, role } = req.workspaceMember!;

    //call service
    const projects = await this.projectsService.getAllProjects(
      workspaceId,
      userId,
      role,
    );
    //response
    return res.status(200).json(
      new ApiResponse({
        data: projects,
        message: "All Projects have been fetched successfully.",
      }),
    );
  }

  async getProjectById(req: Request, res: Response) {
    //get workspace id, userId, role
    const { workspaceId, userId, role } = req.workspaceMember!;
    const { projectId } = req.params as { projectId: string };

    //call service
    const project = await this.projectsService.getProjectById(
      workspaceId,
      userId,
      role,
      projectId,
    );
    //response
    return res.status(200).json(
      new ApiResponse({
        data: project,
        message: "Project has been fetched successfully.",
      }),
    );
  }

  async updateProject(req: Request, res: Response) {
    const { workspaceId } = req.workspaceMember!;
    const { projectId } = req.params as { projectId: string };
    const { name, description } = req.body as UpdateProjectInput;

    const project = await this.projectsService.updateProject(
      workspaceId,
      projectId,
      name,
      description,
    );

    return res.status(200).json(
      new ApiResponse({
        data: project,
        message: "Project details have been updated successfully.",
      }),
    );
  }

  async deleteProject(req: Request, res: Response) {
    //get workspace id
    const { workspaceId } = req.workspaceMember!;

    //get project id
    const { projectId } = req.params as { projectId: string };

    //call service
    await this.projectsService.deleteProject(projectId, workspaceId);

    //response
    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: "Project has been deleted successfully.",
      }),
    );
  }
}
