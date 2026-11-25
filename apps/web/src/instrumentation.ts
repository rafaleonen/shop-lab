import { registerOTel } from "@vercel/otel";

const API_URL = process.env.API_URL ?? "http://localhost:8080";

// O Next chama register() uma vez, quando o servidor sobe
export function register() {
  registerOTel({
    serviceName: "web",
    instrumentationConfig: {
      fetch: {
        // Por padrão, o traceparent só é enviado para URLs da Vercel.
        // Sem esta linha, o trace do web e o da api ficam separados.
        propagateContextUrls: [API_URL],
      },
    },
  });
}
