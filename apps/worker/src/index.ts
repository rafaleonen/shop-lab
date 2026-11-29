import { QUEUES } from "@shop/shared";
import { handleOrderCreated } from "./handlers/process-payment.ts";
import { connectRabbit } from "./lib/rabbit.ts";

const PREFETCH = Number(process.env.WORKER_PREFETCH ?? 5);

const channel = await connectRabbit();
await channel.prefetch(PREFETCH); // até N pedidos sendo processados ao mesmo tempo

await channel.consume(QUEUES.ORDER_CREATED, (msg) => {
  if (!msg) return; // consumer cancelado pelo broker (ex.: fila apagada)
  handleOrderCreated(channel, msg).catch((error) => {
    // só chega aqui se o próprio canal falhar (ack/publish); sem ack, a mensagem volta sozinha
    console.error("[worker] falha ao finalizar mensagem", error);
  });
});

console.log(
  `[worker] consumindo ${QUEUES.ORDER_CREATED} (prefetch ${PREFETCH})`,
);
