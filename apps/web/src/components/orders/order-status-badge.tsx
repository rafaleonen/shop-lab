import type { OrderStatus } from "@shop/shared";
import { formatStatus } from "@/utils/format";

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: "bg-yellow-500/20 text-yellow-300",
  paid: "bg-green-500/20 text-green-300",
  payment_failed: "bg-red-500/20 text-red-300",
  shipped: "bg-blue-500/20 text-blue-300",
  delivered: "bg-emerald-500/20 text-emerald-300",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      {formatStatus(status)}
    </span>
  );
}
