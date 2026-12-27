import posthog, { type LogAttributes } from "posthog-js";

export const analyticsEnabled = process.env.NODE_ENV === "production" && Boolean(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN);

export const now = () => performance.now();

export function track(event: string, properties: Record<string, unknown>) {
  if (analyticsEnabled) posthog.capture(event, properties);
}

export function exception(error: unknown, properties: Record<string, unknown>) {
  if (analyticsEnabled) posthog.captureException(error, properties);
}

export function sessionId(): string | undefined {
  return analyticsEnabled ? posthog.get_session_id() : undefined;
}

export const log = {
  info(message: string, attributes: Record<string, unknown>) {
    if (analyticsEnabled) posthog.logger.info(message, attributes as LogAttributes);
  },
  warn(message: string, attributes: Record<string, unknown>) {
    if (analyticsEnabled) posthog.logger.warn(message, attributes as LogAttributes);
  },
  error(message: string, attributes: Record<string, unknown>) {
    if (analyticsEnabled) posthog.logger.error(message, attributes as LogAttributes);
  },
};
