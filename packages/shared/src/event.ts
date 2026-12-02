import z from "zod";
import { orderStatusSchema, type OrderStatus } from "./enums";

export function orderEventRoutingKey(status: OrderStatus) {
  return `order.${status}`;
}

export const orderEventMessageSchema = z.object({
  orderId: z.number().int().positive(),
  userId: z.number().int().positive(),
  status: orderStatusSchema,
  at: z.iso.datetime(),
});
export type OrderEventMessage = z.infer<typeof orderEventMessageSchema>;
