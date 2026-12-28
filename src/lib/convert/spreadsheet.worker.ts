import { writeHtml } from "./document-write";
import { loadFonts, LoadError } from "./pdf-fonts";
import { ConvertError, SHEET_ENGINE_CRASH_MESSAGE, SHEET_ENGINE_LOAD_MESSAGE, type SheetWorkerRequest, type SheetWorkerResponse } from "./protocol";
import { SHEET_MIME } from "./spreadsheet-plan";
import { convertSheetBytes, mapSheetError, type SheetFile } from "./spreadsheet-convert";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<SheetWorkerRequest>) => void) | null;
  postMessage(message: SheetWorkerResponse, transfer?: Transferable[]): void;
};

async function writeDoc(message: SheetWorkerRequest, doc: NonNullable<ReturnType<typeof convertSheetBytes>["doc"]>): Promise<SheetFile> {
  const { to, title } = message;
  let bytes: Uint8Array;
  if (to === "pdf") {
    const fonts = await loadFonts();
    const { writePdf } = await import("./pdf-write");
    bytes = await writePdf(doc, fonts);
  } else if (to === "docx") {
    const { writeDocx } = await import("./docx-write");
    bytes = await writeDocx(doc);
  } else bytes = new TextEncoder().encode(writeHtml(doc, title));
  return { name: `${title}.${to}`, bytes, mime: SHEET_MIME[to] };
}

async function convert(message: SheetWorkerRequest) {
  const { id, from, to, title } = message;
  const result = convertSheetBytes(new Uint8Array(message.bytes), from, to, title);
  const files = result.doc ? [await writeDoc(message, result.doc)] : result.files;
  const out = files.map((file) => ({
    name: file.name,
    mime: file.mime,
    bytes: file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer,
  }));
  scope.postMessage({ type: "done", id, files: out, notes: result.notes, warnings: result.warnings }, out.map((f) => f.bytes));
}

scope.onmessage = async (event) => {
  const message = event.data;
  if (message?.type !== "convert") return;
  try {
    await convert(message);
  } catch (raw) {
    const error = mapSheetError(raw);
    if (error instanceof ConvertError) scope.postMessage({ type: "error", id: message.id, code: error.code, message: error.message, ...(error.detail ? { detail: error.detail } : {}) });
    else if (error instanceof LoadError) scope.postMessage({ type: "error", id: message.id, code: "failed", message: SHEET_ENGINE_LOAD_MESSAGE });
    else scope.postMessage({ type: "error", id: message.id, code: "failed", message: SHEET_ENGINE_CRASH_MESSAGE, fatal: true });
  }
};
