import type { Options } from "amqplib";
import { z } from "zod";

export const ORDER_EVENTS_EXCHANGE = "order.events";
// Mesmo tipo e opções da API/worker, senão PRECONDITION_FAILED
export const ORDER_EVENTS_EXCHANGE_OPTIONS: Options.AssertExchange = {
  durable: true,
};

// A fila é NOSSA: nós escolhemos o nome, os argumentos e o padrão do binding
export const QUEUE = "notifications.order-events";
export const QUEUE_DLQ = "notifications.order-events.dlq";
export const QUEUE_OPTIONS: Options.AssertQueue = {
  durable: true,
  deadLetterExchange: "",
  deadLetterRoutingKey: QUEUE_DLQ,
};
export const BINDING_PATTERN = "order.*";

// Cópia local dos status: se o serviço de pedidos criar um status novo,
// o evento cai na DLQ até este contrato ser atualizado.
export const ORDER_STATUSES = [
  "pending",
  "paid",
  "payment_failed",
  "shipped",
  "delivered",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const orderEventMessageSchema = z.object({
  orderId: z.number().int().positive(),
  userId: z.number().int().positive(),
  status: z.enum(ORDER_STATUSES),
  at: z.iso.datetime(),
});
export type OrderEventMessage = z.infer<typeof orderEventMessageSchema>;
