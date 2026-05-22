import type { Request, Response } from "express";
import type { UserService } from "./users.service.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import type {
  UpdatePasswordInput,
  UpdateProfileInput,
} from "./users.schemas.js";
import { env } from "../../config/env.js";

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

  async updatePassword(req: Request, res: Response) {
    //get the old and new password from body
    const { oldPassword, newPassword } = req.body as UpdatePasswordInput;

    //get the user id from req.user
    const { id: userId } = req.user!;

    // pass both ones to service
    await this.userService.changePassword(userId, oldPassword, newPassword);

    //cookies options
    const cookieOptions = {
      httpOnly: true,
      sameSite: "strict",
      secure: env.NODE_ENV === "production",
    } as const;

    //clear the cookies
    res.clearCookie("accessToken", cookieOptions);
    res.clearCookie("refreshToken", cookieOptions);

    //send back response
    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: "Password has been changed successfully.",
      }),
    );
  }

  async updateProfile(req: Request, res: Response) {
    //get user id
    const { id: userId } = req.user!;

    //get data (name, email) from the req.body
    const { name, email } = req.body as UpdateProfileInput;

    //call service and pass on the data
    const updatedUser = await this.userService.updateUserProfile(userId, {
      name,
      email,
    });

    //return response back
    return res.status(200).json(
      new ApiResponse({
        data: updatedUser,
        message: "User profile has been updated successfully.",
      }),
    );
  }
}
