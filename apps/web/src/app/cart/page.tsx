import { CartView } from "@/components/cart/cart-view";
import { Suspense } from "react";

export default function CartPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <section>
      <h1 className="mb-4 text-2xl font-semibold">Carrinho</h1>
      <Suspense fallback={<p>Carregando carrinho...</p>}>
        <CartView searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
