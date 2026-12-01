export const DELIVERY_DATABASE_URL =
  process.env.DELIVERY_DATABASE_URL ?? "postgres://app:app@localhost:5432/shop";
export const RABBITMQ_URL =
  process.env.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672";
export const DELIVERY_MIN_SECONDS = Number(
  process.env.DELIVERY_MIN_SECONDS ?? 120,
);
export const DELIVERY_MAX_SECONDS = Number(
  process.env.DELIVERY_MAX_SECONDS ?? 300,
);
