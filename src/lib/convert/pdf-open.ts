import type { PDFDocumentProxy } from "pdfjs-dist";
import { ConvertError } from "./protocol";

export type PdfAssets = { cMapUrl: string; standardFontDataUrl: string; wasmUrl: string; useWorkerFetch: boolean };

class OffscreenCanvasFactory {
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext("2d", { willReadFrequently: true }) };
  }
  reset(target: { canvas: OffscreenCanvas }, width: number, height: number) {
    target.canvas.width = width;
    target.canvas.height = height;
  }
  destroy(target: { canvas: OffscreenCanvas | null; context: unknown }) {
    if (target.canvas) target.canvas.width = target.canvas.height = 0;
    target.canvas = null;
    target.context = null;
  }
  getNoAlphaContext(canvas: OffscreenCanvas) {
    return canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  }
}

let loaded: Promise<typeof import("pdfjs-dist/legacy/build/pdf.mjs")> | undefined;

function loadPdfjs() {
  loaded ??= (async () => {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    (globalThis as Record<string, unknown>).pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
    return pdfjs;
  })();
  loaded.catch(() => (loaded = undefined));
  return loaded;
}

export async function openPdf(bytes: Uint8Array, assets: PdfAssets): Promise<PDFDocumentProxy> {
  try {
    const pdfjs = await loadPdfjs();
    return await pdfjs.getDocument({
      data: bytes.slice(),
      isEvalSupported: false,
      disableFontFace: true,
      enableXfa: false,
      ...assets,
      ...(typeof OffscreenCanvas !== "undefined" ? { CanvasFactory: OffscreenCanvasFactory } : {}),
    } as never).promise;
  } catch (e) {
    if (e instanceof ConvertError) throw e;
    if ((e as Error)?.name === "PasswordException") throw new ConvertError("unsupported", "This PDF is password-protected");
    throw new ConvertError("unreadable", "Not a readable document");
  }
}
