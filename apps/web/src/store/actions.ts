"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ApiError, apiFetch } from "@/lib/api";
import { redirect } from "next/navigation";

export async function selectUser(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  const cookieStore = await cookies();

  if (userId) cookieStore.set("userId", userId, { path: "/", httpOnly: true });
  else cookieStore.delete("userId");

  // Renderiza de novo todas as páginas com o novo usuário
  revalidatePath("/", "layout");
}

export async function buyProduct(productId: number, formData: FormData) {
  const quantity = Number(formData.get("quantity"));

  try {
    await apiFetch("/orders", {
      method: "POST",
      body: JSON.stringify({ items: [{ productId, quantity }] }),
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
