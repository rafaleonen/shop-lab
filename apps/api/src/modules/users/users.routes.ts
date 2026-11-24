import type { FastifyInstance } from "fastify";
import { listUsers } from "./users.service";

export async function usersRoutes(app: FastifyInstance) {
  app.get("/", async () => listUsers());
}
