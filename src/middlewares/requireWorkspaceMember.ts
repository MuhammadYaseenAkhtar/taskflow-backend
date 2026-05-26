import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError.js";
import type { MemberRole } from "@prisma/client";

/**
 * A factory that returns a middleware to ensure the user is a member of the workspace.
 *
 * This is generic infrastructure: it only requires an object (repository)
 * that has a `getMember(workspaceId, userId)` method.
 */
export const requireWorkspaceMember = (workspaceRepository: {
  getMember: (
    workspaceId: string,
    userId: string,
  ) => Promise<{
    id: string;
    workspaceId: string;
    userId: string;
    role: MemberRole;
  } | null>;
}) => {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const { id: userId } = req.user!;
      const workspaceId = req.params["workspaceId"] as string;

      if (!workspaceId) {
        return next(ApiError.badRequest("Workspace ID is required."));
      }

      const workspaceMember = await workspaceRepository.getMember(
        workspaceId,
        userId,
      );

      if (!workspaceMember) {
        throw ApiError.forbidden(
          "Access Denied, You're not a member of this workspace.",
        );
      }

      req.workspaceMember = workspaceMember;
      next();
    } catch (error) {
      next(error);
    }
  };
};
