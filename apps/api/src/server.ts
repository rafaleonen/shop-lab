import Fastify from "fastify";
import { ZodError } from "@shop/shared";
import { usersRoutes } from "./modules/users/users.routes";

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

await app.register(usersRoutes, { prefix: "/users" });

const port = Number(process.env.PORT ?? 8080);
await app.listen({ port, host: "0.0.0.0" });
