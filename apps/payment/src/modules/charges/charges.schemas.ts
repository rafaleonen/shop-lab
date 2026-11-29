import { z } from "zod";

// o contrato do gateway: é DELE, não do @shop/shared
export const createChargeSchema = z.object({
  orderId: z.number().int().positive(),
  amountCents: z.number().int().positive(),
  cardLast4: z.string().regex(/^\d{4}$/, "cardLast4 deve ter 4 dígitos"),
});
export type CreateChargeInput = z.infer<typeof createChargeSchema>;

// aqui a chave é OBRIGATÓRIA: cobrança sem chave é perigosa demais
export const idempotencyKeySchema = z.string().min(3).max(255);
