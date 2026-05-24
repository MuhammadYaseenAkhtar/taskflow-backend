import type { Prisma, PrismaClient, MemberRole } from "@prisma/client";

export class WorkspaceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createNewWorkspace(
    name: string,
    ownerId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    return client.workspace.create({
      data: { name, ownerId },
      select: { id: true, name: true, ownerId: true, createdAt: true },
    });
  }

  async findByNameAndOwnerId(name: string, ownerId: string) {
    return this.prisma.workspace.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        ownerId,
        deletedAt: null,
      },
      select: { id: true },
    });
  }

  async addWorkspaceMember(
    workspaceId: string,
    userId: string,
    role: MemberRole,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx ?? this.prisma;
    await client.workspaceMember.create({
      data: { workspaceId, userId, role },
    });
  }

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(fn);
  }

  async getWorkspacesByUserId(userId: string) {
    return this.prisma.workspaceMember.findMany({
      where: {
        userId,
        workspace: {
          deletedAt: null,
        },
      },
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
            ownerId: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
      orderBy: {
        workspace: {
          createdAt: "desc",
        },
      },
    });
  }
}
