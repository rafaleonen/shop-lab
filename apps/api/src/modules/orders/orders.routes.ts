import type { FastifyInstance } from "fastify";
import { createOrderSchema, idParamsSchema } from "@shop/shared";
import { getUser } from "../../plugins/current-user";
import { createOrder, listOrders, getOrder } from "./orders.service";

export async function ordersRoutes(app: FastifyInstance) {
  app.post("/", async (request, reply) => {
    const user = getUser(request); // primeiro quem é, depois o que mandou
    const input = createOrderSchema.parse(request.body);
    const order = await createOrder(user.id, input);
    return reply.code(201).send(order);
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
}
