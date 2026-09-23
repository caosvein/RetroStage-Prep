/**
 * RSP-6A prompt §11: "Do not turn 'we didn't check it' into 'it passed.'"
 *
 * Every individual analysis result in a {@link GeometrySemanticReport}
 * (defined in `geometry-semantic-report.ts`) carries one of these four
 * completeness states, distinct from `@retrostage-prep/inspection`'s
 * `EvidenceConfidence` (which grades how TRUSTWORTHY an already-obtained
 * value is -- declared vs. validated). This module instead grades whether
 * a check was ATTEMPTED at all:
 *
 * - `MEASURED`               -- actually computed from real, supplied data.
 * - `NOT_APPLICABLE`         -- the check does not apply to this geometry
 *   (e.g. degenerate-triangle evidence for a POINTS-mode primitive).
 * - `UNAVAILABLE`            -- the check requires data this input did not
 *   supply (e.g. raw position/index buffers were not provided, only
 *   structural inventory evidence) -- distinct from a resource-budget skip.
 * - `SKIPPED_RESOURCE_LIMIT` -- the data needed was available, but the
 *   check was skipped because running it would exceed the configured
 *   execution-safety budget (RSP-6A prompt §27/§46).
 */
export const ANALYSIS_COMPLETENESS_VALUES = [
  "MEASURED",
  "NOT_APPLICABLE",
  "UNAVAILABLE",
  "SKIPPED_RESOURCE_LIMIT",
] as const;

export type AnalysisCompleteness = (typeof ANALYSIS_COMPLETENESS_VALUES)[number];

export function isAnalysisCompleteness(value: unknown): value is AnalysisCompleteness {
  return typeof value === "string" && (ANALYSIS_COMPLETENESS_VALUES as readonly string[]).includes(value);
}

/**
 * A value paired with why it either is or is not present. `value` is
 * present if and only if `completeness === "MEASURED"` -- every other
 * completeness state means the check was not actually run, and callers
 * must never treat an absent value as "zero" or "false" by default.
 */
export type AnalyzedEvidence<T> =
  | { readonly completeness: "MEASURED"; readonly value: T }
  | { readonly completeness: Exclude<AnalysisCompleteness, "MEASURED">; readonly reason?: string };

export function measured<T>(value: T): AnalyzedEvidence<T> {
  return { completeness: "MEASURED", value };
}

export function notApplicable<T>(reason?: string): AnalyzedEvidence<T> {
  return reason !== undefined ? { completeness: "NOT_APPLICABLE", reason } : { completeness: "NOT_APPLICABLE" };
}

export function unavailable<T>(reason?: string): AnalyzedEvidence<T> {
  return reason !== undefined ? { completeness: "UNAVAILABLE", reason } : { completeness: "UNAVAILABLE" };
}

export function skippedResourceLimit<T>(reason?: string): AnalyzedEvidence<T> {
  return reason !== undefined ? { completeness: "SKIPPED_RESOURCE_LIMIT", reason } : { completeness: "SKIPPED_RESOURCE_LIMIT" };
}

/** True only for a fully-computed value -- the one safe way to narrow `AnalyzedEvidence<T>` to its `value`. */
export function isMeasured<T>(evidence: AnalyzedEvidence<T>): evidence is { completeness: "MEASURED"; value: T } {
  return evidence.completeness === "MEASURED";
}

/** Maps a `MEASURED` value through `f`, passing every other completeness state through unchanged (including its `reason`, if any). */
export function mapEvidence<A, B>(evidence: AnalyzedEvidence<A>, f: (value: A) => B): AnalyzedEvidence<B> {
  if (evidence.completeness === "MEASURED") {
    return { completeness: "MEASURED", value: f(evidence.value) };
  }
  return evidence.reason !== undefined
    ? { completeness: evidence.completeness, reason: evidence.reason }
    : { completeness: evidence.completeness };
}
