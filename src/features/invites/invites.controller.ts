import type { Request, Response } from "express";
import type { InvitesService } from "./invites.service.js";
import type { GetEmail } from "./invites.schemas.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { env } from "../../config/env.js";

export class InvitesController {
  constructor(private readonly invitesService: InvitesService) {}

  async sendInvite(req: Request, res: Response) {
    //get email from body
    const { email } = req.body as GetEmail;

    //get inviter info
    const { email: inviterEmail, name: inviterName } = req.user!;

    //get workspaceId & invitedById
    const { workspaceId, userId: invitedById } = req.workspaceMember!;

    //call service
    const invite = await this.invitesService.sendInvitation(
      workspaceId,
      invitedById,
      inviterEmail,
      email,
      inviterName,
    );

    // Build the invite link for dev convenience — stripped in production
    const inviteLink =
      env.NODE_ENV !== "production"
        ? `${env.INVITE_BASE_URL}/${invite.token}`
        : undefined;

    //response
    return res.status(201).json(
      new ApiResponse({
        message: "Invitation has been sent",
        data: {
          ...invite,
          ...(inviteLink && { inviteLink }),
        },
      }),
    );
  }

  async getInvites(req: Request, res: Response) {
    //get workspace Id
    const { workspaceId } = req.workspaceMember!;

    //call the service
    const invites = await this.invitesService.getAllInvitations(workspaceId);

    //response
    return res.status(200).json(
      new ApiResponse({
        data: invites,
        message: "All invites have been fetched successfully.",
      }),
    );
  }

  async cancelInvite(req: Request, res: Response) {
    //get inviteId
    const { inviteId } = req.params as { inviteId: string };

    //call the service
    await this.invitesService.cancelInvitation(inviteId);

    //response
    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: "Invitation has been cancelled successfully.",
      }),
    );
  }

  async acceptInvite(req: Request, res: Response) {
    //get inviteId
    const { token } = req.params as { token: string };

    //get email from body
    const { email } = req.body as GetEmail;

    //call the service
    const workspace = await this.invitesService.acceptInvitation(token, email);

    //response
    return res.status(200).json(
      new ApiResponse({
        data: workspace,
        message: "Invitation has been accepted successfully.",
      }),
    );
  }
}
