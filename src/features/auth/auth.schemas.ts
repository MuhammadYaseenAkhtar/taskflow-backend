import z from "zod";

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .pipe(
      z
        .string()
        .regex(
          /^[\p{L}\s\-'.]+$/u,
          "Name must contain only letters and common name characters",
        )
        .min(2, "Name must be at least 2 characters")
        .max(100, "Name must be at most 100 characters"),
    ),

  email: z.string().trim().toLowerCase().email().normalize(),

  password: z
    .string()
    .min(1, "Password is required")
    .pipe(
      z
        .string()
        .min(8, "Password must be at least 8 characters")
        .max(72, "Password must be at most 72 characters"),
    ),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().normalize(),
  password: z.string().min(1, "Password is required").max(128),
});

//type inference - DTO
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
