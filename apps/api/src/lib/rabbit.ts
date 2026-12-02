import amqp from "amqplib";
import type { ConfirmChannel } from "amqplib";
import {
  EXCHANGE_DEFINITIONS,
  EXCHANGES,
  orderEventRoutingKey,
  QUEUE_DEFINITIONS,
  type OrderEventMessage,
} from "@shop/shared";
import type { FastifyBaseLogger } from "fastify";

const RABBITMQ_URL =
  process.env.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672";

// guarda a Promise (não o canal): chamadas simultâneas reaproveitam a mesma conexão
let channelPromise: Promise<ConfirmChannel> | undefined;

async function connect(): Promise<ConfirmChannel> {
  const connection = await amqp.connect(RABBITMQ_URL);
  connection.on("error", (err) =>
    console.error("[rabbit] erro na conexão:", err.message),
  );
  connection.on("close", () => {
    console.warn("[rabbit] conexão fechada; a próxima publicação reconecta");
    channelPromise = undefined;
  });

  const channel = await connection.createConfirmChannel();
  for (const queue of QUEUE_DEFINITIONS) {
    await channel.assertQueue(queue.name, queue.options); // idempotente: cria ou confere
  }

  for (const exchange of EXCHANGE_DEFINITIONS) {
    await channel.assertExchange(
      exchange.name,
      exchange.type,
      exchange.options,
    );
  }

  return channel;
}

export function getChannel(): Promise<ConfirmChannel> {
  channelPromise ??= connect().catch((err) => {
    channelPromise = undefined;
    throw err;
  });
  return channelPromise;
}

export async function publish(queue: string, message: unknown): Promise<void> {
  const channel = await getChannel();
  channel.sendToQueue(queue, Buffer.from(JSON.stringify(message)), {
    persistent: true,
    contentType: "application/json",
  });
  await channel.waitForConfirms(); // lança erro se o broker não confirmar
}

export async function publishOrderEvent(event: OrderEventMessage) {
  const channel = await getChannel();
  channel.publish(
    EXCHANGES.ORDER_EVENTS,
    orderEventRoutingKey(event.status), // ex.: "order.paid"
    Buffer.from(JSON.stringify(event)),
    { persistent: true, contentType: "application/json" },
  );
  await channel.waitForConfirms();
}

// best-effort: nunca lança
export async function emitOrderEvent(
  event: OrderEventMessage,
  log: FastifyBaseLogger,
) {
  try {
    await publishOrderEvent(event);
  } catch (err) {
    log.error({ err, event }, "Falha ao publicar evento em order.events");
  }
}
