import { apiFetch } from "@/lib/api";
import { formatPrice } from "@/utils/format";
import { cookies } from "next/headers";

type Order = {
  id: number;
  status: string;
  totalCents: number;
  createdAt: string;
  user: { id: number; name: string };
  items: {
    id: number;
    quantity: number;
    unitPriceCents: number;
    product: { id: number; name: string };
  }[];
};

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

export async function OrderList() {
  const cookie = await cookies();
  const userId = cookie.get("userId")?.value;

  if (!userId) {
    return <p>Escolha um usuário no topo para ver os pedidos.</p>;
  }

  const orders = await apiFetch<Order[]>("/orders");

  return (
    <>
      {orders.length === 0 && (
        <p className="text-zinc-500">Nenhum pedido ainda.</p>
      )}

      <ul className="space-y-4">
        {orders.map((order) => (
          <li key={order.id} className="rounded border bg-gray-600 p-4">
            <div className="flex justify-between items-center text-sm text-zinc-500">
              <span className="text-2xl font-semibold text-white">
                #{order.id} · {order.user.name} ·{" "}
                {dateFormat.format(new Date(order.createdAt))}
              </span>
              <span className="font-medium text-zinc-200 uppercase">
                {order.status}
              </span>
            </div>
            <ul className="mt-2 text-sm">
              {order.items.map((item) => (
                <li key={item.id}>
                  {item.quantity}× {item.product.name} —{" "}
                  {formatPrice(item.unitPriceCents)}
                </li>
              ))}
            </ul>
            <p className="mt-2 font-semibold">
              Total: {formatPrice(order.totalCents)}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
