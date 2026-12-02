import type { OrderStatus } from "./contract";

type Message = { subject: string; body: string };

export const TEMPLATES: Record<
  OrderStatus,
  (orderId: number, name: string) => Message
> = {
  pending: (id, name) => ({
    subject: `Pedido #${id} recebido`,
    body: `Olá, ${name}! Recebemos seu pedido #${id} e estamos processando o pagamento.`,
  }),
  paid: (id, name) => ({
    subject: `Pagamento do pedido #${id} aprovado`,
    body: `Boa notícia, ${name}: o pagamento do pedido #${id} foi aprovado. Em breve ele será enviado.`,
  }),
  payment_failed: (id, name) => ({
    subject: `Pagamento do pedido #${id} não aprovado`,
    body: `${name}, não conseguimos aprovar o pagamento do pedido #${id}. A reserva dos itens foi liberada.`,
  }),
  shipped: (id, name) => ({
    subject: `Pedido #${id} enviado`,
    body: `${name}, seu pedido #${id} saiu para entrega.`,
  }),
  delivered: (id, name) => ({
    subject: `Pedido #${id} entregue`,
    body: `${name}, seu pedido #${id} foi entregue. Aproveite!`,
  }),
};
