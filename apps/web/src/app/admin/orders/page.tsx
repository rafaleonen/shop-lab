import { Suspense } from "react";
import { AdminOrderList } from "@/components/admin/admin-order-list";

export default function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-semibold">Pedidos (admin)</h1>
      <Suspense fallback={<p>Carregando pedidos…</p>}>
        <AdminOrderList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
