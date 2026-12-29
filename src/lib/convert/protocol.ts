import type { DataFormat } from "./data-plan";
import type { SheetSource, SheetTarget } from "./spreadsheet-plan";
import type { DocFormat, DocTarget } from "./document-plan";
export type ImageFormat =
  | "png"
  | "jpg"
  | "gif"
  | "webp"
  | "bmp"
  | "tiff"
  | "ico"
  | "avif"
  | "heic"
  | "jxl"
  | "svg";

export type SvgTarget = "svg" | "svg-embed";

export type TargetFormat = "png" | "jpg" | "webp" | "avif" | "gif" | "bmp" | "tiff" | "ico" | "pdf" | SvgTarget;

export type ConvertErrorCode = "unreadable" | "too_large" | "unsupported" | "failed";

export type WorkerRequest =
  | { type: "init" }
  | { type: "convert"; id: number; bytes: ArrayBuffer; from: ImageFormat; to: TargetFormat; maxTotalPixels: number; lowMemory: boolean; title?: string; quality?: number }
  | GifFramesRequest;

export type WorkerResponse =
  | { type: "ready" }
  | { type: "done"; id: number; bytes: ArrayBuffer; mime: string }
  | { type: "error"; id: number; code: ConvertErrorCode; message: string; fatal?: boolean };

export const ENGINE_LOAD_MESSAGE = "Couldn't load the image engine. Check your connection and try again.";
export const ENGINE_CRASH_MESSAGE = "The image engine crashed. Try again.";

export class ConvertError extends Error {
  readonly code: ConvertErrorCode;
  readonly detail?: string;

  constructor(code: ConvertErrorCode, message: string, detail?: string) {
    super(message);
    this.name = "ConvertError";
    this.code = code;
    if (detail !== undefined) this.detail = detail;
  }
}

export type GifFramesRequest = {
  type: "gif-frames";
  id: number;
  width: number;
  height: number;
  delayCs: number;
  frames: ArrayBuffer[];
};

export type MediaPlanPayload = import("./media-plan").Plan;

export type MediaWorkerRequest =
  | { type: "convert"; id: number; file: File; plan: MediaPlanPayload; width?: number; height?: number; durationS: number }
  | { type: "probe"; id: number; file: File; hang?: boolean };

export type MediaWorkerResponse =
  | { type: "progress"; id: number; value: number }
  | { type: "probe"; id: number; result: import("./media-plan").MediaProbe | null }
  | { type: "done"; id: number; bytes: ArrayBuffer; mime: string; remuxed: boolean }
  | {
      type: "frames";
      id: number;
      width: number;
      height: number;
      delayCs: number;
      frames: ArrayBuffer[];
      trimmed: boolean;
    }
  | { type: "error"; id: number; code: ConvertErrorCode; message: string; fatal?: boolean };

export type DocNote = "text-only" | "lost-characters";

export type DocWorkerRequest = { type: "convert"; id: number; bytes: ArrayBuffer; from: DocFormat; to: DocTarget; title: string; lowMemory: boolean };

export type DocWorkerResponse =
  | { type: "progress"; id: number; value: number }
  | { type: "done"; id: number; bytes: ArrayBuffer; mime: string; notes: DocNote[] }
  | { type: "pages"; id: number; pages: { bytes: ArrayBuffer; mime: string }[]; total: number; notes: DocNote[] }
  | { type: "error"; id: number; code: ConvertErrorCode; message: string; fatal?: boolean };

export type DataWorkerRequest = { type: "convert"; id: number; bytes: ArrayBuffer; from: DataFormat; to: DataFormat };

export type DataWorkerResponse =
  | { type: "done"; id: number; bytes: ArrayBuffer; mime: string }
  | { type: "error"; id: number; code: ConvertErrorCode; message: string; fatal?: boolean };

export const DATA_ENGINE_CRASH_MESSAGE = "The data engine crashed. Try again.";

export const DOC_ENGINE_LOAD_MESSAGE = "Couldn't load the document engine. Check your connection and try again.";
export const DOC_ENGINE_CRASH_MESSAGE = "The document engine crashed. Try again.";

export type SheetWorkerRequest = { type: "convert"; id: number; bytes: ArrayBuffer; from: SheetSource; to: SheetTarget; title: string };

export type SheetWorkerResponse =
  | { type: "done"; id: number; files: { name: string; bytes: ArrayBuffer; mime: string }[]; notes: string[]; warnings: string[] }
  | { type: "error"; id: number; code: ConvertErrorCode; message: string; detail?: string; fatal?: boolean };

export const SHEET_ENGINE_LOAD_MESSAGE = "Couldn't load the spreadsheet engine. Check your connection and try again.";
export const SHEET_ENGINE_CRASH_MESSAGE = "The spreadsheet engine crashed. Try again.";
