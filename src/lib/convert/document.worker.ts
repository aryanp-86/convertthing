import type { Doc } from "./document-model";
import { MAX_IMAGE_PAGES, MAX_PAGE_SIDE, PAGE_DPI, type DocTarget } from "./document-plan";
import { decodeText, readHtml, readMarkdown, readText } from "./document-read";
import { writeHtml, writeMarkdown, writeText } from "./document-write";
import type { PdfFonts } from "./pdf-write";
import { retryable } from "./once";
import { ConvertError, DOC_ENGINE_CRASH_MESSAGE, DOC_ENGINE_LOAD_MESSAGE, type DocNote, type DocWorkerRequest, type DocWorkerResponse } from "./protocol";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<DocWorkerRequest>) => void) | null;
  postMessage(message: DocWorkerResponse, transfer?: Transferable[]): void;
};

const MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain;charset=utf-8",
  md: "text/markdown;charset=utf-8",
  html: "text/html;charset=utf-8",
};
const LOW_MEMORY_SIDE = 3000;

class LoadError extends Error {}

const assets = () => {
  const base = (path: string) => new URL(path, self.location.origin).href;
  return { cMapUrl: base("/vendor/pdfjs/cmaps/"), standardFontDataUrl: base("/vendor/pdfjs/standard_fonts/"), wasmUrl: base("/vendor/pdfjs/wasm/"), useWorkerFetch: true };
};

const bytesOf = async (path: string) => {
  const response = await fetch(path);
  if (!response.ok) throw new LoadError(path);
  return new Uint8Array(await response.arrayBuffer());
};

let fonts: PdfFonts | null = null;
const loadFonts = retryable(async () => {
  try {
    const [Regular, Medium, Italic, MediumItalic, devaRegular, devaBold] = await Promise.all([
      bytesOf("/vendor/roboto/Roboto-Regular.ttf"),
      bytesOf("/vendor/roboto/Roboto-Medium.ttf"),
      bytesOf("/vendor/roboto/Roboto-Italic.ttf"),
      bytesOf("/vendor/roboto/Roboto-MediumItalic.ttf"),
      bytesOf("/fonts/noto-sans-devanagari/NotoSansDevanagari-Regular.ttf"),
      bytesOf("/fonts/noto-sans-devanagari/NotoSansDevanagari-Bold.ttf"),
    ]);
    fonts = { roboto: { Regular, Medium, Italic, MediumItalic }, deva: { Regular: devaRegular, Bold: devaBold } };
  } catch {
    throw new LoadError("fonts");
  }
});

async function write(doc: Doc, to: DocTarget, title: string): Promise<Uint8Array> {
  if (to === "pdf") {
    await loadFonts();
    const { writePdf } = await import("./pdf-write");
    return writePdf(doc, fonts!);
  }
  if (to === "docx") {
    const { writeDocx } = await import("./docx-write");
    return writeDocx(doc);
  }
  const text = to === "txt" ? writeText(doc) : to === "md" ? writeMarkdown(doc) : writeHtml(doc, title);
  return new TextEncoder().encode(text);
}

async function renderPages(bytes: Uint8Array, to: "png" | "jpg" | "webp", lowMemory: boolean, id: number) {
  const { openPdf } = await import("./pdf-open");
  const pdf = await openPdf(bytes, assets());
  const count = Math.min(pdf.numPages, MAX_IMAGE_PAGES);
  const type = to === "jpg" ? "image/jpeg" : `image/${to}`;
  const maxSide = lowMemory ? LOW_MEMORY_SIDE : MAX_PAGE_SIDE;
  const pages: { bytes: ArrayBuffer; mime: string }[] = [];
  for (let n = 1; n <= count; n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(PAGE_DPI / 72, maxSide / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale });
    const canvas = new OffscreenCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, viewport } as never).promise;
    const blob = await canvas.convertToBlob({ type, ...(to === "png" ? {} : { quality: 0.9 }) });
    pages.push({ bytes: await blob.arrayBuffer(), mime: blob.type || type });
    page.cleanup();
    scope.postMessage({ type: "progress", id, value: n / count });
  }
  const total = pdf.numPages;
  await pdf.loadingTask.destroy();
  scope.postMessage({ type: "pages", id, pages, total, notes: [] }, pages.map((p) => p.bytes));
}

async function convert(message: DocWorkerRequest) {
  const { id, from, to, title } = message;
  const input = new Uint8Array(message.bytes);
  if (from === "pdf" && (to === "png" || to === "jpg" || to === "webp")) return renderPages(input, to, message.lowMemory, id);
  const notes: DocNote[] = [];
  let doc: Doc;
  if (from === "pdf") {
    const [{ openPdf }, { readPdfText }] = await Promise.all([import("./pdf-open"), import("./pdf-text")]);
    const pdf = await openPdf(input, assets());
    const result = await readPdfText(pdf).finally(() => pdf.loadingTask.destroy());
    doc = result.doc;
    notes.push("text-only");
    if (result.lost) notes.push("lost-characters");
  } else if (from === "docx") {
    const { readDocx } = await import("./docx-read");
    doc = await readDocx(input);
  } else {
    const text = decodeText(input);
    doc = from === "html" ? readHtml(text) : from === "md" ? readMarkdown(text) : readText(text);
  }
  const bytes = await write(doc, to, title);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  scope.postMessage({ type: "done", id, bytes: buffer, mime: MIME[to], notes }, [buffer]);
}

scope.onmessage = async (event) => {
  const message = event.data;
  if (message?.type !== "convert") return;
  try {
    await convert(message);
  } catch (error) {
    if (error instanceof ConvertError) scope.postMessage({ type: "error", id: message.id, code: error.code, message: error.message });
    else if (error instanceof LoadError) scope.postMessage({ type: "error", id: message.id, code: "failed", message: DOC_ENGINE_LOAD_MESSAGE });
    else scope.postMessage({ type: "error", id: message.id, code: "failed", message: DOC_ENGINE_CRASH_MESSAGE, fatal: true });
  }
};
