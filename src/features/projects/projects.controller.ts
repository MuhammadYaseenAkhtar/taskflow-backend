import type { Request, Response } from "express";
import type { ProjectsService } from "./projects.service.js";
import type { CreateProjectInput } from "./projects.schemas.js";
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
}
