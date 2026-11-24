import { register } from "node:module";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";

export function startTelemetry(serviceName: string) {
  // O projeto usa ESM ("type": "module"). As instrumentações funcionam
  // "interceptando" o carregamento das libs (fastify, pg...). Em ESM isso
  // precisa deste hook, registrado ANTES de qualquer lib ser importada.
  register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);

  const sdk = new NodeSDK({
    serviceName,
    // Sem URL explícita, usa OTEL_EXPORTER_OTLP_ENDPOINT ou http://localhost:4318
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(),
        exportIntervalMillis: 10_000,
      }),
    ],
    instrumentations: [
      getNodeAutoInstrumentations({
        // Estas geram muito ruído (um span por leitura de arquivo, DNS, socket)
        "@opentelemetry/instrumentation-fs": { enabled: false },
        "@opentelemetry/instrumentation-dns": { enabled: false },
        "@opentelemetry/instrumentation-net": { enabled: false },
      }),
    ],
  });

  sdk.start();

  // Ao encerrar, envia o que ainda está no buffer
  const shutdown = () => {
    sdk.shutdown().finally(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  return sdk;
}
