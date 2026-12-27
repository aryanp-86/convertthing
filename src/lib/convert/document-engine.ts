import { MAX_DOC_BYTES, type DocFormat, type DocTarget } from "./document-plan";
import { convert } from "./engine";
import { ConvertError, type DocNote, type DocWorkerRequest, type DocWorkerResponse, type ImageFormat } from "./protocol";

const STALL_MS = 60_000;
const FIRST_MS = 120_000;
const IMAGE_BY_MIME: Record<string, ImageFormat> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export type DocResult = { output: { blob: Blob } | { pages: Blob[]; total: number }; notes: DocNote[] };

type Job = {
  id: number;
  file: File;
  from: DocFormat;
  to: DocTarget;
  onProgress?: (value: number) => void;
  resolve: (result: DocResult) => void;
  reject: (error: ConvertError) => void;
};

let worker: Worker | null = null;
let warm = false;
let nextId = 1;
let current: { job: Job; timer: number } | null = null;
const queue: Job[] = [];

function spawn(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./document.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (event: MessageEvent<DocWorkerResponse>) => onMessage(event.data);
  w.onerror = () => crash("The document engine stopped unexpectedly");
  w.onmessageerror = () => crash("The document engine sent an unreadable reply");
  worker = w;
  return w;
}

function discardWorker() {
  worker?.terminate();
  worker = null;
  warm = false;
}

function arm() {
  if (!current) return;
  window.clearTimeout(current.timer);
  current.timer = window.setTimeout(() => crash("Conversion stalled"), warm ? STALL_MS : FIRST_MS);
}

function finish(): Job | null {
  if (!current) return null;
  window.clearTimeout(current.timer);
  const { job } = current;
  current = null;
  return job;
}

function crash(message: string) {
  discardWorker();
  finish()?.reject(new ConvertError("failed", message));
  pump();
}

async function toRequested(page: { bytes: ArrayBuffer; mime: string }, to: DocTarget): Promise<Blob> {
  const blob = new Blob([page.bytes], { type: page.mime });
  const wanted = to === "jpg" ? "image/jpeg" : `image/${to}`;
  if (page.mime === wanted) return blob;
  const from = IMAGE_BY_MIME[page.mime];
  if (!from) throw new ConvertError("failed", "Conversion failed");
  return convert(blob, from, to as "jpg" | "webp");
}

async function onMessage(message: DocWorkerResponse) {
  if (!current || message?.id !== current.job.id) return;
  const job = current.job;
  warm = true;
  arm();
  if (message.type === "progress") {
    job.onProgress?.(message.value);
    return;
  }
  if (message.type === "done") {
    finish();
    job.resolve({ output: { blob: new Blob([message.bytes], { type: message.mime }) }, notes: message.notes });
  } else if (message.type === "pages") {
    try {
      const pages: Blob[] = [];
      for (const page of message.pages) {
        pages.push(await toRequested(page, job.to));
        if (current?.job === job) arm();
      }
      if (current?.job !== job) return;
      finish();
      job.resolve({ output: { pages, total: message.total }, notes: message.notes });
    } catch (error) {
      if (current?.job !== job) return;
      finish();
      discardWorker();
      job.reject(error instanceof ConvertError ? error : new ConvertError("failed", "Conversion failed"));
    }
  } else if (message.type === "error") {
    finish();
    job.reject(new ConvertError(message.code, message.message));
    discardWorker();
  } else return;
  pump();
}

async function pump() {
  if (current) return;
  const job = queue.shift();
  if (!job) return;
  current = { job, timer: 0 };
  arm();
  try {
    const bytes = await job.file.arrayBuffer();
    if (current?.job !== job) return;
    const lowMemory = typeof navigator !== "undefined" && ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
    const title = job.file.name.replace(/\.[^.]*$/, "");
    const request: DocWorkerRequest = { type: "convert", id: job.id, bytes, from: job.from, to: job.to, title, lowMemory };
    spawn().postMessage(request, [bytes]);
  } catch {
    crash("Couldn't read the file");
  }
}

export function convertDocument(file: File, from: DocFormat, to: DocTarget, onProgress?: (value: number) => void): Promise<DocResult> {
  if (file.size > MAX_DOC_BYTES) return Promise.reject(new ConvertError("too_large", "Over 100 MB"));
  return new Promise<DocResult>((resolve, reject) => {
    queue.push({ id: nextId++, file, from, to, onProgress, resolve, reject });
    pump();
  });
}

if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __crashDocumentConverter?: () => void }).__crashDocumentConverter = () =>
    crash("The document engine stopped unexpectedly");
}
