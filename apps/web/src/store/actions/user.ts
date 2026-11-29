"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

export async function selectUser(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  const cookieStore = await cookies();

  if (userId) cookieStore.set("userId", userId, { path: "/", httpOnly: true });
  else cookieStore.delete("userId");

  // Renderiza de novo todas as páginas com o novo usuário
  revalidatePath("/", "layout");
}
