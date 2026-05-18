import { ApiError } from "../../utils/ApiError.js";
import type { UserRepository } from "./users.repository.js";

export class UserService {
  constructor(private readonly userRepository: UserRepository) {}

  async getMe(id: string) {
    const user = await this.userRepository.findById(id);

    if (!user || user.deletedAt) {
      throw ApiError.unauthorized("Authentication required");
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
}
