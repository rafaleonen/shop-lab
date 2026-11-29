import Fastify from "fastify";
import { getChannel } from "./lib/rabbit.ts";
import { ZodError } from "@shop/shared";
import { usersRoutes } from "./modules/users/users.routes.ts";
import { currentUserPlugin } from "./plugins/current-user.ts";
import { productsRoutes } from "./modules/products/products.routes.ts";
import { ordersRoutes } from "./modules/orders/orders.routes.ts";
import { cartRoutes } from "./modules/cart/cart.routes";

const app = Fastify({ logger: true });

// Erros de validação viram 400; o resto vira 500 (ou o statusCode do erro)
app.setErrorHandler((error: any, request, reply) => {
  if (error instanceof ZodError) {
    return reply
      .status(400)
      .send({ message: "Dados inválidos", issues: error.issues });
  }
  request.log.error(error);
  return reply
    .status(error.statusCode ?? 500)
    .send({ message: error.message ?? "Erro interno" });
});

app.get("/health", async () => ({ status: "ok" }));

await app.register(currentUserPlugin);
await app.register(usersRoutes, { prefix: "/users" });
await app.register(productsRoutes, { prefix: "/products" });
await app.register(ordersRoutes, { prefix: "/orders" });
await app.register(cartRoutes, { prefix: "/cart" });

await getChannel();

const port = Number(process.env.PORT ?? 8080);
await app.listen({ port, host: "0.0.0.0" });
