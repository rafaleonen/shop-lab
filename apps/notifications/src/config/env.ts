// src/env.ts
export const RABBITMQ_URL =
  process.env.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672";
export const SMTP_HOST = process.env.SMTP_HOST ?? "localhost";
export const SMTP_PORT = Number(process.env.SMTP_PORT ?? 1025);
export const NTFY_URL = process.env.NTFY_URL ?? "http://localhost:8090";
