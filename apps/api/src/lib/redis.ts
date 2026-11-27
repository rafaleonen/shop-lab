import { Redis } from "ioredis";
import { metrics, trace } from "@opentelemetry/api";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

export const redis = new Redis(REDIS_URL, {
  // Se o Redis cair, o comando desiste rápido em vez de segurar a requisição
  maxRetriesPerRequest: 1,
});

// Sem este listener, o ioredis imprime "Unhandled error event" sem parar quando o Redis cai
redis.on("error", (error) => console.warn(`[redis] ${error.message}`));

// Métrica própria: contador de acessos ao cache, separado por resultado
const cacheRequests = metrics.getMeter("api").createCounter("cache.requests", {
  description: "Acessos ao cache, por resultado (hit, miss, error)",
});

/**
 * Cache-aside: tenta o Redis; se não tiver, executa fn(), grava com TTL e devolve.
 * Se o Redis estiver fora, simplesmente executa fn(): cache é otimização, não dependência.
 */
export async function getOrSet<T>(
  key: string,
  ttlSeconds: number,
  fn: () => Promise<T>,
): Promise<T> {
  const cacheName = key.split(":")[0] ?? key; // "product:1" → "product"

  let cached: string | null = null;
  let result: "hit" | "miss" | "error" = "miss";
  try {
    cached = await redis.get(key);
    if (cached !== null) result = "hit";
  } catch {
    result = "error";
  }

  cacheRequests.add(1, { cache: cacheName, result });
  trace.getActiveSpan()?.setAttribute("cache.hit", result === "hit");

  if (cached !== null) return JSON.parse(cached) as T;

  const value = await fn(); // se lançar erro (ex.: 404), nada é gravado

  if (result !== "error") {
    try {
      await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    } catch {
      // falhou ao gravar: tudo bem, o próximo request tenta de novo
    }
  }

  return value;
}

/*
Sobre essa função:

- O cache guarda JSON. O updatedAt entra como Date e volta do Redis
  como string. Como a resposta HTTP já seria JSON de qualquer forma,
  o cliente recebe exatamente a mesma coisa, num hit ou num miss.
  Só o tipo T "mente" um pouco do lado do servidor. Vale lembrar
  disso se um dia você usar o valor cacheado em algum cálculo com datas.

- Um 404 não é cacheado. Se o produto não existe, a fn lança o erro
  antes do set. Guardar o "não existe" também é possível, e isso se
  chama negative caching, mas aqui não vale a complexidade.

- O atributo cache.hit no span permite filtrar no Tempo só os
  requests que foram atendidos pelo cache.
*/
