import type { Options } from "amqplib";
import { z } from "zod";

// Cópia local do que o @shop/shared também define. Os argumentos precisam ser IDÊNTICOS
// aos da API/worker, senão o RabbitMQ responde PRECONDITION_FAILED.
export const QUEUES = {
  ORDER_SHIPPED: "order.shipped",
  ORDER_SHIPPED_DLQ: "order.shipped.dlq",
  ORDER_DELIVERED: "order.delivered",
  ORDER_DELIVERED_DLQ: "order.delivered.dlq",
} as const;

export const QUEUE_DEFINITIONS: {
  name: string;
  options: Options.AssertQueue;
}[] = [
  {
    name: QUEUES.ORDER_SHIPPED,
    options: {
      durable: true,
      deadLetterExchange: "",
      deadLetterRoutingKey: QUEUES.ORDER_SHIPPED_DLQ,
    },
  },
  { name: QUEUES.ORDER_SHIPPED_DLQ, options: { durable: true } },
  {
    name: QUEUES.ORDER_DELIVERED,
    options: {
      durable: true,
      deadLetterExchange: "",
      deadLetterRoutingKey: QUEUES.ORDER_DELIVERED_DLQ,
    },
  },
  { name: QUEUES.ORDER_DELIVERED_DLQ, options: { durable: true } },
];

export const orderShippedMessageSchema = z.object({
  orderId: z.number().int().positive(),
});

export const orderDeliveredMessageSchema = z.object({
  orderId: z.number().int().positive(),
  deliveredAt: z.iso.datetime(),
});
export type OrderDeliveredMessage = z.infer<typeof orderDeliveredMessageSchema>;
