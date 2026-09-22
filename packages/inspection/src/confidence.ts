/**
 * RSP-5 prompt §14/§21: every estimate/evidence value in an `InspectionResult`
 * must carry an explicit confidence/nature tag -- "Never present estimates as
 * measured truth." This module owns that shared four-level vocabulary and a
 * generic `ConfidenceTagged<T>` wrapper so every module in this package uses
 * exactly one confidence type, never a locally re-invented one.
 *
 * The four levels, in increasing order of trust (prompt §14, verbatim list):
 *
 * - `DECLARED_ONLY`     -- taken from the source's own declared metadata
 *   (e.g. an accessor's declared `count`, a glTF `asset.version` string)
 *   without any independent check.
 * - `HEADER_DERIVED`    -- computed from a bounded header/preflight read
 *   (e.g. a GLB chunk length, a file's byte size on disk) -- cheaper than
 *   full validation, stronger than a bare declared value.
 * - `VALIDATED`         -- confirmed by the Khronos validator or by Prep's
 *   own full-parse inspection (glTF-Transform projection).
 * - `UNKNOWN_OR_UNSAFE` -- the value could not be safely determined at all
 *   (e.g. texture pixel dimensions that would require decoding to learn) --
 *   `value` is still present on the wrapper for shape uniformity, but
 *   callers must treat it as not meaningful and must not display it as a
 *   real number.
 */

export const EVIDENCE_CONFIDENCES = [
  "DECLARED_ONLY",
  "HEADER_DERIVED",
  "VALIDATED",
  "UNKNOWN_OR_UNSAFE",
] as const;

export type EvidenceConfidence = (typeof EVIDENCE_CONFIDENCES)[number];

export function isEvidenceConfidence(value: unknown): value is EvidenceConfidence {
  return typeof value === "string" && (EVIDENCE_CONFIDENCES as readonly string[]).includes(value);
}

export interface ConfidenceTagged<T> {
  readonly value: T;
  readonly confidence: EvidenceConfidence;
}

export interface CreateConfidenceTaggedInput<T> {
  readonly value: T;
  readonly confidence: EvidenceConfidence;
}

/**
 * Generic factory: validates the confidence tag and freezes the wrapper.
 * `isValue` lets each call site plug in its own shape check for `T` (a
 * number, a string, a small object, ...) without this module needing to
 * know every possible payload shape.
 */
export function createConfidenceTagged<T>(
  input: CreateConfidenceTaggedInput<T>,
  isValue: (value: unknown) => value is T,
): ConfidenceTagged<T> {
  if (!isEvidenceConfidence(input.confidence)) {
    throw new TypeError("ConfidenceTagged.confidence must be one of EVIDENCE_CONFIDENCES.");
  }
  if (!isValue(input.value)) {
    throw new TypeError("ConfidenceTagged.value failed the supplied shape check.");
  }
  return Object.freeze({ value: input.value, confidence: input.confidence });
}

export function isConfidenceTagged<T>(
  value: unknown,
  isValue: (value: unknown) => value is T,
): value is ConfidenceTagged<T> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return isEvidenceConfidence(candidate.confidence) && isValue(candidate.value);
}

function isFiniteNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function createConfidenceTaggedNonNegativeNumber(
  input: CreateConfidenceTaggedInput<number>,
): ConfidenceTagged<number> {
  return createConfidenceTagged(input, isFiniteNonNegativeNumber);
}

export function isConfidenceTaggedNonNegativeNumber(value: unknown): value is ConfidenceTagged<number> {
  return isConfidenceTagged(value, isFiniteNonNegativeNumber);
}

function isFiniteInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return isFiniteInteger(value) && value >= 0;
}

export function createConfidenceTaggedCount(input: CreateConfidenceTaggedInput<number>): ConfidenceTagged<number> {
  return createConfidenceTagged(input, isNonNegativeInteger);
}

export function isConfidenceTaggedCount(value: unknown): value is ConfidenceTagged<number> {
  return isConfidenceTagged(value, isNonNegativeInteger);
}
