import posthog from "posthog-js";
import { analyticsEnabled } from "@/lib/analytics";

if (analyticsEnabled) {
  posthog.init(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN!, {
    api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
    defaults: "2026-08-30",
    capture_exceptions: true,
    session_recording: { maskAllInputs: false },
    logs: { serviceName: "convertthing-web", environment: "production", captureConsoleLogs: true },
  });
}
