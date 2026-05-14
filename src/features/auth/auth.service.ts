import { Prisma } from "@prisma/client";
import { comparePassword, hashPassword } from "../../utils/password.js";
import type { AuthRepository } from "./auth.repository.js";
import type { LoginInput, RegisterInput } from "./auth.schemas.js";
import type { CreatedUser } from "./auth.types.js";
import { ApiError } from "../../utils/ApiError.js";
import {
  generateAccessToken,
  generateRefreshToken,
} from "../../utils/tokens.js";
import { env } from "../../config/env.js";

export class AuthService {
  constructor(private readonly authRepository: AuthRepository) {}

  async registerUser(userData: RegisterInput): Promise<CreatedUser> {
    //Hash the password
    const hashedPassword = await hashPassword(userData.password);

    try {
      //create the user in DB
      const createdUser = await this.authRepository.createUser({
        name: userData.name,
        email: userData.email,
        passwordHash: hashedPassword,
      });

      //return the created user to controller
      return createdUser;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw ApiError.conflict("User with this email already registered.");
      }
      throw error;
    }
  }

  async loginUser(userInput: LoginInput) {
    //check if user exists
    const user = await this.authRepository.findByEmailWithPassword(
      userInput.email,
    );

    //check if user exits or not
    if (!user || user.deletedAt) {
      throw ApiError.unauthorized("Invalid Credentials.");
    }

    //check if the user is active
    if (!user.isActive) {
      throw ApiError.unauthorized("Account has been suspended.");
    }

    //compare / check password
    const isPasswordCorrect = await comparePassword(
      userInput.password,
      user.passwordHash,
    );

    //Reject if the password is incorrect
    if (!isPasswordCorrect) {
      throw ApiError.unauthorized("Invalid Credentials.");
    }

    //generate the tokens
    const accessToken = generateAccessToken({
      id: user.id,
      email: user.email,
      name: user.name,
    });

    //generate refresh token
    const refreshToken = generateRefreshToken();

    //store the refreshToken in DB
    await this.authRepository.storeRefreshToken({
      token: refreshToken,
      userId: user.id,
      expiresAt: new Date(
        Date.now() + 1000 * 60 * 60 * 24 * env.REFRESH_TOKEN_EXPIRY_DAYS,
      ),
    });

    //update last login of user
    void this.authRepository.updateLastLogin(user.id);

    //return the tokens and user info to the controller
    return {
      userData: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
      },
      refreshToken,
      accessToken,
    };
  }

  async logOutUser(refreshToken: string) {
    await this.authRepository.deleteRefreshToken(refreshToken);
  }

  async logOutFromAllDevices(id: string) {
    await this.authRepository.deleteAllRefreshTokens(id);
  }
}
