export type FileKind =
  | "image"
  | "video"
  | "audio"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "data"
  | "archive"
  | "ebook"
  | "other";

export const KIND_NOUN: Record<FileKind, [string, string]> = {
  image: ["image", "images"],
  video: ["video", "videos"],
  audio: ["audio file", "audio files"],
  document: ["document", "documents"],
  spreadsheet: ["spreadsheet", "spreadsheets"],
  presentation: ["slide deck", "slide decks"],
  data: ["data file", "data files"],
  archive: ["archive", "archives"],
  ebook: ["ebook", "ebooks"],
  other: ["file", "files"],
};

const TARGETS: Record<FileKind, string[]> = {
  image: ["png", "jpg", "webp", "avif", "gif", "bmp", "tiff", "ico", "svg", "svg-embed", "pdf"],
  video: ["mp4", "webm", "mov", "mkv", "gif", "mp3"],
  audio: ["mp3", "wav", "ogg", "flac", "aac", "m4a"],
  document: ["pdf", "docx", "html", "md", "txt", "png", "jpg", "webp"],
  spreadsheet: ["csv", "xlsx", "ods", "json", "yaml", "pdf", "html", "docx"],
  presentation: ["pptx", "odp", "pdf"],
  data: ["json", "yaml", "csv"],
  archive: ["zip", "tar", "gz", "7z"],
  ebook: ["epub", "mobi", "azw3", "pdf"],
  other: [],
};

const KIND_BY_EXT: Record<string, FileKind> = Object.fromEntries(
  (
    [
      ["image", "png jpg jpeg webp avif gif bmp tif tiff ico heic heif svg jxl"],
      ["video", "mp4 webm mov mkv avi m4v wmv flv mpeg mpg 3gp"],
      ["audio", "mp3 wav ogg oga flac aac m4a opus wma aiff"],
      ["document", "pdf doc docx odt rtf txt html htm md markdown"],
      ["spreadsheet", "xls xlsx ods"],
      ["presentation", "ppt pptx odp key"],
      ["data", "json yaml yml xml csv tsv toml"],
      ["archive", "zip tar gz tgz 7z rar bz2 xz"],
      ["ebook", "epub mobi azw azw3 fb2"],
    ] as const
  ).flatMap(([kind, exts]) => exts.split(" ").map((ext) => [ext, kind])),
);

const KIND_BY_MIME: [string, FileKind][] = [
  ["image/", "image"],
  ["video/", "video"],
  ["audio/", "audio"],
  ["text/", "document"],
];

const SAME: Record<string, string> = { jpeg: "jpg", tif: "tiff", yml: "yaml", htm: "html", markdown: "md" };

export function detect(file: File): { ext: string; kind: FileKind } {
  const dot = file.name.lastIndexOf(".");
  const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  const kind = KIND_BY_EXT[ext] ?? KIND_BY_MIME.find(([prefix]) => file.type.startsWith(prefix))?.[1] ?? "other";
  return { ext, kind };
}

export const ownFormat = (ext: string): string => SAME[ext] ?? ext;

export const kindTargets = (kind: FileKind): string[] => TARGETS[kind];

const LABELS: Record<string, string> = { svg: "svg (traced)", "svg-embed": "svg (embedded)" };

export const targetLabel = (target: string): string => LABELS[target] ?? target;

export const targetExt = (target: string): string => (target === "svg-embed" ? "svg" : target);

export function targetsFor(kind: FileKind, ext: string): string[] {
  const own = ownFormat(ext);
  return TARGETS[kind].filter((target) => target !== own && !(own === "svg" && target === "svg-embed"));
}

const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  const step = Math.min(UNITS.length - 1, Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1000)));
  return new Intl.NumberFormat(undefined, {
    style: "unit",
    unit: UNITS[step],
    unitDisplay: "short",
    maximumFractionDigits: step < 2 ? 0 : 1,
  }).format(bytes / 1000 ** step);
}
