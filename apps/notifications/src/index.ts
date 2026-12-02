import { BINDING_PATTERN, QUEUE } from "./contract";
import { handleOrderEvent } from "./handlers/order-event";
import { connectRabbit } from "./lib/rabbit";

const channel = await connectRabbit();
await channel.prefetch(10);

await channel.consume(QUEUE, (msg) => {
  if (!msg) return;
  void handleOrderEvent(channel, msg).catch((err) =>
    console.error("[notifications] erro inesperado no consumer", err),
  );
});

console.log(`[notifications] consumindo ${QUEUE} (binding ${BINDING_PATTERN})`);
