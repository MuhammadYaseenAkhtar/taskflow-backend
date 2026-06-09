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
  const baseLog = {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
  };

  // ✅ Known operational error
  if (err instanceof ApiError && err.isOperational) {
    logger.warn({ ...baseLog, statusCode: err.statusCode }, err.message);

    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      errors: err.errors,
      data: null,
      ...(env.NODE_ENV !== "production" && { stack: err.stack }),
    });
    return;
  }

  // ❌ Known but non-operational
  if (err instanceof ApiError) {
    logger.error({ ...baseLog, err }, err.message);

    res.status(500).json({
      success: false,
      message:
        env.NODE_ENV === "production" ? "Internal server error" : err.message,
      errors: [],
      data: null,
      ...(env.NODE_ENV !== "production" && { stack: err.stack }),
    });
    return;
  }

  // ❌ Unknown error
  logger.error({ ...baseLog, err }, "Unexpected error");
  let errMessage: string;

  if (env.NODE_ENV === "production") {
    errMessage = "Something went wrong";
  } else if (err instanceof Error) {
    errMessage = err.message;
  } else {
    errMessage = "Unknown error";
  }
  res.status(500).json({
    success: false,
    message: errMessage,
    errors: [],
    data: null,
    ...(env.NODE_ENV !== "production" && {
      stack: err instanceof Error ? err.stack : undefined,
    }),
  });
};

export default globalErrorHandler;
