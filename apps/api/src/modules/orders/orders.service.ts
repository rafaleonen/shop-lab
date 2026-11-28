import {
  db,
  orders,
  orderItems,
  products,
  eq,
  asc,
  desc,
  inArray,
  sql,
} from "@shop/db";
import type { CreateOrderInput } from "@shop/shared";
import { httpError } from "../../errors/http-error";
import {
  incrementPopularity,
  invalidateProducts,
} from "../products/products.service";

type OrderUser = { id: number; role: "customer" | "admin" };

// O que o GET devolve: o pedido, quem comprou e os itens com o nome do produto
const orderWith = {
  user: { columns: { id: true, name: true } },
  items: { with: { product: { columns: { id: true, name: true } } } },
} as const;

export async function createOrder(userId: number, input: CreateOrderInput) {
  // 1. Junta itens repetidos: [{p1, 2}, {p1, 1}] → {p1: 3}
  const quantities = new Map<number, number>();
  for (const item of input.items) {
    quantities.set(
      item.productId,
      (quantities.get(item.productId) ?? 0) + item.quantity,
    );
  }
  const productIds = [...quantities.keys()];

  const orderId = await db.transaction(async (tx) => {
    // 2. Lê e TRAVA os produtos até o fim da transação.
    //    Ordenar por id faz dois pedidos travarem as linhas na mesma ordem (evita deadlock).
    const rows = await tx
      .select()
      .from(products)
      .where(inArray(products.id, productIds))
      .orderBy(asc(products.id))
      .for("update");

    // 3. Valida: todos existem? Tem estoque?
    for (const id of productIds) {
      const product = rows.find((p) => p.id === id);
      if (!product) throw httpError(404, `Produto ${id} não encontrado`);

      const quantity = quantities.get(id)!;
      if (product.stock < quantity) {
        throw httpError(
          409,
          `Estoque insuficiente para "${product.name}" (disponível: ${product.stock})`,
        );
      }
    }

    // 4. O preço vem do BANCO, nunca do body. Senão o cliente escolheria quanto pagar.
    const items = rows.map((product) => ({
      productId: product.id,
      quantity: quantities.get(product.id)!,
      unitPriceCents: product.priceCents, // congela o preço do momento da compra
    }));
    const totalCents = items.reduce(
      (sum, i) => sum + i.unitPriceCents * i.quantity,
      0,
    );

    // 5. Grava o pedido e os itens
    const [order] = await tx
      .insert(orders)
      .values({ userId, totalCents, status: "completed" }) // passo 9: "pending" + publicar na fila
      .returning({ id: orders.id });

    await tx
      .insert(orderItems)
      .values(items.map((i) => ({ ...i, orderId: order!.id })));

    // 6. Baixa o estoque. "stock - X" é calculado pelo Postgres, não pelo JS.
    for (const item of items) {
      await tx
        .update(products)
        .set({ stock: sql`${products.stock} - ${item.quantity}` })
        .where(eq(products.id, item.productId));
    }
    // Passo 8: o estoque mudou → invalidar o cache desses produtos (depois do commit)

    return order!.id;
  }); // ← COMMIT aqui. Se algo lançou erro lá dentro → ROLLBACK

  // Invalida apenas depois do COMMIT
  await Promise.all([
    invalidateProducts(productIds),
    incrementPopularity(quantities),
  ]);

  return getOrderById(orderId);
}

export async function listOrders(user: OrderUser) {
  return db.query.orders.findMany({
    where: user.role === "admin" ? undefined : eq(orders.userId, user.id),
    orderBy: [desc(orders.createdAt)],
    with: orderWith,
  });
}

export async function getOrder(id: number, user: OrderUser) {
  const order = await getOrderById(id);
  if (user.role !== "admin" && order.userId !== user.id) {
    throw httpError(403, "Este pedido não é seu");
  }
  return order;
}

async function getOrderById(id: number) {
  const order = await db.query.orders.findFirst({
    where: eq(orders.id, id),
    with: orderWith,
  });
  if (!order) throw httpError(404, `Pedido ${id} não encontrado`);
  return order;
}
