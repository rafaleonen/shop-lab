import { OrderList } from "@/components/orders/order-list";
import { Suspense } from "react";

export default function OrdersPage() {
  return (
    <section>
      <h1 className="mb-4 text-2xl font-semibold">Pedidos</h1>
      <Suspense fallback={<p>Carregando pedidos...</p>}>
        <OrderList />
      </Suspense>
    </section>
  );
}
