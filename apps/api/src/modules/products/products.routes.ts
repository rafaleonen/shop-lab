import type { FastifyInstance } from "fastify";
import {
  createProductSchema,
  updateProductSchema,
  idParamsSchema,
} from "@shop/shared";
import { requireAdmin } from "../../plugins/current-user";
import {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
} from "./products.service";

export async function productsRoutes(app: FastifyInstance) {
  app.get("/", async () => listProducts());

  app.get("/:id", async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    return getProduct(id);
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
}
