import { $Enums, type PrismaClient } from "@prisma/client";
import type {
  FindByTokenResponse,
  GetAllInvitesResponse,
  InviteResponse,
} from "./invites.types.js";

export class InvitesRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getWorkspaceById(
    workspaceId: string,
  ): Promise<{ id: string; name: string } | null> {
    return this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, name: true },
    });
  }

  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
  }

  async isWorkspaceMember(userId: string, workspaceId: string) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { id: true },
    });
    return member !== null;
  }

  async findPendingInvite(workspaceId: string, email: string) {
    return this.prisma.invite.findFirst({
      where: {
        workspaceId,
        email,
        status: $Enums.InviteStatus.PENDING,
      },
      select: { id: true },
    });
  }

  async findPendingInviteById(inviteId: string) {
    return this.prisma.invite.findFirst({
      where: {
        id: inviteId,
        status: $Enums.InviteStatus.PENDING,
      },
      select: { id: true },
    });
  }

  async sendInvitation(
    workspaceId: string,
    invitedById: string,
    email: string,
    token: string,
    expiresAt: Date,
  ): Promise<InviteResponse> {
    return this.prisma.invite.create({
      data: { workspaceId, invitedById, email, token, expiresAt },
      select: {
        id: true,
        email: true,
        token: true,
        status: true,
        expiresAt: true,
      },
    });
  }

  async reSendInvitation(
    oldInviteId: string,
    workspaceId: string,
    invitedById: string,
    email: string,
    token: string,
    expiresAt: Date,
  ): Promise<InviteResponse | null> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.invite.updateMany({
        where: { id: oldInviteId, status: $Enums.InviteStatus.PENDING },
        data: { status: $Enums.InviteStatus.CANCELLED, deletedAt: new Date() },
      });

      if (count === 0) return null;

      return tx.invite.create({
        data: { workspaceId, invitedById, email, token, expiresAt },
        select: {
          id: true,
          email: true,
          token: true,
          status: true,
          expiresAt: true,
        },
      });
    });
  }

  async getInvites(workspaceId: string): Promise<GetAllInvitesResponse[]> {
    return this.prisma.invite.findMany({
      where: { workspaceId },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async cancelInvitation(inviteId: string): Promise<{ id: string } | null> {
    const { count } = await this.prisma.invite.updateMany({
      where: { id: inviteId, status: $Enums.InviteStatus.PENDING },
      data: { status: $Enums.InviteStatus.CANCELLED, deletedAt: new Date() },
    });

    if (count === 0) return null;

    return { id: inviteId };
  }

  async findInviteByToken(token: string): Promise<FindByTokenResponse | null> {
    return this.prisma.invite.findFirst({
      where: {
        token,
      },
      select: {
        id: true,
        workspaceId: true,
        email: true,
        status: true,
        expiresAt: true,
      },
    });
  }

  async updateTokenStatus(inviteId: string) {
    return this.prisma.invite.updateMany({
      where: {
        id: inviteId,
        status: $Enums.InviteStatus.PENDING,
      },
      data: { status: $Enums.InviteStatus.EXPIRED, deletedAt: new Date() },
    });
  }

  async acceptInvitation(workspaceId: string, userId: string, token: string) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.invite.updateMany({
        where: { token, status: $Enums.InviteStatus.PENDING },
        data: { status: $Enums.InviteStatus.ACCEPTED },
      });
      if (count === 0) return null;
      return await tx.workspaceMember.create({
        data: { workspaceId, userId, role: $Enums.MemberRole.MEMBER },
        select: {
          role: true,
          workspace: { select: { id: true, name: true, ownerId: true } },
        },
      });
    });
  }
}
