import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    `App started at http://localhost:${env.PORT}`,
  );
});

let isShuttingDown = false;

const gracefulShutdown = (signal: string) => {
  if (isShuttingDown) {
    logger.warn({ signal }, "Second shutdown signal received, forcing exit");
    process.exit(1);
  }
  isShuttingDown = true;

  logger.info({ signal }, "Shutdown signal received, draining connections...");

  server.close(() => {
    logger.info("All connections closed, exiting");
    process.exit(0);
  });

  setTimeout(() => {
    logger.error("Forced shutdown — connections did not drain in time");
    process.exit(1);
  }, 10_000).unref();
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

process.on("unhandledRejection", (err) => {
  logger.error({ err }, "Unhandled rejection");
  process.exit(1);
});

process.on("uncaughtException", (err) => {
  logger.error({ err }, "Uncaught exception");
  process.exit(1); // Process state is undefined — exit immediately
});
