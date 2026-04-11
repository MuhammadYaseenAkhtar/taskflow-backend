import { Router } from "express";
import { CategoryController } from "./category.controller.js";
import { CategoryService } from "./category.service.js";
import { CategoryRepository } from "./category.repository.js";
import { validate } from "../../middlewares/validate.js";
import { createCategorySchema } from "./category.validation.js";

const router = Router();

const categoryRepository = new CategoryRepository();
const categoryService = new CategoryService(categoryRepository);
const categoryController = new CategoryController(categoryService);

router.post(
  "/",
  validate(createCategorySchema),
  categoryController.createCategory,
);

export default router;
