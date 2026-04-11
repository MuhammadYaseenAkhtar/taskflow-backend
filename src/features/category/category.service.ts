import { ApiError } from "../../utils/ApiError.js";
import type { CategoryRepository } from "./category.repository.js";
import type { CreateCategoryDTO } from "./category.types.js";

export class CategoryService {
  constructor(private readonly categoryRepository: CategoryRepository) {}
  async createCategory(dto: CreateCategoryDTO) {
    const category = await this.categoryRepository.findByName(dto.name);
    if (category) {
      throw ApiError.conflict("Category already exists");
    }
    return this.categoryRepository.create(dto);
  }
}
