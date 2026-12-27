import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const modules = path.join(root, "node_modules");
const vendor = path.join(root, "public", "vendor");

rmSync(vendor, { recursive: true, force: true });
mkdirSync(vendor, { recursive: true });

const pdfjs = path.join(modules, "pdfjs-dist");
for (const dir of ["cmaps", "standard_fonts"]) cpSync(path.join(pdfjs, dir), path.join(vendor, "pdfjs", dir), { recursive: true });
cpSync(path.join(pdfjs, "wasm"), path.join(vendor, "pdfjs", "wasm"), { recursive: true, filter: (src) => !path.basename(src).startsWith("quickjs") });

const roboto = path.join(modules, "pdfmake", "fonts", "Roboto");
cpSync(roboto, path.join(vendor, "roboto"), { recursive: true, filter: (src) => src === roboto || src.endsWith(".ttf") });
