import z from "zod";

export const updatePasswordSchema = z
  .object({
    oldPassword: z.string().min(1, "Password is required").max(128),

    newPassword: z
      .string()
      .min(1, "Password is required")
      .pipe(
        z
          .string()
          .min(8, "Password must be at least 8 characters")
          .max(72, "Password must be at most 72 characters"),
      ),
  })
  .refine((data) => data.oldPassword !== data.newPassword, {
    message: "New password must be different from old password",
    path: ["newPassword"],
  });

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .regex(
        /^[\p{L}\s\-'.]+$/u,
        "Name must contain only letters and common name characters",
      )
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name must be at most 100 characters")
      .optional(),

    email: z.string().trim().toLowerCase().email().normalize().optional(),
  })
  .refine((data) => data.name !== undefined || data.email !== undefined, {
    message: "At least one field is required",
    path: [],
  });

//type inference - DTO
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
