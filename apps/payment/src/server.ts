import Fastify from "fastify";
import { ZodError } from "zod";
import { chargesRoutes } from "./modules/charges/charges.routes.ts";

const app = Fastify({ logger: true });

// mesmo contrato de erro da API: ZodError → 400, senão statusCode ?? 500
app.setErrorHandler((error, request, reply) => {
  if (error instanceof ZodError) {
    return reply
      .code(400)
      .send({ message: "Dados inválidos", issues: error.issues });
  }
  const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
  if (statusCode >= 500 && statusCode !== 503) request.log.error(error); // 503 é simulado, não é bug
  return reply.code(statusCode).send({ message: (error as Error).message });
});

app.get("/health", async () => ({ status: "ok" }));
await app.register(chargesRoutes, { prefix: "/charges" });

await app.listen({ host: "0.0.0.0", port: Number(process.env.PORT ?? 8081) });
