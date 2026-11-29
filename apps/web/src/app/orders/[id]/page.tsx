import { OrderDetails } from "@/components/orders/order-details";
import Link from "next/link";
import { Suspense } from "react";

export default function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // sem await aqui: o shell (card + link "Voltar") é prerenderizado
  return (
    <article className="rounded border bg-gray-600 p-6">
      <Link href="/orders" className="text-sm text-zinc-100 hover:underline">
        ← Voltar para pedidos
      </Link>
      <Suspense fallback={<p className="mt-2">Carregando pedido...</p>}>
        <OrderDetails params={params} />
      </Suspense>
    </article>
  );
}
