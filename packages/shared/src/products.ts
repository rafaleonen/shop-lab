import { z } from "zod";

// Formato que a API devolve
export const productSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  description: z.string(),
  priceCents: z.number().int().nonnegative(),
  stock: z.number().int().nonnegative(),
  updatedAt: z.string(), // datas chegam como string ISO no JSON
});
export type Product = z.infer<typeof productSchema>;

// Body do POST /products
export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).default(""),
  priceCents: z.number().int().positive(),
  stock: z.number().int().min(0),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

// Body do PUT /products/:id (todos os campos opcionais)
export const updateProductSchema = createProductSchema.partial();
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

// Params de rota (/products/:id): vêm como string, por isso o coerce
export const idParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});
