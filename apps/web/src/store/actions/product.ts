"use server";

import { ApiError, apiFetch } from "@/lib/api";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function buyProduct(productId: number, formData: FormData) {
  try {
    await apiFetch("/orders", {
      method: "POST",
      headers: {
        "Idempotency-Key": String(formData.get("idempotencyKey") ?? ""),
      },
      body: JSON.stringify({
        items: [{ productId, quantity: Number(formData.get("quantity") ?? 1) }],
        cardLast4: String(formData.get("cardLast4") ?? ""),
      }),
    });
  } catch (error) {
    if (error instanceof ApiError) {
      // Volta para o produto mostrando o erro da API (409, 401, 400...)
      redirect(
        `/products/${productId}?error=${encodeURIComponent(error.message)}`,
      );
    }
    throw error;
  }

  revalidatePath("/", "layout"); // o estoque mudou
  redirect("/orders");
}
