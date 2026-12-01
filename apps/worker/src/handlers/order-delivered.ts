import { setTimeout as sleep } from "node:timers/promises";
import { trace } from "@opentelemetry/api";
import type { ConfirmChannel, ConsumeMessage } from "amqplib";
import { and, db, eq, orderEvents, orders } from "@shop/db";
import {
  orderDeliveredMessageSchema,
  type OrderDeliveredMessage,
} from "@shop/shared";

export async function handleOrderDelivered(
  channel: ConfirmChannel,
  msg: ConsumeMessage,
) {
  const span = trace.getActiveSpan();

  let message: OrderDeliveredMessage;
  try {
    message = orderDeliveredMessageSchema.parse(
      JSON.parse(msg.content.toString()),
    );
  } catch (err) {
    console.error("[worker] mensagem inválida em order.delivered → DLQ", err);
    span?.setAttribute("order.outcome", "invalid");
    channel.nack(msg, false, false);
    return;
  }
  span?.setAttribute("order.id", message.orderId);

  try {
    const delivered = await markDelivered(
      message.orderId,
      new Date(message.deliveredAt),
    );
    span?.setAttribute("order.outcome", delivered ? "delivered" : "ignored");
    channel.ack(msg); // duplicada ou pedido desconhecido também é ack: não há o que fazer
  } catch (err) {
    console.error(
      `[worker] erro ao marcar o pedido ${message.orderId} como entregue`,
      err,
    );
    await sleep(1000);
    channel.nack(msg, false, true);
  }
}

export async function markDelivered(orderId: number, deliveredAt: Date) {
  return db.transaction(async (tx) => {
    const [order] = await tx
      .update(orders)
      .set({ status: "delivered" })
      .where(and(eq(orders.id, orderId), eq(orders.status, "shipped")))
      .returning({ id: orders.id });
    if (!order) return false;

    // A hora do FATO (quando a transportadora entregou), não a hora em que o worker processou
    await tx
      .insert(orderEvents)
      .values({ orderId, status: "delivered", createdAt: deliveredAt });
    return true;
  });
}
