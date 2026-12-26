import { mapFormat, type MediaFormat, type MediaSourceInfo } from "./media-plan";

export type MediaProbe = MediaSourceInfo & { videoCodec?: string; audioCodec?: string };

const PROBE_TIMEOUT_MS = 5000;

async function probe(file: File): Promise<MediaProbe | null> {
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const format = await input.getFormat();
    const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    if (!video && !audio) return null;
    const tag =
      format instanceof mb.WebMInputFormat
        ? "webm"
        : format instanceof mb.MatroskaInputFormat
          ? "mkv"
          : format instanceof mb.QuickTimeInputFormat
            ? "mov"
            : format instanceof mb.Mp4InputFormat
              ? "mp4"
              : format instanceof mb.OggInputFormat
                ? "ogg"
                : format instanceof mb.Mp3InputFormat
                  ? "mp3"
                  : format instanceof mb.WaveInputFormat
                    ? "wav"
                    : format instanceof mb.FlacInputFormat
                      ? "flac"
                      : format instanceof mb.AdtsInputFormat
                        ? "aac"
                        : "other";
    const source: MediaFormat | null = mapFormat(tag, video !== null);
    if (!source) return null;
    const durationS = (await input.getDurationFromMetadata()) ?? 0;
    return {
      kind: video ? "video" : "audio",
      source,
      hasVideo: video !== null,
      hasAudio: audio !== null,
      width: video ? await video.getDisplayWidth() : undefined,
      height: video ? await video.getDisplayHeight() : undefined,
      durationS,
      videoCodec: video ? ((await video.getCodec()) ?? undefined) : undefined,
      audioCodec: audio ? ((await audio.getCodec()) ?? undefined) : undefined,
    };
  } finally {
    input.dispose();
  }
}

export async function probeMedia(file: File): Promise<MediaProbe | null> {
  try {
    return await Promise.race([
      probe(file),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), PROBE_TIMEOUT_MS)),
    ]);
  } catch {
    return null;
  }
}
