// @vitest-environment node
import { registerFlacEncoder } from "@mediabunny/flac-encoder";
import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  FlacOutputFormat,
  Input,
  Output,
  WavOutputFormat,
  type OutputFormat,
} from "mediabunny";
import { beforeAll, describe, expect, it } from "vitest";

function wav(seconds: number, rate = 8000): Uint8Array {
  const n = seconds * rate;
  const b = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  b.setUint32(4, 36 + n * 2, true);
  text(8, "WAVEfmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, rate, true);
  b.setUint32(28, rate * 2, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  text(36, "data");
  b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.round(Math.sin(i / 10) * 8000), true);
  return new Uint8Array(b.buffer);
}

async function convert(bytes: Uint8Array, format: OutputFormat) {
  const input = new Input({ source: new BlobSource(new Blob([bytes as BlobPart])), formats: ALL_FORMATS });
  const output = new Output({ format, target: new BufferTarget() });
  const conversion = await Conversion.init({ input, output });
  expect(conversion.isValid).toBe(true);
  await conversion.execute();
  const buffer = new Uint8Array(output.target.buffer!);
  const result = new Input({ source: new BlobSource(new Blob([buffer as BlobPart])), formats: ALL_FORMATS });
  const duration = await result.computeDuration();
  const codec = await (await result.getPrimaryAudioTrack())!.getCodec();
  result.dispose();
  input.dispose();
  return { buffer, duration, codec };
}

beforeAll(() => registerFlacEncoder());

describe("mediabunny audio conversions in Node", () => {
  it("rewrites wav to wav keeping the duration", async () => {
    const { buffer, duration, codec } = await convert(wav(2), new WavOutputFormat());
    expect(new TextDecoder().decode(buffer.subarray(0, 4))).toBe("RIFF");
    expect(codec).toBe("pcm-s16");
    expect(duration).toBeCloseTo(2, 1);
  });

  it("encodes wav to flac through the flac encoder extension", async () => {
    const { buffer, duration, codec } = await convert(wav(2), new FlacOutputFormat());
    expect(new TextDecoder().decode(buffer.subarray(0, 4))).toBe("fLaC");
    expect(codec).toBe("flac");
    expect(duration).toBeCloseTo(2, 1);
  });
});
