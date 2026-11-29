import amqp from "amqplib";
import type { ConfirmChannel } from "amqplib";
import { QUEUE_DEFINITIONS } from "@shop/shared";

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
