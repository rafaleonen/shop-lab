import { NTFY_URL } from "../config/env";

// "Número de telefone" → tópico do ntfy: +55 11 90000-0001 → phone-5511900000001
export function phoneTopic(phone: string) {
  return `phone-${phone.replace(/\D/g, "")}`;
}

export async function sendPhoneMessage(
  phone: string,
  title: string,
  message: string,
) {
  // Publicação em JSON (na raiz do ntfy) em vez de headers: título com acento ou "—"
  // não pode ir em header HTTP com segurança.
  const response = await fetch(NTFY_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      topic: phoneTopic(phone),
      title,
      message,
      tags: ["package"],
    }),
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) throw new Error(`ntfy respondeu ${response.status}`);
}
