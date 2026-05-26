import type { Prisma, PrismaClient, MemberRole } from "@prisma/client";
import type { SingleWorkspace } from "./workspace.types.js";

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

  async getWorkspaceById(workspaceId: string): Promise<SingleWorkspace | null> {
    return this.prisma.workspace.findUnique({
      where: { id: workspaceId, deletedAt: null },
      select: {
        id: true,
        name: true,
        ownerId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async getMember(workspaceId: string, userId: string) {
    return this.prisma.workspaceMember.findFirst({
      where: {
        userId,
        workspaceId,
        workspace: { deletedAt: null },
      },
    });
  }

  async updateWorkspaceById(
    workspaceId: string,
    name: string,
  ): Promise<SingleWorkspace> {
    return this.prisma.workspace.update({
      where: { id: workspaceId, deletedAt: null },
      data: { name },
      select: {
        id: true,
        name: true,
        ownerId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }
}
