import { z } from "zod";

export const ROLES = ["customer", "admin"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const ORDER_STATUSES = [
  "pending",
  "processing",
  "completed",
  "failed",
] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;
