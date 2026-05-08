import type { NextFunction, Request, Response } from "express";
import type { AuthService } from "./auth.service.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import type { RegisterInput } from "./auth.schemas.js";

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  async register(req: Request, res: Response, _next: NextFunction) {
    //parse body - extract name, email, password
    const { name, email, password } = req.body as RegisterInput;

    //call authService for registering the user
    const registeredUser = await this.authService.registerUser({
      name,
      email,
      password,
    });

    //send response
    return res.status(201).json(
      new ApiResponse({
        data: registeredUser,
        message: `User ${registeredUser.name} with ${registeredUser.email} has been registered successfully.`,
      }),
    );
  }
}
