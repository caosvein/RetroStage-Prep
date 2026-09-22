/**
 * RSP-5 prompt §18 ("Container evidence"): "detected format/version
 * evidence" and §12 ("Content-based format detection"): "GLB content named
 * .gltf -> detect GLB, emit mismatch, continue only if policy permits."
 *
 * `detectedFormat` is always what intake's content-based detection (magic
 * bytes / bounded JSON preflight) actually found -- never inferred from the
 * source's file extension (§12: "Extension alone is not proof."). When the
 * declared extension and the detected format disagree, `extensionMismatch`
 * records that fact as evidence; it is a caller/policy decision (`intake`'s
 * admission step) whether to continue, not something this data shape
 * decides on its own.
 */

import { isConfidenceTagged, type ConfidenceTagged } from "./confidence.ts";

const INSPECTION_DETECTED_FORMAT_VALUES = ["GLB", "GLTF"] as const;
export type InspectionDetectedFormat = (typeof INSPECTION_DETECTED_FORMAT_VALUES)[number];
export const INSPECTION_DETECTED_FORMATS: readonly InspectionDetectedFormat[] = INSPECTION_DETECTED_FORMAT_VALUES;
export function isInspectionDetectedFormat(value: unknown): value is InspectionDetectedFormat {
  return typeof value === "string" && (INSPECTION_DETECTED_FORMAT_VALUES as readonly string[]).includes(value);
}

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}
function isConfidenceTaggedNonEmptyString(value: unknown): value is ConfidenceTagged<string> {
  return isConfidenceTagged(value, isNonEmptyTrimmedString);
}
function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

export interface InspectionContainerEvidence {
  readonly detectedFormat: InspectionDetectedFormat;
  readonly formatVersion: ConfidenceTagged<string>;
  readonly extensionMismatch: boolean;
}

export interface CreateInspectionContainerEvidenceInput {
  readonly detectedFormat: InspectionDetectedFormat;
  readonly formatVersion: ConfidenceTagged<string>;
  readonly extensionMismatch: boolean;
}

export function createInspectionContainerEvidence(
  input: CreateInspectionContainerEvidenceInput,
): InspectionContainerEvidence {
  if (!isInspectionDetectedFormat(input.detectedFormat)) {
    throw new TypeError("InspectionContainerEvidence.detectedFormat must be a valid InspectionDetectedFormat.");
  }
  if (!isConfidenceTaggedNonEmptyString(input.formatVersion)) {
    throw new TypeError("InspectionContainerEvidence.formatVersion must be a valid ConfidenceTagged<string>.");
  }
  if (!isBoolean(input.extensionMismatch)) {
    throw new TypeError("InspectionContainerEvidence.extensionMismatch must be a boolean.");
  }
  return Object.freeze({
    detectedFormat: input.detectedFormat,
    formatVersion: input.formatVersion,
    extensionMismatch: input.extensionMismatch,
  });
}

export function isInspectionContainerEvidence(value: unknown): value is InspectionContainerEvidence {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const c = value as Record<string, unknown>;
  return (
    isInspectionDetectedFormat(c.detectedFormat) &&
    isConfidenceTaggedNonEmptyString(c.formatVersion) &&
    isBoolean(c.extensionMismatch)
  );
}
