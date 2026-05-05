import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { logger } from "./logger.js";
import { env } from "./env.js";

// -----------------------------------------------------------------------------
// Prisma Singleton
// -----------------------------------------------------------------------------
// Problem: In development, `tsx watch` restarts the server on every file save.
// Each restart re-executes this module, which would create a NEW PrismaClient
// instance every time — eventually exhausting the database connection pool.
//
// Solution: Store the client on `globalThis`. The global object survives
// hot reloads in development. On each restart, we reuse the existing instance
// instead of creating a new one.
//
// In production this is a non-issue — the server starts once and stays running.
// -----------------------------------------------------------------------------

const globalForPrisma = globalThis as typeof globalThis & {
  prisma?: PrismaClient;
};

const adapter = new PrismaPg({
  connectionString: env.DATABASE_URL,
});

export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

// -----------------------------------------------------------------------------
// Connect / Disconnect — called by server.ts on startup and shutdown
// -----------------------------------------------------------------------------

export async function connectDB(): Promise<void> {
  await prisma.$connect();
  logger.info("Database connected");
}

export async function disconnectDB(): Promise<void> {
  await prisma.$disconnect();
  logger.info("Database disconnected");
}
