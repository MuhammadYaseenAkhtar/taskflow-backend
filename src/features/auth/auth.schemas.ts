import z from "zod";

export const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.email(),
  password: z.string().min(8).max(72),
});

//type inference - DTO
export type RegisterInput = z.infer<typeof registerSchema>;
