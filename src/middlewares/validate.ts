import type { Request, Response, NextFunction } from "express";
import type { ZodType, ZodError } from "zod";
import { ApiError } from "../utils/ApiError.js";

interface ValidationSchema {
  body?: ZodType<unknown>;
  params?: ZodType<unknown>;
  query?: ZodType<unknown>;
}

type ValidationSource = "body" | "params" | "query";

interface ValidationErrorDetail {
  source: ValidationSource;
  path: string;
  message: string;
}

function formatZodErrors(
  zodError: ZodError<unknown>,
  source: ValidationSource,
): ValidationErrorDetail[] {
  return zodError.issues.map((issue) => ({
    source,
    path: issue.path.length > 0 ? issue.path.join(".") : "(root)",
    message: issue.message,
  }));
}

function validateSource(
  schema: ZodType<unknown> | undefined,
  rawData: unknown,
  source: ValidationSource,
): { parsed: unknown; errors: ValidationErrorDetail[] } {
  if (!schema) {
    return { parsed: rawData, errors: [] };
  }

  if (source === "body" && rawData === undefined) {
    return {
      parsed: rawData,
      errors: [{ source, path: "(root)", message: "Request body is required" }],
    };
  }

  const result = schema.safeParse(rawData);

  if (result.success) {
    return { parsed: result.data, errors: [] };
  }

  return { parsed: rawData, errors: formatZodErrors(result.error, source) };
}

function validate(schema: ValidationSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const bodyResult = validateSource(schema.body, req.body, "body");
    const paramsResult = validateSource(schema.params, req.params, "params");
    const queryResult = validateSource(schema.query, req.query, "query");

    const errors: ValidationErrorDetail[] = [
      ...bodyResult.errors,
      ...paramsResult.errors,
      ...queryResult.errors,
    ];

    if (errors.length > 0) {
      return next(new ApiError(422, "Validation failed", errors));
    }

    // Validate all sources before replacing — client gets ALL errors at once
    req.body = bodyResult.parsed;
    req.params = paramsResult.parsed as Record<string, string>;
    // Express 5 defines `req.query` as a getter that re-parses the URL on
    // every access, so `req.query = ...` (no setter) and
    // `Object.assign(req.query, ...)` (mutates a throw-away object) both fail
    // to persist defaults/coercions. Override the property directly.
    Object.defineProperty(req, "query", {
      value: queryResult.parsed,
      writable: true,
      configurable: true,
      enumerable: true,
    });

    next();
  };
}

export { validate };
export type { ValidationSchema, ValidationErrorDetail };
