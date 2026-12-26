// @vitest-environment node
import { describe, expect, it } from "vitest";
import { retryable } from "./once";

describe("retryable", () => {
  it("shares one successful load", async () => {
    let calls = 0;
    const init = retryable(async () => {
      calls += 1;
    });
    await Promise.all([init(), init()]);
    await init();
    expect(calls).toBe(1);
  });

  it("retries after a failure instead of caching it", async () => {
    let calls = 0;
    const init = retryable(async () => {
      calls += 1;
      if (calls === 1) throw new Error("offline");
    });
    await expect(init()).rejects.toThrow("offline");
    await expect(init()).resolves.toBeUndefined();
    expect(calls).toBe(2);
  });
});
