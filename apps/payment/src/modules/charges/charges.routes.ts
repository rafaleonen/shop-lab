import type { FastifyInstance } from "fastify";
import { createChargeSchema, idempotencyKeySchema } from "./charges.schemas.ts";
import { createCharge, listCharges } from "./charges.service.ts";

export async function chargesRoutes(app: FastifyInstance) {
  app.post("/", async (request, reply) => {
    const idempotencyKey = idempotencyKeySchema.parse(
      request.headers["idempotency-key"],
    );
    const input = createChargeSchema.parse(request.body);

    const { statusCode, charge, replayed } = await createCharge(
      idempotencyKey,
      input,
    );

    if (replayed) reply.header("idempotent-replayed", "true");
    // o replay devolve o MESMO status: aqui o status é o resultado do pagamento
    return reply.code(statusCode).send(charge);
  });

  // inspeção: as cobranças finalizadas
  app.get("/", async () => listCharges());
}
