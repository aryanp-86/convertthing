import { encodeGif } from "./engine";
import { planMedia, type MediaProbe, type MediaSourceInfo, type MediaTarget } from "./media-plan";
import { ConvertError, type MediaWorkerRequest, type MediaWorkerResponse } from "./protocol";

export const MAX_MEDIA_BYTES = 2 * 1024 * 1024 * 1024;
const STALL_MS = 60_000;
export const PROBE_TIMEOUT_MS = 5000;

export type MediaResult = { blob: Blob; remuxed: boolean; trimmed: boolean };

type ConvertJob = {
  kind: "convert";
  id: number;
  file: File;
  info: MediaSourceInfo;
  to: MediaTarget;
  onProgress?: (value: number) => void;
  resolve: (result: MediaResult) => void;
  reject: (error: ConvertError) => void;
};

type ProbeJob = {
  kind: "probe";
  id: number;
  file: File;
  resolve: (result: MediaProbe | null) => void;
};

type Job = ConvertJob | ProbeJob;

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

function discardWorker() {
  worker?.terminate();
  worker = null;
}

function arm() {
  if (!current) return;
  window.clearTimeout(current.timer);
  const probing = current.job.kind === "probe";
  current.timer = window.setTimeout(() => crash(probing ? "Probe timed out" : "Conversion stalled"), probing ? PROBE_TIMEOUT_MS : STALL_MS);
}

function finish(): Job | null {
  if (!current) return null;
  window.clearTimeout(current.timer);
  const { job } = current;
  current = null;
  return job;
}

function settleFailure(job: Job | null, message: string) {
  if (!job) return;
  if (job.kind === "probe") job.resolve(null);
  else job.reject(new ConvertError("failed", message));
}

function crash(message: string) {
  discardWorker();
  settleFailure(finish(), message);
  pump();
}

async function onMessage(message: MediaWorkerResponse) {
  if (!current || current.job.id !== message.id) return;
  const job = current.job;
  if (job.kind === "probe") {
    if (message.type !== "probe") return;
    finish();
    job.resolve(message.result);
    pump();
    return;
  }
  arm();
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
      discardWorker();
      job.reject(error instanceof ConvertError ? error : new ConvertError("failed", "Conversion failed"));
    }
    pump();
    return;
  }
  if (message.type === "done") {
    finish();
    job.resolve({ blob: new Blob([message.bytes], { type: message.mime }), remuxed: message.remuxed, trimmed: false });
  } else if (message.type === "error") {
    finish();
    job.reject(new ConvertError(message.code, message.message));
    discardWorker();
  }
  pump();
}

function pump() {
  if (current) return;
  const job = queue.shift();
  if (!job) return;
  if (job.kind === "probe") {
    current = { job, timer: 0 };
    arm();
    const hang = process.env.NODE_ENV !== "production" && (window as unknown as { __hangMediaProbe?: boolean }).__hangMediaProbe;
    const request: MediaWorkerRequest = { type: "probe", id: job.id, file: job.file, hang: hang || undefined };
    spawn().postMessage(request);
    return;
  }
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

export function probeInWorker(file: File): Promise<MediaProbe | null> {
  return new Promise((resolve) => {
    queue.push({ kind: "probe", id: nextId++, file, resolve });
    pump();
  });
}

export function convertMedia(
  file: File,
  info: MediaSourceInfo,
  to: MediaTarget,
  onProgress?: (value: number) => void,
): Promise<MediaResult> {
  if (file.size > MAX_MEDIA_BYTES) return Promise.reject(new ConvertError("too_large", "Over 2 GB"));
  return new Promise<MediaResult>((resolve, reject) => {
    queue.push({ kind: "convert", id: nextId++, file, info, to, onProgress, resolve, reject });
    pump();
  });
}

if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __crashMediaConverter?: () => void }).__crashMediaConverter = () =>
    crash("The media engine stopped unexpectedly");
}
