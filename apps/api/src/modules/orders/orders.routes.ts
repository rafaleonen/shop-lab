import type { FastifyInstance } from "fastify";
import {
  createOrderSchema,
  idempotencyKeySchema,
  idParamsSchema,
} from "@shop/shared";
import { getUser, requireAdmin } from "../../plugins/current-user.ts";
import {
  createOrder,
  listOrders,
  getOrder,
  shipOrder,
} from "./orders.service.ts";

export async function ordersRoutes(app: FastifyInstance) {
  app.post("/", async (request, reply) => {
    const user = getUser(request); // primeiro quem é, depois o que mandou
    const input = createOrderSchema.parse(request.body);

    const idempotencyKey = idempotencyKeySchema.parse(
      request.headers["idempotency-key"],
    );

    const { orderId, replayed } = await createOrder(
      user.id,
      input,
      idempotencyKey,
    );
    const order = await getOrder(orderId, user);

    if (replayed) reply.header("idempotent-replayed", "true");

    return reply.code(replayed ? 200 : 201).send(order);
  });

  app.get("/", async (request) => {
    const user = getUser(request);
    return listOrders(user);
  });

  app.get("/:id", async (request) => {
    const user = getUser(request);
    const { id } = idParamsSchema.parse(request.params);
    return getOrder(id, user);
  });

  app.post("/:id/ship", { preHandler: requireAdmin }, async (request) => {
    const user = getUser(request);
    const { id } = idParamsSchema.parse(request.params);
    await shipOrder(id, request.log);
    return getOrder(id, user);
  });
}
