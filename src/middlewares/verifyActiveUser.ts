import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/db.js";
import { ApiError } from "../utils/ApiError.js";

export async function verifyActiveUser(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id: userId } = req.user!;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true, deletedAt: true },
    });

    if (!user || user.deletedAt) {
      throw ApiError.forbidden("Account not found.");
    }

    if (!user.isActive) {
      throw ApiError.forbidden("Account has been suspended.");
    }

    next();
  } catch (error) {
    next(error);
  }
}
