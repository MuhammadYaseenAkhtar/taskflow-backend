import { ApiError } from "../../utils/ApiError.js";
import { hashPassword } from "../../utils/password.js";
import type { AuthRepository } from "./auth.repository.js";
import type { RegisterInput } from "./auth.schemas.js";
import type { CreatedUser } from "./auth.types.js";

export class AuthService {
  constructor(private readonly authRepository: AuthRepository) {}

  async registerUser(userData: RegisterInput): Promise<CreatedUser> {
    //check if user already registered
    const isEmailExists = await this.authRepository.findByEmail(userData.email);

    //throw conflict if email exists
    if (isEmailExists) {
      throw ApiError.conflict("User with this email already registered.!");
    }

    //Hash the password
    const hashedPassword = await hashPassword(userData.password);

    //create the user in DB
    const createdUser = await this.authRepository.createUser({
      name: userData.name,
      email: userData.email,
      passwordHash: hashedPassword,
    });

    //return the created user to controller
    return createdUser;
  }
}
