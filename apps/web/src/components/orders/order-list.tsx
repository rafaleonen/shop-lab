import { AutoRefresh } from "@/components/shared/auto-refresh";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDateTime, formatPrice } from "@/utils/format";
import type { OrderView } from "@shop/shared";
import Link from "next/link";
import { OrderStatusBadge } from "./order-status-badge";

export async function OrderList() {
  let orders: OrderView[];
  try {
    orders = await apiFetch<OrderView[]>("/orders");
  } catch (error) {
    // sem usuário selecionado a API responde 401
    if (error instanceof ApiError && error.status === 401) {
      return (
        <p className="text-sm text-zinc-400">
          Escolha um usuário no topo para ver os pedidos.
        </p>
      );
    }
    throw error;
  }

  if (orders.length === 0) {
    return (
      <p className="text-zinc-300">
        Nenhum pedido ainda.{" "}
        <Link href="/" className="underline">
          Ver produtos
        </Link>
      </p>
    );
  }

  // mais recentes primeiro
  const sorted = [...orders].sort((a, b) => b.id - a.id);
  const hasPending = orders.some((order) => order.status === "pending");

  return (
    <>
      {/* só faz polling enquanto houver algo para mudar */}
      {hasPending && <AutoRefresh />}

      <ul className="grid gap-4">
        {sorted.map((order) => (
          <li key={order.id}>
            <Link
              href={`/orders/${order.id}`}
              className="block rounded border bg-gray-600 p-4 hover:shadow"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-medium">Pedido #{order.id}</h2>
                <OrderStatusBadge status={order.status} />
              </div>

              <p className="mt-1 text-sm text-zinc-100">
                {order.items
                  .map((item) => `${item.quantity}× ${item.product.name}`)
                  .join(", ")}
              </p>
              <p className="mt-1 text-zinc-100">
                {formatPrice(order.totalCents)} · cartão final {order.cardLast4}
              </p>
              <p className="text-xs text-zinc-300">
                {formatDateTime(order.createdAt)} · {order.user.name}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
