import amqp, { type Channel } from "amqplib";
import {
  BINDING_PATTERN,
  ORDER_EVENTS_EXCHANGE,
  ORDER_EVENTS_EXCHANGE_OPTIONS,
  QUEUE,
  QUEUE_DLQ,
  QUEUE_OPTIONS,
} from "../contract";
import { RABBITMQ_URL } from "../config/env";

export async function connectRabbit(): Promise<Channel> {
  const connection = await amqp.connect(RABBITMQ_URL);
  connection.on("error", (err) =>
    console.error("[notifications] erro na conexão com o RabbitMQ", err),
  );
  connection.on("close", () => {
    console.error("[notifications] conexão com o RabbitMQ fechada; encerrando");
    process.exit(1);
  });

  // Só consome, não publica → canal comum basta (sem confirm)
  const channel = await connection.createChannel();
  await channel.assertExchange(
    ORDER_EVENTS_EXCHANGE,
    "topic",
    ORDER_EVENTS_EXCHANGE_OPTIONS,
  );
  await channel.assertQueue(QUEUE_DLQ, { durable: true });
  await channel.assertQueue(QUEUE, QUEUE_OPTIONS);
  await channel.bindQueue(QUEUE, ORDER_EVENTS_EXCHANGE, BINDING_PATTERN); // a "assinatura"
  return channel;
}
