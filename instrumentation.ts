import type { Instrumentation } from "next";

export function register() {
  // Start the server-side client (and its exception autocapture) when the Node.js server boots
  if (process.env.NEXT_RUNTIME === "nodejs") {
    void import("./lib/posthog-server").then((m) => m.getPostHogServer());
  }
}

// Next.js calls this when a Server Component, Route Handler or Server Action throws
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    const { getPostHogServer } = await import("./lib/posthog-server");
    const posthog = getPostHogServer();
    if (!posthog) return;

    // Link the error to the browser's PostHog person when its cookie is present
    let distinctId: string | undefined;
    const cookieHeader = request.headers.cookie;
    const cookie = Array.isArray(cookieHeader)
      ? cookieHeader.join("; ")
      : cookieHeader;
    const match = cookie?.match(/ph_phc_[^=]+_posthog=([^;]+)/);
    if (match) {
      try {
        distinctId = JSON.parse(decodeURIComponent(match[1])).distinct_id;
      } catch {
        // ignore malformed cookie
      }
    }

    posthog.captureException(err, {
      distinctId,
      properties: { path: request.path },
    });
    await posthog.flush().catch(() => {});
  } catch {
    // Error reporting must never break the app
  }
};
