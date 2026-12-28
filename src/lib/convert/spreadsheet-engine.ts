import { MAX_DATA_BYTES } from "./data-plan";
import { ConvertError, type SheetWorkerRequest, type SheetWorkerResponse } from "./protocol";
import { MAX_SHEET_BYTES, type SheetSource, type SheetTarget } from "./spreadsheet-plan";

const JOB_TIMEOUT_MS = 120_000;

export type SheetResult = { files: { name: string; blob: Blob }[]; notes: string[]; warnings: string[] };

type Job = {
  id: number;
  file: Blob;
  title: string;
  from: SheetSource;
  to: SheetTarget;
  resolve: (result: SheetResult) => void;
  reject: (error: ConvertError) => void;
};

let worker: Worker | null = null;
let nextId = 1;
let current: { job: Job; timer: number } | null = null;
const queue: Job[] = [];

function spawn(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./spreadsheet.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (event: MessageEvent<SheetWorkerResponse>) => onMessage(event.data);
  w.onerror = () => crash("The spreadsheet engine stopped unexpectedly");
  w.onmessageerror = () => crash("The spreadsheet engine sent an unreadable reply");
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

function onMessage(message: SheetWorkerResponse) {
  if (!current || current.job.id !== message.id) return;
  const job = finish()!;
  if (message.type === "done") {
    const files = message.files.map((f) => ({ name: f.name, blob: new Blob([f.bytes], { type: f.mime }) }));
    job.resolve({ files, notes: message.notes, warnings: message.warnings });
  } else {
    job.reject(new ConvertError(message.code, message.message, message.detail));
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
    const request: SheetWorkerRequest = { type: "convert", id: job.id, bytes, from: job.from, to: job.to, title: job.title };
    spawn().postMessage(request, [bytes]);
  } catch {
    crash("Couldn't read the file");
  }
}

export function convertSpreadsheet(file: File, from: SheetSource, to: SheetTarget): Promise<SheetResult> {
  if (from === "csv" ? file.size > MAX_DATA_BYTES : file.size > MAX_SHEET_BYTES) {
    return Promise.reject(new ConvertError("too_large", from === "csv" ? "Over 10 MB" : "Over 100 MB"));
  }
  const title = file.name.replace(/\.[^.]*$/, "");
  return new Promise<SheetResult>((resolve, reject) => {
    queue.push({ id: nextId++, file, title, from, to, resolve, reject });
    pump();
  });
}

if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __crashSpreadsheetConverter?: () => void }).__crashSpreadsheetConverter = () =>
    crash("The spreadsheet engine stopped unexpectedly");
}
