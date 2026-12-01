import { z } from "zod";
import { orderStatusSchema, testCardSchema } from "./enums";
import type { OrderStatus } from "./enums";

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
  cardLast4: testCardSchema,
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const orderItemSchema = z.object({
  productId: z.number().int().positive(),
  productName: z.string(),
  quantity: z.number().int().positive(),
  unitPriceCents: z.number().int().nonnegative(),
});

export const orderEventSchema = z.object({
  status: orderStatusSchema,
  createdAt: z.string(),
});

export const orderSchema = z.object({
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  status: orderStatusSchema,
  totalCents: z.number().int().nonnegative(),
  createdAt: z.string(),
  items: z.array(orderItemSchema),
  cardLast4: z.string(),
  events: z.array(orderEventSchema),
});
export type Order = z.infer<typeof orderSchema>;

export const orderShippedMessageSchema = z.object({
  orderId: z.number().int().positive(),
});
export type OrderShippedMessage = z.infer<typeof orderShippedMessageSchema>;

export const orderDeliveredMessageSchema = z.object({
  orderId: z.number().int().positive(),
  deliveredAt: z.iso.datetime(),
});
export type OrderDeliveredMessage = z.infer<typeof orderDeliveredMessageSchema>;

// o formato que GET /orders e GET /orders/:id devolvem (db.query com `with`)
export type OrderView = {
  id: number;
  userId: number;
  status: OrderStatus;
  totalCents: number;
  cardLast4: string;
  createdAt: string;
  user: { id: number; name: string };
  items: {
    id: number;
    productId: number;
    quantity: number;
    unitPriceCents: number;
    product: { id: number; name: string };
  }[];
  events: { status: OrderStatus; createdAt: string }[];
};
