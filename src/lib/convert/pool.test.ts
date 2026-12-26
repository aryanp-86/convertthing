// @vitest-environment node
import { describe, expect, it } from "vitest";
import { mapPool } from "./pool";

const tick = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe("mapPool", () => {
  it("returns results in input order even when tasks finish out of order", async () => {
    const out = await mapPool([30, 5, 20, 1, 10], 3, async (ms, i) => {
      await tick(ms);
      return i;
    });
    expect(out).toEqual([0, 1, 2, 3, 4]);
  });

  it("never runs more than the limit at once", async () => {
    let running = 0;
    let peak = 0;
    await mapPool(Array.from({ length: 20 }, (_, i) => i), 4, async () => {
      running += 1;
      peak = Math.max(peak, running);
      await tick(3);
      running -= 1;
    });
    expect(peak).toBe(4);
  });

  it("handles empty input and limits above the item count", async () => {
    expect(await mapPool([], 4, async (x) => x)).toEqual([]);
    expect(await mapPool([1, 2], 10, async (x) => x * 2)).toEqual([2, 4]);
  });

  it("rejects when a task rejects", async () => {
    await expect(
      mapPool([1, 2, 3], 2, async (x) => {
        if (x === 2) throw new Error("boom");
        return x;
      }),
    ).rejects.toThrow("boom");
  });
});
