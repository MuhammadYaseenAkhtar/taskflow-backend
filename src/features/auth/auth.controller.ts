import type { NextFunction, Request, Response } from "express";
import type { AuthService } from "./auth.service.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";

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
        message: `User ${registeredUser.name} with email ${registeredUser.email} has been registered successfully.`,
      }),
    );
  }

  async login(req: Request, res: Response) {
    // get email and password from the body
    const { email, password } = req.body as LoginInput;

    // call loginUser service method
    const user = await this.authService.loginUser({ email, password });

    const { accessToken, refreshToken } = user;

    // set the access and refresh tokens in HTTP-ONLY cookies
    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
      maxAge: 15 * 60 * 1000, //same is .env.JWT_EXPIRY
    });

    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
      maxAge: env.REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    });

    //send back response
    return res
      .status(200)
      .json(
        new ApiResponse({ data: user.userData, message: "Login Successful." }),
      );
  }

  async logout(req: Request, res: Response) {
    //extract refresh token for the cookies
    const { refreshToken } = req.cookies;

    // check if refresh token exists; then call service
    if (refreshToken) {
      await this.authService.logOutUser(refreshToken);
    }

    //clear the cookies
    res.clearCookie("accessToken", {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
    });
    res.clearCookie("refreshToken", {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
    });

    //send response back
    return res
      .status(200)
      .json(new ApiResponse({ data: null, message: "Logout Successfully." }));
  }

  async logoutAll(req: Request, res: Response) {
    //get user ID
    const { id } = req.user!;

    //call ther service with this ID
    await this.authService.logOutFromAllDevices(id);

    //clear the cookies
    //cookies options
    const cookieOptions = {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
    } as const;

    res.clearCookie("accessToken", cookieOptions);
    res.clearCookie("refreshToken", cookieOptions);

    //send back response
    return res.status(200).json(
      new ApiResponse({
        data: null,
        message: "You've been logged out from all devices successfully.",
      }),
    );
  }

  async refresh(req: Request, res: Response) {
    //get refresh token from the cookies
    const { refreshToken } = req.cookies;

    const cookieOptions = {
      httpOnly: true,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
    } as const;

    if (!refreshToken) {
      res.clearCookie("accessToken", cookieOptions);
      res.clearCookie("refreshToken", cookieOptions);
      throw ApiError.unauthorized("Authentication required.");
    }

    let result: {
      data: {
        id: string;
        name: string;
        email: string;
        avatarUrl: string | null;
      };
      accessToken: string;
      refreshToken: string;
    };
    try {
      //pass the token to the service
      result = await this.authService.refresh(refreshToken);

      //set the cookies
      // set the access and refresh tokens in HTTP-ONLY cookies
      res.cookie("accessToken", result.accessToken, {
        httpOnly: true,
        sameSite: env.NODE_ENV === "production" ? "none" : "lax",
        secure: env.NODE_ENV === "production",
        maxAge: 15 * 60 * 1000, //same is .env.JWT_EXPIRY
      });

      res.cookie("refreshToken", result.refreshToken, {
        httpOnly: true,
        sameSite: env.NODE_ENV === "production" ? "none" : "lax",
        secure: env.NODE_ENV === "production",
        maxAge: env.REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
      });
    } catch (error) {
      res.clearCookie("accessToken", cookieOptions);
      res.clearCookie("refreshToken", cookieOptions);

      throw error;
    }

    //send back response
    return res.status(200).json(
      new ApiResponse({
        data: result.data,
        message: "Token refreshed successfully.",
      }),
    );
  }
}
