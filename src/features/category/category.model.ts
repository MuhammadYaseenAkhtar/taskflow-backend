import {
  Schema,
  model,
  type InferSchemaType,
  type HydratedDocument,
} from "mongoose";

// 1. Schema (source of truth)
const categorySchema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Category name is required"],
      unique: true,
      trim: true,
      minlength: [2, "Category name must be at least 2 characters"],
      maxlength: [100, "Category name must not exceed 100 characters"],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, "Description must not exceed 500 characters"],
      default: "",
    },
  },
  {
    timestamps: true,
  },
);

// 2. Pure TypeScript type (NO mongoose methods)
export type Category = InferSchemaType<typeof categorySchema>;

// 3. Mongoose document type (includes _id + methods)
export type CategoryDocument = HydratedDocument<Category>;

// 4. Model
export const CategoryModel = model<Category>("Category", categorySchema);
