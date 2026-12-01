import {
  ROOT_CONTEXT,
  SpanStatusCode,
  propagation,
  trace,
} from "@opentelemetry/api";
import type { ConfirmChannel } from "amqplib";
import { QUEUES, type OrderDeliveredMessage } from "../contract";
import { publish } from "../lib/rabbit";
import { db, shipments, and, isNull, lte, sql, asc, eq } from "@shop/db";

const LOOP_INTERVAL_MS = 10_000;
const BATCH_SIZE = 20;
const tracer = trace.getTracer("delivery");

export async function deliverDueShipments(channel: ConfirmChannel) {
  return db.transaction(async (tx) => {
    // Pega até 20 entregas vencidas; linhas travadas por outra instância são PULADAS
    const due = await tx
      .select()
      .from(shipments)
      .where(
        and(
          isNull(shipments.deliveredAt),
          lte(shipments.deliverAt, sql`now()`),
        ),
      )
      .orderBy(asc(shipments.deliverAt))
      .limit(BATCH_SIZE)
      .for("update", { skipLocked: true });

    for (const shipment of due) {
      // Continua o trace do envio, salvo pelo consumer
      const parent = propagation.extract(ROOT_CONTEXT, shipment.traceContext);

      await tracer.startActiveSpan(
        "delivery.complete",
        {},
        parent,
        async (span) => {
          try {
            const deliveredAt = new Date();
            span.setAttributes({
              "order.id": shipment.orderId,
              "delivery.late_ms":
                deliveredAt.getTime() - shipment.deliverAt.getTime(),
            });

            // 1. Publica e espera o confirm…
            const message: OrderDeliveredMessage = {
              orderId: shipment.orderId,
              deliveredAt: deliveredAt.toISOString(),
            };
            await publish(channel, QUEUES.ORDER_DELIVERED, message);

            // 2. …só então marca. Se algo falhar, o rollback deixa a linha vencida para o próximo ciclo.
            await tx
              .update(shipments)
              .set({ deliveredAt })
              .where(eq(shipments.id, shipment.id));
          } catch (err) {
            span.recordException(err as Error);
            span.setStatus({ code: SpanStatusCode.ERROR });
            throw err; // derruba a transação do lote inteiro
          } finally {
            span.end();
          }
        },
      );
    }

    return due.length;
  });
}

export function startDeliveryLoop(channel: ConfirmChannel) {
  let running = false; // um ciclo nunca se sobrepõe ao anterior

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await tracer.startActiveSpan("delivery.tick", async (span) => {
        try {
          const count = await deliverDueShipments(channel);
          span.setAttribute("delivery.completed_count", count);
          if (count > 0)
            console.log(
              `[delivery ${process.pid}] ${count} entrega(s) concluída(s)`,
            );
        } finally {
          span.end();
        }
      });
    } catch (err) {
      console.error(`[delivery ${process.pid}] erro no loop`, err); // só loga; o próximo ciclo tenta de novo
    } finally {
      running = false;
    }
  };

  void tick(); // roda já no boot: entregas vencidas durante um restart saem na hora
  setInterval(() => void tick(), LOOP_INTERVAL_MS);
}
