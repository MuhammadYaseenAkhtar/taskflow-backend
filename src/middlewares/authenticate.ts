import type { NextFunction, Request, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";

export function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    // 1. Header first, cookie fallback
    const authHeader = req.headers.authorization;
    let token: string | undefined;

    if (authHeader?.startsWith("Bearer ")) {
      token = authHeader.split(" ")[1];
    } else {
      token = req.cookies?.["accessToken"] as string | undefined;
    }
    // 2. No token from either source
    if (!token) {
      return next(ApiError.unauthorized("Authentication required."));
    }

    // 3. Verify — throws synchronously on failure
    const decoded = jwt.verify(token, env.JWT_SECRET);

    // 4. Narrow — jwt.verify can return string for legacy tokens
    if (typeof decoded === "string" || !decoded) {
      return next(ApiError.unauthorized("Invalid token payload."));
    }

    const payload = decoded as JwtPayload;

    // 5. Attach to req.user — matches express.d.ts declaration
    req.user = {
      id: payload["id"] as string,
      email: payload["email"] as string,
      name: payload["name"] as string,
    };

    return next();
  } catch {
    return next(ApiError.unauthorized("Invalid or expired token."));
  }
}
