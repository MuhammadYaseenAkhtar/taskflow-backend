import type { Request, Response, NextFunction } from "express";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { ApiError } from "../utils/ApiError.js";

const globalErrorHandler = (
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  // Operational error — thrown intentionally with ApiError
  if (err instanceof ApiError) {
    logger.warn(
      { statusCode: err.statusCode, path: req.path, method: req.method },
      err.message,
    );

    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      errors: err.errors,
      data: null,
    });
    return;
  }

  // Programmer error or unexpected throw — log it, don't leak internals
  // Unexpected error — log with full context
  logger.error(
    {
      err, // pino serializes this: message + stack
      req: {
        method: req.method,
        url: req.url,
        ip: req.ip,
      },
    },
    "Unexpected error", // log message
  );

  res.status(500).json({
    success: false,
    message:
      env.NODE_ENV === "production" ? "Something went wrong" : String(err),
    errors: [],
    data: null,
  });
};

export default globalErrorHandler;
