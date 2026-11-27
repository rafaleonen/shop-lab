import { OrderList } from "@/components/orders/order-list";
import { Suspense } from "react";

export default async function OrdersPage() {
  return (
    <section>
      <h1 className="mb-4 text-2xl font-semibold">Pedidos</h1>
      <Suspense
        fallback={<p className="mt-2">Carregando lista de pedidos...</p>}
      >
        <OrderList />
      </Suspense>
    </section>
  );
}
