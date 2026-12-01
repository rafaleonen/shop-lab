import amqp, { type ConfirmChannel } from "amqplib";
import { QUEUE_DEFINITIONS } from "../contract";
import { RABBITMQ_URL } from "../config/env";

export async function connectRabbit(): Promise<ConfirmChannel> {
  const connection = await amqp.connect(RABBITMQ_URL);
  connection.on("error", (err) =>
    console.error("[delivery] erro na conexão com o RabbitMQ", err),
  );
  connection.on("close", () => {
    console.error("[delivery] conexão com o RabbitMQ fechada; encerrando");
    process.exit(1);
  });

  const channel = await connection.createConfirmChannel();
  for (const queue of QUEUE_DEFINITIONS) {
    await channel.assertQueue(queue.name, queue.options);
  }
  return channel;
}

export async function publish(
  channel: ConfirmChannel,
  queue: string,
  message: unknown,
) {
  channel.sendToQueue(queue, Buffer.from(JSON.stringify(message)), {
    persistent: true,
    contentType: "application/json",
  });
  await channel.waitForConfirms();
}
