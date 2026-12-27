import { MAX_DATA_BYTES, type DataFormat } from "./data-plan";
import { ConvertError, type DataWorkerRequest, type DataWorkerResponse } from "./protocol";

const JOB_TIMEOUT_MS = 60_000;

type Job = {
  id: number;
  file: Blob;
  from: DataFormat;
  to: DataFormat;
  resolve: (blob: Blob) => void;
  reject: (error: ConvertError) => void;
};

let worker: Worker | null = null;
let nextId = 1;
let current: { job: Job; timer: number } | null = null;
const queue: Job[] = [];

function spawn(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./data.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (event: MessageEvent<DataWorkerResponse>) => onMessage(event.data);
  w.onerror = () => crash("The data engine stopped unexpectedly");
  w.onmessageerror = () => crash("The data engine sent an unreadable reply");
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
  finish()?.reject(new ConvertError("failed", message));
  pump();
}

function onMessage(message: DataWorkerResponse) {
  if (!current || current.job.id !== message.id) return;
  const job = finish()!;
  if (message.type === "done") job.resolve(new Blob([message.bytes], { type: message.mime }));
  else {
    job.reject(new ConvertError(message.code, message.message));
    if (message.fatal) {
      worker?.terminate();
      worker = null;
    }
  }
  pump();
}

async function pump() {
  if (current) return;
  const job = queue.shift();
  if (!job) return;
  const timer = window.setTimeout(() => crash("Conversion took too long"), JOB_TIMEOUT_MS);
  current = { job, timer };
  try {
    const bytes = await job.file.arrayBuffer();
    if (current?.job !== job) return;
    const request: DataWorkerRequest = { type: "convert", id: job.id, bytes, from: job.from, to: job.to };
    spawn().postMessage(request, [bytes]);
  } catch {
    crash("Couldn't read the file");
  }
}

export function convertDataFile(file: Blob, from: DataFormat, to: DataFormat): Promise<Blob> {
  if (file.size > MAX_DATA_BYTES) return Promise.reject(new ConvertError("too_large", "Over 10 MB"));
  return new Promise<Blob>((resolve, reject) => {
    queue.push({ id: nextId++, file, from, to, resolve, reject });
    pump();
  });
}
