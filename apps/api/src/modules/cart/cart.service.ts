import {
  and,
  db,
  eq,
  inArray,
  inventory,
  orders,
  products,
  sql,
} from "@shop/db";
import {
  CART_TTL_SECONDS,
  MAX_CART_ITEM_QUANTITY,
  cartKey,
  type CartItem,
  type CartView,
  type TestCard,
} from "@shop/shared";
import { httpError } from "../../errors/http-error";
import { redis } from "../../lib/redis"; // ← o client que o passo 8 já exporta
import { createOrder } from "../orders/orders.service";

// ---------- Redis: aqui ele é a FONTE DA VERDADE, então não há fallback ----------

function cartUnavailable(error: unknown) {
  console.error("[cart] Redis indisponível", error);
  return httpError(503, "Carrinho indisponível no momento");
}

async function readCart(userId: number): Promise<Map<number, number>> {
  let raw: Record<string, string>;
  try {
    raw = await redis.hgetall(cartKey(userId));
  } catch (error) {
    throw cartUnavailable(error);
  }
  return new Map(
    Object.entries(raw).map(([productId, quantity]) => [
      Number(productId),
      Number(quantity),
    ]),
  );
}

export async function getCartCount(userId: number): Promise<number> {
  try {
    const quantities = await redis.hvals(cartKey(userId));
    return quantities.reduce((sum, quantity) => sum + Number(quantity), 0);
  } catch (error) {
    throw cartUnavailable(error);
  }
}

// ---------- estoque e preço: sempre ao vivo, do Postgres ----------

type ProductInfo = {
  id: number;
  name: string;
  priceCents: number;
  available: number;
};

async function loadProducts(
  productIds: number[],
): Promise<Map<number, ProductInfo>> {
  if (productIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      priceCents: products.priceCents,
      available: sql<number>`coalesce(${inventory.onHand} - ${inventory.reserved}, 0)`,
    })
    .from(products)
    .leftJoin(inventory, eq(inventory.productId, products.id))
    .where(inArray(products.id, productIds));
  return new Map(rows.map((row) => [row.id, row]));
}

// verificação SUAVE: protege a experiência, não garante nada (o checkout garante)
async function assertCanHold(productId: number, quantity: number) {
  const product = (await loadProducts([productId])).get(productId);
  if (!product) throw httpError(404, "Produto não encontrado");
  if (product.available < quantity) {
    throw httpError(
      409,
      `Só há ${product.available} unidade(s) de "${product.name}" disponível(is)`,
    );
  }
}

// ---------- leitura ----------

export async function getCart(userId: number): Promise<CartView> {
  const quantities = await readCart(userId);
  const catalog = await loadProducts([...quantities.keys()]);

  const items: CartItem[] = [...quantities]
    .map(([productId, quantity]): CartItem => {
      const product = catalog.get(productId);
      if (!product) {
        // apagado depois de entrar no carrinho
        return {
          productId,
          name: null,
          priceCents: null,
          quantity,
          available: 0,
          subtotalCents: 0,
          issue: "unavailable",
        };
      }
      const issue =
        product.available === 0
          ? "out_of_stock"
          : product.available < quantity
            ? "insufficient_stock"
            : null;
      return {
        productId,
        name: product.name,
        priceCents: product.priceCents,
        quantity,
        available: product.available,
        subtotalCents: product.priceCents * quantity,
        issue,
      };
    })
    .sort((a, b) => a.productId - b.productId);

  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    totalCents: items.reduce((sum, item) => sum + item.subtotalCents, 0),
    canCheckout: items.length > 0 && items.every((item) => item.issue === null),
  };
}

// ---------- escrita ----------

// incrementa (botão "Adicionar ao carrinho")
export async function addItem(
  userId: number,
  productId: number,
  quantity: number,
): Promise<CartView> {
  const key = cartKey(userId);

  let current: number;
  try {
    current = Number((await redis.hget(key, String(productId))) ?? 0);
  } catch (error) {
    throw cartUnavailable(error);
  }

  const next = current + quantity;
  if (next > MAX_CART_ITEM_QUANTITY) {
    throw httpError(
      409,
      `Máximo de ${MAX_CART_ITEM_QUANTITY} unidades por produto`,
    );
  }
  await assertCanHold(productId, next); // confere o TOTAL que ficará no carrinho

  try {
    // MULTI: incremento e renovação do TTL juntos
    await redis
      .multi()
      .hincrby(key, String(productId), quantity)
      .expire(key, CART_TTL_SECONDS)
      .exec();
  } catch (error) {
    throw cartUnavailable(error);
  }
  return getCart(userId);
}

// define a quantidade (página do carrinho): absoluto → idempotente
export async function setItem(
  userId: number,
  productId: number,
  quantity: number,
): Promise<CartView> {
  await assertCanHold(productId, quantity);
  const key = cartKey(userId);
  try {
    await redis
      .multi()
      .hset(key, String(productId), quantity)
      .expire(key, CART_TTL_SECONDS)
      .exec();
  } catch (error) {
    throw cartUnavailable(error);
  }
  return getCart(userId);
}

export async function removeItem(
  userId: number,
  productId: number,
): Promise<CartView> {
  try {
    await redis.hdel(cartKey(userId), String(productId));
  } catch (error) {
    throw cartUnavailable(error);
  }
  return getCart(userId);
}

export async function clearCart(userId: number): Promise<void> {
  try {
    await redis.del(cartKey(userId));
  } catch (error) {
    throw cartUnavailable(error);
  }
}

// ---------- checkout ----------

export async function checkoutCart(
  userId: number,
  cardLast4: TestCard,
  idempotencyKey?: string,
) {
  // 1. replay ANTES de ler o carrinho: o 1º checkout pode já ter limpado o carrinho
  if (idempotencyKey) {
    const existing = await db.query.orders.findFirst({
      where: and(
        eq(orders.userId, userId),
        eq(orders.idempotencyKey, idempotencyKey),
      ),
      columns: { id: true },
    });
    if (existing) return { orderId: existing.id, replayed: true };
  }

  const quantities = await readCart(userId);
  if (quantities.size === 0) throw httpError(409, "Carrinho vazio");

  // 2. a verificação DE VERDADE: FOR UPDATE, 404/409, reserva, publish (tudo do passo 10/12)
  const result = await createOrder(
    userId,
    {
      items: [...quantities].map(([productId, quantity]) => ({
        productId,
        quantity,
      })),
      cardLast4,
    },
    idempotencyKey,
  );

  // 3. depois do COMMIT: tira só o que foi comprado (itens adicionados em outra aba ficam)
  if (!result.replayed) {
    try {
      await redis.hdel(cartKey(userId), ...[...quantities.keys()].map(String));
    } catch (error) {
      // o pedido existe; um carrinho que não foi limpo é um incômodo, não um erro
      console.error(
        `[cart] pedido ${result.orderId} criado, mas o carrinho não foi limpo`,
        error,
      );
    }
  }
  return result;
}
