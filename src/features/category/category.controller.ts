import type { Request, Response } from "express";
import type { CategoryService } from "./category.service.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

export class CategoryController {
  constructor(private readonly categoryService: CategoryService) {}
  createCategory = asyncHandler(async (req: Request, res: Response) => {
    const { name, description } = req.body;

    const createdData = await this.categoryService.createCategory({
      name,
      description,
    });

    res.status(201).json(
      new ApiResponse({
        data: createdData,
        message: "Category created successfully",
      }),
    );
  });
}
