import { cookies } from "next/headers";
import type { OrderView, User } from "@shop/shared";
import { apiFetch } from "@/lib/api";
import { shipOrder } from "@/store/actions/delivery";
import { AutoRefresh } from "@/components/shared/auto-refresh";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { formatDateTime, formatPrice } from "@/utils/format";

export async function AdminOrderList({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ error }, cookieStore, users] = await Promise.all([
    searchParams,
    cookies(),
    apiFetch<User[]>("/users"),
  ]);

  // Checagem de papel aqui é só UX. A proteção real é o requireAdmin na API.
  const me = users.find(
    (u) => String(u.id) === cookieStore.get("userId")?.value,
  );
  if (me?.role !== "admin") {
    return (
      <p>Esta página é só para administradores. Selecione o Carlos no topo.</p>
    );
  }

  const orders = await apiFetch<OrderView[]>("/orders");
  const sorted = [...orders].sort((a, b) => b.id - a.id);
  const hasPending = sorted.some(
    (o) => o.status === "pending" || o.status === "shipped",
  );

  return (
    <div className="border bg-gray-600 p-4 hover:shadow">
      {hasPending && <AutoRefresh />}
      {error && <p className="text-red-600">{error}</p>}
      <table className="w-full text-sm ">
        <thead>
          <tr className="text-left">
            <th>#</th>
            <th>Cliente</th>
            <th>Data</th>
            <th>Total</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((order) => (
            <tr key={order.id} className="border-t">
              <td>{order.id}</td>
              <td>{order.user.name}</td>
              <td>{formatDateTime(order.createdAt)}</td>
              <td>{formatPrice(order.totalCents)}</td>
              <td>
                <OrderStatusBadge status={order.status} />
              </td>
              <td>
                <form action={shipOrder}>
                  <input type="hidden" name="orderId" value={order.id} />
                  <button
                    type="submit"
                    disabled={order.status !== "paid"}
                    className="rounded bg-black px-3 py-1 text-white disabled:opacity-30 cursor-pointer"
                  >
                    Enviar
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
