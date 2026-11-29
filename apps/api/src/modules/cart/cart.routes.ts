import type { FastifyInstance } from "fastify";
import {
  addCartItemSchema,
  cartItemParamsSchema,
  checkoutCartSchema,
  idempotencyKeySchema,
  updateCartItemSchema,
} from "@shop/shared";
import { getUser } from "../../plugins/current-user";
import { getOrder } from "../orders/orders.service";
import {
  addItem,
  checkoutCart,
  clearCart,
  getCart,
  getCartCount,
  removeItem,
  setItem,
} from "./cart.service";

export async function cartRoutes(app: FastifyInstance) {
  app.get("/", async (request) => getCart(getUser(request).id));

  app.get("/count", async (request) => ({
    count: await getCartCount(getUser(request).id),
  }));

  app.post("/items", async (request) => {
    const { productId, quantity } = addCartItemSchema.parse(request.body);
    return addItem(getUser(request).id, productId, quantity);
  });

  app.put("/items/:productId", async (request) => {
    const { productId } = cartItemParamsSchema.parse(request.params);
    const { quantity } = updateCartItemSchema.parse(request.body);
    return setItem(getUser(request).id, productId, quantity);
  });

  app.delete("/items/:productId", async (request) => {
    const { productId } = cartItemParamsSchema.parse(request.params);
    return removeItem(getUser(request).id, productId);
  });

  app.delete("/", async (request, reply) => {
    await clearCart(getUser(request).id);
    return reply.code(204).send();
  });

  app.post("/checkout", async (request, reply) => {
    const user = getUser(request);
    const { cardLast4 } = checkoutCartSchema.parse(request.body);
    const idempotencyKey = idempotencyKeySchema.parse(
      request.headers["idempotency-key"],
    );

    const { orderId, replayed } = await checkoutCart(
      user.id,
      cardLast4,
      idempotencyKey,
    );
    const order = await getOrder(orderId, user); // ← como a sua rota de pedidos já chama

    if (replayed) reply.header("idempotent-replayed", "true");
    return reply.code(replayed ? 200 : 201).send(order);
  });
}
