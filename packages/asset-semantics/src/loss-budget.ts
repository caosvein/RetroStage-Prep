/**
 * Loss-dimension vocabulary (RSP-2E, Source 16 §K).
 *
 * A semantic vocabulary for future explainability/evidence only. RSP-2E
 * does not implement quality scoring, does not invent numeric loss
 * budgets, and does not define thresholds — those remain future work, and
 * this module intentionally exposes no scoring function.
 */

const LOSS_DIMENSION_VALUES = [
  "geometry",
  "silhouette",
  "uv",
  "textureDetail",
  "color",
  "materialResponse",
  "animationTemporalDetail",
  "skinDeformation",
  "metadataExtensionInformation",
] as const;

export type LossDimension = (typeof LOSS_DIMENSION_VALUES)[number];

export const LOSS_DIMENSIONS: readonly LossDimension[] = LOSS_DIMENSION_VALUES;

export function isLossDimension(value: unknown): value is LossDimension {
  return typeof value === "string" && (LOSS_DIMENSION_VALUES as readonly string[]).includes(value);
}
