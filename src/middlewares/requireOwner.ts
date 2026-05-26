import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError.js";

export function requireOwner(req: Request, _res: Response, next: NextFunction) {
  const role = req.workspaceMember?.role;

  if (role !== "OWNER") {
    throw ApiError.forbidden(
      "Access denied. You are not the owner of this workspace",
    );
  }

  next();
}
