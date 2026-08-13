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

// Neon scale-to-zero: route the runtime through the pooled (-pooler) endpoint
// when POOLED_DATABASE_URL is set. An open direct connection keeps the compute
// active 24/7 (scale to zero requires no live connections), while Neon's
// PgBouncer pooler is designed to allow suspension. Migrations still use the
// direct DATABASE_URL (pooled connections break DDL).
const adapter = new PrismaPg({
  connectionString: env.POOLED_DATABASE_URL ?? env.DATABASE_URL,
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
