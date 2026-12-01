import { QUEUES } from "./contract";
import { startDeliveryLoop } from "./services/delivery-loop";
import { handleOrderShipped } from "./handlers/order-shipped";
import { connectRabbit } from "./lib/rabbit";

const channel = await connectRabbit();
await channel.prefetch(10);

await channel.consume(QUEUES.ORDER_SHIPPED, (msg) => {
  if (!msg) return;
  void handleOrderShipped(channel, msg).catch((err) =>
    console.error("[delivery] erro inesperado no consumer", err),
  );
});

startDeliveryLoop(channel);
console.log(
  `[delivery ${process.pid}] consumindo ${QUEUES.ORDER_SHIPPED}; loop a cada 10 s`,
);
