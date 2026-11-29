import { z } from "zod";

export const ROLES = ["customer", "admin"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

// ciclo de vida de um pedido de e-commerce
export const ORDER_STATUSES = [
  "pending",
  "paid",
  "payment_failed",
  "shipped",
  "delivered",
] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const SOLD_ORDER_STATUSES = [
  "paid",
  "shipped",
  "delivered",
] as const satisfies readonly OrderStatus[];

// tipos de movimentação do livro-caixa de estoque
export const STOCK_MOVEMENT_TYPES = [
  "restock",
  "reserve",
  "release",
  "ship",
] as const;
export const stockMovementTypeSchema = z.enum(STOCK_MOVEMENT_TYPES);
export type StockMovementType = z.infer<typeof stockMovementTypeSchema>;

// cartões de teste (o gateway do passo 11 reage a cada um)
export const TEST_CARDS = ["0001", "0002", "0003", "0004"] as const;
export const testCardSchema = z.enum(TEST_CARDS);
export type TestCard = z.infer<typeof testCardSchema>;

export const TEST_CARD_LABELS: Record<TestCard, string> = {
  "0001": "Aprovado",
  "0002": "Recusado (sem saldo)",
  "0003": "Gateway instável (aprova na 3ª tentativa)",
  "0004": "Gateway fora do ar",
};
