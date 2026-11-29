const PAYMENT_URL = process.env.PAYMENT_URL ?? "http://localhost:8081";
const PAYMENT_TIMEOUT_MS = Number(process.env.PAYMENT_TIMEOUT_MS ?? 3000);

export type ChargeOutcome =
  | { kind: "approved"; chargeId: string }
  | { kind: "declined"; declineCode: string } // 402: permanente
  | { kind: "retry"; reason: string } // 409, 5xx, timeout, rede: temporária
  | { kind: "rejected"; status: number }; // outro 4xx: bug de contrato

type OrderToCharge = { id: number; totalCents: number; cardLast4: string };

export async function chargeOrder(
  order: OrderToCharge,
): Promise<ChargeOutcome> {
  let response: Response;
  try {
    // fetch é instrumentado (undici): o traceparent vai junto, e o payment entra no mesmo trace
    response = await fetch(`${PAYMENT_URL}/charges`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        // chave DERIVADA do negócio: cada pedido tem exatamente uma cobrança
        "idempotency-key": `order-${order.id}`,
      },
      body: JSON.stringify({
        orderId: order.id,
        amountCents: order.totalCents,
        cardLast4: order.cardLast4,
      }),
      signal: AbortSignal.timeout(PAYMENT_TIMEOUT_MS),
    });
  } catch (error) {
    // TimeoutError (desistimos de esperar) ou erro de rede (payment fora do ar)
    return {
      kind: "retry",
      reason: error instanceof Error ? error.name : "network_error",
    };
  }

  if (response.status === 201) {
    const charge = (await response.json()) as { id: string };
    return { kind: "approved", chargeId: charge.id };
  }
  if (response.status === 402) {
    const charge = (await response.json()) as { declineCode: string | null };
    return { kind: "declined", declineCode: charge.declineCode ?? "unknown" };
  }
  if (response.status === 409 || response.status >= 500) {
    return { kind: "retry", reason: `http_${response.status}` };
  }
  return { kind: "rejected", status: response.status };
}
