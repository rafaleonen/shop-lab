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
  type OrderShippedMessage,
} from "@shop/shared";
import { httpError } from "../../errors/http-error.ts";
import {
  emitOrderEvent,
  publish,
  publishOrderEvent,
} from "../../lib/rabbit.ts";
import type { FastifyBaseLogger } from "fastify";
import { trace } from "@opentelemetry/api";

type OrderUser = { id: number; role: "customer" | "admin" };
type CreateOrderResult =
  | { orderId: number; replayed: true }
  | { orderId: number; replayed: false; createdAt: Date };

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

      const [event] = await tx
        .insert(orderEvents)
        .values({ orderId, status: "pending" })
        .returning({ createdAt: orderEvents.createdAt });

      return { orderId, replayed: false, createdAt: event!.createdAt };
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

    try {
      await publishOrderEvent({
        orderId: result.orderId,
        userId,
        status: "pending",
        at: result.createdAt.toISOString(),
      });
    } catch (err) {
      console.error(
        `[order-events] falha ao publicar order.pending do pedido ${result.orderId}`,
        err,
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

export async function shipOrder(orderId: number, log: FastifyBaseLogger) {
  const span = trace.getActiveSpan();
  span?.setAttribute("order.id", orderId);

  const shipped = await db.transaction(async (tx) => {
    // 1. A transição é a trava: só um envio concorrente acha a linha em 'paid'
    const [order] = await tx
      .update(orders)
      .set({ status: "shipped" })
      .where(and(eq(orders.id, orderId), eq(orders.status, "paid")))
      .returning({ id: orders.id, userId: orders.userId });
    if (!order) return null;

    // 2. Itens em ordem de product_id (mesma ordem do createOrder → sem deadlock)
    const items = await tx
      .select({
        productId: orderItems.productId,
        quantity: orderItems.quantity,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.productId));

    // 3. Baixa física: UPDATE atômico, sem decisão → sem SELECT antes
    for (const item of items) {
      await tx
        .update(inventory)
        .set({
          onHand: sql`${inventory.onHand} - ${item.quantity}`,
          reserved: sql`${inventory.reserved} - ${item.quantity}`,
        })
        .where(eq(inventory.productId, item.productId));
    }

    // 4. Ledger + linha do tempo (pedido sempre tem ≥ 1 item, então o insert nunca é vazio)
    await tx.insert(stockMovements).values(
      items.map((item) => ({
        productId: item.productId,
        orderId,
        type: "ship" as const,
        quantity: item.quantity,
      })),
    );
    const [event] = await tx
      .insert(orderEvents)
      .values({ orderId, status: "shipped" })
      .returning({ createdAt: orderEvents.createdAt });
    return { userId: order.userId, at: event!.createdAt };
  });

  if (!shipped) {
    // Nenhuma linha: o pedido não existe ou não estava 'paid'. Uma leitura simples escolhe a mensagem.
    const current = await db.query.orders.findFirst({
      where: eq(orders.id, orderId),
      columns: { status: true },
    });
    span?.setAttribute(
      "order.ship_outcome",
      current ? "conflict" : "not_found",
    );
    if (!current) throw httpError(404, "Pedido não encontrado");
    throw httpError(
      409,
      `Só pedidos pagos podem ser enviados (status atual: ${current.status})`,
    );
  }

  span?.setAttribute("order.ship_outcome", "shipped");

  // Depois do COMMIT, só se a transição aconteceu
  try {
    const message: OrderShippedMessage = { orderId };
    await publish(QUEUES.ORDER_SHIPPED, message); // ← mesma assinatura que o createOrder usa
  } catch (err) {
    log.error({ err, orderId }, "Falha ao publicar order.shipped");
  }

  await emitOrderEvent(
    {
      orderId,
      userId: shipped.userId,
      status: "shipped",
      at: shipped.at.toISOString(),
    },
    log,
  );
}
