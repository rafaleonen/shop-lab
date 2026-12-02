import { setTimeout as sleep } from "node:timers/promises";
import { trace } from "@opentelemetry/api";
import type { Channel, ConsumeMessage } from "amqplib";
import { orderEventMessageSchema, type OrderEventMessage } from "../contract";
import { TEMPLATES } from "../templates";
import { sendEmail } from "../lib/email";
import { sendPhoneMessage } from "../lib/phone";
import { findContact } from "../services/find-contact";

const tracer = trace.getTracer("notifications");

// Um span por canal. Atributos só com ids: nada de e-mail/telefone no trace.
function inSpan(
  name: string,
  event: OrderEventMessage,
  fn: () => Promise<void>,
) {
  return tracer.startActiveSpan(name, async (span) => {
    try {
      span.setAttributes({
        "order.id": event.orderId,
        "notification.user_id": event.userId,
      });
      await fn();
    } catch (err) {
      span.recordException(err as Error);
      span.setStatus({ code: 2 /* ERROR */ });
      throw err;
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
    const contact = await findContact(event.userId); // ← NOVO (banco fora → catch → requeue)
    if (!contact) {
      console.warn(
        `[notifications] usuário ${event.userId} não existe; nada a enviar`,
      );
      span?.setAttribute("notification.outcome", "unknown_user");
      channel.ack(msg);
      return;
    }

    const { subject, body } = TEMPLATES[event.status](
      event.orderId,
      contact.name,
    );

    await inSpan("notification.email", event, async () => {
      await sendEmail(contact, subject, body);
      console.log(`[notifications] 📧 ${contact.email}: ${subject}`);
    });

    if (contact.phone) {
      await inSpan("notification.whatsapp", event, async () => {
        await sendPhoneMessage(contact.phone!, subject, body);
        console.log(`[notifications] 💬 ${contact.phone}: ${subject}`);
      });
    } else {
      span?.setAttribute("notification.phone_skipped", true);
    }

    span?.setAttribute("notification.outcome", "sent");
    channel.ack(msg);
  } catch (err) {
    // Se o e-mail saiu e o telefone falhou, o requeue reenvia o e-mail (duplicata aceita)
    console.error(
      `[notifications] falha ao notificar o pedido ${event.orderId}; vai tentar de novo`,
      err,
    );
    span?.setAttribute("notification.outcome", "error");
    await sleep(1000);
    channel.nack(msg, false, true);
  }
}
