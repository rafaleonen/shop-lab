import type { FastifyInstance } from "fastify";
import {
  createProductSchema,
  updateProductSchema,
  idParamsSchema,
  popularProductsQuerySchema,
  restockSchema,
  idempotencyKeySchema,
} from "@shop/shared";
import { requireAdmin } from "../../plugins/current-user.ts";
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  rebuildPopularity,
  listPopularProducts,
  restockProduct,
} from "./products.service.ts";

export async function productsRoutes(app: FastifyInstance) {
  app.get("/", async () => listProducts());

  app.get("/:id", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    return getProduct(id);
  });

  app.post("/:id/restock", { preHandler: requireAdmin }, async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const { quantity } = restockSchema.parse(request.body);

    const idempotencyKey = idempotencyKeySchema.parse(
      request.headers["idempotency-key"],
    );

    return restockProduct(id, quantity, idempotencyKey);
  });

  app.post("/", { preHandler: requireAdmin }, async (request, reply) => {
    const input = createProductSchema.parse(request.body);
    const product = await createProduct(input);
    return reply.code(201).send(product);
  });

  app.put("/:id", { preHandler: requireAdmin }, async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const input = updateProductSchema.parse(request.body);
    return updateProduct(id, input);
  });

  app.delete("/:id", { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    await deleteProduct(id);
    return reply.code(204).send();
  });

  app.get("/popular", async (request) => {
    const { limit } = popularProductsQuerySchema.parse(request.query);
    return listPopularProducts(limit);
  });

  // Reconstrói o ranking a partir do banco (útil depois do db:seed)
  app.post(
    "/popular/rebuild",
    { preHandler: requireAdmin },
    async (_request, reply) => {
      await rebuildPopularity();
      return reply.code(204).send();
    },
  );
}
