import {
  ALL_FORMATS,
  AdtsOutputFormat,
  BlobSource,
  BufferTarget,
  AdtsInputFormat,
  CanvasSink,
  Conversion,
  FlacInputFormat,
  FlacOutputFormat,
  Input,
  MatroskaInputFormat,
  Mp3InputFormat,
  Mp4InputFormat,
  OggInputFormat,
  QuickTimeInputFormat,
  WaveInputFormat,
  WebMInputFormat,
  MkvOutputFormat,
  MovOutputFormat,
  Mp3OutputFormat,
  Mp4OutputFormat,
  OggOutputFormat,
  Output,
  QUALITY_HIGH,
  WavOutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type OutputFormat,
  type VideoCodec,
} from "mediabunny";
import { discardMessage, fitInside, gifTimestamps, mapFormat, planGif, type Container, type MediaProbe, type Plan } from "./media-plan";
import { ConvertError, type MediaWorkerRequest, type MediaWorkerResponse } from "./protocol";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<MediaWorkerRequest>) => void) | null;
  postMessage(message: MediaWorkerResponse, transfer?: Transferable[]): void;
};

const PROGRESS_MS = 100;
const registered = new Set<string>();

const FORMATS: Record<Exclude<Container, "gif">, () => OutputFormat> = {
  mp4: () => new Mp4OutputFormat(),
  mov: () => new MovOutputFormat(),
  mkv: () => new MkvOutputFormat(),
  webm: () => new WebMOutputFormat(),
  ogg: () => new OggOutputFormat(),
  mp3: () => new Mp3OutputFormat(),
  wav: () => new WavOutputFormat(),
  flac: () => new FlacOutputFormat(),
  adts: () => new AdtsOutputFormat(),
};

async function ensureEncoder(codec: string) {
  if (registered.has(codec)) return;
  if (codec !== "mp3" && codec !== "aac" && codec !== "flac") return;
  if (await canEncodeAudio(codec)) return;
  registered.add(codec);
  if (codec === "mp3") (await import("@mediabunny/mp3-encoder")).registerMp3Encoder();
  if (codec === "aac") (await import("@mediabunny/aac-encoder")).registerAacEncoder();
  if (codec === "flac") (await import("@mediabunny/flac-encoder")).registerFlacEncoder();
}

function throttle(post: (value: number) => void) {
  let last = 0;
  return (value: number) => {
    const now = performance.now();
    if (value < 1 && now - last < PROGRESS_MS) return;
    last = now;
    post(Math.max(0, Math.min(1, value)));
  };
}

type ConvertRequest = Extract<MediaWorkerRequest, { type: "convert" }>;

async function runGif(message: ConvertRequest, input: Input) {
  const { id } = message;
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new ConvertError("unsupported", "No video track found");
  const duration = await input.computeDuration();
  const start = await input.getFirstTimestamp();
  const gif = planGif(await track.getDisplayWidth(), await track.getDisplayHeight(), duration);
  const sink = new CanvasSink(track, { width: gif.width, height: gif.height, fit: "fill" });
  const report = throttle((value) => scope.postMessage({ type: "progress", id, value }));
  const pixels: (ArrayBuffer | null)[] = [];
  for await (const wrapped of sink.canvasesAtTimestamps(gifTimestamps(gif, Math.max(start, 0)))) {
    if (wrapped) {
      const ctx = wrapped.canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
      pixels.push(ctx.getImageData(0, 0, gif.width, gif.height).data.buffer as ArrayBuffer);
    } else {
      pixels.push(null);
    }
    report(pixels.length / gif.frameCount);
  }
  const firstFrame = pixels.find((p) => p !== null);
  if (!firstFrame) throw new ConvertError("unreadable", "Couldn't read video frames");
  let carry = firstFrame;
  const frames = pixels.map((p) => {
    carry = p ?? carry;
    return carry === p ? p : carry.slice(0);
  }) as ArrayBuffer[];
  scope.postMessage(
    { type: "frames", id, width: gif.width, height: gif.height, delayCs: gif.delayCs, frames, trimmed: gif.trimmed },
    frames,
  );
}

async function runConversion(message: ConvertRequest, input: Input) {
  const { id } = message;
  const plan = message.plan as Plan;
  const format = FORMATS[plan.container as Exclude<Container, "gif">]();
  const output = new Output({ format, target: new BufferTarget() });
  const supportedVideo = format.getSupportedVideoCodecs();
  const supportedAudio = format.getSupportedAudioCodecs();
  const hasVideo = (await input.getPrimaryVideoTrack()) !== null;
  const hasAudio = (await input.getPrimaryAudioTrack()) !== null;
  let videoCopied = true;
  let audioCopied = true;

  const conversion = await Conversion.init({
    input,
    output,
    tracks: "primary",
    video: async (track) => {
      if (plan.discardVideo) return { discard: true };
      const prefs = plan.videoCodecs.filter((c) => supportedVideo.includes(c as VideoCodec)) as VideoCodec[];
      const codec = await track.getCodec();
      if (codec && prefs.includes(codec)) return {};
      videoCopied = false;
      const cap = fitInside(await track.getDisplayWidth(), await track.getDisplayHeight(), plan.maxVideo);
      const chosen =
        (await getFirstEncodableVideoCodec(prefs, { width: cap.width, height: cap.height, quality: QUALITY_HIGH })) ?? prefs[0];
      return { codec: chosen, width: cap.width, height: cap.height, fit: "contain", quality: QUALITY_HIGH };
    },
    audio: async (track) => {
      if (plan.discardAudio) return { discard: true };
      const prefs = plan.audioCodecs.filter((c) => supportedAudio.includes(c as AudioCodec)) as AudioCodec[];
      const codec = await track.getCodec();
      if (codec && prefs.includes(codec)) return {};
      audioCopied = false;
      for (const candidate of prefs) await ensureEncoder(candidate);
      const chosen = (await getFirstEncodableAudioCodec(prefs)) ?? prefs[0];
      return plan.audioBitrate ? { codec: chosen, bitrate: plan.audioBitrate } : { codec: chosen, quality: QUALITY_HIGH };
    },
  });

  const wantVideo = hasVideo && !plan.discardVideo;
  const wantAudio = hasAudio && !plan.discardAudio;
  for (const dropped of conversion.discardedTracks) {
    const type = dropped.track.type;
    if ((type === "video" && !wantVideo) || (type === "audio" && !wantAudio)) continue;
    if (type !== "video" && type !== "audio") continue;
    const text = discardMessage(dropped.reason, type, plan.target);
    if (text) throw new ConvertError("unsupported", text);
  }
  if (!conversion.isValid) throw new ConvertError("unsupported", "Couldn't convert this file.");

  const report = throttle((value) => scope.postMessage({ type: "progress", id, value }));
  conversion.onProgress = (value) => report(value);
  await conversion.execute();
  const buffer = output.target.buffer;
  if (!buffer) throw new ConvertError("failed", "Conversion produced no output");
  scope.postMessage(
    { type: "done", id, bytes: buffer, mime: plan.mime, remuxed: (!wantVideo || videoCopied) && (!wantAudio || audioCopied) },
    [buffer],
  );
}

function inputTag(format: unknown): string {
  if (format instanceof WebMInputFormat) return "webm";
  if (format instanceof MatroskaInputFormat) return "mkv";
  if (format instanceof QuickTimeInputFormat) return "mov";
  if (format instanceof Mp4InputFormat) return "mp4";
  if (format instanceof OggInputFormat) return "ogg";
  if (format instanceof Mp3InputFormat) return "mp3";
  if (format instanceof WaveInputFormat) return "wav";
  if (format instanceof FlacInputFormat) return "flac";
  if (format instanceof AdtsInputFormat) return "aac";
  return "other";
}

async function probe(file: File): Promise<MediaProbe | null> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const format = await input.getFormat();
    const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    if (!video && !audio) return null;
    const source = mapFormat(inputTag(format), video !== null);
    if (!source) return null;
    return {
      kind: video ? "video" : "audio",
      source,
      hasVideo: video !== null,
      hasAudio: audio !== null,
      width: video ? await video.getDisplayWidth() : undefined,
      height: video ? await video.getDisplayHeight() : undefined,
      durationS: (await input.getDurationFromMetadata()) ?? 0,
      videoCodec: video ? ((await video.getCodec()) ?? undefined) : undefined,
      audioCodec: audio ? ((await audio.getCodec()) ?? undefined) : undefined,
    };
  } finally {
    input.dispose();
  }
}

scope.onmessage = async (event) => {
  const message = event.data;
  const { id } = message;
  if (message.type === "probe") {
    if (message.hang) return;
    try {
      scope.postMessage({ type: "probe", id, result: await probe(message.file) });
    } catch {
      scope.postMessage({ type: "probe", id, result: null });
    }
    return;
  }
  const input = new Input({ source: new BlobSource(message.file), formats: ALL_FORMATS });
  try {
    if ((message.plan as Plan).container === "gif") await runGif(message, input);
    else await runConversion(message, input);
  } catch (error) {
    if (error instanceof ConvertError) {
      scope.postMessage({ type: "error", id, code: error.code, message: error.message });
    } else if (error instanceof DOMException) {
      scope.postMessage({ type: "error", id, code: "failed", message: `This browser couldn't process this file (${error.name}).` });
    } else {
      scope.postMessage({ type: "error", id, code: "failed", message: "The media engine crashed. Try again.", fatal: true });
    }
  } finally {
    input.dispose();
  }
};
