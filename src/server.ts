import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";

// Simulate unhandledRejection
// Promise.reject(new Error("Test unhandled rejection"));

// Simulate uncaughtException
// setTimeout(() => {
//   throw new Error("Test uncaught exception");
// }, 0);

// Must be registered before anything else runs
process.on("unhandledRejection", (err) => {
  logger.error({ err }, "Unhandled rejection");
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  logger.error({ err }, "Uncaught exception");
  process.exit(1);
});

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    `App started at http://localhost:${env.PORT}  `,
  );
});
