import z from "zod";

export const QUEUES = {
  ORDER_CREATED: "order.created",
  ORDER_CREATED_RETRY: "order.created.retry",
  ORDER_CREATED_DLQ: "order.created.dlq",
  ORDER_SHIPPED: "order.shipped",
  ORDER_SHIPPED_DLQ: "order.shipped.dlq",
  ORDER_DELIVERED: "order.delivered",
  ORDER_DELIVERED_DLQ: "order.delivered.dlq",
};

export const MAX_ORDER_ATTEMPTS = 3; // o 0003 aprova exatamente na 3ª
export const ORDER_RETRY_DELAY_MS = 5_000;
export const ATTEMPTS_HEADER = "x-attempts";

// API e worker declaram TODAS as filas com estes argumentos (precisam ser idênticos)
export const QUEUE_DEFINITIONS = [
  { name: QUEUES.ORDER_CREATED_DLQ, options: { durable: true } },
  {
    name: QUEUES.ORDER_CREATED,
    options: {
      durable: true,
      arguments: {
        // nack sem requeue → DLQ
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": QUEUES.ORDER_CREATED_DLQ,
      },
    },
  },
  {
    name: QUEUES.ORDER_CREATED_RETRY,
    options: {
      durable: true,
      arguments: {
        // sem consumidor: a mensagem expira e volta para order.created
        "x-message-ttl": ORDER_RETRY_DELAY_MS,
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": QUEUES.ORDER_CREATED,
      },
    },
  },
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

export const EXCHANGES = {
  ORDER_EVENTS: "order.events",
} as const;

export const EXCHANGE_DEFINITIONS = [
  { name: EXCHANGES.ORDER_EVENTS, type: "topic", options: { durable: true } },
] as const;

// mensagens também são entrada externa: validadas como um body HTTP
export const orderCreatedMessageSchema = z.object({
  orderId: z.number().int().positive(),
});
export type OrderCreatedMessage = z.infer<typeof orderCreatedMessageSchema>;
