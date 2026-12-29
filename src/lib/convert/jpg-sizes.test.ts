import { describe, expect, it } from "vitest";
import { JpgSizes } from "./jpg-sizes";

function setup() {
  const calls: { quality: number; signal: AbortSignal; resolve: (blob: Blob) => void; reject: (error: Error) => void }[] = [];
  const sizes: [number, number][] = [];
  const failed: number[] = [];
  const encode = (quality: number, signal: AbortSignal) =>
    new Promise<Blob>((resolve, reject) => calls.push({ quality, signal, resolve, reject }));
  const jpg = new JpgSizes(encode, (q, bytes) => sizes.push([q, bytes]), (q) => failed.push(q));
  return { jpg, calls, sizes, failed };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("JpgSizes", () => {
  it("encodes in the order given", () => {
    const { jpg, calls } = setup();
    jpg.want([90, 50, 95]);
    expect(calls.map((c) => c.quality)).toEqual([90, 50, 95]);
  });

  it("does not re-encode cached or in-flight qualities", async () => {
    const { jpg, calls } = setup();
    jpg.want([90, 50]);
    calls[0].resolve(new Blob(["x"]));
    await flush();
    jpg.want([90, 50, 60]);
    expect(calls.map((c) => c.quality)).toEqual([90, 50, 60]);
  });

  it("reports sizes and returns the same promise from blob()", async () => {
    const { jpg, calls, sizes } = setup();
    jpg.want([90]);
    const first = jpg.blob(90);
    expect(first).toBeDefined();
    expect(jpg.blob(90)).toBe(first);
    expect(jpg.blob(50)).toBeUndefined();
    calls[0].resolve(new Blob(["abcd"]));
    await flush();
    expect(sizes).toEqual([[90, 4]]);
    expect(jpg.blob(90)).toBe(first);
  });

  it("drops a failure from the cache and retries on the next want", async () => {
    const { jpg, calls, sizes, failed } = setup();
    jpg.want([90]);
    calls[0].reject(new Error("nope"));
    await flush();
    expect(jpg.blob(90)).toBeUndefined();
    expect(failed).toEqual([90]);
    expect(sizes).toEqual([]);
    jpg.want([90]);
    expect(calls.map((c) => c.quality)).toEqual([90, 90]);
  });

  it("aborts in-flight encodes on dispose and stays silent afterwards", async () => {
    const { jpg, calls, sizes, failed } = setup();
    jpg.want([90, 50]);
    jpg.dispose();
    expect(calls.every((c) => c.signal.aborted)).toBe(true);
    calls[0].resolve(new Blob(["abcd"]));
    calls[1].reject(new Error("aborted"));
    await flush();
    expect(sizes).toEqual([]);
    expect(failed).toEqual([]);
  });

  it("ignores want after dispose", () => {
    const { jpg, calls } = setup();
    jpg.dispose();
    jpg.want([90]);
    expect(calls).toHaveLength(0);
    expect(jpg.blob(90)).toBeUndefined();
  });

  it("cancelExcept aborts every signal but the kept one", () => {
    const { jpg, calls } = setup();
    jpg.want([90, 85, 50]);
    jpg.cancelExcept(85);
    expect(calls.map((c) => c.signal.aborted)).toEqual([true, false, true]);
    expect(jpg.blob(90)).toBeDefined();
  });

  it("cancelExcept(null) aborts everything", () => {
    const { jpg, calls } = setup();
    jpg.want([90, 85]);
    jpg.cancelExcept(null);
    expect(calls.every((c) => c.signal.aborted)).toBe(true);
  });

  it("drops a cancelled entry that rejects without onFail and re-encodes it on the next want", async () => {
    const { jpg, calls, failed } = setup();
    jpg.want([90, 50]);
    jpg.cancelExcept(90);
    calls[1].reject(new Error("Cancelled"));
    await flush();
    expect(jpg.blob(50)).toBeUndefined();
    expect(failed).toEqual([]);
    jpg.want([90, 50]);
    expect(calls.map((c) => c.quality)).toEqual([90, 50, 50]);
  });

  it("keeps a cancelled entry that still resolves", async () => {
    const { jpg, calls, sizes } = setup();
    jpg.want([90, 50]);
    jpg.cancelExcept(90);
    calls[1].resolve(new Blob(["abc"]));
    await flush();
    expect(sizes).toEqual([[50, 3]]);
    expect(jpg.blob(50)).toBeDefined();
  });
});
