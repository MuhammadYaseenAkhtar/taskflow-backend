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

//type inference - DTO
export type UpdatePasswordInput = z.infer<typeof updatePasswordSchema>;
