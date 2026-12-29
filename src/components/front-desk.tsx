"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { convertDataFile } from "@/lib/convert/data-engine";
import { DATA_TARGETS, sharedDataTargets, type DataFormat } from "@/lib/convert/data-plan";
import { DOC_TARGETS, sharedDocTargets, type DocFormat, type DocTarget } from "@/lib/convert/document-plan";
import { convertDocument } from "@/lib/convert/document-engine";
import { convert, preload } from "@/lib/convert/engine";
import { convertSpreadsheet } from "@/lib/convert/spreadsheet-engine";
import { SHEET_TARGETS, sharedSheetTargets, type SheetFormat, type SheetTarget } from "@/lib/convert/spreadsheet-plan";
import { LEGACY_MEDIA_EXTENSIONS, producibleTargets, sharedProducible, type MediaFormat, type MediaSourceInfo, type MediaTarget } from "@/lib/convert/media-plan";
import { convertMedia } from "@/lib/convert/media-engine";
import { probeMedia } from "@/lib/convert/media-probe";
import { JpgSizes } from "@/lib/convert/jpg-sizes";
import { mapPool } from "@/lib/convert/pool";
import {
  effectiveQuality,
  isQualityTarget,
  parseQuality,
  QUALITY_PRESETS,
  QUALITY_STORAGE_KEY,
  serializeQuality,
  type QualitySettings,
  type QualityTarget,
} from "@/lib/convert/quality";
import { buildDownload, outputBytes, outputName, saveBlob, type Output } from "@/lib/convert/package";
import type { ConvertError, ImageFormat, TargetFormat } from "@/lib/convert/protocol";
import { isDataExtension, sniffData, sniffDocument, sniffImage, sniffSpreadsheet } from "@/lib/convert/sniff";
import { readZipDirectory } from "@/lib/convert/zip";
import { detect, formatBytes, KIND_NOUN, kindTargets, ownFormat, targetExt, targetLabel, targetsFor, type FileKind } from "@/lib/formats";
import { exception, log, now, sessionId, track } from "@/lib/analytics";
import { useExit } from "@/lib/use-exit";
import { CustomQuality } from "./custom-quality";
import { FormatSelect } from "./format-select";
import { ALERT_BUBBLE, BASE_W, BUBBLE, DESK_PANEL, FLOOR_DY, gazeVars, layout, OfficeScene, SIGN, type Pose, type Spot } from "./office-scene";

type Status = "idle" | "queued" | "working" | "done" | "skipped" | "failed";
type Item = {
  id: string;
  file: File;
  ext: string;
  kind: FileKind;
  source: ImageFormat | MediaFormat | DocFormat | DataFormat | SheetFormat | null;
  media?: MediaSourceInfo;
  targets: string[];
  target: string;
  status: Status;
  error?: string;
  progress?: number;
  note?: string;
  output?: Output;
};
type Download = { blob: Blob; filename: string; count: number };
type Gaze = readonly [number, number] | null;

const VIEW_Y = -160;
const VIEW_H = 770 + FLOOR_DY;
const MAX_SHEETS = 3;
const MAX_FILES = 200;
const INTAKE_CONCURRENCY = 4;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
const plural = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
const noun = (kind: FileKind, n: number) => `${n} ${KIND_NOUN[kind][n === 1 ? 0 : 1]}`;

const DUMMY_TRACE_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const noticeTraceId = () => sessionId() ?? (process.env.NODE_ENV !== "production" ? DUMMY_TRACE_ID : undefined);

const SNIFF_BYTES = 4096;
const BAD_IMAGE = "Not a readable image";
const BAD_MEDIA = "Not a readable media file";
const BAD_DOC = "Not a readable document";
const BAD_DATA = "Not a readable data file";
const BAD_SHEET = "Not a readable spreadsheet";
const ZIP_TAIL = 256 * 1024;
const DOC_EXTENSIONS = new Set(["pdf", "docx", "txt", "md", "markdown", "html", "htm"]);

async function buildItem(file: File, id: string): Promise<Item> {
  const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
  const sniffed = sniffImage(head);
  const { ext, kind } = detect(file);
  const base = { id, file, ext, source: null, status: "idle" as Status };
  if (sniffed) {
    const targets = targetsFor("image", sniffed);
    return { ...base, ext: sniffed, kind: "image", source: sniffed, targets, target: targets[0] ?? "" };
  }
  if (kind === "image" || file.type.startsWith("image/")) {
    return { ...base, kind: "other", targets: [], target: "", status: "failed", error: BAD_IMAGE };
  }
  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  const tail = isZip ? new Uint8Array(await file.slice(Math.max(0, file.size - ZIP_TAIL)).arrayBuffer()) : null;
  const zipDirectory = tail ? readZipDirectory(tail, file.size) : null;
  const doc = sniffDocument(head, ext, file.type, zipDirectory);
  if (doc) {
    const targets = DOC_TARGETS[doc];
    return { ...base, ext: doc, kind: "document", source: doc, targets, target: targets[0] };
  }
  const sheet = sniffSpreadsheet(head, ext, zipDirectory);
  if (sheet) {
    const targets = SHEET_TARGETS[sheet];
    return { ...base, ext: sheet, kind: "spreadsheet", source: sheet, targets, target: targets[0] };
  }
  const data = sniffData(head, ext, file.type);
  if (data) {
    const targets = DATA_TARGETS[data];
    return { ...base, ext: data, kind: "data", source: data, targets, target: targets[0] };
  }
  if (ext === "xlsx" || ext === "ods") return { ...base, kind: "other", targets: [], target: "", status: "failed", error: BAD_SHEET };
  if (isDataExtension(ext)) return { ...base, kind: "other", targets: [], target: "", status: "failed", error: BAD_DATA };
  if (DOC_EXTENSIONS.has(ext)) return { ...base, kind: "other", targets: [], target: "", status: "failed", error: BAD_DOC };
  if (LEGACY_MEDIA_EXTENSIONS.has(ext)) return { ...base, kind, targets: [], target: "" };
  const probed = await probeMedia(file);
  if (probed) {
    const targets = producibleTargets(probed, targetsFor(probed.kind, probed.source));
    return { ...base, ext: probed.source, kind: probed.kind, source: probed.source, media: probed, targets, target: targets[0] ?? "" };
  }
  if (kind === "video" || kind === "audio" || file.type.startsWith("video/") || file.type.startsWith("audio/")) {
    return { ...base, kind: "other", targets: [], target: "", status: "failed", error: BAD_MEDIA };
  }
  return { ...base, kind, targets: [], target: "" };
}

const isBad = (i: Item) => i.status === "failed" && (i.error === BAD_IMAGE || i.error === BAD_MEDIA || i.error === BAD_DOC || i.error === BAD_DATA || i.error === BAD_SHEET) && i.source === null;
const SUPPORTED: FileKind[] = ["image", "video", "audio", "document", "spreadsheet", "data"];
const canRun = (i: Item) => SUPPORTED.includes(i.kind) && i.source !== null && i.targets.length > 0;
const isComingSoon = (i: Item) => !canRun(i) && !isBad(i);

async function buildAndReport(file: File, id: string): Promise<Item> {
  const item = await buildItem(file, id);
  if (isComingSoon(item)) {
    const properties = { kind: item.kind, ext: item.ext, mime: file.type, input_bytes: file.size };
    track("coming_soon_requested", properties);
    log.info("coming soon file added", properties);
  }
  return item;
}

const clearRun = (i: Item): Item =>
  isBad(i) ? i : { ...i, status: "idle", error: undefined, output: undefined, progress: undefined, note: undefined };

function readStoredQuality(): QualitySettings {
  if (typeof window === "undefined") return parseQuality(null);
  try {
    return parseQuality(localStorage.getItem(QUALITY_STORAGE_KEY));
  } catch {
    return parseQuality(null);
  }
}

const SIZE_PREVIEW_MAX_BYTES = 25 * 1024 * 1024;
const SIZE_DEBOUNCE_MS = 300;
const DOWNLOADED_MS = 3000;
const EXIT_MS = 160;

type SizeState = { owner: Blob | null; map: Record<number, number | null> };

const QUALITY_OPTIONS = [...QUALITY_PRESETS.map(String), "custom"];

function sharedKindOf(list: Item[]): FileKind | null {
  return list.length > 0 && list.every((i) => i.kind === list[0].kind) ? list[0].kind : null;
}

function sharedTargetsOf(list: Item[], kind: FileKind | null): string[] {
  if (!kind || !SUPPORTED.includes(kind)) return [];
  if (kind === "document") return sharedDocTargets(list.filter(canRun).map((i) => ({ source: i.source as DocFormat })));
  if (kind === "spreadsheet") return sharedSheetTargets(list.filter(canRun).map((i) => ({ source: i.source as SheetFormat })));
  if (kind === "data") return sharedDataTargets(list.filter(canRun).map((i) => ({ source: i.source as DataFormat })));
  const infos = list.filter((i) => canRun(i) && i.media).map((i) => i.media!);
  return sharedProducible(infos, kindTargets(kind))
    .filter((t) => !list.every((i) => ownFormat(i.ext) === t))
    .filter((t) => t !== "svg-embed" || !list.some((i) => i.ext === "svg"));
}

const walkDistance = (w: number) => {
  const { spots } = layout(w);
  return spots.machine[0] - spots.out[0];
};

const stretch = (ms: number, w: number) => ms * Math.min(2, walkDistance(w) / walkDistance(BASE_W));

type Extent = number | string;
type Box = { x: Extent; y: number; w: Extent; h: number };

const box = (prefix: string, r: Box) => ({
  [`--${prefix}x`]: `calc((${r.x}) / var(--view-w) * 100%)`,
  [`--${prefix}y`]: `${((r.y - VIEW_Y) / VIEW_H) * 100}%`,
  [`--${prefix}w`]: `calc((${r.w}) / var(--view-w) * 100%)`,
  [`--${prefix}h`]: `${(r.h / VIEW_H) * 100}%`,
});

const sceneBox = {
  ...box("p", { x: "794 + var(--d) - var(--grow)", y: -100, w: "522 + var(--grow)", h: 314 }),
  ...box("d", DESK_PANEL),
  ...box("s", SIGN),
  ...box("b", BUBBLE),
  ...box("g", { ...ALERT_BUBBLE, x: `${ALERT_BUBBLE.x} + var(--mx-shift)` }),
} as CSSProperties;

export function FrontDesk({ title, lead }: { title: string; lead: string }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [viewW, setViewW] = useState(BASE_W);
  const layRef = useRef(layout(BASE_W));
  const run = useRef(0);
  const seq = useRef(0);
  const depth = useRef(0);
  const frame = useRef(0);
  const reduced = useRef(false);
  const spotRef = useRef<Spot>("desk");
  const teddyEl = useRef<SVGGElement | null>(null);
  const setTeddy = useCallback((el: SVGGElement | null) => {
    teddyEl.current = el;
  }, []);
  const pointerOn = useRef(false);
  const lookRef = useRef<Gaze>(null);
  const pending = useRef<Promise<Item[]>[]>([]);
  const pendingCount = useRef(0);
  const capNote = useRef("");
  const convertingRef = useRef(false);
  const warmed = useRef(false);
  const itemsRef = useRef<Item[]>([]);
  const focusId = useRef<string | null>(null);

  const [spot, setSpot] = useState<Spot>("desk");
  const [moveMs, setMoveMs] = useState(0);
  const [walking, setWalking] = useState(false);
  const [pose, setPose] = useState<Pose>("rest");
  const [look, setLook] = useState<Gaze>(null);
  const [pointer, setPointer] = useState<Gaze>(null);
  const [tray, setTray] = useState(0);
  const [held, setHeld] = useState(0);
  const [flying, setFlying] = useState(0);
  const [flightKey, setFlightKey] = useState(0);
  const [hopKey, setHopKey] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leverDown, setLeverDown] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState("");
  const [chosen, setChosen] = useState("");
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState({ n: 0, total: 0 });
  const [download, setDownload] = useState<Download | null>(null);
  const [failure, setFailure] = useState<{ traceId?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [quality, setQuality] = useState<QualitySettings>(readStoredQuality);
  const [sizeState, setSizeState] = useState<SizeState>({ owner: null, map: {} });
  const sizer = useRef<JpgSizes | null>(null);
  const qualityTrigger = useRef<HTMLButtonElement>(null);
  const [downloadedFor, setDownloadedFor] = useState<Download | null>(null);
  const downloadedTimer = useRef(0);
  const [customFor, setCustomFor] = useState<QualityTarget | null>(null);

  useLayoutEffect(() => {
    layRef.current = layout(viewW);
  }, [viewW]);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect();
      if (height > 0) setViewW((width * VIEW_H) / height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const ms = (n: number) => (reduced.current ? 0 : n);

  const walk = useCallback(async (to: Spot, duration: number, token: number) => {
    const d = reduced.current ? 0 : duration;
    spotRef.current = to;
    setMoveMs(d);
    setWalking(d > 0);
    setSpot(to);
    await wait(d);
    if (run.current !== token) return false;
    setWalking(false);
    return true;
  }, []);

  const toView = useCallback((clientX: number, clientY: number): Gaze => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [pt.x, pt.y];
  }, []);

  const writeGaze = useCallback((g: Gaze) => {
    const el = teddyEl.current;
    if (!el) return;
    const { gx, gy, hr } = gazeVars(layRef.current.spots, spotRef.current, g);
    el.style.setProperty("--gx", String(gx));
    el.style.setProperty("--gy", String(gy));
    el.style.setProperty("--hr", `${hr}deg`);
  }, []);

  const releasePointer = useCallback(() => {
    if (!pointerOn.current) return;
    pointerOn.current = false;
    writeGaze(lookRef.current);
    setPointer(null);
  }, [writeGaze]);

  const trackPointer = useCallback(
    (clientX: number, clientY: number) => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        const g = toView(clientX, clientY);
        if (!g) return releasePointer();
        if (pointerOn.current) return writeGaze(g);
        pointerOn.current = true;
        setPointer(g);
      });
    },
    [toView, writeGaze, releasePointer],
  );

  const deliver = useCallback(
    async (list: FileList | null | undefined) => {
      if (!list?.length) return;
      if (convertingRef.current) {
        setStatus("Gon is busy converting. Add files when he is done.");
        return;
      }
      const room = Math.max(0, MAX_FILES - itemsRef.current.length - pendingCount.current);
      const files = Array.from(list);
      const accepted = files.slice(0, room);
      const leftOut = files.length - accepted.length;
      const capMessage = leftOut
        ? `Gon can hold ${MAX_FILES} files at a time. ${leftOut} ${leftOut === 1 ? "file was" : "files were"} left out.`
        : "";
      if (!accepted.length) {
        setStatus(capMessage);
        return;
      }
      capNote.current = capMessage;
      pendingCount.current += accepted.length;
      pending.current.push(mapPool(accepted, INTAKE_CONCURRENCY, (file) => buildAndReport(file, `f${seq.current++}`)));
      setDownload(null);
      setFailure(null);
      setStatus(`${plural(accepted.length)} handed to Gon at the front desk.${capMessage ? ` ${capMessage}` : ""}`);
      const token = ++run.current;
      const sheets = Math.min(pendingCount.current, MAX_SHEETS);
      const alive = () => run.current === token;
      const pause = async (n: number) => {
        await wait(reduced.current ? 0 : n);
        return alive();
      };

      setBusy(true);
      setLeverDown(false);
      setHeld(0);
      setFlying(0);
      setTray(sheets);
      setLook(layRef.current.look.tray);
      setHopKey((k) => k + 1);
      if (spotRef.current !== "desk") {
        setPose("rest");
        if (spotRef.current === "machine" && !(await walk("out", stretch(480, layRef.current.w), token))) return;
        if (!(await walk("desk", 360, token))) return;
      }
      if (!(await pause(220))) return;
      setPose("reach");
      if (!(await pause(260))) return;
      setTray(0);
      setHeld(sheets);
      setPose("carry");
      setLook(layRef.current.look.hopper);
      if (!(await walk("out", 420, token))) return;
      if (!(await walk("machine", stretch(520, layRef.current.w), token))) return;
      setPose("toss");
      if (!(await pause(280))) return;
      setHeld(0);
      setFlying(sheets);
      setFlightKey((k) => k + 1);
      if (!(await pause(620))) return;
      const arrived = (await Promise.all(pending.current)).flat();
      if (!alive()) return;
      pending.current = [];
      pendingCount.current = 0;
      setFlying(0);
      setItems((prev) => [...prev.map(clearRun), ...arrived]);
      setPose("rest");
      setLook(layRef.current.look.screen);
      setBusy(false);
      const all = [...itemsRef.current, ...arrived];
      const kind = sharedKindOf(all);
      const unreadable = arrived.filter(isBad).length;
      const note = unreadable ? ` ${unreadable === 1 ? "1 file" : `${unreadable} files`} couldn't be read.` : "";
      const ask = all.some((i) => i.targets.length > 0)
        ? kind
          ? " Pick a format."
          : " Pick a format for each."
        : "";
      setStatus(
        `Gon put ${kind && !unreadable ? noun(kind, arrived.length) : plural(arrived.length)} on the converter.${note}${ask}${capNote.current ? ` ${capNote.current}` : ""}`,
      );
      capNote.current = "";
      if (!(await pause(1400))) return;
      setLook(null);
    },
    [walk],
  );

  useEffect(() => () => window.clearTimeout(downloadedTimer.current), []);

  const saveDownload = (target: Download) => {
    saveBlob(target.blob, target.filename);
    window.clearTimeout(downloadedTimer.current);
    setDownloadedFor(target);
    downloadedTimer.current = window.setTimeout(() => setDownloadedFor(null), DOWNLOADED_MS);
  };

  const pull = async () => {
    if (download) {
      saveDownload(download);
      return;
    }
    const jobs = items.filter(canRun).map((item) => ({ item, to: sharedKind ? sharedTarget : item.target }));
    const todo = jobs.filter((j) => ownFormat(j.item.ext) !== j.to);
    if (!todo.length) return;
    const token = ++run.current;
    setFailure(null);
    convertingRef.current = true;
    setConverting(true);
    setBusy(true);
    setProgress({ n: 0, total: todo.length });
    setItems((prev) =>
      prev.map((i) => {
        const job = jobs.find((j) => j.item.id === i.id);
        if (!job) return i;
        if (ownFormat(i.ext) === job.to) return { ...i, status: "skipped", output: { name: outputName(i.file.name, job.to), format: ownFormat(i.ext), blob: i.file } };
        return { ...i, status: "queued", error: undefined, output: undefined };
      }),
    );
    sizer.current?.cancelExcept(todo.some((j) => j.to === "jpg") ? effectiveQuality(quality.jpg) : null);
    if (todo.some((j) => j.to === "gif")) preload();
    setStatus(sharedKind ? `Converting ${noun(sharedKind, todo.length)} to ${targetLabel(sharedTarget)}.` : `Converting ${plural(todo.length)}.`);
    let ready: Download | null = null;
    let downloadFailed = false;
    let autoSave = false;
    const lever = (async () => {
      setLook(layRef.current.look.knob);
      setPose("lever");
      await wait(ms(280));
      setPose("pull");
      setLeverDown(true);
      await wait(ms(460));
    })();
    try {
      const results = new Map<string, Output | string>();
      let n = 0;
      let trimmed = 0;
      for (const { item, to } of todo) {
        setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: "working" } : i)));
        const started = now();
        const common = { kind: item.kind, from: item.source, to, input_bytes: item.file.size };
        try {
          let output: Output;
          let note: string | undefined;
          if (item.kind === "image") {
            const cached = to === "jpg" && item.file === sizeFile ? sizer.current?.blob(effectiveQuality(quality.jpg)) : undefined;
            let blob: Blob | undefined;
            if (cached) blob = await cached.catch(() => undefined);
            blob ??= await convert(item.file, item.source as ImageFormat, to as TargetFormat, {
              quality: sharedKind === "image" && isQualityTarget(to) ? effectiveQuality(quality[to]) : undefined,
            });
            output = { name: outputName(item.file.name, to), format: targetExt(to), blob };
          } else if (item.kind === "spreadsheet" || (item.kind === "data" && (to === "xlsx" || to === "ods"))) {
            const from = item.kind === "data" ? "csv" : (item.source as SheetFormat);
            const result = await convertSpreadsheet(item.file, from, to as SheetTarget);
            if (result.warnings.length) log.info("spreadsheet writer warnings", { ...common, warnings: result.warnings });
            note = result.notes.join(", ") || undefined;
            output =
              result.files.length === 1
                ? { name: outputName(item.file.name, to), format: to, blob: result.files[0].blob }
                : { name: outputName(item.file.name, to).replace(/\.[^.]*$/, ""), format: to, files: result.files };
          } else if (item.kind === "data") {
            const blob = await convertDataFile(item.file, item.source as DataFormat, to as DataFormat);
            output = { name: outputName(item.file.name, to), format: to, blob };
          } else if (item.kind === "document") {
            const result = await convertDocument(item.file, item.source as DocFormat, to as DocTarget, (progress) =>
              setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, progress } : i))),
            );
            const notes: string[] = [];
            if (result.notes.includes("text-only")) notes.push("text only");
            if ("pages" in result.output) {
              const { pages, total } = result.output;
              notes.push(pages.length < total ? `first ${pages.length} of ${total} pages` : `${pages.length} ${pages.length === 1 ? "page" : "pages"}`);
              output = { name: outputName(item.file.name, to).replace(/\.[^.]*$/, ""), format: to, pages };
            } else output = { name: outputName(item.file.name, to), format: to, blob: result.output.blob };
            if (result.notes.includes("lost-characters")) notes.push("some characters lost");
            note = notes.join(", ") || undefined;
          } else {
            const result = await convertMedia(item.file, item.media!, to as MediaTarget, (progress) =>
              setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, progress } : i))),
            );
            if (result.trimmed) {
              note = "first 15s";
              trimmed += 1;
            }
            output = { name: outputName(item.file.name, to), format: to, blob: result.blob };
          }
          results.set(item.id, output);
          track("conversion_completed", { ...common, output_bytes: outputBytes(output), duration_ms: Math.round(now() - started), note });
          setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: "done", output, note, progress: undefined } : i)));
        } catch (error) {
          const message = (error as ConvertError).message || "Conversion failed";
          const raw = (error as Partial<ConvertError>).code;
          const code = raw ?? "unknown";
          const detail = (error as Partial<ConvertError>).detail;
          const duration_ms = Math.round(now() - started);
          const trace_id = sessionId();
          track("conversion_failed", { ...common, code, message, duration_ms, trace_id, ...(detail ? { detail } : {}) });
          log.error("conversion failed", { ...common, code, message, duration_ms, trace_id, ...(detail ? { detail } : {}) });
          if (raw === undefined || raw === "failed") exception(error, { ...common, code, duration_ms, trace_id, ...(detail ? { detail } : {}) });
          results.set(item.id, message);
          setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: "failed", error: message } : i)));
        }
        n += 1;
        setProgress({ n, total: todo.length });
        setShakeKey((k) => k + 1);
      }

      const outputs: Output[] = [];
      let converted = 0;
      let failed = 0;
      let reason = "";
      for (const { item, to } of jobs) {
        const r = results.get(item.id);
        if (typeof r === "string") {
          failed += 1;
          reason ||= r;
        } else if (r) {
          converted += 1;
          outputs.push(r);
        } else {
          outputs.push({ name: outputName(item.file.name, to), format: ownFormat(item.ext), blob: item.file });
        }
      }
      const skipped = jobs.length - todo.length;
      if (outputs.length) {
        try {
          const built = await buildDownload(outputs);
          ready = { ...built, count: outputs.length };
        } catch {
          downloadFailed = true;
          log.warn("download build failed", { outputs: outputs.length, trace_id: sessionId() });
          reason ||= "Couldn't build the download";
        }
      }
      autoSave = ready !== null && failed === 0 && !downloadFailed;
      const parts = [
        converted && `${converted} converted`,
        skipped && `${skipped} skipped`,
        failed && `${failed} failed`,
      ].filter(Boolean);
      const summary = { converted, skipped, failed, trimmed, download_ready: Boolean(ready) };
      if (failed || downloadFailed) {
        setCopied(false);
        setFailure({ traceId: noticeTraceId() });
      }
      track("conversion_batch_finished", summary);
      log.info("conversion batch finished", summary);
      setStatus(
        ready
          ? `Done. ${parts.join(", ")}.${trimmed ? ` ${trimmed} GIF${trimmed === 1 ? "" : "s"} trimmed to 15 seconds.` : ""} Your download is ready.`
          : `Nothing to download. ${[parts.join(", "), reason.replace(/\.$/, "")].filter(Boolean).join(". ")}.`,
      );
    } catch (error) {
      const trace_id = sessionId();
      log.error("conversion run crashed", { message: error instanceof Error ? error.message : String(error), trace_id });
      exception(error, { trace_id });
      setCopied(false);
      setFailure({ traceId: noticeTraceId() });
      setStatus("Something went wrong while converting. Try again.");
    } finally {
      await lever;
      setLeverDown(false);
      setPose("rest");
      setLook(layRef.current.look.screen);
      await wait(ms(320));
      setDownload(ready);
      if (autoSave && ready) saveDownload(ready);
      convertingRef.current = false;
      setConverting(false);
      if (run.current === token) {
        setBusy(false);
        setLook(null);
      }
    }
  };

  const remove = async (item: Item) => {
    const left = items.filter((i) => i.id !== item.id).map(clearRun);
    setItems(left);
    setDownload(null);
    setFailure(null);
    setStatus(`${item.file.name} removed.`);
    if (left.length) {
      const at = items.findIndex((i) => i.id === item.id);
      focusId.current = (left[at] ?? left[at - 1]).id;
      return;
    }
    inputRef.current?.focus();
    if (pendingCount.current > 0) return;
    const token = ++run.current;
    setBusy(true);
    setPose("rest");
    if (!(await walk("out", 520, token))) return;
    if (!(await walk("desk", 380, token))) return;
    setBusy(false);
  };

  useEffect(() => {
    if (!failure) return;
    const dismiss = (e: Event) => {
      if (e instanceof KeyboardEvent && ["Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      if (e.target instanceof Element && e.target.closest(".bubble--alert, .toast")) return;
      setFailure(null);
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", dismiss, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", dismiss, true);
    };
  }, [failure]);

  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => (reduced.current = mq.matches);
    sync();
    mq.addEventListener("change", sync);

    const aim = (e: DragEvent) => trackPointer(e.clientX, e.clientY);
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      aim(e);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current) return;
      setDragging(false);
      releasePointer();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      releasePointer();
      deliver(e.dataTransfer?.files);
    };
    const events = [
      ["dragenter", enter],
      ["dragover", over],
      ["dragleave", leave],
      ["drop", drop],
    ] as const;
    events.forEach(([type, fn]) => window.addEventListener(type, fn));

    const scene = sceneRef.current;
    const io = new IntersectionObserver(([entry]) => scene?.toggleAttribute("data-offscreen", !entry.isIntersecting));
    if (scene) io.observe(scene);

    return () => {
      mq.removeEventListener("change", sync);
      events.forEach(([type, fn]) => window.removeEventListener(type, fn));
      io.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [deliver, trackPointer, releasePointer]);

  useEffect(() => {
    if (warmed.current || !items.some((i) => canRun(i) && i.kind !== "document" && i.kind !== "data" && i.kind !== "spreadsheet")) return;
    warmed.current = true;
    preload();
  }, [items]);

  useEffect(() => {
    lookRef.current = look;
  }, [look]);

  useEffect(() => {
    itemsRef.current = items;
    if (!focusId.current) return;
    document.querySelector<HTMLElement>(`[data-remove="${focusId.current}"]`)?.focus();
    focusId.current = null;
  }, [items]);

  const gaze = pointer ?? look;
  const screenOn = items.length > 0;
  const sharedKind = sharedKindOf(items);
  const sharedTargets = sharedTargetsOf(items, sharedKind);
  const sharedTarget = sharedTargets.includes(chosen) ? chosen : (sharedTargets[0] ?? "");
  const allDone = sharedKind !== null && items.every((i) => ownFormat(i.ext) === sharedTarget);
  const canConvert = sharedKind ? sharedTargets.length > 0 && !allDone && items.some(canRun) : items.some(canRun);
  const lock = busy || converting;
  const downloaded = download !== null && downloadedFor === download;
  const convertLabel = converting
    ? "Converting"
    : downloaded
      ? "Downloaded"
      : download
      ? download.count === 1
        ? "Download"
        : "Download zip"
      : "Convert";
  const allBad = items.length > 0 && items.every(isBad);

  const pickShared = (value: string) => {
    setChosen(value);
    setDownload(null);
    setItems((prev) => prev.map((i) => clearRun(i.targets.includes(value) ? { ...i, target: value } : i)));
  };

  const qualityTarget: QualityTarget | null = sharedKind === "image" && isQualityTarget(sharedTarget) ? sharedTarget : null;

  if (customFor !== null && (customFor !== qualityTarget || converting)) setCustomFor(null);
  const closeCustom = useCallback(() => setCustomFor(null), []);

  const sizeItem =
    items.length === 1 &&
    items[0].kind === "image" &&
    canRun(items[0]) &&
    items[0].source !== "jpg" &&
    items[0].file.size <= SIZE_PREVIEW_MAX_BYTES
      ? items[0]
      : null;
  const sizeFile = sizeItem?.file ?? null;
  const sizeSource = sizeItem?.source ?? null;
  const previewing = sizeFile !== null && qualityTarget === "jpg";
  const jpgChoice = quality.jpg;
  const sizes = sizeState.owner === sizeFile ? sizeState.map : {};

  useEffect(() => {
    if (!sizeFile || !sizeSource) return;
    const instance = new JpgSizes(
      (q, signal) => convert(sizeFile, sizeSource as ImageFormat, "jpg", { quality: q, signal }),
      (q, bytes) => setSizeState((prev) => ({ owner: sizeFile, map: { ...(prev.owner === sizeFile ? prev.map : {}), [q]: bytes } })),
      (q) => setSizeState((prev) => ({ owner: sizeFile, map: { ...(prev.owner === sizeFile ? prev.map : {}), [q]: null } })),
    );
    sizer.current = instance;
    return () => {
      instance.dispose();
      if (sizer.current === instance) sizer.current = null;
    };
  }, [sizeFile, sizeSource]);

  useEffect(() => {
    if (!previewing || lock) return;
    const effective = effectiveQuality(jpgChoice);
    const presets: number[] = [...QUALITY_PRESETS];
    sizer.current?.want(jpgChoice.preset === "custom" ? presets : [effective, ...presets]);
  }, [previewing, lock, jpgChoice, sizeFile, sizeSource]);

  useEffect(() => {
    if (!previewing || lock || jpgChoice.preset !== "custom") return;
    const timer = window.setTimeout(() => sizer.current?.want([jpgChoice.custom]), SIZE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [previewing, lock, jpgChoice, sizeFile, sizeSource]);

  const sizeOf = (q: number): string | null | undefined => {
    if (!previewing || sizes[q] === null) return undefined;
    return sizes[q] === undefined ? null : formatBytes(sizes[q]);
  };
  const percentWithSize = (q: number): string => {
    const size = sizeOf(q);
    return size === undefined ? `${q}%` : `${q}% (${size ?? "…"})`;
  };
  const qualityLabel = (option: string) => (option === "custom" ? "Custom" : percentWithSize(Number(option)));

  const changeQuality = (target: QualityTarget, choice: QualitySettings[QualityTarget]) => {
    const next = { ...quality, [target]: choice };
    setQuality(next);
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, serializeQuality(next));
    } catch {}
    setDownload(null);
    setItems((prev) => prev.map(clearRun));
  };

  const removeButton = (item: Item) => (
    <button
      type="button"
      className="row__remove"
      data-remove={item.id}
      aria-label={`Remove ${item.file.name}`}
      disabled={converting}
      onClick={() => remove(item)}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M3 3l8 8M11 3l-8 8" />
      </svg>
    </button>
  );

  const copyTrace = async () => {
    try {
      await navigator.clipboard.writeText(failure?.traceId ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const deskBubble = useExit(spot === "desk" && !busy ? (dragging ? "drag" : "idle") : null, EXIT_MS);
  const failureExit = useExit(failure, EXIT_MS);
  const shownFailure = failureExit.shown;
  const failureBody = shownFailure && (
    <>
      <p className="alert__text">Gon dropped that one. Try again, or copy the trace ID for a bug report</p>
      {shownFailure.traceId && (
        <p className="alert__trace">
          <span className="alert__trace-id">
            Trace ID: <code>{shownFailure.traceId}</code>
          </span>
          <button type="button" className="alert__copy" onClick={copyTrace}>
            {copied ? "Copied" : "Copy"}
          </button>
        </p>
      )}
      <button type="button" className="alert__close" aria-label="Close" onClick={() => setFailure(null)}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 3l8 8M11 3l-8 8" />
        </svg>
      </button>
    </>
  );

  return (
    <section className="hero container" aria-labelledby={`${inputId}-title`}>
      <div
        ref={sceneRef}
        className="scene"
        data-dragging={dragging || undefined}
        style={sceneBox}
        onPointerMove={(e) => {
          if (busy || dragging || e.pointerType !== "mouse") return;
          trackPointer(e.clientX, e.clientY);
        }}
        onPointerLeave={() => {
          if (!dragging) releasePointer();
        }}
      >
        <div className="sign">
          <h1 id={`${inputId}-title`}>{title}</h1>
          <p className="lead">{lead}</p>
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 ${VIEW_Y} ${BASE_W} ${VIEW_H}`}
          preserveAspectRatio="xMinYMin meet"
          role="img"
          aria-label="Gon, a teddy bear receptionist with a headset, at the file collector desk beside a converter machine with a lever and a screen"
        >
          <OfficeScene
            spot={spot}
            moveMs={moveMs}
            walking={walking}
            pose={pose}
            gaze={gaze}
            onTeddy={setTeddy}
            idle={!gaze && !walking && !busy}
            tray={tray}
            held={held}
            flying={flying}
            flightKey={flightKey}
            hopKey={hopKey}
            shakeKey={shakeKey}
            target={dragging}
            screenOn={screenOn}
            leverDown={leverDown}
            viewW={viewW}
          />
        </svg>

        <div className="desk-front">
          <p className="desk-front__hint">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M9 2v8M5.5 6.5 9 10l3.5-3.5M2.5 11v3.5h13V11" />
            </svg>
            {dragging ? "Let go to hand it over" : "Drop files anywhere"}
          </p>
          <input
            ref={inputRef}
            id={inputId}
            className="visually-hidden picker"
            type="file"
            multiple
            disabled={converting}
            onChange={(e) => {
              deliver(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
          <label htmlFor={inputId} className={screenOn ? "stamp" : "stamp stamp--ink"}>
            {screenOn ? "Add more files" : "Choose files"}
          </label>
        </div>

        {deskBubble.shown && (
          <p
            key={deskBubble.shown}
            className="bubble keep-motion"
            aria-hidden="true"
            data-leaving={deskBubble.leaving || undefined}
            inert={deskBubble.leaving}
          >
            {deskBubble.shown === "drag" ? "Let go, I've got it" : "I'll grab whatever you drop"}
          </p>
        )}

        {shownFailure && spot === "machine" && (
          <div
            className="bubble bubble--alert keep-motion"
            role="status"
            data-leaving={failureExit.leaving || undefined}
            aria-hidden={failureExit.leaving || undefined}
            inert={failureExit.leaving}
          >
            {failureBody}
          </div>
        )}

        {!screenOn && (
          <p className="panel panel--idle keep-motion" aria-hidden="true">
            Takes images, video, audio, documents, spreadsheets and data
          </p>
        )}

        {screenOn && (
          <div className="panel keep-motion">
            <ol className="panel__list" aria-label="Files on the converter">
              {items.map((item) => {
                const done = sharedTarget !== "" && sharedKind !== null && ownFormat(item.ext) === sharedTarget;
                return (
                  <li key={item.id} className={sharedKind ? "row row--shared ph-no-capture" : "row ph-no-capture"}>
                    <span className="ext-tag" data-kind={item.kind} aria-hidden="true">
                      {item.ext || "file"}
                    </span>
                    <p className={done ? "row__name row__name--done" : "row__name"} title={item.file.name}>
                      <span className="row__text">{item.file.name}</span>
                      {done && <span className="row__note">already {targetExt(sharedTarget)}</span>}
                      {item.status === "done" && item.note && <span className="row__note">{item.note}</span>}
                    </p>
                    <span className={item.status === "failed" ? "row__size row__size--failed" : "row__size"} title={item.error}>
                      {item.status === "queued" && "Waiting"}
                      {item.status === "working" && (
                        <>
                          <span className="row__spin" aria-hidden="true" />
                          Converting{item.progress !== undefined && ` ${Math.round(item.progress * 100)}%`}
                        </>
                      )}
                      {item.status === "done" && item.output && (
                        <>
                          <svg className="row__check" width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">
                            <path d="M2.5 7.5l3 3 6-7" />
                          </svg>
                          {formatBytes(outputBytes(item.output))}
                        </>
                      )}
                      {item.status === "failed" && (isBad(item) ? item.error : "Couldn't convert")}
                      {(item.status === "idle" || item.status === "skipped") &&
                        (sharedKind && !canRun(item) && !isBad(item) ? "Coming soon" : formatBytes(item.file.size))}
                    </span>
                    {!sharedKind &&
                      (item.targets.length > 0 ? (
                        <FormatSelect
                          label={`Convert ${item.file.name} to`}
                          value={item.target}
                          options={item.targets}
                          display={targetLabel}
                          disabled={converting}
                          onChange={(target) => {
                            setDownload(null);
                            setItems((prev) => prev.map((i) => clearRun(i.id === item.id ? { ...i, target } : i)));
                          }}
                        />
                      ) : isBad(item) ? (
                        <span />
                      ) : (
                        <p className="row__none">Coming soon</p>
                      ))}
                    {removeButton(item)}
                    {item.status === "failed" && item.error && item.error !== (isBad(item) ? item.error : "Couldn't convert") && (
                      <p className="row__error">{item.error}</p>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="panel__foot">
              <div className="panel__act">
                {sharedKind &&
                  (sharedTargets.length > 0 && items.some(canRun) ? (
                    <>
                      {qualityTarget && (
                        <div className="quality">
                          <FormatSelect
                            label="Quality"
                            value={String(quality[qualityTarget].preset)}
                            options={QUALITY_OPTIONS}
                            display={qualityLabel}
                            valueLabel={quality[qualityTarget].preset === "custom" ? percentWithSize(quality[qualityTarget].custom) : undefined}
                            triggerRef={qualityTrigger}
                            onPick={(option) => setCustomFor(option === "custom" ? qualityTarget : null)}
                            disabled={converting}
                            onChange={(value) =>
                              changeQuality(qualityTarget, {
                                ...quality[qualityTarget],
                                preset: value === "custom" ? "custom" : Number(value),
                              })
                            }
                          />
                          <CustomQuality
                            anchor={qualityTrigger}
                            open={customFor === qualityTarget}
                            value={quality[qualityTarget].custom}
                            size={sizeOf(quality[qualityTarget].custom)}
                            disabled={converting}
                            onChange={(custom) => changeQuality(qualityTarget, { preset: "custom", custom })}
                            onClose={closeCustom}
                          />
                        </div>
                      )}
                      <FormatSelect
                        label="Convert all files to"
                        value={sharedTarget}
                        options={sharedTargets}
                        display={targetLabel}
                        disabled={converting}
                        onChange={pickShared}
                      />
                    </>
                  ) : (
                    <p className="row__none">{allBad ? "Nothing to convert" : "Coming soon"}</p>
                  ))}
                <button type="button" className="btn btn--primary btn--small" onClick={pull} disabled={lock || !canConvert || downloaded}>
                  <span className={downloaded ? "btn__done" : undefined}>
                    <span className={converting ? "btn__label--swap" : undefined}>{convertLabel}</span>
                    {downloaded && (
                      <svg className="btn__check" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                        <path d="M2.5 7.5l3 3 6-7" />
                      </svg>
                    )}
                    {!download && (
                      <span className="btn__count">
                        {" "}
                        {converting ? `${progress.n} of ${progress.total} done` : plural(items.length)}
                      </span>
                    )}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {shownFailure && (
        <div
          className="toast keep-motion"
          role="status"
          data-leaving={failureExit.leaving || undefined}
          aria-hidden={failureExit.leaving || undefined}
          inert={failureExit.leaving}
        >
          {failureBody}
        </div>
      )}

      <p className="visually-hidden ph-no-capture" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
