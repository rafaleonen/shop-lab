export const QUEUES = {
  ORDER_CREATED: "order.created",
  ORDER_CREATED_DLQ: "order.created.dlq",
} as const;

// Contrato da mensagem: a API publica e o worker consome.
// Mande só o id e deixe o worker buscar o resto no banco.
export type OrderCreatedMessage = {
  orderId: number;
};
