import {
  db,
  products,
  eq,
  asc,
  orderItems,
  sql,
  inventory,
  stockMovements,
} from "@shop/db";
import type {
  CreateProductInput,
  UpdateProductInput,
  PopularProduct,
  Product,
} from "@shop/shared";
import { httpError } from "../../errors/http-error";
import { redis, getOrSet } from "../../lib/redis";
import { trace } from "@opentelemetry/api";

const PRODUCT_TTL_SECONDS = 60 * 30; // 30min
const productCacheKey = (id: number) => `product:${id}`; // Key product:id

// Usado aqui e pelo orders.service
export async function invalidateProducts(ids: number[]) {
  if (ids.length === 0) return;
  try {
    await redis.del(...ids.map(productCacheKey));
  } catch {
    // Redis fora: o TTL garante que o dado velho expira em no máximo 60s
  }
}

const availableSql = sql<number>`coalesce(${inventory.onHand} - ${inventory.reserved}, 0)`;

export async function listProducts() {
  return db
    .select({
      id: products.id,
      name: products.name,
      description: products.description,
      priceCents: products.priceCents,
      updatedAt: products.updatedAt,
      available: availableSql,
    })
    .from(products)
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .orderBy(asc(products.id));
}

async function getAvailable(productId: number): Promise<number> {
  const [row] = await db
    .select({ available: availableSql })
    .from(inventory)
    .where(eq(inventory.productId, productId));
  return row?.available ?? 0;
}

export async function getProduct(id: number) {
  // A busca no banco virou a função que só roda no miss
  const catalog = await getOrSet(
    productCacheKey(id),
    PRODUCT_TTL_SECONDS,
    async () => {
      const [product] = await db
        .select()
        .from(products)
        .where(eq(products.id, id))
        .limit(1);
      if (!product) throw httpError(404, `Produto ${id} não encontrado`);
      return product;
    },
  );

  const available = await getAvailable(id);

  return { ...catalog, available };
}

// cria o produto e o estoque na mesma transação
export async function createProduct(input: CreateProductInput) {
  const { stock, ...catalog } = input;

  const productId = await db.transaction(async (tx) => {
    // Produto novo não está no cache, então não há o que invalidar
    const [product] = await tx
      .insert(products)
      .values(catalog)
      .returning({ id: products.id });
    const id = product!.id;

    await tx.insert(inventory).values({ productId: id, onHand: stock });

    if (stock > 0) {
      await tx
        .insert(stockMovements)
        .values({ productId: id, type: "restock", quantity: stock });
    }

    return id;
  });

  return getProduct(productId);
}

// reposição de estoque
export async function restockProduct(
  id: number,
  quantity: number,
  idempotencyKey?: string,
) {
  await db.transaction(async (tx) => {
    // 1. o produto existe? (sem isso, o INSERT abaixo daria erro de FK → 500)
    const [exists] = await tx
      .select({ productId: inventory.productId })
      .from(inventory)
      .where(eq(inventory.productId, id));
    if (!exists) throw httpError(404, "Produto não encontrado");

    // 2. registra a operação PRIMEIRO: a UNIQUE é a trava entre instâncias.
    // Se outra transação estiver gravando a mesma chave, esta ESPERA ela terminar.
    const [movement] = await tx
      .insert(stockMovements)
      .values({ productId: id, type: "restock", quantity, idempotencyKey })
      .onConflictDoNothing({ target: stockMovements.idempotencyKey })
      .returning({ id: stockMovements.id });

    if (!movement) {
      // 3. chave já usada → é um replay. Confere se é a MESMA operação
      const [previous] = await tx
        .select({
          productId: stockMovements.productId,
          quantity: stockMovements.quantity,
        })
        .from(stockMovements)
        .where(eq(stockMovements.idempotencyKey, idempotencyKey!));

      if (previous?.productId !== id || previous.quantity !== quantity) {
        throw httpError(422, "Idempotency-Key já usada com outros dados");
      }

      return; // mesma operação, não soma nada
    }

    // 4. primeira vez com esta chave (ou sem chave): aplica a soma, atomicamente
    await tx
      .update(inventory)
      .set({ onHand: sql`${inventory} + ${quantity}` })
      .where(eq(inventory.productId, id));
  });

  return getProduct(id); // primeira vez ou replay: devolve o estado atual
}

export async function updateProduct(id: number, input: UpdateProductInput) {
  // O updateProductSchema é .partial(), então {} é um body válido.
  // O Drizzle lança erro num UPDATE sem campos, por isso devolvemos o produto como está.
  if (Object.keys(input).length === 0) return getProduct(id);

  const [product] = await db
    .update(products)
    .set(input) // o updatedAt é atualizado pelo $onUpdate do schema
    .where(eq(products.id, id))
    .returning();

  if (!product) throw httpError(404, `Produto ${id} não encontrado`);
  await invalidateProducts([id]); // ← Invalida cache do produto atualizado
  return product;
}

export async function deleteProduct(id: number) {
  try {
    const deleted = await db
      .delete(products)
      .where(eq(products.id, id))
      .returning({ id: products.id });

    if (deleted.length === 0)
      throw httpError(404, `Produto ${id} não encontrado`);
    // Passo 8: invalidar o cache do produto aqui
  } catch (error) {
    if (pgErrorCode(error) === "23503") {
      throw httpError(
        409,
        `Produto ${id} já está em algum pedido e não pode ser apagado`,
      );
    }
    throw error;
  }

  await invalidateProducts([id]); // Só chega aqui se apagou de verdade
  await redis.zrem(POPULAR_KEY, id).catch(() => {}); // Remove da lista
}

// 23503 = foreign_key_violation no Postgres.
// Dependendo da versão, o Drizzle embrulha o erro do pg e o código fica em `cause`.
function pgErrorCode(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } } | undefined;
  return e?.code ?? e?.cause?.code;
}

const POPULAR_KEY = "products:popular"; // Sorted Set: membro = id, score = unidades vendidas. Sem TTL.

/**
 * Script Lua: incrementa os scores SÓ SE a chave existir.
 * ARGV vem em pares: [quantidade1, id1, quantidade2, id2, ...]
 */
const INCREMENT_IF_EXISTS = `
if redis.call("EXISTS", KEYS[1]) == 0 then
  return 0
end
for i = 1, #ARGV, 2 do
  redis.call("ZINCRBY", KEYS[1], ARGV[i], ARGV[i + 1])
end
return 1
`;

// A fonte da verdade: quantas unidades de cada produto já foram vendidas.
// LEFT JOIN para incluir também quem nunca vendeu (score 0).
async function loadSalesFromDb() {
  return db
    .select({
      productId: products.id,
      sold: sql<number>`coalesce(sum(${orderItems.quantity}), 0)`.mapWith(
        Number,
      ),
    })
    .from(products)
    .leftJoin(orderItems, eq(orderItems.productId, products.id))
    .groupBy(products.id);
}

export async function rebuildPopularity() {
  const rows = await loadSalesFromDb();

  // MULTI: DEL + ZADD aplicados juntos. Ninguém lê o ranking "pela metade".
  const tx = redis.multi().del(POPULAR_KEY);
  if (rows.length > 0) {
    tx.zadd(POPULAR_KEY, ...rows.flatMap((r) => [r.sold, r.productId]));
  }
  await tx.exec();

  trace.getActiveSpan()?.setAttribute("popular.rebuilt", true);
}

export async function incrementPopularity(quantities: Map<number, number>) {
  const args = [...quantities].flatMap(([productId, quantity]) => [
    quantity,
    productId,
  ]);
  try {
    await redis.eval(INCREMENT_IF_EXISTS, 1, POPULAR_KEY, ...args);
  } catch {
    // Redis fora: quando voltar, a próxima leitura reconstrói a partir do banco
  }
}

export async function listPopularProducts(
  limit: number,
): Promise<PopularProduct[]> {
  let ranking: { productId: number; sold: number }[];

  try {
    if (!(await redis.exists(POPULAR_KEY))) {
      await rebuildPopularity();
    }

    // Do maior score para o menor, a partir de 1 (só quem vendeu), no máximo `limit`
    const raw = await redis.zrange(
      POPULAR_KEY,
      "+inf",
      1,
      "BYSCORE",
      "REV",
      "LIMIT",
      0,
      limit,
      "WITHSCORES",
    );

    // raw vem achatado: ["1", "7", "4", "3", ...] → id, score, id, score...
    ranking = [];
    for (let i = 0; i < raw.length; i += 2) {
      ranking.push({ productId: Number(raw[i]), sold: Number(raw[i + 1]) });
    }
  } catch {
    // Redis fora: calcula no banco. Mais lento, mas a página funciona.
    ranking = (await loadSalesFromDb())
      .filter((r) => r.sold > 0)
      .sort((a, b) => b.sold - a.sold)
      .slice(0, limit);
  }

  // Os dados de cada produto vêm do cache product:<id> do passo 8
  return Promise.all(
    ranking.map(async ({ productId, sold }) => {
      const product = await getProduct(productId);
      return {
        ...product,
        sold,
      };
    }),
  );
}
