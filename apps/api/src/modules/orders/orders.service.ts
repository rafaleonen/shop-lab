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
  inventory,
  stockMovements,
  orderEvents,
  and,
} from "@shop/db";
import {
  QUEUES,
  type CreateOrderInput,
  type OrderCreatedMessage,
} from "@shop/shared";
import { httpError } from "../../errors/http-error.ts";
import { publish } from "../../lib/rabbit.ts";

type OrderUser = { id: number; role: "customer" | "admin" };
type CreateOrderResult = { orderId: number; replayed: boolean };

// o replay só vale se for EXATAMENTE a mesma compra
function isSameOrder(
  existing: {
    cardLast4: string;
    items: { productId: number; quantity: number }[];
  },
  quantities: Map<number, number>,
  cardLast4: string,
) {
  if (existing.cardLast4 !== cardLast4) return false;
  if (existing.items.length !== quantities.size) return false;
  return existing.items.every(
    (item) => quantities.get(item.productId) === item.quantity,
  );
}

export async function createOrder(
  userId: number,
  input: CreateOrderInput,
  idempotencyKey?: string,
) {
  // Junta itens repetidos: [{1, 2}, {1, 1}] → {1 → 3}
  const quantities = new Map<number, number>();
  for (const item of input.items) {
    quantities.set(
      item.productId,
      (quantities.get(item.productId) ?? 0) + item.quantity,
    );
  }
  const productIds = [...quantities.keys()];

  const result = await db.transaction(
    async (tx): Promise<CreateOrderResult> => {
      // 1. preços do catálogo → 404 e total
      const catalog = await tx
        .select({
          id: products.id,
          name: products.name,
          priceCents: products.priceCents,
        })
        .from(products)
        .where(inArray(products.id, productIds));

      const productById = new Map(catalog.map((p) => [p.id, p]));

      let totalCents = 0;
      for (const [productId, quantity] of quantities) {
        const product = productById.get(productId);
        if (!product)
          throw httpError(404, `Produto ${productId} não encontrado`);
        totalCents += product.priceCents * quantity;
      }

      // 2. reivindica a chave criando o pedido PRIMEIRO.
      // Um duplicado concorrente espera aqui, no índice UNIQUE, e nem chega no estoque
      const [order] = await tx
        .insert(orders)
        .values({
          userId,
          status: "pending",
          totalCents,
          cardLast4: input.cardLast4,
          idempotencyKey,
        })
        .returning({ id: orders.id });

      if (!order) {
        // 3. replay: o pedido original DESTE usuário com esta chave
        const existing = await tx.query.orders.findFirst({
          where: and(
            eq(orders.userId, userId),
            eq(orders.idempotencyKey, idempotencyKey!),
          ),
          columns: { id: true, cardLast4: true },
          with: { items: { columns: { productId: true, quantity: true } } },
        });

        if (!existing || !isSameOrder(existing, quantities, input.cardLast4)) {
          throw httpError(422, "Idempotency-Key já usada com outros dados");
        }

        return { orderId: existing.id, replayed: true };
      }

      const orderId = order.id;

      // 4. trava SÓ o estoque, sempre na mesma ordem (evita deadlock), e valida
      const stock = await tx
        .select({
          productId: inventory.productId,
          onHand: inventory.onHand,
          reserved: inventory.reserved,
        })
        .from(inventory)
        .where(inArray(inventory.productId, productIds))
        .orderBy(asc(inventory.productId))
        .for("update");

      const stockById = new Map(stock.map((s) => [s.productId, s]));

      for (const [productId, quantity] of quantities) {
        const s = stockById.get(productId);

        const available = s ? s.onHand - s.reserved : 0;

        if (available < quantity) {
          const name = productById.get(productId)!.name;
          throw httpError(
            409,
            `Estoque insuficiente para "${name}" (disponível: ${available})`,
          );
        }
      }

      // 5. itens, reserva, livro-caixa e histórico, na mesma transação
      const items = [...quantities].map(([productId, quantity]) => ({
        orderId,
        productId,
        quantity,
        unitPriceCents: productById.get(productId)!.priceCents,
      }));
      await tx.insert(orderItems).values(items);

      for (const [productId, quantity] of quantities) {
        await tx
          .update(inventory)
          .set({ reserved: sql`${inventory.reserved} + ${quantity}` })
          .where(eq(inventory.productId, productId));
      }

      const movements = [...quantities].map(([productId, quantity]) => ({
        productId,
        orderId,
        type: "reserve" as const,
        quantity,
      }));
      await tx.insert(stockMovements).values(movements);

      await tx.insert(orderEvents).values({ orderId, status: "pending" });

      return { orderId, replayed: false };
    },
  );

  // depois do COMMIT, e só na primeira vez: um replay não é uma venda nova
  if (!result.replayed) {
    const message: OrderCreatedMessage = { orderId: result.orderId };
    try {
      await publish(QUEUES.ORDER_CREATED, message);
    } catch (error) {
      // dual write: o pedido existe, mas o worker não vai saber dele.
      // Fica pending. A solução de produção seria o Outbox Pattern.
      console.error(
        `[orders] pedido ${result.orderId} ficou pending: falha ao publicar`,
        error,
      );
    }
  }

  return result;
}

export async function listOrders(user: OrderUser) {
  return db.query.orders.findMany({
    where: user.role === "admin" ? undefined : eq(orders.userId, user.id),
    orderBy: [desc(orders.createdAt)],
    with: {
      user: { columns: { id: true, name: true } },
      items: { with: { product: { columns: { id: true, name: true } } } },
      events: {
        columns: { status: true, createdAt: true },
        orderBy: [asc(orderEvents.id)],
      },
    },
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
    with: {
      user: { columns: { id: true, name: true } },
      items: { with: { product: { columns: { id: true, name: true } } } },
      events: {
        columns: { status: true, createdAt: true },
        orderBy: (e, { asc }) => [asc(e.id)],
      },
    },
  });
  if (!order) throw httpError(404, `Pedido ${id} não encontrado`);
  return order;
}
