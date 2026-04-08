import type { Request, Response, NextFunction } from "express";
import type { ZodType, ZodError } from "zod";
import { ApiError } from "../utils/ApiError.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// What you pass into validate() — each field is optional
// because you might only need to validate body, or only params, etc.
interface ValidationSchema {
  body?: ZodType<unknown>;
  params?: ZodType<unknown>;
  query?: ZodType<unknown>;
}

type ValidationSource = "body" | "params" | "query";

// Shape of a single field-level validation error we send back to the client.
// Example: { source: "body", path: "email", message: "Invalid email address" }
interface ValidationErrorDetail {
  source: ValidationSource;
  path: string;
  message: string;
}

// ---------------------------------------------------------------------------
// Helper: format Zod errors into our own clean error shape
// ---------------------------------------------------------------------------

// Zod gives us a ZodError when validation fails.
// Inside it is an `issues` array — one entry per broken field.
// This function translates each Zod issue into our ValidationErrorDetail shape.
function formatZodErrors(
  zodError: ZodError<unknown>,
  source: "body" | "params" | "query",
): ValidationErrorDetail[] {
  return zodError.issues.map((issue) => ({
    // Where did the bad data come from? (body / params / query)
    source,

    // `issue.path` is an array like ["user", "address", "zip"]
    // We join it into a dot-notation string: "user.address.zip"
    // If path is empty, the whole value itself was wrong — not a specific field
    path: issue.path.length > 0 ? issue.path.join(".") : "(root)",

    // Human-readable message from Zod e.g. "Expected string, received number"
    message: issue.message,
  }));
}

// ---------------------------------------------------------------------------
// Helper: validate one source (body / params / query) against its Zod schema
// ---------------------------------------------------------------------------

// Returns either:
//   { parsed: <clean typed data>, errors: [] }       ← validation passed
//   { parsed: <original raw data>, errors: [...] }   ← validation failed
function validateSource(
  schema: ZodType<unknown> | undefined,
  rawData: unknown,
  source: "body" | "params" | "query",
): { parsed: unknown; errors: ValidationErrorDetail[] } {
  // No schema provided for this source — nothing to validate, pass it through
  if (!schema) {
    return { parsed: rawData, errors: [] };
  }

  // Run Zod validation.
  // safeParse() never throws — it always returns { success: true, data }
  // or { success: false, error } so we can handle failures gracefully
  const result = schema.safeParse(rawData);

  if (result.success) {
    // Zod parsed and cleaned the data — use result.data (not the raw input)
    return { parsed: result.data, errors: [] };
  }

  // Validation failed — format Zod's errors into our shape and return them
  return { parsed: rawData, errors: formatZodErrors(result.error, source) };
}

// ---------------------------------------------------------------------------
// Main: the validate middleware factory
// ---------------------------------------------------------------------------

// validate() is a factory — it takes a schema config and returns
// an Express middleware function. You use it like this:
//   router.post("/products", validate({ body: createProductSchema }), handler)
function validate(schema: ValidationSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    // Step 1: Validate all three sources independently.
    // We validate all three before checking for errors so the client
    // receives ALL broken fields at once — not just the first one.
    const bodyResult = validateSource(schema.body, req.body, "body");
    const paramsResult = validateSource(schema.params, req.params, "params");
    const queryResult = validateSource(schema.query, req.query, "query");

    // Step 2: Collect all errors from all three sources into one flat array
    const errors: ValidationErrorDetail[] = [
      ...bodyResult.errors,
      ...paramsResult.errors,
      ...queryResult.errors,
    ];

    // Step 3: If there are any errors, stop here and pass them to the
    // Express error handler (your global error handler will send the response)
    if (errors.length > 0) {
      return next(new ApiError(422, "Validation failed", errors));
    }

    // Step 4: No errors — replace raw request data with the clean parsed data.
    // We only do this AFTER all validation passes, never partially.
    // This guarantees the route handler always receives fully validated data.
    req.body = bodyResult.parsed;
    req.params = paramsResult.parsed as Record<string, string>;
    req.query = queryResult.parsed as Record<string, string>;

    // Step 5: Everything is valid — move on to the next middleware or route handler
    next();
  };
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export { validate };
export type { ValidationSchema, ValidationErrorDetail };
