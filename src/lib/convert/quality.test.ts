import { describe, expect, it } from "vitest";
import { DEFAULT_QUALITY, effectiveQuality, parseQuality, serializeQuality, type QualitySettings } from "./quality";

const defaults = parseQuality(null);

describe("parseQuality", () => {
  it("returns defaults for null", () => {
    expect(defaults).toEqual({
      jpg: { preset: 90, custom: 90 },
      webp: { preset: 85, custom: 85 },
      avif: { preset: 50, custom: 50 },
    });
    expect(defaults.jpg.preset).toBe(DEFAULT_QUALITY.jpg);
  });

  it("returns defaults for garbage JSON", () => {
    expect(parseQuality("{nope")).toEqual(defaults);
    expect(parseQuality("42")).toEqual(defaults);
    expect(parseQuality("null")).toEqual(defaults);
  });

  it("keeps valid formats and defaults the missing ones", () => {
    const parsed = parseQuality(JSON.stringify({ jpg: { preset: 70, custom: 33 } }));
    expect(parsed.jpg).toEqual({ preset: 70, custom: 33 });
    expect(parsed.webp).toEqual(defaults.webp);
    expect(parsed.avif).toEqual(defaults.avif);
  });

  it("defaults a format with an unknown preset", () => {
    expect(parseQuality(JSON.stringify({ jpg: { preset: 55, custom: 40 } })).jpg).toEqual(defaults.jpg);
    expect(parseQuality(JSON.stringify({ jpg: { preset: "high", custom: 40 } })).jpg).toEqual(defaults.jpg);
  });

  it("defaults a format with an invalid custom value", () => {
    for (const custom of [0, 101, 50.5, "80", null]) {
      expect(parseQuality(JSON.stringify({ webp: { preset: "custom", custom } })).webp).toEqual(defaults.webp);
    }
    expect(parseQuality(JSON.stringify({ webp: { preset: "custom", custom: 50 } })).webp).toEqual({ preset: "custom", custom: 50 });
  });

  it("round trips through serializeQuality", () => {
    const settings: QualitySettings = {
      jpg: { preset: "custom", custom: 77 },
      webp: { preset: 60, custom: 85 },
      avif: { preset: 95, custom: 1 },
    };
    expect(parseQuality(serializeQuality(settings))).toEqual(settings);
  });
});

describe("effectiveQuality", () => {
  it("returns the preset", () => {
    expect(effectiveQuality({ preset: 80, custom: 33 })).toBe(80);
  });

  it("returns the custom value", () => {
    expect(effectiveQuality({ preset: "custom", custom: 33 })).toBe(33);
  });
});
