/**
 * RSP-5 prompt §14 ("Versioned resource budgets"): the confidence-tagged
 * ESTIMATE attached to a completed `InspectionResult`.
 *
 * This is the *estimate* half of RSP-5's budget story, not the *policy*
 * half: the actual admission thresholds (e.g. "reject any source over N
 * total bytes") are a centralized, versioned POLICY object that
 * `packages/intake` owns and enforces during preflight/admission (§13-15) --
 * `packages/inspection` never makes an admission decision and never knows
 * what the policy limits are. What `inspection` owns is this package: the
 * shape of the *measured-or-estimated numbers themselves*, each explicitly
 * tagged with one of `confidence.ts`'s four {@link EvidenceConfidence}
 * levels, so no number here is ever silently presented as more certain
 * than it actually is (§14: "Never present estimates as measured truth.").
 *
 * Grouped by the prompt's own §14 dimension list (bytes / structural
 * counts / geometry / texture cost / working-set estimate) rather than one
 * flat 20-field interface, purely for readability -- the grouping carries
 * no semantic weight of its own.
 *
 * MODEL VERSION HISTORY: v1 (original RSP-5 step 4 implementation)
 * unconditionally tagged `textureCost.aggregateTexturePixelCount` and
 * both `workingSet` fields `UNKNOWN_OR_UNSAFE`, regardless of whether a
 * real glTF-Transform projection was available and regardless of whether
 * per-image dimensions were actually known -- a real-desktop correction
 * (04_CLAUDE_RSP5_IMPORT_AND_UI_CORRECTION.md §3) found this made
 * `packages/preview-babylon`'s `checkPreviewResourceBudget` refuse EVERY
 * real-world import via `REFUSED_UNSAFE_RESOURCE_METADATA`, regardless of
 * actual content. v2 (this correction) has `packages/intake`'s
 * `assembleInspectionResult` compute these conditionally from real
 * evidence -- a verified-zero image count is `VALIDATED` zero; a real,
 * bounded, header-parsed image dimension set (see
 * `image-header-dimensions.ts`) yields a real `HEADER_DERIVED` aggregate
 * pixel count and a real `HEADER_DERIVED` preview-working-set estimate;
 * anything genuinely indeterminate still stays `UNKNOWN_OR_UNSAFE` -- see
 * that module's own doc comment for the exact per-case rules. The shape
 * of `InspectionResourceBudgetEstimate` itself is unchanged between v1
 * and v2; only which confidence/value combinations `intake` is willing to
 * produce changed, which is why this is a model-version bump (a consumer
 * that only reads the four confidence levels the type already declared
 * needs no code change) rather than a breaking type change.
 *
 * Dimensions intentionally NOT represented here (documented, not silently
 * omitted): job duration, progress-silence interval, preview transfer
 * bytes, and concurrent-heavyweight-job count are runtime job-orchestration
 * state, not per-source estimate data -- they belong to `processing-jobs`
 * job records, not to this immutable, JSON-serializable inspection result.
 */

import {
  isConfidenceTaggedCount,
  isConfidenceTaggedNonNegativeNumber,
  type ConfidenceTagged,
} from "./confidence.ts";

export const RESOURCE_BUDGET_ESTIMATE_MODEL_VERSION = "inspection-budget-estimate-v2" as const;
export type ResourceBudgetEstimateModelVersion = typeof RESOURCE_BUDGET_ESTIMATE_MODEL_VERSION;

export interface InspectionResourceBudgetBytes {
  readonly rootContainerBytes: ConfidenceTagged<number>;
  readonly rootJsonBytes: ConfidenceTagged<number>;
  readonly totalResolvedSourceBytes: ConfidenceTagged<number>;
  readonly dataUriBytes: ConfidenceTagged<number>;
}

export interface InspectionResourceBudgetCounts {
  readonly resolvedResourceCount: ConfidenceTagged<number>;
  readonly nodeCount: ConfidenceTagged<number>;
  readonly meshCount: ConfidenceTagged<number>;
  readonly primitiveCount: ConfidenceTagged<number>;
  readonly accessorCount: ConfidenceTagged<number>;
  readonly materialCount: ConfidenceTagged<number>;
  readonly textureCount: ConfidenceTagged<number>;
  readonly imageCount: ConfidenceTagged<number>;
  readonly animationCount: ConfidenceTagged<number>;
  readonly animationChannelCount: ConfidenceTagged<number>;
  readonly animationSamplerCount: ConfidenceTagged<number>;
  readonly skinCount: ConfidenceTagged<number>;
  readonly jointCount: ConfidenceTagged<number>;
  readonly morphTargetCount: ConfidenceTagged<number>;
}

export interface InspectionResourceBudgetGeometry {
  readonly vertexCount: ConfidenceTagged<number>;
  readonly triangleCount: ConfidenceTagged<number>;
}

export interface InspectionResourceBudgetTextureCost {
  readonly aggregateTexturePixelCount: ConfidenceTagged<number>;
}

export interface InspectionResourceBudgetWorkingSet {
  readonly estimatedInspectionWorkingSetBytes: ConfidenceTagged<number>;
  readonly estimatedPreviewWorkingSetBytes: ConfidenceTagged<number>;
}

export interface InspectionResourceBudgetEstimate {
  readonly modelVersion: ResourceBudgetEstimateModelVersion;
  readonly bytes: InspectionResourceBudgetBytes;
  readonly counts: InspectionResourceBudgetCounts;
  readonly geometry: InspectionResourceBudgetGeometry;
  readonly textureCost: InspectionResourceBudgetTextureCost;
  readonly workingSet: InspectionResourceBudgetWorkingSet;
}

export type CreateInspectionResourceBudgetEstimateInput = {
  readonly bytes: InspectionResourceBudgetBytes;
  readonly counts: InspectionResourceBudgetCounts;
  readonly geometry: InspectionResourceBudgetGeometry;
  readonly textureCost: InspectionResourceBudgetTextureCost;
  readonly workingSet: InspectionResourceBudgetWorkingSet;
};

const BYTE_FIELDS = ["rootContainerBytes", "rootJsonBytes", "totalResolvedSourceBytes", "dataUriBytes"] as const;
const COUNT_FIELDS = [
  "resolvedResourceCount",
  "nodeCount",
  "meshCount",
  "primitiveCount",
  "accessorCount",
  "materialCount",
  "textureCount",
  "imageCount",
  "animationCount",
  "animationChannelCount",
  "animationSamplerCount",
  "skinCount",
  "jointCount",
  "morphTargetCount",
] as const;
const GEOMETRY_FIELDS = ["vertexCount", "triangleCount"] as const;
const TEXTURE_COST_FIELDS = ["aggregateTexturePixelCount"] as const;
const WORKING_SET_FIELDS = ["estimatedInspectionWorkingSetBytes", "estimatedPreviewWorkingSetBytes"] as const;

function validateGroup(
  groupName: string,
  group: object,
  fields: readonly string[],
  isField: (value: unknown) => boolean,
): void {
  if (typeof group !== "object" || group === null) {
    throw new TypeError(`InspectionResourceBudgetEstimate.${groupName} must be an object.`);
  }
  const record = group as Record<string, unknown>;
  for (const field of fields) {
    if (!isField(record[field])) {
      throw new TypeError(`InspectionResourceBudgetEstimate.${groupName}.${field} must be a valid ConfidenceTagged value.`);
    }
  }
}

function freezeGroup<T extends object>(group: T, fields: readonly string[]): T {
  const source = group as Record<string, unknown>;
  const frozen: Record<string, unknown> = {};
  for (const field of fields) {
    frozen[field] = source[field];
  }
  return Object.freeze(frozen) as T;
}

export function createInspectionResourceBudgetEstimate(
  input: CreateInspectionResourceBudgetEstimateInput,
): InspectionResourceBudgetEstimate {
  validateGroup("bytes", input.bytes, BYTE_FIELDS, isConfidenceTaggedNonNegativeNumber);
  validateGroup("counts", input.counts, COUNT_FIELDS, isConfidenceTaggedCount);
  validateGroup("geometry", input.geometry, GEOMETRY_FIELDS, isConfidenceTaggedCount);
  validateGroup("textureCost", input.textureCost, TEXTURE_COST_FIELDS, isConfidenceTaggedCount);
  validateGroup("workingSet", input.workingSet, WORKING_SET_FIELDS, isConfidenceTaggedNonNegativeNumber);

  return Object.freeze({
    modelVersion: RESOURCE_BUDGET_ESTIMATE_MODEL_VERSION,
    bytes: freezeGroup(input.bytes, BYTE_FIELDS),
    counts: freezeGroup(input.counts, COUNT_FIELDS),
    geometry: freezeGroup(input.geometry, GEOMETRY_FIELDS),
    textureCost: freezeGroup(input.textureCost, TEXTURE_COST_FIELDS),
    workingSet: freezeGroup(input.workingSet, WORKING_SET_FIELDS),
  });
}

export function isInspectionResourceBudgetEstimate(value: unknown): value is InspectionResourceBudgetEstimate {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (candidate.modelVersion !== RESOURCE_BUDGET_ESTIMATE_MODEL_VERSION) {
    return false;
  }
  try {
    validateGroup("bytes", candidate.bytes as Record<string, unknown>, BYTE_FIELDS, isConfidenceTaggedNonNegativeNumber);
    validateGroup("counts", candidate.counts as Record<string, unknown>, COUNT_FIELDS, isConfidenceTaggedCount);
    validateGroup("geometry", candidate.geometry as Record<string, unknown>, GEOMETRY_FIELDS, isConfidenceTaggedCount);
    validateGroup(
      "textureCost",
      candidate.textureCost as Record<string, unknown>,
      TEXTURE_COST_FIELDS,
      isConfidenceTaggedCount,
    );
    validateGroup(
      "workingSet",
      candidate.workingSet as Record<string, unknown>,
      WORKING_SET_FIELDS,
      isConfidenceTaggedNonNegativeNumber,
    );
  } catch {
    return false;
  }
  return true;
}
