import { config } from "dotenv";
import { resolve } from "node:path";

const result = config({
  path: resolve(process.cwd(), ".env.test"),
  override: true,
});

if (result.error) {
  throw new Error(`FATAL: Failed to load .env.test: ${result.error.message}`);
}

// Fail-fast guard: ensure tests never accidentally hit the dev database.
const dbUrl = process.env.DATABASE_URL ?? "";
if (!dbUrl.toLowerCase().includes("taskflow_test")) {
  throw new Error(
    `FATAL: Tests must connect to the test database (taskflow_test). ` +
      `Current DATABASE_URL points elsewhere: ${dbUrl.replace(/\/\/[^:]+:[^@]+@/, "//***:***@")}`,
  );
}
