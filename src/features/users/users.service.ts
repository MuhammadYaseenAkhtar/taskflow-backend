import { ApiError } from "../../utils/ApiError.js";
import { comparePassword, hashPassword } from "../../utils/password.js";
import type { UserRepository } from "./users.repository.js";

export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  async getMe(id: string) {
    const user = await this.userRepository.findById(id);

    if (!user || user.deletedAt) {
      throw ApiError.unauthorized("Authentication required.");
    }

    if (!user.isActive) {
      throw ApiError.unauthorized("Your account has been suspended.");
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
    };
  }

  async changePassword(
    userId: string,
    oldPassword: string,
    newPassword: string,
  ) {
    //get the user with password
    const user = await this.userRepository.findByIdWithPassword(userId);

    //check if user found or account is not soft deleted.
    if (!user || user.deletedAt) {
      throw ApiError.unauthorized("User not found.");
    }

    //check if user is deactivated.
    if (!user.isActive) {
      throw ApiError.unauthorized("Account has been suspended.");
    }

    //compare the password
    const isPasswordValid = await comparePassword(
      oldPassword,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw ApiError.unauthorized("Old password is incorrect.");
    }

    //Hash the new password
    const newPasswordHash = await hashPassword(newPassword);

    await this.userRepository.withTransaction(async (tx) => {
      //update the password hash with new one in db
      await this.userRepository.updatePassword(user.id, newPasswordHash, tx);
      //delete all refresh tokens of the user to log them out from all devices
      await this.userRepository.deleteAllRefreshTokens(user.id, tx);
    });
  }
}
