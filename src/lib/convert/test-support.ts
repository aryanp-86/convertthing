import { readFileSync } from "node:fs";
import path from "node:path";
import type { PdfFonts } from "./pdf-write";
import type { PdfAssets } from "./pdf-open";

const root = path.join(__dirname, "../../..");

export const fixture = (name: string) => new Uint8Array(readFileSync(path.join(root, "e2e/fixtures", name)));

const pdfjs = path.join(root, "node_modules/pdfjs-dist");
export const nodeAssets: PdfAssets = {
  cMapUrl: path.join(pdfjs, "cmaps") + "/",
  standardFontDataUrl: path.join(pdfjs, "standard_fonts") + "/",
  wasmUrl: path.join(pdfjs, "wasm") + "/",
  useWorkerFetch: false,
};

const file = (...parts: string[]) => new Uint8Array(readFileSync(path.join(root, ...parts)));
export const nodeFonts = (): PdfFonts => ({
  roboto: {
    Regular: file("node_modules/pdfmake/fonts/Roboto/Roboto-Regular.ttf"),
    Medium: file("node_modules/pdfmake/fonts/Roboto/Roboto-Medium.ttf"),
    Italic: file("node_modules/pdfmake/fonts/Roboto/Roboto-Italic.ttf"),
    MediumItalic: file("node_modules/pdfmake/fonts/Roboto/Roboto-MediumItalic.ttf"),
  },
  deva: {
    Regular: file("public/fonts/noto-sans-devanagari/NotoSansDevanagari-Regular.ttf"),
    Bold: file("public/fonts/noto-sans-devanagari/NotoSansDevanagari-Bold.ttf"),
  },
});
