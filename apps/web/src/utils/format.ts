import { OrderStatus } from "@shop/shared";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatPrice(cents: number) {
  return brl.format(cents / 100);
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Aguardando pagamento",
  paid: "Pago",
  payment_failed: "Pagamento recusado",
  shipped: "Enviado",
  delivered: "Entregue",
};

export function formatStatus(status: OrderStatus) {
  return STATUS_LABELS[status];
}
