import { db, products, eq, asc } from "@shop/db";
import type { CreateProductInput, UpdateProductInput } from "@shop/shared";
import { httpError } from "../../errors/http-error";
import { redis, getOrSet } from "../../lib/redis";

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

export async function listProducts() {
  return db.select().from(products).orderBy(asc(products.id));
}

export async function getProduct(id: number) {
  // A busca no banco virou a função que só roda no miss
  return getOrSet(productCacheKey(id), PRODUCT_TTL_SECONDS, async () => {
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1);
    if (!product) throw httpError(404, `Produto ${id} não encontrado`);
    return product;
  });
}

export async function createProduct(input: CreateProductInput) {
  // Produto novo não está no cache, então não há o que invalidar
  const [product] = await db.insert(products).values(input).returning();
  return product;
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
}

// 23503 = foreign_key_violation no Postgres.
// Dependendo da versão, o Drizzle embrulha o erro do pg e o código fica em `cause`.
function pgErrorCode(error: unknown): string | undefined {
  const e = error as { code?: string; cause?: { code?: string } } | undefined;
  return e?.code ?? e?.cause?.code;
}
