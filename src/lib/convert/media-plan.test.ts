// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  discardMessage,
  fitInside,
  gifTimestamps,
  GIF_MAX_BYTES,
  mapFormat,
  planGif,
  planMedia,
  producibleTargets,
  sharedProducible,
  type MediaSourceInfo,
  type MediaTarget,
} from "./media-plan";

const video: MediaSourceInfo = { kind: "video", source: "mp4", hasVideo: true, hasAudio: true, width: 1280, height: 720, durationS: 4 };
const silent: MediaSourceInfo = { ...video, hasAudio: false };
const audio: MediaSourceInfo = { kind: "audio", source: "wav", hasVideo: false, hasAudio: true, durationS: 5 };

describe("planMedia containers and codecs", () => {
  const expected: Record<MediaTarget, { container: string; video: string[]; audio: string[] }> = {
    mp4: { container: "mp4", video: ["avc", "hevc", "vp9", "av1"], audio: ["aac", "opus", "mp3"] },
    mov: { container: "mov", video: ["avc", "hevc", "vp9", "av1"], audio: ["aac", "opus", "mp3"] },
    mkv: { container: "mkv", video: ["avc", "hevc", "vp9", "av1"], audio: ["aac", "opus", "mp3"] },
    webm: { container: "webm", video: ["vp9", "vp8", "av1"], audio: ["opus", "vorbis"] },
    gif: { container: "gif", video: [], audio: [] },
    mp3: { container: "mp3", video: [], audio: ["mp3"] },
    wav: { container: "wav", video: [], audio: ["pcm-s16"] },
    ogg: { container: "ogg", video: [], audio: ["opus", "vorbis"] },
    flac: { container: "flac", video: [], audio: ["flac"] },
    aac: { container: "adts", video: [], audio: ["aac"] },
    m4a: { container: "mp4", video: [], audio: ["aac"] },
  };
  for (const [to, spec] of Object.entries(expected) as [MediaTarget, (typeof expected)[MediaTarget]][]) {
    it(`plans video source to ${to}`, () => {
      const plan = planMedia(video, to);
      expect(plan.ok).toBe(true);
      if (!plan.ok) return;
      expect(plan.container).toBe(spec.container);
      expect(plan.videoCodecs).toEqual(spec.video);
      expect(plan.audioCodecs).toEqual(spec.audio);
    });
  }

  it("keeps audio for video targets and drops video for audio targets", () => {
    const mkv = planMedia(video, "mkv");
    const mp3 = planMedia(video, "mp3");
    expect(mkv.ok && [mkv.discardVideo, mkv.discardAudio]).toEqual([false, false]);
    expect(mp3.ok && [mp3.discardVideo, mp3.discardAudio]).toEqual([true, false]);
    expect(mp3.ok && mp3.audioBitrate).toBe(192_000);
    const gif = planMedia(video, "gif");
    expect(gif.ok && gif.gif).toBeTruthy();
    expect(gif.ok && [gif.discardVideo, gif.discardAudio]).toEqual([true, true]);
  });
});

describe("planMedia failures", () => {
  it("refuses video targets for audio-only input", () => {
    for (const to of ["mp4", "webm", "mov", "mkv", "gif"] as const) {
      expect(planMedia(audio, to)).toEqual({ ok: false, message: "No video track found" });
    }
  });
  it("refuses audio targets without an audio track", () => {
    expect(planMedia(silent, "mp3")).toEqual({ ok: false, message: "No audio track found" });
  });
  it("allows silent video to video targets", () => {
    expect(planMedia(silent, "webm").ok).toBe(true);
  });
});

describe("fitInside", () => {
  it("leaves 720p alone", () => expect(fitInside(1280, 720)).toEqual({ width: 1280, height: 720 }));
  it("fits 4K to 1080p", () => expect(fitInside(3840, 2160)).toEqual({ width: 1920, height: 1080 }));
  it("fits portrait 1080x1920 to an even 608x1080", () =>
    expect(fitInside(1080 * 2, 1920 * 2)).toEqual({ width: 608, height: 1080 }));
  it("never upscales", () => expect(fitInside(640, 360)).toEqual({ width: 640, height: 360 }));
  it("fits ultrawide by width", () => expect(fitInside(5120, 1440)).toEqual({ width: 1920, height: 540 }));
});

describe("planGif", () => {
  it("plans 48 frames for 4 seconds without trimming", () => {
    const p = planGif(1280, 720, 4);
    expect(p).toMatchObject({ width: 480, height: 270, fps: 12, delayCs: 8, frameCount: 48, trimmed: false });
  });
  it("trims 60 seconds to 180 frames", () => {
    const p = planGif(1280, 720, 60);
    expect(p.frameCount).toBe(180);
    expect(p.trimmed).toBe(true);
  });
  it("does not upscale narrow sources", () => {
    const p = planGif(320, 180, 2);
    expect(p.width).toBe(320);
    expect(p.height).toBe(180);
  });
  it("rounds height to an even number", () => {
    expect(planGif(480, 271, 1).height % 2).toBe(0);
  });
  it("keeps total frame memory under the limit for portrait video", () => {
    const p = planGif(1080, 1920, 60);
    expect(p.width * p.height * 4 * p.frameCount).toBeLessThanOrEqual(GIF_MAX_BYTES);
    expect(Math.abs(p.width / p.height - 1080 / 1920)).toBeLessThan(0.02);
  });
  it("lists timestamps at 12 fps", () => {
    const ts = gifTimestamps(planGif(100, 100, 1), 0.5);
    expect(ts).toHaveLength(12);
    expect(ts[1] - ts[0]).toBeCloseTo(1 / 12);
    expect(ts[0]).toBe(0.5);
  });
});

describe("messages and format mapping", () => {
  it("words discard reasons", () => {
    expect(discardMessage("no_encodable_target_codec", "video", "webm")).toBe("This browser can't encode VP9 video for webm. Try Chrome or Edge.");
    expect(discardMessage("no_encodable_target_codec", "audio", "mp3")).toBe("This browser can't encode MP3 audio for mp3. Try Chrome or Edge.");
    expect(discardMessage("undecodable_source_codec", "audio", "mp3")).toBe("This browser can't decode this file's audio.");
    expect(discardMessage("unknown_source_codec", "video", "mp4")).toBe("Unsupported video codec.");
    expect(discardMessage("discarded_by_user", "video", "mp4")).toBeNull();
    expect(discardMessage("max_track_count_reached", "audio", "mp4")).toBeNull();
  });
  it("maps input formats", () => {
    expect(mapFormat("mp4", true)).toBe("mp4");
    expect(mapFormat("mp4", false)).toBe("m4a");
    expect(mapFormat("mov", true)).toBe("mov");
    expect(mapFormat("mov", false)).toBe("m4a");
    expect(mapFormat("webm", true)).toBe("webm");
    expect(mapFormat("adts", false)).toBeNull();
    expect(mapFormat("aac", false)).toBe("aac");
    expect(mapFormat("mpegts", true)).toBeNull();
  });
});

describe("producible targets", () => {
  const VIDEO_TARGETS = ["mp4", "webm", "mov", "mkv", "gif", "mp3"];
  const silentMov: MediaSourceInfo = { ...silent, source: "mov" };
  const normalMov: MediaSourceInfo = { ...video, source: "mov" };

  it("drops mp3 for a silent video", () => {
    expect(producibleTargets(silentMov, VIDEO_TARGETS.filter((t) => t !== "mov"))).toEqual(["mp4", "webm", "mkv", "gif"]);
    expect(producibleTargets(silentMov, VIDEO_TARGETS)).toEqual(["mp4", "webm", "mov", "mkv", "gif"]);
  });
  it("keeps mp3 for a video with audio", () => {
    expect(producibleTargets(normalMov, VIDEO_TARGETS)).toContain("mp3");
  });
  it("offers a shared target only when every item can produce it", () => {
    const shared = sharedProducible([silentMov, normalMov], VIDEO_TARGETS);
    expect(shared).not.toContain("mp3");
    expect(shared).toEqual(["mp4", "webm", "mov", "mkv", "gif"]);
  });
  it("drops every video target for audio-only input", () => {
    expect(producibleTargets(audio, ["mp4", "webm", "gif", "mp3", "flac"])).toEqual(["mp3", "flac"]);
  });
});
