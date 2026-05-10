import { Prisma } from "@prisma/client";
import { hashPassword } from "../../utils/password.js";
import type { AuthRepository } from "./auth.repository.js";
import type { RegisterInput } from "./auth.schemas.js";
import type { CreatedUser } from "./auth.types.js";
import { ApiError } from "../../utils/ApiError.js";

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
}
