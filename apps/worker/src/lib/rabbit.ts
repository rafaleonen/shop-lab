import amqp from "amqplib";
import type { ConfirmChannel } from "amqplib";
import { QUEUE_DEFINITIONS } from "@shop/shared";

const RABBITMQ_URL =
  process.env.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672";

export async function connectRabbit(): Promise<ConfirmChannel> {
  const connection = await amqp.connect(RABBITMQ_URL);
  connection.on("error", (err) =>
    console.error("[rabbit] erro na conexão:", err.message),
  );
  connection.on("close", () => {
    // as mensagens sem ack voltam para a fila sozinhas; um supervisor reinicia o processo
    console.error("[rabbit] conexão fechada; encerrando o worker");
    process.exit(1);
  });

  // ConfirmChannel: usado para consumir E para republicar no retry
  const channel = await connection.createConfirmChannel();
  for (const queue of QUEUE_DEFINITIONS) {
    await channel.assertQueue(queue.name, queue.options);
  }
  return channel;
}
