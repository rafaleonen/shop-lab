"use server";

import { ApiError, apiFetch } from "@/lib/api";
import type { OrderView } from "@shop/shared";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : "Erro inesperado";
}

export async function addToCart(productId: number, formData: FormData) {
  try {
    await apiFetch("/cart/items", {
      method: "POST",
      body: JSON.stringify({
        productId,
        quantity: Number(formData.get("quantity") ?? 1),
      }),
    });
  } catch (error) {
    redirect(
      `/products/${productId}?error=${encodeURIComponent(errorMessage(error))}`,
    );
  }
  revalidatePath("/cart");
  redirect("/cart");
}

// recebe a quantidade direto (não mais FormData) e retorna o erro
export async function updateCartItem(
  productId: number,
  quantity: number,
): Promise<{ error?: string }> {
  try {
    await apiFetch(`/cart/items/${productId}`, {
      method: "PUT",
      body: JSON.stringify({ quantity }),
    });
  } catch (error) {
    return { error: errorMessage(error) };
  }
  revalidatePath("/", "layout"); // atualiza subtotal, total e o contador do header
  return {};
}

export async function removeCartItem(productId: number) {
  await apiFetch(`/cart/items/${productId}`, { method: "DELETE" });
  revalidatePath("/cart");
}

export async function checkoutCart(formData: FormData) {
  let order: OrderView;
  try {
    order = await apiFetch<OrderView>("/cart/checkout", {
      method: "POST",
      headers: {
        "Idempotency-Key": String(formData.get("idempotencyKey") ?? ""),
      },
      body: JSON.stringify({
        cardLast4: String(formData.get("cardLast4") ?? ""),
      }),
    });
  } catch (error) {
    redirect(`/cart?error=${encodeURIComponent(errorMessage(error))}`);
  }
  revalidatePath("/cart");
  revalidatePath("/orders");
  redirect(`/orders/${order.id}`); // cai no detalhe e acompanha o pagamento ao vivo
}
