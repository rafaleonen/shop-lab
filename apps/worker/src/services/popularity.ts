// popularity.ts — MOVA para cá o incrementPopularity e o Lua que você escreveu no passo 9
import { POPULAR_PRODUCTS_KEY } from "@shop/shared";
import { redis } from "../lib/redis.ts";

const INCREMENT_IF_EXISTS = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
for i = 1, #ARGV, 2 do
  redis.call('ZINCRBY', KEYS[1], ARGV[i + 1], ARGV[i])
end
return 1
`;

export async function incrementPopularity(quantities: Map<number, number>) {
  const args = [...quantities].flatMap(([productId, quantity]) => [
    String(productId),
    String(quantity),
  ]);
  try {
    await redis.eval(INCREMENT_IF_EXISTS, 1, POPULAR_PRODUCTS_KEY, ...args);
  } catch (error) {
    // o pagamento já foi confirmado no banco; o ranking é derivado e o rebuild corrige
    console.error("[popularity] falha ao incrementar o ranking", error);
  }
}
