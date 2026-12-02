import type { OrderStatus } from "./contract";

export const TEMPLATES: Record<OrderStatus, (orderId: number) => string> = {
  pending: (id) =>
    `Recebemos seu pedido #${id}. Estamos processando o pagamento.`,
  paid: (id) =>
    `Pagamento do pedido #${id} aprovado! Em breve ele será enviado.`,
  payment_failed: (id) =>
    `Não conseguimos aprovar o pagamento do pedido #${id}.`,
  shipped: (id) => `Seu pedido #${id} foi enviado.`,
  delivered: (id) => `Seu pedido #${id} foi entregue. Aproveite!`,
};
