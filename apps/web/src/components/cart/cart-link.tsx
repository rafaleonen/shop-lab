import { apiFetch } from "@/lib/api";
import Link from "next/link";

async function loadCount(): Promise<number | null> {
  try {
    const { count } = await apiFetch<{ count: number }>("/cart/count");
    return count;
  } catch {
    // sem usuário (401) ou Redis fora (503): o header NUNCA pode quebrar a página
    return null;
  }
}

export async function CartLink() {
  const count = await loadCount();
  return (
    <Link href="/cart" className="text-sm hover:underline">
      Meu carrinho{count ? ` (${count})` : ""}
    </Link>
  );
}
