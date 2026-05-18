import type { Request, Response } from "express";
import type { UserService } from "./users.service.js";
import { ApiResponse } from "../../utils/ApiResponse.js";

export class UserController {
  constructor(private readonly userService: UserService) {}

  async me(req: Request, res: Response) {
    //get user's id from req.user
    const { id: userId } = req.user!;

    const user = await this.userService.getMe(userId);

    // return response back
    return res.status(200).json(
      new ApiResponse({
        data: user,
        message: `user ${user.name} has been fetched successfully.`,
      }),
    );
  }
}
