export type MediaFormat = "mp4" | "mov" | "mkv" | "webm" | "ogg" | "mp3" | "wav" | "flac" | "aac" | "m4a";
export type MediaTarget = "mp4" | "webm" | "mov" | "mkv" | "gif" | "mp3" | "wav" | "ogg" | "flac" | "aac" | "m4a";
export type Container = "mp4" | "mov" | "mkv" | "webm" | "ogg" | "mp3" | "wav" | "flac" | "adts" | "gif";

export type MediaSourceInfo = {
  kind: "video" | "audio";
  source: MediaFormat;
  hasVideo: boolean;
  hasAudio: boolean;
  width?: number;
  height?: number;
  durationS: number;
};

export type MediaProbe = MediaSourceInfo & { videoCodec?: string; audioCodec?: string };

export type GifPlan = {
  width: number;
  height: number;
  fps: number;
  delayCs: number;
  frameCount: number;
  trimmed: boolean;
};

export type Plan = {
  ok: true;
  target: MediaTarget;
  container: Container;
  mime: string;
  discardVideo: boolean;
  discardAudio: boolean;
  videoCodecs: string[];
  audioCodecs: string[];
  audioBitrate?: number;
  maxVideo: { width: number; height: number };
  gif?: GifPlan;
};

export type PlanError = { ok: false; message: string };

export const GIF_MAX_SECONDS = 15;
export const GIF_MAX_WIDTH = 480;
export const GIF_FPS = 12;
export const GIF_MAX_BYTES = 150 * 1024 * 1024;
export const VIDEO_CAP = { width: 1920, height: 1080 };

const AUDIO_TARGETS = new Set<MediaTarget>(["mp3", "wav", "ogg", "flac", "aac", "m4a"]);
const MP4_VIDEO = ["avc", "hevc", "vp9", "av1"];
const MP4_AUDIO = ["aac", "opus", "mp3"];

const CONTAINERS: Record<MediaTarget, { container: Container; mime: string; video: string[]; audio: string[] }> = {
  mp4: { container: "mp4", mime: "video/mp4", video: MP4_VIDEO, audio: MP4_AUDIO },
  mov: { container: "mov", mime: "video/quicktime", video: MP4_VIDEO, audio: MP4_AUDIO },
  mkv: { container: "mkv", mime: "video/x-matroska", video: MP4_VIDEO, audio: MP4_AUDIO },
  webm: { container: "webm", mime: "video/webm", video: ["vp9", "vp8", "av1"], audio: ["opus", "vorbis"] },
  gif: { container: "gif", mime: "image/gif", video: [], audio: [] },
  mp3: { container: "mp3", mime: "audio/mpeg", video: [], audio: ["mp3"] },
  wav: { container: "wav", mime: "audio/wav", video: [], audio: ["pcm-s16"] },
  ogg: { container: "ogg", mime: "audio/ogg", video: [], audio: ["opus", "vorbis"] },
  flac: { container: "flac", mime: "audio/flac", video: [], audio: ["flac"] },
  aac: { container: "adts", mime: "audio/aac", video: [], audio: ["aac"] },
  m4a: { container: "mp4", mime: "audio/mp4", video: [], audio: ["aac"] },
};

export const isAudioTarget = (to: MediaTarget) => AUDIO_TARGETS.has(to);

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export function fitInside(width: number, height: number, max = VIDEO_CAP): { width: number; height: number } {
  if (width <= max.width && height <= max.height) return { width, height };
  const scale = Math.min(max.width / width, max.height / height);
  const clamp = (n: number, limit: number) => (n > limit ? limit - (limit % 2) : n);
  return { width: clamp(even(width * scale), max.width), height: clamp(even(height * scale), max.height) };
}

export function planGif(width: number, height: number, durationS: number): GifPlan {
  const w = Math.max(1, Math.min(GIF_MAX_WIDTH, Math.round(width)));
  const h = even((height * w) / width);
  const seconds = Math.min(durationS > 0 ? durationS : GIF_MAX_SECONDS, GIF_MAX_SECONDS);
  const frameCount = Math.max(1, Math.floor(seconds * GIF_FPS + 1e-6));
  let outW = w;
  let outH = h;
  const bytes = w * h * 4 * frameCount;
  if (bytes > GIF_MAX_BYTES) {
    const k = Math.sqrt(GIF_MAX_BYTES / bytes);
    outW = Math.max(1, Math.floor(w * k));
    outH = even(h * k);
  }
  return {
    width: outW,
    height: outH,
    fps: GIF_FPS,
    delayCs: Math.round(100 / GIF_FPS),
    frameCount,
    trimmed: durationS > GIF_MAX_SECONDS + 0.05,
  };
}

export function gifTimestamps(plan: GifPlan, start = 0): number[] {
  return Array.from({ length: plan.frameCount }, (_, i) => start + i / plan.fps);
}

export function planMedia(src: MediaSourceInfo, to: MediaTarget): Plan | PlanError {
  const spec = CONTAINERS[to];
  const audioOnly = isAudioTarget(to);
  if (audioOnly && !src.hasAudio) return { ok: false, message: "No audio track found" };
  if (!audioOnly && !src.hasVideo) return { ok: false, message: "No video track found" };
  const plan: Plan = {
    ok: true,
    target: to,
    container: spec.container,
    mime: spec.mime,
    discardVideo: audioOnly || to === "gif",
    discardAudio: to === "gif",
    videoCodecs: spec.video,
    audioCodecs: spec.audio,
    maxVideo: VIDEO_CAP,
  };
  if (to === "mp3") plan.audioBitrate = 192_000;
  if (to === "gif") plan.gif = planGif(src.width ?? GIF_MAX_WIDTH, src.height ?? GIF_MAX_WIDTH, src.durationS);
  return plan;
}

const VIDEO_FAMILY: Record<string, string> = { mp4: "H.264", mov: "H.264", mkv: "H.264", webm: "VP9" };
const AUDIO_FAMILY: Record<string, string> = {
  mp4: "AAC",
  mov: "AAC",
  mkv: "AAC",
  webm: "Opus",
  mp3: "MP3",
  wav: "WAV",
  ogg: "Opus",
  flac: "FLAC",
  aac: "AAC",
  m4a: "AAC",
};

export type TrackType = "video" | "audio";
export type DiscardReason =
  | "discarded_by_user"
  | "max_track_count_reached"
  | "max_track_count_of_type_reached"
  | "unknown_source_codec"
  | "undecodable_source_codec"
  | "no_encodable_target_codec"
  | "cannot_copy"
  | "unknown_maximum_packet_count";

export function discardMessage(reason: DiscardReason, type: TrackType, to: MediaTarget): string | null {
  switch (reason) {
    case "discarded_by_user":
    case "max_track_count_reached":
      return null;
    case "no_encodable_target_codec":
    case "max_track_count_of_type_reached": {
      const family = (type === "video" ? VIDEO_FAMILY : AUDIO_FAMILY)[to] ?? to.toUpperCase();
      return `This browser can't encode ${family} ${type} for ${to}. Try Chrome or Edge.`;
    }
    case "undecodable_source_codec":
      return `This browser can't decode this file's ${type}.`;
    case "unknown_source_codec":
      return `Unsupported ${type} codec.`;
    default:
      return `Couldn't convert this file's ${type}.`;
  }
}

const SOURCE_TAGS = new Set(["mp4", "mov", "mkv", "webm", "ogg", "mp3", "wav", "flac", "aac"]);

export function mapFormat(tag: string, hasVideo: boolean): MediaFormat | null {
  if (!SOURCE_TAGS.has(tag)) return null;
  if (tag === "mp4") return hasVideo ? "mp4" : "m4a";
  if (tag === "mov") return hasVideo ? "mov" : "m4a";
  return tag as MediaFormat;
}

export const LEGACY_MEDIA_EXTENSIONS = new Set(["avi", "wmv", "flv", "mpeg", "mpg", "wma", "aiff"]);

export function canProduce(info: MediaSourceInfo, target: string): boolean {
  return planMedia(info, target as MediaTarget).ok;
}

export function producibleTargets(info: MediaSourceInfo, targets: string[]): string[] {
  return targets.filter((t) => canProduce(info, t));
}

export function sharedProducible(infos: MediaSourceInfo[], targets: string[]): string[] {
  return targets.filter((t) => infos.every((info) => canProduce(info, t)));
}
