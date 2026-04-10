import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { connectDB, disconnectDB } from "./config/db.js";

async function start() {
  await connectDB();

  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV },
      `App started at http://localhost:${env.PORT}`,
    );
  });

  let isShuttingDown = false;

  const gracefulShutdown = (signal: string) => {
    if (isShuttingDown) {
      logger.warn({ signal }, "Force exit triggered");
      process.exit(1);
    }

    isShuttingDown = true;

    logger.info({ signal }, "Shutting down...");

    server.close(() => {
      disconnectDB()
        .then(() => {
          logger.info("Shutdown complete");
          process.exit(0);
        })
        .catch((err) => {
          logger.error({ err }, "DB disconnect failed");
          process.exit(1);
        });
    });

    setTimeout(() => {
      logger.error("Shutdown timeout exceeded");
      process.exit(1);
    }, 10_000).unref();
  };

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));

  process.on("unhandledRejection", (err) => {
    logger.fatal({ err }, "Unhandled rejection");
    gracefulShutdown("unhandledRejection");
  });

  process.on("uncaughtException", (err) => {
    logger.fatal({ err }, "Uncaught exception");
    gracefulShutdown("uncaughtException");
  });
}

try {
  await start();
} catch (err) {
  logger.fatal({ err }, "Failed to start server");
  process.exit(1);
}
