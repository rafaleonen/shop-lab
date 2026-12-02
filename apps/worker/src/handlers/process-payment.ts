import type { ConfirmChannel, ConsumeMessage } from "amqplib";
import { trace } from "@opentelemetry/api";
import {
  and,
  asc,
  db,
  eq,
  inventory,
  orderEvents,
  orderItems,
  orders,
  sql,
  stockMovements,
} from "@shop/db";
import {
  ATTEMPTS_HEADER,
  MAX_ORDER_ATTEMPTS,
  QUEUES,
  orderCreatedMessageSchema,
} from "@shop/shared";
import { chargeOrder } from "../services/payment-client.ts";
import { incrementPopularity } from "../services/popularity.ts";
import { publishOrderEvent } from "../lib/rabbit.ts";

type Outcome = "done" | "retry" | "dead_letter";

// ---------- transições (idempotentes: só saem de pending) ----------

async function markPaid(orderId: number): Promise<void> {
  const changed = await db.transaction(async (tx) => {
    const [order] = await tx
      .update(orders)
      .set({ status: "paid" })
      .where(and(eq(orders.id, orderId), eq(orders.status, "pending")))
      .returning({ id: orders.id, userId: orders.userId });
    if (!order) return null; // outra entrega já processou

    const [event] = await tx
      .insert(orderEvents)
      .values({ orderId, status: "paid" })
      .returning({ createdAt: orderEvents.createdAt });
    return { orderId: order.id, userId: order.userId, at: event!.createdAt };
  });

  // depois do COMMIT, e só se ESTA execução fez a transição: a venda conta uma vez
  if (changed) {
    const items = await db
      .select({
        productId: orderItems.productId,
        quantity: orderItems.quantity,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));

    await incrementPopularity(
      new Map(items.map((i) => [i.productId, i.quantity])),
    );

    try {
      await publishOrderEvent({
        at: changed.at.toISOString(),
        userId: changed.userId,
        orderId: changed.orderId,
        status: "paid",
      });
    } catch (err) {
      console.error(
        `[order-events] falha ao publicar order.paid do pedido ${changed.orderId}`,
        err,
      );
    }
  }
}

// compensação: o pagamento não aconteceu, então a reserva volta para o disponível
async function markPaymentFailed(orderId: number): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(orders)
      .set({ status: "payment_failed" })
      .where(and(eq(orders.id, orderId), eq(orders.status, "pending")))
      .returning({ id: orders.id });
    if (!row) return; // já saiu de pending: NÃO devolve de novo

    // mesma ordem do createOrder (product_id): evita deadlock entre as duas transações
    const items = await tx
      .select({
        productId: orderItems.productId,
        quantity: orderItems.quantity,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.productId));

    for (const item of items) {
      await tx
        .update(inventory)
        .set({ reserved: sql`${inventory.reserved} - ${item.quantity}` })
        .where(eq(inventory.productId, item.productId));
    }

    await tx.insert(stockMovements).values(
      items.map((item) => ({
        productId: item.productId,
        orderId,
        type: "release" as const,
        quantity: item.quantity,
      })),
    );
    await tx.insert(orderEvents).values({ orderId, status: "payment_failed" });
  });
}

// ---------- regra de negócio ----------

async function processPayment(
  orderId: number,
  attempt: number,
): Promise<Outcome> {
  const span = trace.getActiveSpan();

  const order = await db.query.orders.findFirst({
    where: eq(orders.id, orderId),
    columns: { id: true, status: true, totalCents: true, cardLast4: true },
  });

  if (!order) {
    console.error(`[payment] pedido ${orderId} não existe`);
    return "dead_letter";
  }
  if (order.status !== "pending") {
    span?.setAttribute("order.outcome", "already_processed");
    return "done"; // mensagem duplicada: nada a fazer
  }

  const result = await chargeOrder(order);
  span?.setAttribute("order.outcome", result.kind);

  switch (result.kind) {
    case "approved":
      await markPaid(order.id);
      return "done";

    case "declined":
      await markPaymentFailed(order.id);
      return "done";

    case "rejected":
      console.error(
        `[payment] gateway rejeitou o pedido ${order.id} com ${result.status}`,
      );
      await markPaymentFailed(order.id);
      return "dead_letter";

    case "retry":
      if (attempt >= MAX_ORDER_ATTEMPTS) {
        console.warn(
          `[payment] pedido ${order.id}: ${attempt} tentativas esgotadas (${result.reason})`,
        );
        await markPaymentFailed(order.id);
        return "dead_letter";
      }
      console.warn(
        `[payment] pedido ${order.id}: tentativa ${attempt} falhou (${result.reason}), retry`,
      );
      return "retry";
  }
}

// ---------- integração com a fila ----------

function parseMessage(msg: ConsumeMessage) {
  try {
    return orderCreatedMessageSchema.safeParse(
      JSON.parse(msg.content.toString()),
    );
  } catch {
    return { success: false as const };
  }
}

export async function handleOrderCreated(
  channel: ConfirmChannel,
  msg: ConsumeMessage,
): Promise<void> {
  const attempt = Number(msg.properties.headers?.[ATTEMPTS_HEADER] ?? 1);
  const span = trace.getActiveSpan();
  span?.setAttribute("order.attempt", attempt);

  // 1. mensagem "veneno": nunca vai dar certo, então não adianta retry
  const parsed = parseMessage(msg);
  if (!parsed.success) {
    console.error("[payment] mensagem inválida → DLQ:", msg.content.toString());
    channel.nack(msg, false, false);
    return;
  }
  const { orderId } = parsed.data;
  span?.setAttribute("order.id", orderId);

  // 2. processa; erro inesperado (banco fora, bug) é tratado como temporário
  let outcome: Outcome;
  try {
    outcome = await processPayment(orderId, attempt);
  } catch (error) {
    console.error(
      `[payment] erro inesperado no pedido ${orderId} (tentativa ${attempt})`,
      error,
    );
    outcome = attempt >= MAX_ORDER_ATTEMPTS ? "dead_letter" : "retry";
  }

  // 3. decide o destino da mensagem
  if (outcome === "done") {
    channel.ack(msg);
  } else if (outcome === "dead_letter") {
    channel.nack(msg, false, false); // a DLX da fila manda para order.created.dlq
  } else {
    // republica ANTES do ack: na dúvida, duplicar (nunca perder)
    channel.sendToQueue(QUEUES.ORDER_CREATED_RETRY, msg.content, {
      persistent: true,
      contentType: "application/json",
      headers: { [ATTEMPTS_HEADER]: attempt + 1 },
    });
    await channel.waitForConfirms();
    channel.ack(msg);
  }
}
