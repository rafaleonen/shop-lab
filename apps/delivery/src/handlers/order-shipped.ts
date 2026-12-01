import { setTimeout as sleep } from "node:timers/promises";
import { context, propagation, trace } from "@opentelemetry/api";
import type { ConfirmChannel, ConsumeMessage } from "amqplib";
import { orderShippedMessageSchema } from "../contract";
import { DELIVERY_MAX_SECONDS, DELIVERY_MIN_SECONDS } from "../config/env";
import { db, shipments } from "@shop/db";

function randomDeliverAt() {
  const seconds =
    DELIVERY_MIN_SECONDS +
    Math.random() * (DELIVERY_MAX_SECONDS - DELIVERY_MIN_SECONDS);
  return new Date(Date.now() + seconds * 1000);
}

export async function handleOrderShipped(
  channel: ConfirmChannel,
  msg: ConsumeMessage,
) {
  const span = trace.getActiveSpan();

  // 1. Mensagem inválida (veneno) → DLQ direto
  let orderId: number;
  try {
    ({ orderId } = orderShippedMessageSchema.parse(
      JSON.parse(msg.content.toString()),
    ));
  } catch (err) {
    console.error("[delivery] mensagem inválida em order.shipped → DLQ", err);
    span?.setAttribute("delivery.outcome", "invalid");
    channel.nack(msg, false, false);
    return;
  }
  span?.setAttribute("order.id", orderId);

  try {
    // 2. Guarda o contexto do trace atual (o span de consumo, filho do envio)
    const traceContext: Record<string, string> = {};
    propagation.inject(context.active(), traceContext);

    // 3. Idempotência pelo desenho: order_id UNIQUE
    const deliverAt = randomDeliverAt();
    const inserted = await db
      .insert(shipments)
      .values({ orderId, deliverAt, traceContext })
      .onConflictDoNothing({ target: shipments.orderId })
      .returning({ id: shipments.id });

    if (inserted.length === 0) {
      span?.setAttribute("delivery.outcome", "duplicate");
      console.log(
        `[delivery ${process.pid}] pedido ${orderId}: mensagem duplicada, ignorada`,
      );
    } else {
      span?.setAttributes({
        "delivery.outcome": "scheduled",
        "delivery.deliver_at": deliverAt.toISOString(),
      });
      console.log(
        `[delivery ${process.pid}] pedido ${orderId}: entrega prevista ${deliverAt.toISOString()}`,
      );
    }
    channel.ack(msg);
  } catch (err) {
    // Só sobra falha de infraestrutura (banco fora): espera um pouco e devolve à fila
    console.error(`[delivery] erro ao agendar o pedido ${orderId}`, err);
    span?.setAttribute("delivery.outcome", "error");
    await sleep(1000);
    channel.nack(msg, false, true);
  }
}
