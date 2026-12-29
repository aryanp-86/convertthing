import { DEFAULT_MAX_PIXELS, LOW_MEMORY_MAX_PIXELS } from "./limits";
import { ConvertError, type ImageFormat, type TargetFormat, type WorkerRequest, type WorkerResponse } from "./protocol";

export const MAX_BYTES = 100 * 1024 * 1024;
const JOB_TIMEOUT_MS = 120_000;

type GifJob = { width: number; height: number; delayCs: number; frames: ArrayBuffer[] };

type Job = {
  id: number;
  file?: Blob;
  from?: ImageFormat;
  to?: TargetFormat;
  gif?: GifJob;
  quality?: number;
  signal?: AbortSignal;
  resolve: (blob: Blob) => void;
  reject: (error: ConvertError) => void;
};

let worker: Worker | null = null;
let nextId = 1;
let current: { job: Job; timer: number } | null = null;
const queue: Job[] = [];

function spawn(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./image.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (event: MessageEvent<WorkerResponse>) => onMessage(event.data);
  w.onerror = () => crash("Conversion engine stopped unexpectedly");
  w.onmessageerror = () => crash("Conversion engine sent an unreadable reply");
  worker = w;
  return w;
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
  const job = finish();
  job?.reject(new ConvertError("failed", message));
  pump();
}

function onMessage(message: WorkerResponse) {
  if (message.type === "ready") return;
  if (!current || current.job.id !== message.id) return;
  const job = finish()!;
  if (message.type === "done") job.resolve(new Blob([message.bytes], { type: message.mime }));
  else {
    job.reject(new ConvertError(message.code, message.message));
    worker?.terminate();
    worker = null;
  }
  pump();
}

async function pump() {
  if (current) return;
  const job = queue.shift();
  if (!job) return;
  if (job.signal?.aborted) {
    job.reject(new ConvertError("failed", "Cancelled"));
    return pump();
  }
  const timer = window.setTimeout(() => crash("Conversion took too long"), JOB_TIMEOUT_MS);
  current = { job, timer };
  try {
    if (job.gif) {
      const request: WorkerRequest = { type: "gif-frames", id: job.id, ...job.gif };
      spawn().postMessage(request, job.gif.frames);
      return;
    }
    const bytes = await job.file!.arrayBuffer();
    if (current?.job !== job) return;
    const lowMemory = typeof navigator !== "undefined" && ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
    const maxTotalPixels = lowMemory ? LOW_MEMORY_MAX_PIXELS : DEFAULT_MAX_PIXELS;
    const title = job.file instanceof File ? job.file.name.replace(/\.[^.]*$/, "") : undefined;
    const request: WorkerRequest = { type: "convert", id: job.id, bytes, from: job.from!, to: job.to!, maxTotalPixels, lowMemory, title, quality: job.quality };
    spawn().postMessage(request, [bytes]);
  } catch {
    crash("Couldn't read the file");
  }
}

export function preload() {
  if (typeof Worker === "undefined") return;
  const request: WorkerRequest = { type: "init" };
  spawn().postMessage(request);
}

export function convert(
  file: Blob,
  from: ImageFormat,
  to: TargetFormat,
  { quality, signal }: { quality?: number; signal?: AbortSignal } = {},
): Promise<Blob> {
  if (file.size > MAX_BYTES) return Promise.reject(new ConvertError("too_large", "Over 100 MB"));
  return new Promise<Blob>((resolve, reject) => {
    queue.push({ id: nextId++, file, from, to, quality, signal, resolve, reject });
    pump();
  });
}

if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __crashConverter?: () => void }).__crashConverter = () =>
    crash("Conversion engine stopped unexpectedly");
}

export function encodeGif(gif: GifJob): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    queue.push({ id: nextId++, gif, resolve, reject });
    pump();
  });
}
