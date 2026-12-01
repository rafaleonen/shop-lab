"use server";

import { ApiError, apiFetch } from "@/lib/api";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function shipOrder(formData: FormData) {
  const orderId = Number(formData.get("orderId"));
  let error: string | undefined;

  try {
    await apiFetch(`/orders/${orderId}/ship`, { method: "POST" });
  } catch (err) {
    error =
      err instanceof ApiError
        ? err.message
        : "Não foi possível enviar o pedido";
  }

  revalidatePath("/admin/orders");
  revalidatePath(`/orders/${orderId}`);
  redirect(
    error
      ? `/admin/orders?error=${encodeURIComponent(error)}`
      : "/admin/orders",
  );
}
