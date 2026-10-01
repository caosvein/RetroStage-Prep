/**
 * RSP-6G-C (C6): LOGICAL evidence shapes and PURE extraction for the harness `--policy-mechanics` mode.
 *
 * Everything here is deterministic plain data derived from production outcomes the built job/worker path already produced (the evaluator's v3
 * gate evidence and `gateCoverage`, the DF-1 resolution records, the precision-only topology stage, the governed rig). It contains no timestamp, no
 * wall-clock value and nothing environment dependent; derived floating-point numbers are rounded to `LOGICAL_ROUNDING_DECIMALS`. Timings are never
 * part of this record.
 *
 * EVIDENCE ONLY. Every number in it is a TEST-ONLY mechanics value (see `POLICY_MECHANICS_TEST_ONLY_STATEMENT`): nothing is a product default, tier,
 * calibrated limit or recommendation, and nothing here selects, ranks, recommends or adopts a candidate (RSP-6G-D owns calibration, RSP-6G-E the
 * recommendation evaluator). Orientation-flip and sliver diagnostics are NOT gate keys.
 */
import { roundDerived, sha256OfCanonicalJson } from "./canonical-json.ts";
import { geometry } from "./built-packages.ts";
import { LOGICAL_ROUNDING_DECIMALS } from "./harness-version.ts";
import type { POLICY_MECHANICS_EVIDENCE_VERSION, POLICY_MECHANICS_TEST_ONLY_STATEMENT } from "./harness-version.ts";
import type { OrientationFlipEvidence, SliverSummary, SliverTransitionEvidence } from "./orientation-sliver.ts";
import type { PrimitiveTarget } from "./recipes.ts";

const round = (value: number): number => roundDerived(value, LOGICAL_ROUNDING_DECIMALS);
const roundOrNull = (value: number | undefined | null): number | null => (value === undefined || value === null ? null : round(value));

function valueOf<T>(evidence: geometry.AnalyzedEvidence<T>): T | undefined {
  return evidence.completeness === "MEASURED" ? evidence.value : undefined;
}

function sortedRecord(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function completenessCounts(entries: readonly { readonly completeness: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of entries) counts[entry.completeness] = (counts[entry.completeness] ?? 0) + 1;
  return sortedRecord(counts);
}

// ---------------------------------------------------------------------------
// Gate evidence (the evaluator's v3 output, projected)
// ---------------------------------------------------------------------------

export interface GateCoverageEvidence {
  readonly configuredKinds: readonly string[];
  readonly evaluatedKinds: readonly string[];
  readonly unmeasuredKinds: readonly string[];
  readonly isEmpty: boolean;
}

/** The raw measured value each of the nine gate kinds compares (null when the kind's evidence is not MEASURED). */
export interface GateMeasuresEvidence {
  readonly worstSilhouetteXorOverUnion: number | null;
  readonly worstLostOverSource: number | null;
  /** SUM over MEASURED views of the flagged lost thin-region component count (the gate compares the sum). */
  readonly flaggedThinRegionComponentSum: number | null;
  readonly missingUvSeamEdges: number | null;
  readonly missingMaterialBoundaryEdges: number | null;
  readonly introducedZeroAreaTriangles: number | null;
  readonly introducedCollapsedEdges: number | null;
  /** UV-seam plus material-boundary retained-but-collapsed protected edges, summed (the gate compares the sum). */
  readonly collapsedRetainedProtectedEdges: number | null;
  readonly normalMaxAngularDeviationRadians: number | null;
  /** SUM over quantized TEXCOORD sets of the triangles quantization made UV-degenerate but the source was not. */
  readonly introducedUvDegenerateTriangles: number | null;
}

export interface GatePerViewEvidence {
  readonly xorOverUnion: number | null;
  readonly lostOverSource: number | null;
  readonly flaggedThinComponents: number | null;
}

export interface GateEvaluationEvidence {
  /** `EVALUATED`, or the refusal kind (`INVALID_REQUEST`, `RESOURCE_LIMIT`) exactly as the evaluator reported it. */
  readonly outcomeKind: string;
  readonly reason: string | null;
  readonly evaluationVersion: string | null;
  readonly evaluatorVersion: string | null;
  readonly overallStatus: string | null;
  /** Gate reason codes in the evaluator's deterministic order. */
  readonly diagnosticCodes: readonly string[];
  readonly coverage: GateCoverageEvidence | null;
  /** Evidence-completeness counts per category (for example `{ MEASURED: 10 }` over ten silhouette views). */
  readonly completeness: {
    readonly silhouetteViews: Readonly<Record<string, number>>;
    readonly thinPartViews: Readonly<Record<string, number>>;
    readonly uvSeams: string;
    readonly materialBoundaries: string;
    readonly finalGeometryDegeneracy: string;
    readonly normalQuantization: string;
    readonly texcoordQuantization: string;
  } | null;
  readonly measures: GateMeasuresEvidence | null;
  /** The production final-geometry degeneracy counts (for the harness's independent zero-area cross-check); `null` unless that evidence is MEASURED. */
  readonly degeneracyCounts: { readonly preStage40ZeroAreaTriangleCount: number; readonly finalZeroAreaTriangleCount: number; readonly preStage40CollapsedEdgeCount: number; readonly finalCollapsedEdgeCount: number } | null;
  /** Per-view values keyed by the rig's view NAME (the `viewId` minus its rig prefix and raster suffix). */
  readonly perView: Readonly<Record<string, GatePerViewEvidence>>;
}

const EMPTY_MEASURES: GateMeasuresEvidence = {
  worstSilhouetteXorOverUnion: null,
  worstLostOverSource: null,
  flaggedThinRegionComponentSum: null,
  missingUvSeamEdges: null,
  missingMaterialBoundaryEdges: null,
  introducedZeroAreaTriangles: null,
  introducedCollapsedEdges: null,
  collapsedRetainedProtectedEdges: null,
  normalMaxAngularDeviationRadians: null,
  introducedUvDegenerateTriangles: null,
};

/** Projects the evaluator's outcome. `viewNames` are the rig's names in the evaluator's (input) view order. */
export function extractGateEvaluation(outcome: geometry.GeometryCandidatePreservationEvaluationOutcome | undefined, viewNames: readonly string[]): GateEvaluationEvidence | null {
  if (outcome === undefined) return null;
  if (outcome.kind !== "EVALUATED") {
    return { outcomeKind: outcome.kind, reason: outcome.reason, evaluationVersion: null, evaluatorVersion: null, overallStatus: null, diagnosticCodes: [], coverage: null, completeness: null, measures: null, degeneracyCounts: null, perView: {} };
  }
  const { evaluation } = outcome;
  const { silhouette, thinParts, uvSeams, materialBoundaries, finalGeometryDegeneracy, attributeQuantization, gateCoverage } = evaluation;

  const perView: Record<string, GatePerViewEvidence> = {};
  let worstLost: number | null = null;
  let thinSum: number | null = null;
  silhouette.perView.forEach((entry, index) => {
    const name = viewNames[index] ?? `view-${String(index)}`;
    const metrics = valueOf(entry);
    const thin = thinParts[index];
    const thinMetrics = thin === undefined ? undefined : valueOf(thin);
    perView[name] = { xorOverUnion: roundOrNull(metrics?.xorOverUnion), lostOverSource: roundOrNull(metrics?.lostOverSource), flaggedThinComponents: thinMetrics === undefined ? null : thinMetrics.flaggedLostThinComponentCount };
    if (metrics?.lostOverSource !== undefined && (worstLost === null || metrics.lostOverSource > worstLost)) worstLost = metrics.lostOverSource;
    if (thinMetrics !== undefined) thinSum = (thinSum ?? 0) + thinMetrics.flaggedLostThinComponentCount;
  });

  const uv = valueOf(uvSeams);
  const material = valueOf(materialBoundaries);
  const degeneracy = valueOf(finalGeometryDegeneracy);
  const normal = valueOf(attributeQuantization.normal);
  const texcoord = valueOf(attributeQuantization.texcoord);
  const collapsed = uv === undefined && material === undefined ? null : (uv?.candidateGeometricallyCollapsedRetainedEdgeCount ?? 0) + (material?.candidateGeometricallyCollapsedRetainedEdgeCount ?? 0);

  return {
    outcomeKind: "EVALUATED",
    reason: null,
    evaluationVersion: evaluation.version,
    evaluatorVersion: evaluation.evaluator.implementationVersion,
    overallStatus: evaluation.overallStatus,
    diagnosticCodes: evaluation.diagnostics.map((reason) => reason.code),
    coverage: { configuredKinds: [...gateCoverage.configuredKinds], evaluatedKinds: [...gateCoverage.evaluatedKinds], unmeasuredKinds: [...gateCoverage.unmeasuredKinds], isEmpty: gateCoverage.isEmpty },
    completeness: {
      silhouetteViews: completenessCounts(silhouette.perView),
      thinPartViews: completenessCounts(thinParts),
      uvSeams: uvSeams.completeness,
      materialBoundaries: materialBoundaries.completeness,
      finalGeometryDegeneracy: finalGeometryDegeneracy.completeness,
      normalQuantization: attributeQuantization.normal.completeness,
      texcoordQuantization: attributeQuantization.texcoord.completeness,
    },
    measures: {
      worstSilhouetteXorOverUnion: roundOrNull(silhouette.worstMeasuredView?.xorOverUnion),
      worstLostOverSource: roundOrNull(worstLost),
      flaggedThinRegionComponentSum: thinSum,
      missingUvSeamEdges: uv === undefined ? null : uv.candidateMissingProtectedEdgeCount,
      missingMaterialBoundaryEdges: material === undefined ? null : material.candidateMissingProtectedEdgeCount,
      introducedZeroAreaTriangles: degeneracy === undefined ? null : degeneracy.introducedZeroAreaTriangleCount,
      introducedCollapsedEdges: degeneracy === undefined ? null : degeneracy.introducedCollapsedEdgeCount,
      collapsedRetainedProtectedEdges: collapsed,
      normalMaxAngularDeviationRadians: normal === undefined ? null : round(normal.maxAngularDeviationRadians),
      introducedUvDegenerateTriangles: texcoord === undefined ? null : texcoord.reduce((sum, set) => sum + set.introducedUvDegenerateTriangleCount, 0),
    },
    degeneracyCounts:
      degeneracy === undefined
        ? null
        : {
            preStage40ZeroAreaTriangleCount: degeneracy.preStage40ZeroAreaTriangleCount,
            finalZeroAreaTriangleCount: degeneracy.finalZeroAreaTriangleCount,
            preStage40CollapsedEdgeCount: degeneracy.preStage40CollapsedEdgeCount,
            finalCollapsedEdgeCount: degeneracy.finalCollapsedEdgeCount,
          },
    perView,
  };
}

/** Name a rig view carries inside its `viewId`: `<prefix><name>@<w>x<h>`. */
export function viewNameOf(viewId: string, viewIdPrefix: string): string {
  const withoutPrefix = viewId.startsWith(viewIdPrefix) ? viewId.slice(viewIdPrefix.length) : viewId;
  const at = withoutPrefix.indexOf("@");
  return at < 0 ? withoutPrefix : withoutPrefix.slice(0, at);
}

// ---------------------------------------------------------------------------
// Oblique-direction sensitivity (per evaluated tier, from the per-view values of ONE evaluation)
// ---------------------------------------------------------------------------

export interface ObliqueSensitivityEvidence {
  readonly axisViewCount: number;
  readonly obliqueViewCount: number;
  readonly axisOnlyWorstXor: number | null;
  readonly allViewsWorstXor: number | null;
  /** True when at least one oblique view measures a STRICTLY larger silhouette XOR than every axis view. */
  readonly obliqueRaisesWorstXor: boolean;
  /** Names of the oblique views whose XOR exceeds the axis-only maximum, canonical order. */
  readonly obliqueViewsAboveAxisMax: readonly string[];
  /** Oblique XOR minus the axis-only maximum, per oblique view (negative: no additional sensitivity). */
  readonly obliqueXorMinusAxisMax: Readonly<Record<string, number>>;
  readonly axisOnlyThinSum: number | null;
  readonly allViewsThinSum: number | null;
  readonly obliqueAddsFlaggedThin: boolean;
}

/**
 * The views are independent rasters of ONE candidate, so the worst value over a SUBSET of views is computed from the per-view values of the same
 * evaluation. No second evaluation is needed, and the candidate is identical across the compared view sets.
 */
export function computeObliqueSensitivity(gate: GateEvaluationEvidence): ObliqueSensitivityEvidence | null {
  if (gate.outcomeKind !== "EVALUATED") return null;
  const entries = Object.entries(gate.perView);
  const axis = entries.filter(([name]) => name.startsWith("axis-"));
  const oblique = entries.filter(([name]) => name.startsWith("oblique-"));
  if (axis.length === 0 || oblique.length === 0) return null;
  const maxXor = (list: readonly (readonly [string, GatePerViewEvidence])[]): number | null => list.reduce<number | null>((best, [, view]) => (view.xorOverUnion !== null && (best === null || view.xorOverUnion > best) ? view.xorOverUnion : best), null);
  const sumThin = (list: readonly (readonly [string, GatePerViewEvidence])[]): number | null => list.reduce<number | null>((sum, [, view]) => (view.flaggedThinComponents === null ? sum : (sum ?? 0) + view.flaggedThinComponents), null);
  const axisMax = maxXor(axis);
  const allMax = maxXor(entries);
  const above = oblique.filter(([, view]) => view.xorOverUnion !== null && axisMax !== null && view.xorOverUnion > axisMax).map(([name]) => name);
  const margins: Record<string, number> = {};
  for (const [name, view] of oblique) {
    if (view.xorOverUnion !== null && axisMax !== null) margins[name] = round(view.xorOverUnion - axisMax);
  }
  const axisThin = sumThin(axis);
  const allThin = sumThin(entries);
  return {
    axisViewCount: axis.length,
    obliqueViewCount: oblique.length,
    axisOnlyWorstXor: axisMax,
    allViewsWorstXor: allMax,
    obliqueRaisesWorstXor: above.length > 0,
    obliqueViewsAboveAxisMax: above,
    obliqueXorMinusAxisMax: margins,
    axisOnlyThinSum: axisThin,
    allViewsThinSum: allThin,
    obliqueAddsFlaggedThin: (allThin ?? 0) > (axisThin ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Orientation / sliver (evidence only)
// ---------------------------------------------------------------------------

export interface TierOrientationSliverEvidence {
  /** `SAME_AS_SOURCE`: the candidate keeps the prepared index stream (precision-only or position-only change); `SIMPLIFIED`: a reduced index stream over the prepared vertex domain. */
  readonly candidateIndexStream: "SAME_AS_SOURCE" | "SIMPLIFIED";
  readonly candidate: SliverSummary;
  readonly orientation: OrientationFlipEvidence;
  /** Per-triangle class transitions; only when the index stream is unchanged (a triangle-for-triangle comparison exists). */
  readonly transitions: SliverTransitionEvidence | null;
  /** The production gate's own `finalZeroAreaTriangleCount` for the same candidate, and whether the harness's production-comparable count equals it. */
  readonly productionFinalZeroAreaTriangleCount: number | null;
  readonly zeroAreaCountsAgree: boolean | null;
  /** How many candidate triangles are near-sliver or worse, minus the same count in the source, floored at zero (a heuristic diagnostic, never a gate key). */
  readonly nearSliverOrWorseIncrease: number;
}

export interface SourceOrientationSliverEvidence {
  readonly sliver: SliverSummary;
  /** `true` only when the RSP-6B preparation left the target primitive unchanged, so the decoded source buffers ARE the prepared buffers. */
  readonly preparedEqualsSource: boolean;
}

// ---------------------------------------------------------------------------
// Logical record shapes
// ---------------------------------------------------------------------------

export interface ResolutionEvidence {
  readonly resolutionVersion: string;
  readonly mechanicsVersion: string;
  readonly tier: string;
  readonly role: string;
  readonly relevance: string;
  readonly relevanceRule: string;
  readonly policyInputIdentity: string;
  readonly retentionFraction: number;
  readonly resolvedKind: string;
  readonly targetTriangleCount: number | null;
  readonly noReductionReason: string | null;
  readonly basisPreparedTriangleCount: number;
  readonly basisPreparationEvidenceIdentity: string;
}

export function resolutionEvidence(record: geometry.GeometryTargetResolutionRecord): ResolutionEvidence {
  return {
    resolutionVersion: record.resolutionVersion,
    mechanicsVersion: record.mechanicsVersion,
    tier: record.tier,
    role: record.role,
    relevance: record.relevance,
    relevanceRule: record.relevanceRule,
    policyInputIdentity: record.policyInputIdentity,
    retentionFraction: round(record.retentionFraction),
    resolvedKind: record.resolved.kind,
    targetTriangleCount: record.resolved.kind === "TARGET_TRIANGLE_COUNT" ? record.resolved.targetTriangleCount : null,
    noReductionReason: record.resolved.kind === "NO_REDUCTION_NEEDED" ? record.resolved.reason : null,
    basisPreparedTriangleCount: record.basis.preparedTriangleCount,
    basisPreparationEvidenceIdentity: record.basis.preparationEvidenceIdentity,
  };
}

export type GateVariant = "TOPOLOGY_ONLY" | "POSITION_STEP" | "POSITION_STEP_ATTRIBUTES";
export type BasisCheckLabel = "MATCH" | "MISMATCH" | "NOT_CHECKED" | "NOT_APPLICABLE";

export interface GateTierLogical {
  readonly tier: string;
  readonly resolution: ResolutionEvidence;
  readonly runState: string;
  readonly jobState: string;
  readonly candidateKind: string;
  readonly reason: string | null;
  readonly basisCheck: BasisCheckLabel;
  readonly preparedTriangleCount: number | null;
  readonly candidateTriangleCount: number | null;
  readonly precisionKind: string | null;
  readonly attributeKind: string | null;
  readonly tangentRepairKind: string | null;
  readonly dataSha256: string | null;
  readonly gate: GateEvaluationEvidence | null;
  readonly oblique: ObliqueSensitivityEvidence | null;
  readonly orientationSliver: TierOrientationSliverEvidence | null;
}

export interface GateCaseLogical {
  readonly caseId: string;
  readonly assetId: string;
  readonly target: PrimitiveTarget;
  readonly sourceSha256: string;
  /** Recomputed from the LIVE source objects after the case ran: must equal `sourceSha256` (source immutability). */
  readonly sourceSha256AfterMeasurement: string;
  readonly attributeSemantics: readonly string[];
  readonly honestEligibility: string;
  readonly eligibilityMode: string;
  readonly variant: GateVariant;
  readonly limitProfile: string;
  /** The gate kinds the REAL production full-coverage builder required for this tier shape. */
  readonly requiredKinds: readonly string[];
  readonly relevance: string;
  readonly basis: { readonly preparedTriangleCount: number; readonly preparationEvidenceIdentity: string };
  readonly source: SourceOrientationSliverEvidence | null;
  readonly tiers: readonly GateTierLogical[];
}

export interface RigCaseLogical {
  readonly caseId: string;
  readonly assetId: string;
  readonly relevance: string;
  readonly role: string;
  readonly outcomeKind: string;
  readonly rigVersion: string | null;
  readonly viewIdPrefix: string | null;
  readonly projection: string | null;
  readonly framingMarginFraction: number | null;
  readonly matrixSignificantDigits: number | null;
  readonly rasterRule: string | null;
  readonly rasterWidth: number | null;
  readonly rasterHeight: number | null;
  readonly viewCount: number;
  readonly viewNames: readonly string[];
  readonly viewsSha256: string | null;
  readonly boundsDiagonal: number;
  /** A second build from the same inputs produced byte-identical views. */
  readonly rebuildEqual: boolean;
}

export interface TargetListEntry {
  readonly tier: string;
  readonly resolvedKind: string;
  readonly targetTriangleCount: number | null;
}

export interface Df1TierLogical {
  readonly tier: string;
  readonly jobState: string;
  readonly basisCheck: BasisCheckLabel;
  readonly standing: { readonly disposition: string; readonly reasonCode: string; readonly field: string; readonly expected: string; readonly actual: string } | null;
  readonly runState: string;
}

export interface Df1CaseLogical {
  readonly caseId: string;
  readonly assetId: string;
  readonly target: PrimitiveTarget;
  readonly sourceSha256: string;
  readonly sourceSha256AfterMeasurement: string;
  readonly honestEligibility: string;
  readonly eligibilityMode: string;
  readonly inspectionTriangleCount: number | null;
  readonly preparedTriangleCount: number | null;
  readonly differsFromInspection: boolean | null;
  readonly preparationEvidenceIdentity: string | null;
  /** The resolution outcome kind (`RESOLVED` or the refusal kind). */
  readonly resolutionKind: string;
  readonly exactBasisTargets: readonly TargetListEntry[];
  /** CONTRAST ONLY: what the PURE resolver yields when fed the inspection triangle count instead of the exact prepared count (the estimate DF-1 forbids using). */
  readonly inspectionEstimateTargets: readonly TargetListEntry[];
  readonly targetsDifferFromInspectionEstimate: boolean | null;
  readonly exactBasisRun: { readonly tiers: readonly Df1TierLogical[]; readonly allMatch: boolean } | null;
  readonly wrongBasisRun: { readonly injectedPreparedTriangleCount: number; readonly tiers: readonly Df1TierLogical[]; readonly firstTierFailedClosed: boolean; readonly laterTiersNotRun: boolean } | null;
}

export interface PrecisionOnlyRunLogical {
  readonly tier: string;
  readonly variant: GateVariant;
  readonly limitProfile: string;
  /** The gate kinds the REAL production full-coverage builder required for this tier shape. */
  readonly requiredKinds: readonly string[];
  readonly jobState: string;
  readonly topologyStageKind: string | null;
  readonly simplifierInvoked: boolean | null;
  readonly preparedTriangleCount: number | null;
  readonly preparedVertexCount: number | null;
  readonly basisCheck: BasisCheckLabel;
  readonly precisionKind: string | null;
  readonly topologyBasisKind: string | null;
  readonly changedVertexCount: number | null;
  readonly maxPositionDisplacement: number | null;
  readonly attributeKind: string | null;
  /** The final index stream equals the prepared (source) index stream exactly. */
  readonly indicesEqualSource: boolean | null;
  readonly dataSha256: string | null;
  readonly gate: GateEvaluationEvidence | null;
  readonly orientationSliver: TierOrientationSliverEvidence | null;
}

export interface NoReductionCaseLogical {
  readonly caseId: string;
  readonly assetId: string;
  readonly target: PrimitiveTarget;
  readonly sourceSha256: string;
  readonly sourceSha256AfterMeasurement: string;
  readonly eligibilityMode: string;
  readonly policyInputIdentity: string;
  readonly resolutionKind: string;
  readonly preparedTriangleCount: number | null;
  readonly tierShapes: readonly { readonly tier: string; readonly resolvedKind: string; readonly noReductionReason: string | null; readonly executionShape: string }[];
  /** Precision requested for this case? (`false` -> every tier is `NO_TRANSFORM_CANDIDATE` and nothing may be dispatched). */
  readonly precisionRequested: boolean;
  readonly dispatchedJobCount: number;
  readonly precisionOnlyRuns: readonly PrecisionOnlyRunLogical[];
}

/**
 * The limit profile whose PASSING tiers the orientation-flip / sliver gap probe examines. `STRICT` is violated by every tier (raster-edge thin-region
 * noise) and `LOOSE` passes every tier by construction, so neither can say anything about "passes every required gate while invisibly damaged";
 * `MODERATE` has finite limits that real candidates both pass and violate.
 */
export const GAP_PROBE_PROFILE = "MODERATE" as const;

/** TEST-ONLY materiality: a flipped triangle set covering at least this fraction of the candidate's determinate surface area is "material". Not a product threshold. */
export const TEST_ONLY_MATERIAL_FLIPPED_AREA_FRACTION = 0.01;

/**
 * TEST-ONLY: flipped triangles amounting to at least this fraction of the candidate's triangles are "material"; and an increase in near-sliver-or-worse
 * triangles of at least this fraction is REPORTED (see `sliverIncreaseAtOrAboveTestOnlyFraction`). Not a product threshold.
 */
export const TEST_ONLY_MATERIAL_TRIANGLE_FRACTION = 0.01;

export interface GapProbeObservation {
  readonly caseId: string;
  readonly tier: string;
  readonly overallStatus: string;
  readonly flippedTriangleCount: number;
  readonly flippedAreaFraction: number;
  readonly comparedTriangleCount: number;
  readonly candidateTriangleCount: number;
  readonly nearSliverOrWorseIncrease: number;
  /** `nearSliverOrWorseIncrease` over the candidate's triangle count. */
  readonly nearSliverIncreaseFraction: number;
  /**
   * Closed reasons (empty = immaterial at the TEST-ONLY thresholds). ORIENTATION damage only: a flipped set with a large area or a large share of the
   * triangles is what invisible damage looks like. A near-sliver increase is deliberately NOT a reason: a sliver is a shape-quality fact, not damage by
   * itself (orientation, silhouette and introduced degeneracy are what damage looks like, and the production gate measures the last two).
   */
  readonly materialReasons: readonly string[];
  readonly material: boolean;
  /** The near-sliver-or-worse increase reaches the TEST-ONLY fraction. Reported so a reviewer can judge it; never makes the observation material on its own. */
  readonly sliverIncreaseAtOrAboveTestOnlyFraction: boolean;
}

export type PotentialGateGapObservation = GapProbeObservation;

/** Classifies one gate-passing tier's orientation / sliver diagnostics at the TEST-ONLY thresholds; `null` when there is nothing to report. */
export function gapProbeObservation(entry: { readonly caseId: string; readonly tier: string; readonly gate: GateEvaluationEvidence; readonly orientationSliver: TierOrientationSliverEvidence }): GapProbeObservation | null {
  const { orientation, candidate, nearSliverOrWorseIncrease } = entry.orientationSliver;
  if (orientation.flippedTriangleCount === 0 && nearSliverOrWorseIncrease === 0) return null;
  const candidateTriangleCount = candidate.triangleCount;
  const denominator = Math.max(1, candidateTriangleCount);
  const reasons: string[] = [];
  if (orientation.flippedAreaFraction >= TEST_ONLY_MATERIAL_FLIPPED_AREA_FRACTION) reasons.push("FLIPPED_AREA_FRACTION_AT_OR_ABOVE_TEST_ONLY_THRESHOLD");
  if (orientation.flippedTriangleCount / denominator >= TEST_ONLY_MATERIAL_TRIANGLE_FRACTION) reasons.push("FLIPPED_TRIANGLE_FRACTION_AT_OR_ABOVE_TEST_ONLY_THRESHOLD");
  return {
    caseId: entry.caseId,
    tier: entry.tier,
    overallStatus: entry.gate.overallStatus ?? "UNKNOWN",
    flippedTriangleCount: orientation.flippedTriangleCount,
    flippedAreaFraction: round(orientation.flippedAreaFraction),
    comparedTriangleCount: orientation.comparedTriangleCount,
    candidateTriangleCount,
    nearSliverOrWorseIncrease,
    nearSliverIncreaseFraction: round(nearSliverOrWorseIncrease / denominator),
    materialReasons: reasons,
    material: reasons.length > 0,
    sliverIncreaseAtOrAboveTestOnlyFraction: nearSliverOrWorseIncrease / denominator >= TEST_ONLY_MATERIAL_TRIANGLE_FRACTION,
  };
}

export interface PolicyMechanicsSummary {
  readonly caseCounts: { readonly rig: number; readonly gate: number; readonly df1: number; readonly noReduction: number };
  readonly allSourcesUnchanged: boolean;
  readonly rigAlwaysBuilt: boolean;
  readonly rigViewCounts: readonly number[];
  readonly rigRebuildAlwaysEqual: boolean;
  readonly gateTiersEvaluated: number;
  readonly evaluatorVersionsSeen: readonly string[];
  readonly evaluationVersionsSeen: readonly string[];
  /** Every EVALUATED gate tier: `configuredKinds` equals the builder's required kinds, nothing is unmeasured, and every configured kind is evaluated. */
  readonly everyEvaluatedTierFullyCovered: boolean;
  readonly kindsEvaluatedAnywhere: readonly string[];
  readonly allNineKindsEvaluatedSomewhere: boolean;
  /** LOOSE-profile tiers: every EVALUATED one is READY (the loose limits can never be violated by a finite measurement). */
  readonly looseProfileAlwaysReadyWhenEvaluated: boolean;
  /** STRICT-profile tiers: at least one EVALUATED tier was NOT READY (the gate fires), and the diagnostic codes seen across them. */
  readonly strictProfileViolatedSomewhere: boolean;
  readonly strictDiagnosticCodesSeen: readonly string[];
  readonly gateTiersWithUnmeasuredKinds: number;
  readonly df1Cases: number;
  readonly df1ExactBasisDiffersFromInspectionSomewhere: boolean;
  readonly df1ExactBasisRunsAlwaysMatch: boolean;
  readonly df1WrongBasisAlwaysFailsClosed: boolean;
  readonly noReductionNeededObserved: boolean;
  readonly noReductionReasonsObserved: readonly string[];
  readonly precisionOnlyRunCount: number;
  readonly precisionOnlyNeverInvokedSimplifier: boolean;
  readonly precisionOnlyTopologyUnchanged: boolean;
  readonly noTransformCasesDispatchedNothing: boolean;
  readonly orientationComparedTierCount: number;
  readonly tiersWithFlippedTriangles: number;
  readonly tiersWithSliverTransitions: number;
  readonly tiersWithNearSliverOrWorseIncrease: number;
  readonly zeroAreaCountsAlwaysAgree: boolean;
  /** The limit profile the gap probe examines (`MODERATE`: the only TEST-ONLY profile with finite limits that real candidates both pass and violate). */
  readonly gapProbeProfile: typeof GAP_PROBE_PROFILE;
  /** How many EVALUATED tiers ran under the gap-probe profile, and how many of them passed every required gate (READY / READY_WITH_WARNINGS, nothing unmeasured). */
  readonly gapProbeEvaluatedTierCount: number;
  readonly gapProbePassingTierCount: number;
  /** The probe is NON-VACUOUS only when at least one tier passed every required gate (otherwise it could never observe invisible damage). */
  readonly gapProbeNonVacuous: boolean;
  /** Gate-passing tiers that have flipped triangles or an increase in near-sliver-or-worse triangles, each classified material / immaterial at the TEST-ONLY thresholds. */
  readonly gapProbeObservations: readonly GapProbeObservation[];
  /** The MATERIAL subset of `gapProbeObservations`. Non-empty means `POTENTIAL_GATE_GAP` (STOP and report): a materially damaged candidate passed every required gate. */
  readonly potentialGateGapObservations: readonly PotentialGateGapObservation[];
  /** Gate-passing tiers whose near-sliver-or-worse triangle count increased (informational: slivers are not material by themselves). */
  readonly sliverIncreaseWhileGatePassesCount: number;
  /** The subset of those whose increase reaches the TEST-ONLY fraction of the candidate's triangles: a reviewer-facing observation (NOT a stop condition; see `GapProbeObservation.materialReasons`). */
  readonly sliverIncreaseAtOrAboveTestOnlyFractionWhileGatePassesCount: number;
  readonly oblique: {
    readonly evaluatedTierCount: number;
    readonly tiersWhereObliqueRaisesWorstXor: number;
    readonly tiersWhereObliqueAddsFlaggedThin: number;
    readonly maxWorstXorGainOverAxisOnly: number;
    readonly perObliqueRaisesWorstXorCount: Readonly<Record<string, number>>;
  };
}

export interface PolicyMechanicsLogical {
  readonly evidenceVersion: typeof POLICY_MECHANICS_EVIDENCE_VERSION;
  readonly statement: typeof POLICY_MECHANICS_TEST_ONLY_STATEMENT;
  readonly orientationSliverVersion: string;
  readonly orientationSliverStatement: string;
  readonly provenance: Readonly<Record<string, string | number | readonly string[]>>;
  readonly harnessToolchainIdentity: string;
  readonly testOnly: Readonly<Record<string, unknown>>;
  readonly summary: PolicyMechanicsSummary;
  readonly rigCases: readonly RigCaseLogical[];
  readonly gateCases: readonly GateCaseLogical[];
  readonly df1Cases: readonly Df1CaseLogical[];
  readonly noReductionCases: readonly NoReductionCaseLogical[];
}

/** Digest of a rig's views, identity-bearing values only (id, matrix, raster size). */
export function rigViewsSha256(views: readonly geometry.GeometryPreservationReferenceView[]): string {
  return sha256OfCanonicalJson(views.map((view) => ({ viewId: view.viewId, clipFromPreparedPosition: [...view.clipFromPreparedPosition], rasterWidth: view.rasterWidth, rasterHeight: view.rasterHeight })));
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

interface GateObservation {
  readonly caseId: string;
  readonly tier: string;
  readonly limitProfile: string;
  readonly requiredKinds: readonly string[];
  readonly gate: GateEvaluationEvidence;
  readonly orientationSliver: TierOrientationSliverEvidence | null;
  readonly oblique: ObliqueSensitivityEvidence | null;
}

const uniqueSorted = (values: readonly string[]): readonly string[] => [...new Set(values)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((entry, index) => entry === b[index]);

function gateObservations(gateCases: readonly GateCaseLogical[], noReductionCases: readonly NoReductionCaseLogical[]): readonly GateObservation[] {
  const observations: GateObservation[] = [];
  for (const entry of gateCases) {
    for (const tier of entry.tiers) {
      if (tier.gate === null) continue;
      observations.push({ caseId: entry.caseId, tier: tier.tier, limitProfile: entry.limitProfile, requiredKinds: entry.requiredKinds, gate: tier.gate, orientationSliver: tier.orientationSliver, oblique: tier.oblique });
    }
  }
  for (const entry of noReductionCases) {
    for (const run of entry.precisionOnlyRuns) {
      if (run.gate === null) continue;
      observations.push({ caseId: `${entry.caseId}/${run.variant}`, tier: run.tier, limitProfile: run.limitProfile, requiredKinds: run.requiredKinds, gate: run.gate, orientationSliver: run.orientationSliver, oblique: null });
    }
  }
  return observations;
}

const PASSING_STATUSES: readonly string[] = ["READY", "READY_WITH_WARNINGS"];

export function buildPolicyMechanicsSummary(input: {
  readonly rigCases: readonly RigCaseLogical[];
  readonly gateCases: readonly GateCaseLogical[];
  readonly df1Cases: readonly Df1CaseLogical[];
  readonly noReductionCases: readonly NoReductionCaseLogical[];
}): PolicyMechanicsSummary {
  const { rigCases, gateCases, df1Cases, noReductionCases } = input;
  const observations = gateObservations(gateCases, noReductionCases);
  const evaluated = observations.filter((entry) => entry.gate.outcomeKind === "EVALUATED");
  const coverageOf = (entry: GateObservation): GateCoverageEvidence | null => entry.gate.coverage;
  const passesAllRequired = (entry: GateObservation): boolean => entry.gate.overallStatus !== null && PASSING_STATUSES.includes(entry.gate.overallStatus) && (coverageOf(entry)?.unmeasuredKinds.length ?? 1) === 0;

  const precisionRuns = noReductionCases.flatMap((entry) => entry.precisionOnlyRuns);
  const precisionExecuted = precisionRuns.filter((run) => run.jobState === "PRECISION_ONLY_OUTCOME");
  const noTransformCases = noReductionCases.filter((entry) => !entry.precisionRequested);
  // Orientation / sliver evidence depends only on the candidate, not on the gate limits: count each candidate once (the LOOSE-profile run of every candidate).
  const orientation = observations.flatMap((entry) => (entry.limitProfile !== "LOOSE" || entry.orientationSliver === null ? [] : [{ entry, evidence: entry.orientationSliver }]));

  const strict = evaluated.filter((entry) => entry.limitProfile === "STRICT");
  const loose = evaluated.filter((entry) => entry.limitProfile === "LOOSE");
  const kindsEvaluated = new Set<string>();
  for (const entry of evaluated) for (const kind of coverageOf(entry)?.evaluatedKinds ?? []) kindsEvaluated.add(kind);

  const probeEvaluated = evaluated.filter((entry) => entry.limitProfile === GAP_PROBE_PROFILE);
  const probePassing = probeEvaluated.filter(passesAllRequired);
  const probeObservations: GapProbeObservation[] = [];
  for (const entry of probePassing) {
    if (entry.orientationSliver === null) continue;
    const observation = gapProbeObservation({ caseId: entry.caseId, tier: entry.tier, gate: entry.gate, orientationSliver: entry.orientationSliver });
    if (observation !== null) probeObservations.push(observation);
  }

  const obliqueTiers = gateCases.filter((entry) => entry.limitProfile === "LOOSE").flatMap((entry) => entry.tiers.flatMap((tier) => (tier.oblique === null ? [] : [tier.oblique])));
  const perOblique: Record<string, number> = {};
  let maxGain = 0;
  for (const entry of obliqueTiers) {
    for (const name of entry.obliqueViewsAboveAxisMax) perOblique[name] = (perOblique[name] ?? 0) + 1;
    if (entry.allViewsWorstXor !== null && entry.axisOnlyWorstXor !== null) maxGain = Math.max(maxGain, entry.allViewsWorstXor - entry.axisOnlyWorstXor);
  }

  const sliverTransitionCount = (evidence: TierOrientationSliverEvidence): number =>
    evidence.transitions === null ? 0 : evidence.transitions.healthyBecameNearSliver + evidence.transitions.healthyBecameExactOrSubEpsilonDegenerate + evidence.transitions.nearSliverBecameExactOrSubEpsilonDegenerate;
  const zeroAreaChecks = orientation.flatMap(({ evidence }) => (evidence.zeroAreaCountsAgree === null ? [] : [evidence.zeroAreaCountsAgree]));

  return {
    caseCounts: { rig: rigCases.length, gate: gateCases.length, df1: df1Cases.length, noReduction: noReductionCases.length },
    allSourcesUnchanged:
      gateCases.every((entry) => entry.sourceSha256 === entry.sourceSha256AfterMeasurement) &&
      df1Cases.every((entry) => entry.sourceSha256 === entry.sourceSha256AfterMeasurement) &&
      noReductionCases.every((entry) => entry.sourceSha256 === entry.sourceSha256AfterMeasurement),
    rigAlwaysBuilt: rigCases.length > 0 && rigCases.every((entry) => entry.outcomeKind === "BUILT"),
    rigViewCounts: [...new Set(rigCases.map((entry) => entry.viewCount))].sort((a, b) => a - b),
    rigRebuildAlwaysEqual: rigCases.length > 0 && rigCases.every((entry) => entry.rebuildEqual),
    gateTiersEvaluated: evaluated.length,
    evaluatorVersionsSeen: uniqueSorted(evaluated.flatMap((entry) => (entry.gate.evaluatorVersion === null ? [] : [entry.gate.evaluatorVersion]))),
    evaluationVersionsSeen: uniqueSorted(evaluated.flatMap((entry) => (entry.gate.evaluationVersion === null ? [] : [entry.gate.evaluationVersion]))),
    everyEvaluatedTierFullyCovered:
      evaluated.length > 0 &&
      evaluated.every((entry) => {
        const coverage = coverageOf(entry);
        return coverage !== null && sameList(coverage.configuredKinds, entry.requiredKinds) && coverage.unmeasuredKinds.length === 0 && sameList(coverage.evaluatedKinds, coverage.configuredKinds);
      }),
    kindsEvaluatedAnywhere: geometry.GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => kindsEvaluated.has(kind)),
    allNineKindsEvaluatedSomewhere: geometry.GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.every((kind) => kindsEvaluated.has(kind)),
    looseProfileAlwaysReadyWhenEvaluated: loose.length > 0 && loose.every((entry) => entry.gate.overallStatus === "READY"),
    strictProfileViolatedSomewhere: strict.some((entry) => entry.gate.overallStatus !== null && entry.gate.overallStatus !== "READY"),
    strictDiagnosticCodesSeen: uniqueSorted(strict.flatMap((entry) => entry.gate.diagnosticCodes)),
    gateTiersWithUnmeasuredKinds: evaluated.filter((entry) => (coverageOf(entry)?.unmeasuredKinds.length ?? 0) > 0).length,
    df1Cases: df1Cases.length,
    df1ExactBasisDiffersFromInspectionSomewhere: df1Cases.some((entry) => entry.differsFromInspection === true),
    df1ExactBasisRunsAlwaysMatch: df1Cases.some((entry) => entry.exactBasisRun !== null) && df1Cases.every((entry) => entry.exactBasisRun === null || entry.exactBasisRun.allMatch),
    df1WrongBasisAlwaysFailsClosed: df1Cases.some((entry) => entry.wrongBasisRun !== null) && df1Cases.every((entry) => entry.wrongBasisRun === null || (entry.wrongBasisRun.firstTierFailedClosed && entry.wrongBasisRun.laterTiersNotRun)),
    noReductionNeededObserved: noReductionCases.some((entry) => entry.tierShapes.some((shape) => shape.resolvedKind === "NO_REDUCTION_NEEDED")),
    noReductionReasonsObserved: uniqueSorted(noReductionCases.flatMap((entry) => entry.tierShapes.flatMap((shape) => (shape.noReductionReason === null ? [] : [shape.noReductionReason])))),
    precisionOnlyRunCount: precisionExecuted.length,
    precisionOnlyNeverInvokedSimplifier: precisionExecuted.length > 0 && precisionExecuted.every((run) => run.topologyStageKind === "NO_TOPOLOGY_REDUCTION" && run.simplifierInvoked === false),
    precisionOnlyTopologyUnchanged: precisionExecuted.some((run) => run.indicesEqualSource !== null) && precisionExecuted.every((run) => run.indicesEqualSource === null || run.indicesEqualSource),
    noTransformCasesDispatchedNothing: noTransformCases.length > 0 && noTransformCases.every((entry) => entry.dispatchedJobCount === 0 && entry.tierShapes.every((shape) => shape.executionShape === "NO_TRANSFORM_CANDIDATE")),
    orientationComparedTierCount: orientation.length,
    tiersWithFlippedTriangles: orientation.filter(({ evidence }) => evidence.orientation.flippedTriangleCount > 0).length,
    tiersWithSliverTransitions: orientation.filter(({ evidence }) => sliverTransitionCount(evidence) > 0).length,
    tiersWithNearSliverOrWorseIncrease: orientation.filter(({ evidence }) => evidence.nearSliverOrWorseIncrease > 0).length,
    zeroAreaCountsAlwaysAgree: zeroAreaChecks.length > 0 && zeroAreaChecks.every(Boolean),
    gapProbeProfile: GAP_PROBE_PROFILE,
    gapProbeEvaluatedTierCount: probeEvaluated.length,
    gapProbePassingTierCount: probePassing.length,
    gapProbeNonVacuous: probePassing.length > 0,
    gapProbeObservations: probeObservations,
    potentialGateGapObservations: probeObservations.filter((entry) => entry.material),
    sliverIncreaseWhileGatePassesCount: probePassing.filter((entry) => (entry.orientationSliver?.nearSliverOrWorseIncrease ?? 0) > 0).length,
    sliverIncreaseAtOrAboveTestOnlyFractionWhileGatePassesCount: probeObservations.filter((entry) => entry.sliverIncreaseAtOrAboveTestOnlyFraction).length,
    oblique: {
      evaluatedTierCount: obliqueTiers.length,
      tiersWhereObliqueRaisesWorstXor: obliqueTiers.filter((entry) => entry.obliqueRaisesWorstXor).length,
      tiersWhereObliqueAddsFlaggedThin: obliqueTiers.filter((entry) => entry.obliqueAddsFlaggedThin).length,
      maxWorstXorGainOverAxisOnly: round(maxGain),
      perObliqueRaisesWorstXorCount: sortedRecord(perOblique),
    },
  };
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

function cell(value: string | number | boolean | null): string {
  return value === null ? "-" : String(value).replace(/\|/g, "\\|");
}

function table(headers: readonly string[], rows: readonly (readonly (string | number | boolean | null)[])[]): string[] {
  return [`| ${headers.join(" | ")} |`, `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`)];
}

function measureCells(gate: GateEvaluationEvidence | null): (string | number | null)[] {
  const m = gate?.measures ?? EMPTY_MEASURES;
  return [m.worstSilhouetteXorOverUnion, m.worstLostOverSource, m.flaggedThinRegionComponentSum, m.missingUvSeamEdges, m.missingMaterialBoundaryEdges, m.introducedZeroAreaTriangles, m.introducedCollapsedEdges, m.collapsedRetainedProtectedEdges, m.normalMaxAngularDeviationRadians, m.introducedUvDegenerateTriangles];
}

export function renderPolicyMechanicsMarkdown(logical: PolicyMechanicsLogical): string {
  const lines: string[] = [];
  lines.push("# RSP-6G-C policy-mechanics evidence", "", `Evidence version \`${logical.evidenceVersion}\`. ${logical.statement}.`, "", logical.orientationSliverStatement, "");
  lines.push("## Provenance", "", ...table(["item", "value"], Object.entries(logical.provenance).map(([key, value]) => [key, Array.isArray(value) ? value.join(", ") : String(value)])), "");
  lines.push(`Harness toolchain identity: \`${logical.harnessToolchainIdentity}\``, "");
  const summaryRows = Object.entries(logical.summary).map(([key, value]): [string, string] => [key, typeof value === "object" ? JSON.stringify(value) : String(value)]);
  lines.push("## Summary", "", ...table(["invariant", "value"], summaryRows), "");

  lines.push("## Governed reference rig", "");
  lines.push(
    ...table(
      ["case", "relevance", "outcome", "rig", "views", "raster", "rule", "rebuild equal", "views sha256"],
      logical.rigCases.map((entry) => [entry.caseId, entry.relevance, entry.outcomeKind, entry.rigVersion, entry.viewCount, entry.rasterWidth === null ? null : `${String(entry.rasterWidth)}x${String(entry.rasterHeight)}`, entry.rasterRule, entry.rebuildEqual, entry.viewsSha256?.slice(0, 16) ?? null]),
    ),
    "",
  );

  lines.push("## Full-coverage gate (coverage configured / evaluated / unmeasured, measured values)", "");
  lines.push(
    ...table(
      ["case", "tier", "target", "job", "status", "configured", "evaluated", "unmeasured", "worst XOR", "worst lost", "thin sum", "missing UV seam", "missing material", "introduced zero-area", "introduced collapsed", "collapsed protected", "normal dev (rad)", "introduced UV degenerate", "codes"],
      gateCasesRows(logical.gateCases),
    ),
    "",
  );

  lines.push("## DF-1 exact prepared basis", "");
  lines.push(
    ...table(
      ["case", "mode", "inspection tris", "prepared tris", "differs", "exact targets", "inspection-estimate targets (contrast)", "exact run all MATCH", "wrong-basis: first tier failed closed", "wrong-basis: later tiers NOT_RUN"],
      logical.df1Cases.map((entry) => [
        entry.caseId,
        entry.eligibilityMode,
        entry.inspectionTriangleCount,
        entry.preparedTriangleCount,
        entry.differsFromInspection,
        entry.exactBasisTargets.map((target) => `${target.tier}:${target.targetTriangleCount === null ? "NRN" : String(target.targetTriangleCount)}`).join(" "),
        entry.inspectionEstimateTargets.map((target) => `${target.tier}:${target.targetTriangleCount === null ? "NRN" : String(target.targetTriangleCount)}`).join(" "),
        entry.exactBasisRun?.allMatch ?? null,
        entry.wrongBasisRun?.firstTierFailedClosed ?? null,
        entry.wrongBasisRun?.laterTiersNotRun ?? null,
      ]),
    ),
    "",
  );

  lines.push("## NO_REDUCTION_NEEDED and precision-only tiers (DI-1)", "");
  lines.push(
    ...table(
      ["case", "precision requested", "tier shapes", "dispatched jobs", "runs"],
      logical.noReductionCases.map((entry) => [entry.caseId, entry.precisionRequested, entry.tierShapes.map((shape) => `${shape.tier}:${shape.executionShape}${shape.noReductionReason === null ? "" : `(${shape.noReductionReason})`}`).join(" "), entry.dispatchedJobCount, entry.precisionOnlyRuns.length]),
    ),
    "",
  );
  lines.push(
    ...table(
      ["case", "variant", "profile", "tier", "job", "topology stage", "simplifier invoked", "prepared tris", "basis", "precision", "changed vertices", "max displacement", "attributes", "indices == source", "status", "unmeasured"],
      logical.noReductionCases.flatMap((entry) =>
        entry.precisionOnlyRuns.map((run) => [entry.caseId, run.variant, run.limitProfile, run.tier, run.jobState, run.topologyStageKind, run.simplifierInvoked, run.preparedTriangleCount, run.basisCheck, run.precisionKind, run.changedVertexCount, run.maxPositionDisplacement, run.attributeKind, run.indicesEqualSource, run.gate?.overallStatus ?? null, run.gate?.coverage?.unmeasuredKinds.join(",") ?? null]),
      ),
    ),
    "",
  );

  lines.push("## Orientation-flip and sliver diagnostics (evidence only, NOT gate keys)", "");
  lines.push(
    ...table(
      ["case", "tier", "stream", "compared", "flipped", "flipped area fraction", "indeterminate", "exact degenerate", "below epsilon", "near-sliver", "healthy", "min quality", "zero-area agree", "near-sliver-or-worse increase"],
      logical.gateCases.flatMap((entry) =>
        entry.tiers.flatMap((tier) =>
          tier.orientationSliver === null || entry.limitProfile !== "LOOSE"
            ? []
            : [[entry.caseId, tier.tier, tier.orientationSliver.candidateIndexStream, tier.orientationSliver.orientation.comparedTriangleCount, tier.orientationSliver.orientation.flippedTriangleCount, tier.orientationSliver.orientation.flippedAreaFraction, tier.orientationSliver.orientation.indeterminateTriangleCount, tier.orientationSliver.candidate.exactDegenerateCount, tier.orientationSliver.candidate.belowProductionEpsilonCount, tier.orientationSliver.candidate.nearSliverCount, tier.orientationSliver.candidate.healthyCount, tier.orientationSliver.candidate.minimumQuality, tier.orientationSliver.zeroAreaCountsAgree, tier.orientationSliver.nearSliverOrWorseIncrease]],
        ),
      ),
    ),
    "",
  );

  lines.push(`## Orientation / sliver gap probe (profile ${logical.summary.gapProbeProfile}; ${String(logical.summary.gapProbePassingTierCount)} of ${String(logical.summary.gapProbeEvaluatedTierCount)} evaluated tiers passed every required gate; non-vacuous: ${String(logical.summary.gapProbeNonVacuous)})`, "");
  lines.push(
    ...table(
      ["case", "tier", "status", "flipped", "flipped area fraction", "compared", "candidate triangles", "near-sliver-or-worse increase", "increase fraction", "increase >= test-only fraction", "material (orientation)", "material reasons"],
      logical.summary.gapProbeObservations.map((entry) => [entry.caseId, entry.tier, entry.overallStatus, entry.flippedTriangleCount, entry.flippedAreaFraction, entry.comparedTriangleCount, entry.candidateTriangleCount, entry.nearSliverOrWorseIncrease, entry.nearSliverIncreaseFraction, entry.sliverIncreaseAtOrAboveTestOnlyFraction, entry.material, entry.materialReasons.join(",")]),
    ),
    "",
  );

  lines.push("## Oblique-direction sensitivity (per evaluated tier, LOOSE profile)", "");
  lines.push(
    ...table(
      ["case", "tier", "axis-only worst XOR", "all-views worst XOR", "oblique raises", "oblique views above axis max", "axis thin", "all thin"],
      logical.gateCases.flatMap((entry) =>
        entry.limitProfile !== "LOOSE" ? [] : entry.tiers.flatMap((tier) => (tier.oblique === null ? [] : [[entry.caseId, tier.tier, tier.oblique.axisOnlyWorstXor, tier.oblique.allViewsWorstXor, tier.oblique.obliqueRaisesWorstXor, tier.oblique.obliqueViewsAboveAxisMax.join(","), tier.oblique.axisOnlyThinSum, tier.oblique.allViewsThinSum]])),
      ),
    ),
    "",
  );
  return lines.join("\n");
}

function gateCasesRows(cases: readonly GateCaseLogical[]): (string | number | boolean | null)[][] {
  return cases.flatMap((entry) =>
    entry.tiers.map((tier) => [
      entry.caseId,
      tier.tier,
      tier.resolution.targetTriangleCount ?? "NRN",
      tier.jobState,
      tier.gate?.overallStatus ?? tier.gate?.outcomeKind ?? null,
      tier.gate?.coverage?.configuredKinds.length ?? null,
      tier.gate?.coverage?.evaluatedKinds.length ?? null,
      tier.gate?.coverage?.unmeasuredKinds.join(",") ?? null,
      ...measureCells(tier.gate),
      tier.gate?.diagnosticCodes.join(",") ?? null,
    ]),
  );
}
