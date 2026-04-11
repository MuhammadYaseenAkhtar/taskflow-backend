import { CategoryModel } from "./category.model.js";
import type { CreateCategoryDTO } from "./category.types.js";

export class CategoryRepository {
  async create(dto: CreateCategoryDTO) {
    return await CategoryModel.create(dto);
  }

  async findByName(name: string) {
    return await CategoryModel.findOne({ name });
  }
}
