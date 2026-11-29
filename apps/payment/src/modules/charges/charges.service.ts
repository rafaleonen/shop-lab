import { randomUUID } from "node:crypto";
import { trace } from "@opentelemetry/api";
import { httpError } from "../../errors/http-error.ts";
import type { CreateChargeInput } from "./charges.schemas.ts";

export type Charge = {
  id: string;
  orderId: number;
  amountCents: number;
  cardLast4: string;
  status: "approved" | "declined";
  declineCode: string | null;
  createdAt: string;
};

export type ChargeResult = {
  statusCode: 201 | 402;
  charge: Charge;
  replayed: boolean;
};

// estado de cada Idempotency-Key.
// Simplificação consciente: memória de UMA instância. Um gateway real guarda isto num banco.
type Entry =
  | { state: "processing"; fingerprint: string }
  | {
      state: "done";
      fingerprint: string;
      statusCode: 201 | 402;
      charge: Charge;
    };

const entries = new Map<string, Entry>();
const attempts = new Map<string, number>(); // tentativas PROCESSADAS por chave (para o 0003)

const MIN_LATENCY_MS = 200;
const MAX_LATENCY_MS = 1500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const randomBetween = (min: number, max: number) =>
  min + Math.floor(Math.random() * (max - min + 1));

type Decision =
  | { outcome: "approved" }
  | { outcome: "declined"; declineCode: string }
  | { outcome: "unavailable" };

// a regra dos cartões de teste é do gateway
function decide(cardLast4: string, attempt: number): Decision {
  switch (cardLast4) {
    case "0001":
      return { outcome: "approved" };
    case "0002":
      return { outcome: "declined", declineCode: "insufficient_funds" };
    case "0003":
      return attempt <= 2
        ? { outcome: "unavailable" }
        : { outcome: "approved" };
    case "0004":
      return { outcome: "unavailable" };
    default:
      return { outcome: "declined", declineCode: "card_not_supported" };
  }
}

export async function createCharge(
  idempotencyKey: string,
  input: CreateChargeInput,
): Promise<ChargeResult> {
  const span = trace.getActiveSpan();
  // "impressão digital" da requisição: a mesma chave precisa vir com os mesmos dados
  const fingerprint = JSON.stringify([
    input.orderId,
    input.amountCents,
    input.cardLast4,
  ]);

  // 1. verifica e marca a chave SEM await no meio: no Node, nada roda entre estas linhas
  const existing = entries.get(idempotencyKey);
  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      throw httpError(422, "Idempotency-Key já usada com outros dados");
    }
    if (existing.state === "processing") {
      throw httpError(
        409,
        "Já existe uma cobrança em andamento com esta Idempotency-Key",
      );
    }
    span?.setAttribute("payment.replayed", true);
    return {
      statusCode: existing.statusCode,
      charge: existing.charge,
      replayed: true,
    };
  }
  entries.set(idempotencyKey, { state: "processing", fingerprint });

  try {
    // 2. "conversa com o banco emissor do cartão"
    await sleep(randomBetween(MIN_LATENCY_MS, MAX_LATENCY_MS));

    const attempt = (attempts.get(idempotencyKey) ?? 0) + 1;
    attempts.set(idempotencyKey, attempt);

    const decision = decide(input.cardLast4, attempt);
    span?.setAttributes({
      "payment.card_last4": input.cardLast4,
      "payment.attempt": attempt,
      "payment.outcome": decision.outcome,
      "payment.replayed": false,
    });

    // 3. falha temporária: NADA é guardado, então a mesma chave pode tentar de novo
    if (decision.outcome === "unavailable") {
      throw httpError(503, "Gateway temporariamente indisponível");
    }

    // 4. resultado final (aprovado ou recusado): guardado para os replays
    const charge: Charge = {
      id: `ch_${randomUUID()}`,
      orderId: input.orderId,
      amountCents: input.amountCents,
      cardLast4: input.cardLast4,
      status: decision.outcome,
      declineCode:
        decision.outcome === "declined" ? decision.declineCode : null,
      createdAt: new Date().toISOString(),
    };
    const statusCode = decision.outcome === "approved" ? 201 : 402;

    entries.set(idempotencyKey, {
      state: "done",
      fingerprint,
      statusCode,
      charge,
    });
    return { statusCode, charge, replayed: false };
  } catch (error) {
    // 503 ou qualquer erro inesperado: libera a chave para uma nova tentativa
    if (entries.get(idempotencyKey)?.state === "processing") {
      entries.delete(idempotencyKey);
    }
    throw error;
  }
}

export function listCharges(): Charge[] {
  return [...entries.values()].flatMap((entry) =>
    entry.state === "done" ? [entry.charge] : [],
  );
}
