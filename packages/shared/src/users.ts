import { z } from "zod";
import { roleSchema } from "./enums.ts";

export const userSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  email: z.email(),
  role: roleSchema,
});
export type User = z.infer<typeof userSchema>;
