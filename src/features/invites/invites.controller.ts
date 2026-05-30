import type { Request, Response } from "express";
import type { InvitesService } from "./invites.service.js";
import type { GetEmail } from "./invites.schemas.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export class InvitesController {
  constructor(private readonly invitesService: InvitesService) {}

  async sendInvite(req: Request, res: Response) {
    //get email from body
    const { email } = req.body as GetEmail;

    //get inviter email;
    const { email: inviterEmail } = req.user!;

    //get workspaceId & invitedById
    const { workspaceId, userId: invitedById } = req.workspaceMember!;

    //call service
    const invite = await this.invitesService.sendInvitation(
      workspaceId,
      invitedById,
      inviterEmail,
      email,
    );

    //response
    return res.status(201).json(
      new ApiResponse({
        message: "Invitation has been sent",
        data: invite,
      }),
    );
  }
}
