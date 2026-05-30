import { Prisma } from "@prisma/client";
import { generateToken } from "../../utils/tokens.js";
import { ApiError } from "../../utils/ApiError.js";
import type { InvitesRepository } from "./invites.repository.js";
import type { InviteResponse } from "./invites.types.js";

export class InvitesService {
  constructor(private readonly invitesRepository: InvitesRepository) {}

  async sendInvitation(
    workspaceId: string,
    invitedById: string,
    inviterEmail: string,
    email: string,
  ): Promise<InviteResponse> {
    // 1. Prevent self-invite
    if (inviterEmail.toLowerCase() === email.toLowerCase()) {
      throw ApiError.badRequest("You cannot send an invitation to yourself.");
    }

    // 2. If the invited user already exists, check they're not already a member
    const existingUser = await this.invitesRepository.findUserByEmail(email);

    if (existingUser) {
      const isMember = await this.invitesRepository.isWorkspaceMember(
        existingUser.id,
        workspaceId,
      );

      if (isMember) {
        throw ApiError.conflict(
          "This user is already a member of the workspace.",
        );
      }
    }

    // 3. Check for duplicate pending invite
    const pendingInvite = await this.invitesRepository.findPendingInvite(
      workspaceId,
      email,
    );

    //generate token
    const token = generateToken();

    //generate expiry (48h)
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 2);

    //if pending invite, resend and cancel old one atomically.
    if (pendingInvite) {
      const invite = await this.invitesRepository.reSendInvitation(
        pendingInvite.id,
        workspaceId,
        invitedById,
        email,
        token,
        expiresAt,
      );

      if (!invite) {
        throw ApiError.conflict(
          "This invite has already been accepted. A new invitation cannot be resent.",
        );
      }

      return invite;
    }

    // 4. Create the invite

    try {
      return await this.invitesRepository.sendInvitation(
        workspaceId,
        invitedById,
        email,
        token,
        expiresAt,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.internal(
          "Failed to create invitation due to a token collision. Please try again.",
        );
      }
      throw error;
    }
  }

  async getAllInvitations(workspaceId: string) {
    return this.invitesRepository.getInvites(workspaceId);
  }

  async cancelInvitation(inviteId: string) {
    const isPendingInvite =
      await this.invitesRepository.findPendingInviteById(inviteId);

    if (!isPendingInvite) {
      throw ApiError.badRequest("Invite is not pending");
    }

    const result = await this.invitesRepository.cancelInvitation(inviteId);

    if (!result) {
      throw ApiError.conflict(
        "This invite is no longer pending. It may have been accepted or cancelled already.",
      );
    }

    return result;
  }

  async acceptInvitation(token: string, email: string) {
    const invite = await this.invitesRepository.findInviteByToken(token);

    // 1. Find by token regardless of status
    if (!invite) throw ApiError.notFound("Invalid or expired invite link.");

    // 2. Then check status
    if (invite.status !== "PENDING")
      throw ApiError.badRequest("This invite is no longer valid.");

    if (invite.expiresAt < new Date()) {
      await this.invitesRepository.updateTokenStatus(invite.id);

      throw ApiError.badRequest("Token is expired");
    }

    if (invite.email !== email) {
      throw ApiError.forbidden(
        "This invite was not sent to this email address.",
      );
    }

    const user = await this.invitesRepository.findUserByEmail(email);

    if (!user) {
      throw ApiError.badRequest("No account found. Please register first.");
    }

    const isWorkspaceMember = await this.invitesRepository.isWorkspaceMember(
      user.id,
      invite.workspaceId,
    );

    if (isWorkspaceMember) {
      throw ApiError.conflict("You're already member of this workspace");
    }

    const result = await this.invitesRepository.acceptInvitation(
      invite.workspaceId,
      user.id,
      token,
    );

    if (!result) {
      throw ApiError.conflict(
        "This invite is no longer pending. It may have been accepted or cancelled already.",
      );
    }

    return result;
  }
}
