import { setTimeout as sleep } from "node:timers/promises";
import { trace } from "@opentelemetry/api";
import type { Channel, ConsumeMessage } from "amqplib";
import { orderEventMessageSchema, type OrderEventMessage } from "../contract";
import { TEMPLATES } from "../templates";

const tracer = trace.getTracer("notifications");

// Envio simulado: latência + log, num span próprio por canal
async function send(
  channel: "email" | "whatsapp",
  event: OrderEventMessage,
  text: string,
) {
  await tracer.startActiveSpan(`notification.${channel}`, async (span) => {
    try {
      span.setAttributes({
        "order.id": event.orderId,
        "notification.user_id": event.userId,
      });
      await sleep(50 + Math.random() * 150);
      const icon = channel === "email" ? "📧" : "💬";
      console.log(
        `[notifications] ${icon} ${channel} → usuário ${event.userId}: ${text}`,
      );
    } finally {
      span.end();
    }
  });
}

export async function handleOrderEvent(channel: Channel, msg: ConsumeMessage) {
  const span = trace.getActiveSpan();
  span?.setAttributes({
    "notification.routing_key": msg.fields.routingKey,
    "notification.redelivered": msg.fields.redelivered,
  });

  // 1. Inválida ou status desconhecido → DLQ
  let event: OrderEventMessage;
  try {
    event = orderEventMessageSchema.parse(JSON.parse(msg.content.toString()));
  } catch (err) {
    console.error(
      `[notifications] evento inválido (${msg.fields.routingKey}) → DLQ`,
      err,
    );
    channel.nack(msg, false, false);
    return;
  }
  span?.setAttributes({
    "order.id": event.orderId,
    "notification.status": event.status,
  });

  try {
    const text = TEMPLATES[event.status](event.orderId);
    await send("email", event, text);
    await send("whatsapp", event, text);
    channel.ack(msg);
  } catch (err) {
    // Se o e-mail já saiu e o WhatsApp falhou, o requeue reenvia o e-mail (duplicata aceita)
    console.error(
      `[notifications] erro ao notificar o pedido ${event.orderId}`,
      err,
    );
    await sleep(1000);
    channel.nack(msg, false, true);
  }
}
