export type QualityTarget = "jpg" | "webp" | "avif";

export const QUALITY_TARGETS: readonly QualityTarget[] = ["jpg", "webp", "avif"];

export const isQualityTarget = (to: string): to is QualityTarget => (QUALITY_TARGETS as readonly string[]).includes(to);

export const QUALITY_PRESETS = [50, 60, 70, 80, 85, 90, 95] as const;

export const DEFAULT_QUALITY: Record<QualityTarget, number> = { jpg: 90, webp: 85, avif: 50 };

export type QualityChoice = { preset: number | "custom"; custom: number };
export type QualitySettings = Record<QualityTarget, QualityChoice>;

export const effectiveQuality = (choice: QualityChoice): number => (choice.preset === "custom" ? choice.custom : choice.preset);

export const QUALITY_STORAGE_KEY = "quality";

const isPreset = (value: unknown): value is (typeof QUALITY_PRESETS)[number] =>
  typeof value === "number" && (QUALITY_PRESETS as readonly number[]).includes(value);

const isCustom = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100;

export function parseQuality(raw: string | null): QualitySettings {
  let data: unknown = null;
  try {
    data = raw === null ? null : JSON.parse(raw);
  } catch {}
  const source = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
  const settings = {} as QualitySettings;
  for (const target of QUALITY_TARGETS) {
    const fallback = DEFAULT_QUALITY[target];
    const entry = source[target];
    const fields = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {};
    const preset = fields.preset === "custom" || isPreset(fields.preset) ? fields.preset : null;
    settings[target] =
      preset === null || !isCustom(fields.custom) ? { preset: fallback, custom: fallback } : { preset, custom: fields.custom };
  }
  return settings;
}

export const serializeQuality = (settings: QualitySettings): string => JSON.stringify(settings);
