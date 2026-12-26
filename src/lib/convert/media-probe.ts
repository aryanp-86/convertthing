import { probeInWorker } from "./media-engine";
import type { MediaProbe } from "./media-plan";

export type { MediaProbe };

export function probeMedia(file: File): Promise<MediaProbe | null> {
  return probeInWorker(file);
}
