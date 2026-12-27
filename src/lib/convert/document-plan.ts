export type DocFormat = "pdf" | "docx" | "txt" | "md" | "html";
export type DocTarget = "pdf" | "docx" | "txt" | "md" | "html" | "png" | "jpg" | "webp";

export const DOC_TARGETS: Record<DocFormat, DocTarget[]> = {
  pdf: ["docx", "txt", "md", "html", "png", "jpg", "webp"],
  docx: ["pdf", "html", "md", "txt"],
  md: ["pdf", "docx", "html", "txt"],
  html: ["pdf", "docx", "md", "txt"],
  txt: ["pdf", "docx", "html", "md"],
};

export const MAX_DOC_BYTES = 100 * 1024 * 1024;
export const MAX_TEXT_BYTES = 10 * 1024 * 1024;
export const MAX_DOCX_UNZIPPED = 200 * 1024 * 1024;
export const MAX_DOCX_ENTRIES = 5000;
export const MAX_IMAGE_PAGES = 200;
export const PAGE_DPI = 150;
export const MAX_PAGE_SIDE = 5000;

const ORDER: DocTarget[] = ["pdf", "docx", "html", "md", "txt", "png", "jpg", "webp"];

export function sharedDocTargets(items: { source: DocFormat }[]): DocTarget[] {
  if (!items.length) return [];
  const candidates = ORDER.filter((t) => items.every((i) => i.source === t || DOC_TARGETS[i.source].includes(t)));
  return candidates.filter((t) => !items.every((i) => i.source === t));
}
