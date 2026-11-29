import { z } from "zod";
import { testCardSchema } from "./enums";

export const MAX_CART_ITEM_QUANTITY = 99; // mesmo limite do createOrderSchema

export const addCartItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
});

export const cartItemParamsSchema = z.object({
  productId: z.coerce.number().int().positive(),
});

export const checkoutCartSchema = z.object({
  cardLast4: testCardSchema,
});

// motivo pelo qual um item não pode ser comprado agora
export type CartItemIssue =
  "unavailable" | "out_of_stock" | "insufficient_stock";

export type CartItem = {
  productId: number;
  name: string | null; // null se o produto foi apagado
  priceCents: number | null;
  quantity: number;
  available: number;
  subtotalCents: number;
  issue: CartItemIssue | null;
};

export type CartView = {
  items: CartItem[];
  itemCount: number; // soma das quantidades
  totalCents: number;
  canCheckout: boolean;
};
