import { after } from "next/server";
import { SeverityNumber, type Logger } from "@opentelemetry/api-logs";
import { LoggerProvider, BatchLogRecordProcessor } from "@opentelemetry/sdk-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";

// Dedicated logger for PostHog Logs. Only lines emitted through logToPostHog() are exported;
// the app's own console output and other loggers are not touched.
let loggerProvider: LoggerProvider | null = null;
let logger: Logger | null = null;

function getPostHogLogger(): Logger | null {
  if (logger) return logger;

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim();
  if (!token || !host) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        `${token ? "NEXT_PUBLIC_POSTHOG_HOST" : "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN"} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${token ? "NEXT_PUBLIC_POSTHOG_HOST" : "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN"} is configured`,
      );
    }
    return null;
  }

  // Take the logger from this provider, not the global logs API (which can stay a no-op)
  loggerProvider = new LoggerProvider({
    resource: resourceFromAttributes({ "service.name": "krillpod" }),
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: `${host.replace(/\/+$/, "")}/i/v1/logs`,
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }),
      }),
    ],
  });
  logger = loggerProvider.getLogger("krillpod");
  return logger;
}

type LogAttributes = Record<string, string | number | boolean>;

// Emit a log line to PostHog and flush after the response is sent, so the request never waits
// on delivery. Pass ids only, never request bodies, answers or user-entered text.
export function logToPostHog(
  severity: "info" | "warn" | "error",
  body: string,
  attributes: LogAttributes = {},
): void {
  try {
    const l = getPostHogLogger();
    if (!l || !loggerProvider) return;
    const provider = loggerProvider;

    l.emit({
      body,
      severityNumber:
        severity === "error"
          ? SeverityNumber.ERROR
          : severity === "warn"
            ? SeverityNumber.WARN
            : SeverityNumber.INFO,
      severityText: severity.toUpperCase(),
      attributes,
    });

    after(async () => {
      await provider.forceFlush().catch(() => {});
    });
  } catch {
    // Logging must never break the app
  }
}
