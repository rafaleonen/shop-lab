import { AutoRefresh } from "@/components/shared/auto-refresh";
import { ApiError, apiFetch } from "@/lib/api";
import { formatDateTime, formatPrice, formatStatus } from "@/utils/format";
import type { OrderView } from "@shop/shared";
import { notFound } from "next/navigation";
import { OrderStatusBadge } from "./order-status-badge";

export async function OrderDetails({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let order: OrderView;
  try {
    order = await apiFetch<OrderView>(`/orders/${id}`);
  } catch (error) {
    if (error instanceof ApiError) {
      // 404 (não existe) e 400 (id inválido) viram a página 404 do Next
      if (
        error.status === 404 ||
        error.status === 400 ||
        error.status === 422
      ) {
        notFound();
      }
      if (error.status === 401) {
        return (
          <p className="mt-2 text-sm text-zinc-300">
            Escolha um usuário no topo para ver o pedido.
          </p>
        );
      }
      if (error.status === 403) {
        return (
          <p className="mt-2 text-sm text-red-300">
            Este pedido pertence a outro usuário.
          </p>
        );
      }
    }
    throw error;
  }

  const isPending = order.status === "pending" || order.status === "shipped";

  return (
    <>
      {isPending && <AutoRefresh />}

      <div className="mt-2 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Pedido #{order.id}</h1>
        <OrderStatusBadge status={order.status} />
      </div>
      <p className="text-sm text-zinc-300">
        {formatDateTime(order.createdAt)} · {order.user.name} · cartão final{" "}
        {order.cardLast4}
      </p>
      {isPending && (
        <p className="mt-1 text-xs text-yellow-300">
          Processando pagamento… atualizando automaticamente.
        </p>
      )}

      {/* itens */}
      <h2 className="mt-6 font-medium">Itens</h2>
      <table className="mt-2 w-full text-sm">
        <thead className="text-left text-zinc-300">
          <tr>
            <th className="py-1">Produto</th>
            <th className="py-1 text-right">Qtd.</th>
            <th className="py-1 text-right">Unitário</th>
            <th className="py-1 text-right">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id} className="border-t border-zinc-500">
              <td className="py-1">{item.product.name}</td>
              <td className="py-1 text-right">{item.quantity}</td>
              <td className="py-1 text-right">
                {formatPrice(item.unitPriceCents)}
              </td>
              <td className="py-1 text-right">
                {formatPrice(item.unitPriceCents * item.quantity)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-zinc-400 font-medium">
            <td className="py-1" colSpan={3}>
              Total
            </td>
            <td className="py-1 text-right">{formatPrice(order.totalCents)}</td>
          </tr>
        </tfoot>
      </table>

      {/* linha do tempo */}
      <h2 className="mt-6 font-medium">Histórico</h2>
      <ol className="mt-2 space-y-3 border-l border-zinc-400 pl-4">
        {order.events.map((event, index) => (
          <li key={index} className="relative">
            <span className="absolute -left-5.25 top-1.5 h-2.5 w-2.5 rounded-full bg-zinc-100" />
            <p className="text-sm font-medium">{formatStatus(event.status)}</p>
            <p className="text-xs text-zinc-300">
              {formatDateTime(event.createdAt)}
            </p>
          </li>
        ))}
      </ol>
    </>
  );
}
