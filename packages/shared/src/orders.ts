import { z } from "zod";
import { orderStatusSchema } from "./enums";

// Body do POST /orders. O userId NÃO vem no body: vem do header x-user-id.
export const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1, "O pedido precisa de pelo menos um item"),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const orderItemSchema = z.object({
  productId: z.number().int().positive(),
  productName: z.string(),
  quantity: z.number().int().positive(),
  unitPriceCents: z.number().int().nonnegative(),
});

export const orderSchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  status: orderStatusSchema,
  totalCents: z.number().int().nonnegative(),
  createdAt: z.string(),
  items: z.array(orderItemSchema),
});
export type Order = z.infer<typeof orderSchema>;
