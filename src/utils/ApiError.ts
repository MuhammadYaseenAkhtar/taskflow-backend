type ErrorDetail = {
  path?: string;
  message: string;
  source?: "body" | "params" | "query";
};

export class ApiError extends Error {
  readonly statusCode: number;
  readonly errors: ErrorDetail[];
  readonly isOperational: boolean;

  constructor(
    statusCode: number,
    message = "Something went wrong",
    errors: ErrorDetail[] = [],
    isOperational = true,
    cause?: unknown,
  ) {
    super(message, { cause });

    this.name = "ApiError";
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = isOperational;

    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string, errors: ErrorDetail[] = []) {
    return new ApiError(400, message, errors);
  }

  static unauthorized(message = "Unauthorized") {
    return new ApiError(401, message);
  }

  static forbidden(message = "Forbidden") {
    return new ApiError(403, message);
  }

  static notFound(message = "Resource not found") {
    return new ApiError(404, message);
  }

  static conflict(message = "Resource already exists") {
    return new ApiError(409, message);
  }

  static internal(message = "Something went wrong", cause?: unknown) {
    return new ApiError(500, message, [], false, cause);
  }
  static unprocessable(
    message = "Unprocessable entity",
    errors: ErrorDetail[] = [],
  ) {
    return new ApiError(422, message, errors);
  }

  static tooManyRequests(message = "Too many requests") {
    return new ApiError(429, message);
  }
}
