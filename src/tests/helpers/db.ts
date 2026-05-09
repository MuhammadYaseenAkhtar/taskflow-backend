import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({
  connectionString: process.env["DATABASE_URL"]!,
});

const prisma = new PrismaClient({ adapter });

/**
 * Truncate all tables in the correct order to respect foreign key constraints.
 * RESTART IDENTITY resets auto-increment sequences (not needed for UUIDs but
 * good practice). CASCADE handles FK dependencies automatically.
 *
 * Order matters — child tables before parent tables.
 */
export async function truncateAll(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      tasks,
      project_members,
      projects,
      invites,
      workspace_members,
      workspaces,
      refresh_tokens,
      users
    RESTART IDENTITY CASCADE
  `);
}

export async function disconnectDB(): Promise<void> {
  await prisma.$disconnect();
}

export { prisma };
