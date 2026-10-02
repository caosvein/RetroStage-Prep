/**
 * RSP-6G-D: first-pass INFORMATION-BUDGET diagnostics -- a pure, plain-data
 * per-asset record that restates what one policy resolution actually asks of
 * ONE prepared primitive, in units a reviewer can sanity-check:
 *
 *  - how many triangles each ladder tier keeps (the DF-1 target against the
 *    exact prepared count) and the retention fraction behind it;
 *  - how coarse the position grid is (absolute step, step over the bounds
 *    diagonal, grid cells per axis and the bits per axis they correspond to);
 *  - how many octahedral levels NORMAL keeps and how fine the TEXCOORD grid is;
 *  - how large the preservation raster is for the request's relevance;
 *  - how many emitted numbers are not plain CALIBRATED ones;
 *  - (CORR1) three EVIDENCE CHANNELS the caller supplies from evidence it
 *    already holds: the silhouette channel (reference-view silhouette change /
 *    loss and thin-region facts from the existing preservation evidence), the
 *    material-complexity channel (material count, primitive/material
 *    assignments, material-boundary evidence) and the mesh-local position
 *    SCALE-RISK evidence (`geometry-precision-scale-risk.ts`), plus an
 *    `evidenceCoverage` summary that says which of the three are known and
 *    which are missing.
 *
 * It is DIAGNOSTIC ONLY. It never ranks, recommends, scores or selects; it is
 * not a quality metric, not an "importance score" and not a candidate
 * disposition (RSP-6G-E). It reads no mesh data (only the prepared bounds,
 * counts and evidence the caller already holds), performs no I/O and has no
 * clock. Equal inputs give equal records. MISSING EVIDENCE IS NEVER ZERO: a
 * channel is `MEASURED` (with its facts carried exactly), `NOT_MEASURED` or
 * `NOT_APPLICABLE`, and a not-measured / not-applicable channel carries no
 * numbers at all. Nothing here is `RecipeHash`, `ToolchainIdentity` or
 * `LogicalOutputIdentity` material (this record is built beside the recipe,
 * never read by it).
 *
 * ROUNDING (documented): every derived real number is `Number(x.toPrecision(9))`;
 * evidence the caller supplies is carried EXACTLY, never re-rounded.
 */
import { CANDIDATE_LADDER_TIERS, type CandidateLadderTier } from "./candidate-ladder-version.ts";
import type { AnalyzedEvidence } from "./analysis-completeness.ts";
import { GEOMETRY_INFORMATION_BUDGET_VERSION, type GeometryInformationBudgetVersion } from "./geometry-policy-version.ts";
import type { GeometryPolicyCatalogVersion, GeometryPolicyResolverVersion } from "./geometry-policy-version.ts";
import type { GeometryPolicyResolution } from "./geometry-policy-types.ts";
import type { GeometryAssetRole, GeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";
import type { GeometryMeshLocalPrecisionScaleEvidence } from "./geometry-precision-scale-risk.ts";
import type { GeometryPrecisionIntent } from "./geometry-precision-types.ts";
import type { GeometryCandidatePreservationEvaluation, GeometryPreservationBoundaryRetentionEvidence } from "./geometry-preservation-types.ts";
import type { GeometryReferenceRigBounds } from "./geometry-reference-rig-types.ts";
import type { GeometryResolvedTopologyTarget, GeometryTargetResolutionRecord } from "./geometry-target-resolution.ts";

const sig = (value: number): number => Number(value.toPrecision(9));

/** Availability of one evidence channel. Never defaulted, never zero. */
export const GEOMETRY_INFORMATION_BUDGET_EVIDENCE_AVAILABILITIES = ["MEASURED", "NOT_MEASURED", "NOT_APPLICABLE"] as const;
export type GeometryInformationBudgetEvidenceAvailability = (typeof GEOMETRY_INFORMATION_BUDGET_EVIDENCE_AVAILABILITIES)[number];

/** One evidence channel: its facts only when `MEASURED`; otherwise a reason and no numbers (a missing value is never read as zero). */
export type GeometryInformationBudgetChannel<T> =
  | { readonly availability: "MEASURED"; readonly facts: T }
  | { readonly availability: "NOT_MEASURED"; readonly reason: string }
  | { readonly availability: "NOT_APPLICABLE"; readonly reason: string };

/**
 * Structured silhouette facts read from the EXISTING preservation evidence
 * (RSP-6E silhouette / thin-part evidence over the reference views) -- facts,
 * not an "importance score". A `null` ratio means the ratio has no valid
 * denominator (an empty mask), exactly like the source evidence's `undefined`.
 */
export interface GeometryInformationBudgetSilhouetteFacts {
  /** The preservation raster edge (pixels, square) the evidence was measured at. */
  readonly measuredAtRasterEdge: number;
  readonly referenceViewCount: number;
  readonly measuredViewCount: number;
  /** Worst measured `xorOverUnion` over the measured views (the evidence's own `worstMeasuredView`), or `null`. */
  readonly worstSilhouetteXorOverUnion: number | null;
  /** The evidence's own mean `xorOverUnion` over its measured views, or `null`. */
  readonly meanSilhouetteXorOverUnion: number | null;
  /** The worst measured view's `lostOverSource`, or `null`. */
  readonly worstViewLostOverSource: number | null;
  /** Thin-part evidence: the number of views whose thin-part evidence was measured, and the SUM of their flagged lost thin components (`null` when none was measured, never 0). */
  readonly measuredThinPartViewCount: number;
  readonly flaggedLostThinComponentSum: number | null;
}

/** Material-complexity facts: counts the caller already holds and the existing material-boundary evidence (which is itself a channel: it can be unmeasured). */
export interface GeometryInformationBudgetMaterialFacts {
  readonly materialCount: number;
  readonly primitiveMaterialAssignmentCount: number;
  /** The protected material-boundary edges of the source (existing preservation evidence); `NOT_MEASURED` / `NOT_APPLICABLE` carry no count. */
  readonly materialBoundary: GeometryInformationBudgetChannel<{ readonly sourceProtectedEdgeCount: number }>;
}

export const GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS = ["SILHOUETTE", "MATERIAL_COMPLEXITY", "MATERIAL_BOUNDARY", "SCALE_RISK"] as const;
export type GeometryInformationBudgetMissingEvidenceKind = (typeof GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS)[number];

export interface GeometryInformationBudgetEvidenceCoverage {
  readonly silhouette: GeometryInformationBudgetEvidenceAvailability;
  readonly materialComplexity: GeometryInformationBudgetEvidenceAvailability;
  /** `MEASURED` only for fully measured scale evidence; `PARTIAL` / `NOT_MEASURED` scale evidence is `NOT_MEASURED` here (it is missing, never complete). */
  readonly scaleRisk: GeometryInformationBudgetEvidenceAvailability;
  /**
   * The channels whose availability is `NOT_MEASURED` (a `NOT_APPLICABLE` channel is not missing), in the fixed vocabulary order. `MATERIAL_BOUNDARY` is the
   * material channel's nested boundary evidence: reported only when the material counts ARE known but the boundary evidence is not measured.
   */
  readonly missingEvidence: readonly GeometryInformationBudgetMissingEvidenceKind[];
  /** True when the scale evidence describes the SAME position request (quantize / none and the same local step) as the resolution it is carried beside. */
  readonly scaleRiskConsistentWithResolution: boolean;
}

export interface GeometryInformationBudgetTierRecord {
  readonly tier: CandidateLadderTier;
  readonly retentionFraction: number;
  readonly resolved: GeometryResolvedTopologyTarget;
  /** The tier's kept triangle count: the resolved target, or the prepared count itself for `NO_REDUCTION_NEEDED`. */
  readonly keptTriangleCount: number;
  /** `keptTriangleCount / preparedTriangleCount`, in (0, 1]. */
  readonly keptOverPrepared: number;
}

export type GeometryInformationBudgetPosition =
  | { readonly kind: "NONE" }
  | {
      readonly kind: "QUANTIZE";
      readonly step: number;
      readonly stepOverDiagonal: number;
      /** `extent / step` per axis (a zero-extent axis has 0 cells). */
      readonly gridCellsPerAxis: readonly [number, number, number];
      /** `log2(max(1, cells))` per axis. */
      readonly bitsPerAxis: readonly [number, number, number];
    };

export interface GeometryInformationBudgetRecord {
  readonly budgetVersion: GeometryInformationBudgetVersion;
  readonly catalogVersion: GeometryPolicyCatalogVersion;
  readonly resolverVersion: GeometryPolicyResolverVersion;
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  readonly precisionLevel: GeometryPrecisionIntent;
  readonly preparedTriangleCount: number;
  readonly boundsExtents: readonly [number, number, number];
  readonly boundsDiagonal: number;
  /** The preservation raster edge (pixels, square) the request's relevance resolves to; `UNSPECIFIED` uses the largest explicit edge, exactly like the rig. */
  readonly rasterEdge: number;
  readonly position: GeometryInformationBudgetPosition;
  readonly normal: { readonly kind: "NONE" } | { readonly kind: "QUANTIZE"; readonly levels: number; readonly gridPointsPerHalfRange: number };
  readonly texcoord: { readonly kind: "NONE" } | { readonly kind: "QUANTIZE"; readonly step: number; readonly gridCellsPerUvUnit: number; readonly sets: readonly number[] };
  readonly tiers: readonly GeometryInformationBudgetTierRecord[];
  /** Emitted numbers whose catalog status is not `CALIBRATED`. */
  readonly nonCalibratedNumberCount: number;
  readonly emittedNumberCount: number;
  /** CORR1: the silhouette evidence channel, carried exactly as supplied (a not-measured channel carries no numbers). */
  readonly silhouetteEvidence: GeometryInformationBudgetChannel<GeometryInformationBudgetSilhouetteFacts>;
  /** CORR1: the material-complexity evidence channel, carried exactly as supplied. */
  readonly materialComplexityEvidence: GeometryInformationBudgetChannel<GeometryInformationBudgetMaterialFacts>;
  /** CORR1: the mesh-local position scale-risk evidence, carried exactly as supplied (it has its own closed status vocabulary and review diagnostic). */
  readonly scaleRiskEvidence: GeometryMeshLocalPrecisionScaleEvidence;
  /** CORR1: which of the three evidence channels are known and which are missing. No score, no ranking, no recommendation. */
  readonly evidenceCoverage: GeometryInformationBudgetEvidenceCoverage;
}

export interface GeometryInformationBudgetInput {
  readonly resolution: GeometryPolicyResolution;
  readonly preparedBounds: GeometryReferenceRigBounds;
  readonly preparedTriangleCount: number;
  /** The DF-1 records of the three tiers, resolved against the SAME exact prepared basis and the SAME role / relevance / policy as `resolution`. */
  readonly targetRecordsByTier: Readonly<Record<CandidateLadderTier, GeometryTargetResolutionRecord>>;
  /**
   * CORR1 evidence channels. REQUIRED (not optional) so a caller states `NOT_MEASURED` / `NOT_APPLICABLE` explicitly instead of silently omitting a
   * channel; the builder never fetches, measures or guesses any of them.
   */
  readonly silhouetteEvidence: GeometryInformationBudgetChannel<GeometryInformationBudgetSilhouetteFacts>;
  readonly materialComplexityEvidence: GeometryInformationBudgetChannel<GeometryInformationBudgetMaterialFacts>;
  /** Built by `buildMeshLocalPrecisionScaleEvidence` from the SAME resolved position policy as `resolution` and the occurrences that reference the prepared geometry. */
  readonly scaleRiskEvidence: GeometryMeshLocalPrecisionScaleEvidence;
}

/** Projects existing `AnalyzedEvidence` onto a channel: MEASURED carries the mapped facts; NOT_APPLICABLE stays not applicable; UNAVAILABLE / SKIPPED_RESOURCE_LIMIT become NOT_MEASURED (never zero). */
export function geometryInformationBudgetChannelFromAnalyzedEvidence<T, U>(evidence: AnalyzedEvidence<T>, mapFacts: (value: T) => U): GeometryInformationBudgetChannel<U> {
  if (evidence.completeness === "MEASURED") return { availability: "MEASURED", facts: mapFacts(evidence.value) };
  const reason = evidence.reason === undefined ? evidence.completeness : `${evidence.completeness}: ${evidence.reason}`;
  return evidence.completeness === "NOT_APPLICABLE" ? { availability: "NOT_APPLICABLE", reason } : { availability: "NOT_MEASURED", reason };
}

/**
 * Builds the silhouette channel from the EXISTING preservation evaluation (its silhouette and thin-part evidence), measured at `measuredAtRasterEdge`.
 * No reference view, or no MEASURED silhouette view, is `NOT_MEASURED` (never zero); thin-part evidence that was not measured leaves its sum `null`.
 */
export function buildGeometryInformationBudgetSilhouetteChannel(
  evaluation: Pick<GeometryCandidatePreservationEvaluation, "silhouette" | "thinParts">,
  measuredAtRasterEdge: number,
): GeometryInformationBudgetChannel<GeometryInformationBudgetSilhouetteFacts> {
  const { silhouette, thinParts } = evaluation;
  const referenceViewCount = silhouette.perView.length;
  if (referenceViewCount === 0) return { availability: "NOT_MEASURED", reason: "NO_REFERENCE_VIEWS" };
  const measuredViewCount = silhouette.perView.filter((view) => view.completeness === "MEASURED").length;
  if (measuredViewCount === 0) return { availability: "NOT_MEASURED", reason: "NO_SILHOUETTE_VIEW_MEASURED" };
  let measuredThinPartViewCount = 0;
  let flaggedLostThinComponentSum = 0;
  for (const view of thinParts) {
    if (view.completeness === "MEASURED") {
      measuredThinPartViewCount += 1;
      flaggedLostThinComponentSum += view.value.flaggedLostThinComponentCount;
    }
  }
  return {
    availability: "MEASURED",
    facts: {
      measuredAtRasterEdge,
      referenceViewCount,
      measuredViewCount,
      worstSilhouetteXorOverUnion: silhouette.worstMeasuredView?.xorOverUnion ?? null,
      meanSilhouetteXorOverUnion: silhouette.meanXorOverUnionOfMeasuredViews ?? null,
      worstViewLostOverSource: silhouette.worstMeasuredView?.lostOverSource ?? null,
      measuredThinPartViewCount,
      flaggedLostThinComponentSum: measuredThinPartViewCount === 0 ? null : flaggedLostThinComponentSum,
    },
  };
}

/** Builds the material-boundary sub-channel from the existing preservation evidence (`materialBoundaries`). */
export function buildGeometryInformationBudgetMaterialBoundaryChannel(
  evidence: AnalyzedEvidence<GeometryPreservationBoundaryRetentionEvidence>,
): GeometryInformationBudgetMaterialFacts["materialBoundary"] {
  return geometryInformationBudgetChannelFromAnalyzedEvidence(evidence, (retention) => ({ sourceProtectedEdgeCount: retention.sourceProtectedEdgeCount }));
}

function effectiveRasterEdge(resolution: GeometryPolicyResolution): number {
  const { closeView, midView, distant } = resolution.rasterPolicy;
  switch (resolution.relevance) {
    case "CLOSE_VIEW":
      return closeView.width;
    case "MID_VIEW":
      return midView.width;
    case "DISTANT":
      return distant.width;
    case "UNSPECIFIED":
      return Math.max(closeView.width, midView.width, distant.width);
  }
}

/** Builds the diagnostic record. Pure; it refuses nothing (the inputs were validated by the resolver and DF-1 that produced them) and invents nothing. */
export function buildGeometryInformationBudgetRecord(input: GeometryInformationBudgetInput): GeometryInformationBudgetRecord {
  const { resolution, preparedBounds, preparedTriangleCount, targetRecordsByTier, silhouetteEvidence, materialComplexityEvidence, scaleRiskEvidence } = input;
  const extents: [number, number, number] = [
    sig((preparedBounds.max[0] ?? 0) - (preparedBounds.min[0] ?? 0)),
    sig((preparedBounds.max[1] ?? 0) - (preparedBounds.min[1] ?? 0)),
    sig((preparedBounds.max[2] ?? 0) - (preparedBounds.min[2] ?? 0)),
  ];
  const diagonal = sig(Math.hypot(extents[0], extents[1], extents[2]));

  const position: GeometryInformationBudgetPosition =
    resolution.precision.position.policy === "NONE"
      ? { kind: "NONE" }
      : (() => {
          const { step } = resolution.precision.position;
          const cells: [number, number, number] = [sig(extents[0] / step), sig(extents[1] / step), sig(extents[2] / step)];
          const bits: [number, number, number] = [sig(Math.log2(Math.max(1, cells[0]))), sig(Math.log2(Math.max(1, cells[1]))), sig(Math.log2(Math.max(1, cells[2])))];
          return { kind: "QUANTIZE", step, stepOverDiagonal: sig(step / diagonal), gridCellsPerAxis: cells, bitsPerAxis: bits } as const;
        })();

  const normalPolicy = resolution.precision.normal;
  const texcoordPolicy = resolution.precision.texcoord;

  const tiers: GeometryInformationBudgetTierRecord[] = CANDIDATE_LADDER_TIERS.map((tier) => {
    const record = targetRecordsByTier[tier];
    const kept = record.resolved.kind === "TARGET_TRIANGLE_COUNT" ? record.resolved.targetTriangleCount : preparedTriangleCount;
    return { tier, retentionFraction: record.retentionFraction, resolved: record.resolved, keptTriangleCount: kept, keptOverPrepared: sig(kept / preparedTriangleCount) };
  });

  return {
    budgetVersion: GEOMETRY_INFORMATION_BUDGET_VERSION,
    catalogVersion: resolution.catalogVersion,
    resolverVersion: resolution.resolverVersion,
    role: resolution.role,
    relevance: resolution.relevance,
    precisionLevel: resolution.precisionLevel,
    preparedTriangleCount,
    boundsExtents: extents,
    boundsDiagonal: diagonal,
    rasterEdge: effectiveRasterEdge(resolution),
    position,
    normal: normalPolicy.policy === "NONE" ? { kind: "NONE" } : { kind: "QUANTIZE", levels: normalPolicy.levels, gridPointsPerHalfRange: normalPolicy.levels },
    texcoord: texcoordPolicy.policy === "NONE" ? { kind: "NONE" } : { kind: "QUANTIZE", step: texcoordPolicy.step, gridCellsPerUvUnit: sig(1 / texcoordPolicy.step), sets: texcoordPolicy.sets },
    tiers,
    nonCalibratedNumberCount: resolution.numbers.filter((reference) => reference.status !== "CALIBRATED").length,
    emittedNumberCount: resolution.numbers.length,
    silhouetteEvidence,
    materialComplexityEvidence,
    scaleRiskEvidence,
    evidenceCoverage: buildEvidenceCoverage(resolution, silhouetteEvidence, materialComplexityEvidence, scaleRiskEvidence),
  };
}

/** Availability of the scale evidence as a coverage entry: only fully measured evidence is MEASURED; PARTIAL and NOT_MEASURED are missing; no-quantization is NOT_APPLICABLE. */
function scaleRiskAvailability(scale: GeometryMeshLocalPrecisionScaleEvidence): GeometryInformationBudgetEvidenceAvailability {
  switch (scale.scaleEvidence) {
    case "MEASURED":
      return "MEASURED";
    case "NOT_APPLICABLE":
      return "NOT_APPLICABLE";
    case "PARTIAL":
    case "NOT_MEASURED":
      return "NOT_MEASURED";
  }
}

function buildEvidenceCoverage(
  resolution: GeometryPolicyResolution,
  silhouette: GeometryInformationBudgetChannel<GeometryInformationBudgetSilhouetteFacts>,
  material: GeometryInformationBudgetChannel<GeometryInformationBudgetMaterialFacts>,
  scale: GeometryMeshLocalPrecisionScaleEvidence,
): GeometryInformationBudgetEvidenceCoverage {
  const scaleAvailability = scaleRiskAvailability(scale);
  const missingEvidence: GeometryInformationBudgetMissingEvidenceKind[] = [];
  if (silhouette.availability === "NOT_MEASURED") missingEvidence.push("SILHOUETTE");
  if (material.availability === "NOT_MEASURED") missingEvidence.push("MATERIAL_COMPLEXITY");
  if (material.availability === "MEASURED" && material.facts.materialBoundary.availability === "NOT_MEASURED") missingEvidence.push("MATERIAL_BOUNDARY");
  if (scaleAvailability === "NOT_MEASURED") missingEvidence.push("SCALE_RISK");
  const position = resolution.precision.position;
  const consistent = position.policy === "QUANTIZE" ? scale.positionPrecisionRequested && scale.localPositionStep === position.step : !scale.positionPrecisionRequested && scale.localPositionStep === null;
  return { silhouette: silhouette.availability, materialComplexity: material.availability, scaleRisk: scaleAvailability, missingEvidence, scaleRiskConsistentWithResolution: consistent };
}
