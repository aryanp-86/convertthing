import { encodeGif } from "./engine";
import { planMedia, type MediaSourceInfo, type MediaTarget } from "./media-plan";
import { ConvertError, type MediaWorkerRequest, type MediaWorkerResponse } from "./protocol";

export const MAX_MEDIA_BYTES = 2 * 1024 * 1024 * 1024;
const STALL_MS = 60_000;

export type MediaResult = { blob: Blob; remuxed: boolean; trimmed: boolean };

type Job = {
  id: number;
  file: File;
  info: MediaSourceInfo;
  to: MediaTarget;
  onProgress?: (value: number) => void;
  resolve: (result: MediaResult) => void;
  reject: (error: ConvertError) => void;
};

let worker: Worker | null = null;
let nextId = 1;
let current: { job: Job; timer: number } | null = null;
const queue: Job[] = [];

function spawn(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./media.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (event: MessageEvent<MediaWorkerResponse>) => onMessage(event.data);
  w.onerror = () => crash("The media engine stopped unexpectedly");
  w.onmessageerror = () => crash("The media engine sent an unreadable reply");
  worker = w;
  return w;
}

function arm() {
  if (!current) return;
  window.clearTimeout(current.timer);
  current.timer = window.setTimeout(() => crash("Conversion stalled"), STALL_MS);
}

function finish(): Job | null {
  if (!current) return null;
  window.clearTimeout(current.timer);
  const { job } = current;
  current = null;
  return job;
}

function crash(message: string) {
  worker?.terminate();
  worker = null;
  finish()?.reject(new ConvertError("failed", message));
  pump();
}

async function onMessage(message: MediaWorkerResponse) {
  if (!current || current.job.id !== message.id) return;
  arm();
  const job = current.job;
  if (message.type === "progress") {
    job.onProgress?.(message.value);
    return;
  }
  if (message.type === "frames") {
    try {
      const blob = await encodeGif({
        width: message.width,
        height: message.height,
        delayCs: message.delayCs,
        frames: message.frames,
      });
      if (current?.job !== job) return;
      finish();
      job.resolve({ blob, remuxed: false, trimmed: message.trimmed });
    } catch (error) {
      if (current?.job !== job) return;
      finish();
      job.reject(error instanceof ConvertError ? error : new ConvertError("failed", "Conversion failed"));
    }
    pump();
    return;
  }
  finish();
  if (message.type === "done") {
    job.resolve({ blob: new Blob([message.bytes], { type: message.mime }), remuxed: message.remuxed, trimmed: false });
  } else {
    job.reject(new ConvertError(message.code, message.message));
    if (message.fatal) {
      worker?.terminate();
      worker = null;
    }
  }
  pump();
}

function pump() {
  if (current) return;
  const job = queue.shift();
  if (!job) return;
  const plan = planMedia(job.info, job.to);
  if (!plan.ok) {
    job.reject(new ConvertError("unsupported", plan.message));
    return pump();
  }
  current = { job, timer: 0 };
  arm();
  const request: MediaWorkerRequest = { type: "convert", id: job.id, file: job.file, plan, durationS: job.info.durationS };
  spawn().postMessage(request);
}

export function convertMedia(
  file: File,
  info: MediaSourceInfo,
  to: MediaTarget,
  onProgress?: (value: number) => void,
): Promise<MediaResult> {
  if (file.size > MAX_MEDIA_BYTES) return Promise.reject(new ConvertError("too_large", "Over 2 GB"));
  return new Promise<MediaResult>((resolve, reject) => {
    queue.push({ id: nextId++, file, info, to, onProgress, resolve, reject });
    pump();
  });
}

if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __crashMediaConverter?: () => void }).__crashMediaConverter = () =>
    crash("The media engine stopped unexpectedly");
}
