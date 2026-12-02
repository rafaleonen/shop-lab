import { z } from "zod";
import { roleSchema } from "./enums";

export const userSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  email: z.email(),
  phone: z.string().nullable(),
  role: roleSchema,
});
export type User = z.infer<typeof userSchema>;
