import fp from "fastify-plugin";
import type { FastifyRequest } from "fastify";
import { db, users, eq } from "@shop/db";
import { httpError } from "../errors/http-error.ts";

type CurrentUser = typeof users.$inferSelect;

// Declaration merging: ensina ao TypeScript que todo request tem `user`.
declare module "fastify" {
  interface FastifyRequest {
    user: CurrentUser | null;
  }
}

export const currentUserPlugin = fp(async (app) => {
  // Declara a propriedade uma vez, para o V8 otimizar o objeto request
  app.decorateRequest("user", null);

  app.addHook("onRequest", async (request) => {
    const header = request.headers["x-user-id"];
    const id = Number(header);

    // Sem header ou com valor inválido = anônimo. As rotas públicas seguem funcionando.
    if (typeof header !== "string" || !Number.isInteger(id) || id <= 0) return;

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    request.user = user ?? null;
  });
});

// preHandlers: rodam depois do onRequest e antes do handler da rota.
export async function requireUser(request: FastifyRequest) {
  if (!request.user) {
    throw httpError(401, "Envie o header x-user-id com um usuário válido");
  }
}

export async function requireAdmin(request: FastifyRequest) {
  if (!request.user) {
    throw httpError(401, "Envie o header x-user-id com um usuário válido");
  }
  if (request.user.role !== "admin") {
    throw httpError(403, "Apenas admins podem fazer isso");
  }
}

// Para rotas que precisam do usuário em mãos: devolve o usuário ou lança 401.
// O tipo de retorno não tem null, então o TypeScript não reclama depois.
export function getUser(request: FastifyRequest): CurrentUser {
  if (!request.user) {
    throw httpError(401, "Envie o header x-user-id com um usuário válido");
  }
  return request.user;
}
