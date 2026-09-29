/**
 * Evidence extraction: turns the raw production job outcomes into the
 * harness's two evidence classes.
 *
 *  - LOGICAL evidence: deterministic facts the production stages
 *    produced (counts, kinds, reasons, metrics, digests of output
 *    buffers). It contains no timestamp, no wall-clock value and nothing
 *    environment dependent. Derived floating-point numbers are rounded to
 *    LOGICAL_ROUNDING_DECIMALS.
 *  - DIAGNOSTIC evidence: host-observed timings. Every timing is labelled
 *    diagnostic (TIMING_DIAGNOSTIC_STATEMENT) and is never asserted,
 *    hashed into logical evidence or used as a budget.
 *
 * Anything the production worker path does not expose is reported as the
 * NOT_MEASURED sentinel, never as a guess.
 */
import { LOGICAL_ROUNDING_DECIMALS, NOT_MEASURED } from "./harness-version.ts";
import { roundDerived, sha256OfCanonicalJson, sha256OfTypedArray } from "./canonical-json.ts";
import type { geometry, intake } from "./built-packages.ts";
import type { LadderExecution, PhaseEvent } from "./jobs.ts";
import type { TierRequest } from "./recipes.ts";

/** How the translation-eligibility evidence handed to preparation and the ladder was produced. */
export type EligibilityMode =
  /** The inspection's own accepted eligibility, bound to the ladder identity (what production would do). */
  | "HONEST"
  /** HARNESS-ONLY probe: eligibility forced to ELIGIBLE so the ladder mechanics can be measured on assets 6A does not accept. Never a production path. */
  | "HARNESS_ASSERTED_ELIGIBLE";

const round = (value: number): number => roundDerived(value, LOGICAL_ROUNDING_DECIMALS);
const roundOrNull = (value: number | undefined): number | null => (value === undefined ? null : round(value));

// ---------------------------------------------------------------------------
// Logical evidence shapes
// ---------------------------------------------------------------------------

export interface TierRequestEvidence {
  readonly tier: string;
  readonly requestedTargetTriangleCount: number;
  readonly requestedTargetError: number;
  readonly requestedPositionStep: number | null;
  readonly preservationSimplification: "NONE" | "BASELINE" | "ATTRIBUTE_AWARE";
  readonly preservationEvaluationRequested: boolean;
}

export interface TopologyEvidence {
  readonly preparedVertexCount: number;
  readonly preparedTriangleCount: number;
  readonly candidateStoredVertexCount: number | null;
  readonly candidateReferencedVertexCount: number | null;
  readonly candidateTriangleCount: number | null;
  readonly removedTriangleCount: number | null;
  readonly reductionFraction: number | null;
  readonly targetReached: boolean | null;
  readonly meshoptimizerResultError: number;
  readonly simplifierVersion: string | null;
  readonly simplifierPath: {
    readonly mode: string;
    readonly lockBorderActive: boolean;
    readonly uvSeamProtectionActive: boolean;
    readonly permissiveFallbackActuallyUsed: boolean;
  } | null;
}

export interface PrecisionEvidence {
  readonly kind: string;
  readonly reason: string | null;
  readonly topologyBasisKind: string | null;
  readonly basisStep: readonly [number, number, number] | null;
  readonly basisOrigin: readonly [number, number, number] | null;
  readonly changedVertexCount: number | null;
  readonly unchangedVertexCount: number | null;
  readonly maxPositionDisplacement: number | null;
  readonly meanPositionDisplacement: number | null;
  readonly rmsPositionDisplacement: number | null;
  readonly maxDisplacementRelativeToSourceBounds: number | null;
}

export interface TangentEvidence {
  readonly kind: string;
  readonly reason: string | null;
  readonly disagreeingVertexCount: number | null;
  readonly regeneratedVertexCount: number | null;
}

export interface ViewEvidence {
  readonly viewId: string;
  readonly completeness: string;
  readonly sourceCoveredPixels: number | null;
  readonly candidateCoveredPixels: number | null;
  readonly lostPixels: number | null;
  readonly gainedPixels: number | null;
  readonly xorOverUnion: number | null;
  readonly lostOverSource: number | null;
  readonly gainedOverSource: number | null;
}

export interface ThinPartViewEvidence {
  readonly viewId: string;
  readonly completeness: string;
  readonly flaggedLostThinComponentCount: number | null;
}

export interface BoundaryEvidence {
  readonly completeness: string;
  readonly sourceProtectedEdgeCount: number | null;
  readonly candidateRetainedEdgeCount: number | null;
  readonly candidateMissingProtectedEdgeCount: number | null;
  readonly candidateGeometricallyCollapsedRetainedEdgeCount: number | null;
}

export interface DegeneracyEvidence {
  readonly completeness: string;
  readonly preStage40ZeroAreaTriangleCount: number | null;
  readonly finalZeroAreaTriangleCount: number | null;
  readonly introducedZeroAreaTriangleCount: number | null;
  readonly preStage40CollapsedEdgeCount: number | null;
  readonly finalCollapsedEdgeCount: number | null;
  readonly introducedCollapsedEdgeCount: number | null;
}

export interface PreservationEvidence {
  readonly outcomeKind: string;
  readonly reason: string | null;
  readonly overallStatus: string | null;
  readonly views: readonly ViewEvidence[];
  readonly worstViewId: string | null;
  readonly worstXorOverUnion: number | null;
  readonly meanXorOverUnion: number | null;
  readonly thinParts: readonly ThinPartViewEvidence[];
  readonly uvSeams: BoundaryEvidence | null;
  readonly materialBoundaries: BoundaryEvidence | null;
  readonly finalGeometryDegeneracy: DegeneracyEvidence | null;
  readonly diagnostics: readonly { readonly code: string; readonly disposition: string }[];
}

/** Identity and digests of what a successful tier produced. Two runs with equal `outputSha256` produced the same logical candidate. */
export interface TierOutputEvidence {
  readonly topologyLogicalOutputIdentity: string | null;
  readonly precisionLogicalOutputIdentity: string | null;
  readonly topologyIndicesSha256: string | null;
  readonly finalIndicesSha256: string | null;
  readonly finalPositionsSha256: string | null;
  readonly tangentsSha256: string | null;
  /** Digest of the data digests only (indices, positions, tangents): comparable across sources that differ only in accessor layout. */
  readonly dataSha256: string;
  /** Digest of everything above, including the logical output identities. */
  readonly outputSha256: string;
}

export interface TierLogicalEvidence {
  readonly request: TierRequestEvidence;
  /** `RAN` or `NOT_RUN`. */
  readonly runState: string;
  /** The child job state, or `NOT_RUN`. */
  readonly jobState: string;
  /** The nested candidate outcome kind, or `NOT_APPLICABLE` when the job did not reach a candidate outcome. */
  readonly candidateKind: string;
  readonly reason: string | null;
  readonly topology: TopologyEvidence | null;
  readonly precision: PrecisionEvidence | null;
  readonly tangent: TangentEvidence | null;
  readonly preservation: PreservationEvidence | null;
  readonly output: TierOutputEvidence | null;
}

export interface LadderLogicalEvidence {
  readonly terminatedEarly: boolean;
  readonly terminationReason: string | null;
  /** Host-observed progress phases, in order, as `<tier>:<phase>`. Deterministic; contains no time. */
  readonly phaseSequence: readonly string[];
  readonly tiers: readonly TierLogicalEvidence[];
}

// ---------------------------------------------------------------------------
// Diagnostic evidence shapes
// ---------------------------------------------------------------------------

export interface PhaseTimingDiagnostic {
  readonly tier: string;
  readonly phase: string;
  /** Approximate wall time of the phase: this event's host time minus the previous event's (progress fires AFTER the phase completes). */
  readonly approxMs: number;
}

export interface LadderDiagnosticEvidence {
  readonly wallMs: number;
  readonly phaseTimings: readonly PhaseTimingDiagnostic[];
  readonly failureMessages: readonly string[];
}

/** Phases the production worker path does NOT expose to the host (reported, never guessed). */
export const UNEXPOSED_PHASES: readonly { readonly phase: string; readonly value: typeof NOT_MEASURED }[] = [
  { phase: "worker spawn and payload transfer", value: NOT_MEASURED },
  { phase: "glTF parse versus preflight split", value: NOT_MEASURED },
  { phase: "meshoptimizer simplify call alone", value: NOT_MEASURED },
  { phase: "raster passes inside the preservation evaluator", value: NOT_MEASURED },
  { phase: "result serialization and structured clone back to the host", value: NOT_MEASURED },
];

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

export function tierRequestEvidence(request: TierRequest): TierRequestEvidence {
  return {
    tier: request.tier,
    requestedTargetTriangleCount: request.targetTriangleCount,
    requestedTargetError: request.targetError,
    requestedPositionStep: request.precisionStep ?? null,
    preservationSimplification: request.preservationSimplification === undefined ? "NONE" : request.preservationSimplification.mode,
    preservationEvaluationRequested: request.preservationValidation !== undefined,
  };
}

function analyzed<T, R>(evidence: geometry.AnalyzedEvidence<T>, pick: (value: T) => R): { readonly completeness: string; readonly value: R | null } {
  return evidence.completeness === "MEASURED" ? { completeness: "MEASURED", value: pick(evidence.value) } : { completeness: evidence.completeness, value: null };
}

function boundaryEvidence(evidence: geometry.AnalyzedEvidence<geometry.GeometryPreservationBoundaryRetentionEvidence>): BoundaryEvidence {
  const picked = analyzed(evidence, (value) => value);
  const value = picked.value;
  return {
    completeness: picked.completeness,
    sourceProtectedEdgeCount: value?.sourceProtectedEdgeCount ?? null,
    candidateRetainedEdgeCount: value?.candidateRetainedEdgeCount ?? null,
    candidateMissingProtectedEdgeCount: value?.candidateMissingProtectedEdgeCount ?? null,
    candidateGeometricallyCollapsedRetainedEdgeCount: value?.candidateGeometricallyCollapsedRetainedEdgeCount ?? null,
  };
}

function degeneracyEvidence(evidence: geometry.AnalyzedEvidence<geometry.GeometryFinalIntegrityMeasurement>): DegeneracyEvidence {
  const picked = analyzed(evidence, (value) => value);
  const value = picked.value;
  return {
    completeness: picked.completeness,
    preStage40ZeroAreaTriangleCount: value?.preStage40ZeroAreaTriangleCount ?? null,
    finalZeroAreaTriangleCount: value?.finalZeroAreaTriangleCount ?? null,
    introducedZeroAreaTriangleCount: value?.introducedZeroAreaTriangleCount ?? null,
    preStage40CollapsedEdgeCount: value?.preStage40CollapsedEdgeCount ?? null,
    finalCollapsedEdgeCount: value?.finalCollapsedEdgeCount ?? null,
    introducedCollapsedEdgeCount: value?.introducedCollapsedEdgeCount ?? null,
  };
}

function preservationEvidence(outcome: geometry.GeometryCandidatePreservationEvaluationOutcome): PreservationEvidence {
  if (outcome.kind !== "EVALUATED") {
    return {
      outcomeKind: outcome.kind,
      reason: outcome.reason,
      overallStatus: null,
      views: [],
      worstViewId: null,
      worstXorOverUnion: null,
      meanXorOverUnion: null,
      thinParts: [],
      uvSeams: null,
      materialBoundaries: null,
      finalGeometryDegeneracy: null,
      diagnostics: [],
    };
  }
  const evaluation = outcome.evaluation;
  const views = evaluation.silhouette.perView.map((entry): ViewEvidence => {
    if (entry.completeness !== "MEASURED") {
      return { viewId: NOT_MEASURED, completeness: entry.completeness, sourceCoveredPixels: null, candidateCoveredPixels: null, lostPixels: null, gainedPixels: null, xorOverUnion: null, lostOverSource: null, gainedOverSource: null };
    }
    const m = entry.value;
    return {
      viewId: m.viewId,
      completeness: "MEASURED",
      sourceCoveredPixels: m.sourceCoveredPixels,
      candidateCoveredPixels: m.candidateCoveredPixels,
      lostPixels: m.lostPixels,
      gainedPixels: m.gainedPixels,
      xorOverUnion: roundOrNull(m.xorOverUnion),
      lostOverSource: roundOrNull(m.lostOverSource),
      gainedOverSource: roundOrNull(m.gainedOverSource),
    };
  });
  const thinParts = evaluation.thinParts.map((entry): ThinPartViewEvidence => {
    if (entry.completeness !== "MEASURED") return { viewId: NOT_MEASURED, completeness: entry.completeness, flaggedLostThinComponentCount: null };
    return { viewId: entry.value.viewId, completeness: "MEASURED", flaggedLostThinComponentCount: entry.value.flaggedLostThinComponentCount };
  });
  return {
    outcomeKind: "EVALUATED",
    reason: null,
    overallStatus: evaluation.overallStatus,
    views,
    worstViewId: evaluation.silhouette.worstMeasuredView?.viewId ?? null,
    worstXorOverUnion: roundOrNull(evaluation.silhouette.worstMeasuredView?.xorOverUnion),
    meanXorOverUnion: roundOrNull(evaluation.silhouette.meanXorOverUnionOfMeasuredViews),
    thinParts,
    uvSeams: boundaryEvidence(evaluation.uvSeams),
    materialBoundaries: boundaryEvidence(evaluation.materialBoundaries),
    finalGeometryDegeneracy: degeneracyEvidence(evaluation.finalGeometryDegeneracy),
    diagnostics: evaluation.diagnostics.map((reason) => ({ code: reason.code, disposition: reason.disposition })),
  };
}

type CandidateJobOutcome = Extract<intake.GeometryCandidateJobOutcome, { readonly state: "CANDIDATE_OUTCOME" }>;
type PrecisionWorkerOutcome = NonNullable<CandidateJobOutcome["geometryPrecisionOutcome"]>;

function precisionEvidence(outcome: PrecisionWorkerOutcome): PrecisionEvidence {
  if (outcome.kind !== "GENERATED") {
    return {
      kind: outcome.kind,
      reason: outcome.reason,
      topologyBasisKind: null,
      basisStep: null,
      basisOrigin: null,
      changedVertexCount: null,
      unchangedVertexCount: null,
      maxPositionDisplacement: null,
      meanPositionDisplacement: null,
      rmsPositionDisplacement: null,
      maxDisplacementRelativeToSourceBounds: null,
    };
  }
  const candidate = outcome.candidate;
  const basis = candidate.basis;
  const metrics = candidate.quantizationMetrics;
  return {
    kind: "GENERATED",
    reason: null,
    topologyBasisKind: candidate.topologyBasisKind,
    basisStep: basis === undefined ? null : [basis.x.step, basis.y.step, basis.z.step],
    basisOrigin: basis === undefined ? null : [round(basis.x.origin), round(basis.y.origin), round(basis.z.origin)],
    changedVertexCount: metrics.changedVertexCount,
    unchangedVertexCount: metrics.unchangedVertexCount,
    maxPositionDisplacement: round(metrics.maxPositionDisplacement),
    meanPositionDisplacement: round(metrics.meanPositionDisplacement),
    rmsPositionDisplacement: round(metrics.rmsPositionDisplacement),
    maxDisplacementRelativeToSourceBounds: roundOrNull(metrics.maxDisplacementRelativeToSourceBounds),
  };
}

function tangentEvidence(outcome: geometry.TangentRepairOutcome): TangentEvidence {
  switch (outcome.kind) {
    case "REGENERATED":
      return { kind: outcome.kind, reason: null, disagreeingVertexCount: null, regeneratedVertexCount: outcome.candidate.vertexCount };
    case "VERTEX_DOMAIN_SPLIT_REQUIRED":
      return { kind: outcome.kind, reason: outcome.reason, disagreeingVertexCount: outcome.metrics.disagreeingVertexCount, regeneratedVertexCount: null };
    default:
      return { kind: outcome.kind, reason: outcome.reason, disagreeingVertexCount: null, regeneratedVertexCount: null };
  }
}

function topologyEvidence(outcome: geometry.StaticGeometryCandidateOutcome): TopologyEvidence | null {
  switch (outcome.kind) {
    case "GENERATED": {
      const m = outcome.candidate.metrics;
      const path = outcome.candidate.simplifier.preservation;
      return {
        preparedVertexCount: m.preparedVertexCountBeforeSimplification,
        preparedTriangleCount: m.preparedTriangleCountBeforeSimplification,
        candidateStoredVertexCount: m.candidateStoredVertexCount,
        candidateReferencedVertexCount: m.candidateReferencedVertexCount,
        candidateTriangleCount: m.candidateTriangleCount,
        removedTriangleCount: m.simplificationRemovedTriangleCount,
        reductionFraction: round(m.simplificationReductionFraction),
        targetReached: m.targetReached,
        meshoptimizerResultError: round(m.meshoptimizerResultError),
        simplifierVersion: outcome.candidate.simplifier.implementationVersion,
        simplifierPath: path === undefined ? null : { mode: path.mode, lockBorderActive: path.lockBorderActive, uvSeamProtectionActive: path.uvSeamProtectionActive, permissiveFallbackActuallyUsed: path.permissiveFallbackActuallyUsed },
      };
    }
    case "NO_REDUCTION": {
      const m = outcome.metrics;
      return {
        preparedVertexCount: m.preparedVertexCountBeforeSimplification,
        preparedTriangleCount: m.preparedTriangleCountBeforeSimplification,
        candidateStoredVertexCount: m.candidateStoredVertexCount,
        candidateReferencedVertexCount: m.candidateReferencedVertexCount,
        candidateTriangleCount: m.candidateTriangleCount,
        removedTriangleCount: m.simplificationRemovedTriangleCount,
        reductionFraction: round(m.simplificationReductionFraction),
        targetReached: m.targetReached,
        meshoptimizerResultError: round(m.meshoptimizerResultError),
        simplifierVersion: null,
        simplifierPath: null,
      };
    }
    case "SIMPLIFIER_EMPTY_RESULT": {
      const m = outcome.metrics;
      return {
        preparedVertexCount: m.preparedVertexCountBeforeSimplification,
        preparedTriangleCount: m.preparedTriangleCountBeforeSimplification,
        candidateStoredVertexCount: null,
        candidateReferencedVertexCount: null,
        candidateTriangleCount: null,
        removedTriangleCount: null,
        reductionFraction: null,
        targetReached: null,
        meshoptimizerResultError: round(m.meshoptimizerResultError),
        simplifierVersion: null,
        simplifierPath: null,
      };
    }
    default:
      return null;
  }
}

function candidateReason(outcome: geometry.StaticGeometryCandidateOutcome): string | null {
  return outcome.kind === "GENERATED" ? null : outcome.reason;
}

function outputEvidence(outcome: CandidateJobOutcome): TierOutputEvidence | null {
  const topology = outcome.candidateOutcome.kind === "GENERATED" ? outcome.candidateOutcome.candidate : undefined;
  const precision = outcome.geometryPrecisionOutcome?.kind === "GENERATED" ? outcome.geometryPrecisionOutcome.candidate : undefined;
  const tangents = outcome.tangentRepairOutcome?.kind === "REGENERATED" ? outcome.tangentRepairOutcome.candidate : undefined;
  if (topology === undefined && precision === undefined && tangents === undefined) return null;
  const parts = {
    topologyLogicalOutputIdentity: topology === undefined ? null : String(topology.logicalOutputIdentity),
    precisionLogicalOutputIdentity: precision === undefined ? null : String(precision.logicalOutputIdentity),
    topologyIndicesSha256: topology === undefined ? null : sha256OfTypedArray(topology.indices),
    finalIndicesSha256: precision === undefined ? null : sha256OfTypedArray(precision.indices),
    finalPositionsSha256: precision === undefined ? null : sha256OfTypedArray(precision.positions),
    tangentsSha256: tangents === undefined ? null : sha256OfTypedArray(tangents.tangents),
  };
  const dataSha256 = sha256OfCanonicalJson({ topologyIndicesSha256: parts.topologyIndicesSha256, finalIndicesSha256: parts.finalIndicesSha256, finalPositionsSha256: parts.finalPositionsSha256, tangentsSha256: parts.tangentsSha256 });
  return { ...parts, dataSha256, outputSha256: sha256OfCanonicalJson({ ...parts, dataSha256 }) };
}

export function tierLogicalEvidence(request: TierRequest, result: intake.CandidateLadderRunResult["tiers"][number] | undefined): TierLogicalEvidence {
  const requestEvidence = tierRequestEvidence(request);
  const empty = { precision: null, tangent: null, preservation: null, output: null, topology: null } as const;
  if (result === undefined) {
    return { request: requestEvidence, runState: "NOT_RUN", jobState: "NOT_RUN", candidateKind: "NOT_APPLICABLE", reason: "no tier result recorded", ...empty };
  }
  if (result.state === "NOT_RUN") {
    return { request: requestEvidence, runState: "NOT_RUN", jobState: "NOT_RUN", candidateKind: "NOT_APPLICABLE", reason: result.reason, ...empty };
  }
  const outcome = result.outcome;
  if (outcome.state !== "CANDIDATE_OUTCOME") {
    const reason = outcome.state === "FAILED" ? outcome.failure.code : "reason" in outcome ? outcome.reason : outcome.state === "TIMED_OUT" ? "timeout" : outcome.state === "BLOCKED_MISSING_REQUIRED_EXTENSION" ? outcome.extensionName : null;
    return { request: requestEvidence, runState: "RAN", jobState: outcome.state, candidateKind: "NOT_APPLICABLE", reason, ...empty };
  }
  return {
    request: requestEvidence,
    runState: "RAN",
    jobState: outcome.state,
    candidateKind: outcome.candidateOutcome.kind,
    reason: candidateReason(outcome.candidateOutcome),
    topology: topologyEvidence(outcome.candidateOutcome),
    precision: outcome.geometryPrecisionOutcome === undefined ? null : precisionEvidence(outcome.geometryPrecisionOutcome),
    tangent: outcome.tangentRepairOutcome === undefined ? null : tangentEvidence(outcome.tangentRepairOutcome),
    preservation: outcome.preservationEvaluation === undefined ? null : preservationEvidence(outcome.preservationEvaluation),
    output: outputEvidence(outcome),
  };
}

function failureMessages(execution: LadderExecution): readonly string[] {
  const messages: string[] = [];
  for (const tier of execution.result.tiers) {
    if (tier.state === "RAN" && tier.outcome.state === "FAILED") messages.push(`${tier.tier}: ${tier.outcome.failure.message}`);
  }
  return messages;
}

function phaseTimings(events: readonly PhaseEvent[]): readonly PhaseTimingDiagnostic[] {
  let previous = 0;
  return events.map((event) => {
    const approxMs = Math.max(0, event.atMs - previous);
    previous = event.atMs;
    return { tier: event.tier, phase: event.phase, approxMs };
  });
}

export function extractLadderEvidence(execution: LadderExecution, requests: readonly TierRequest[]): { readonly logical: LadderLogicalEvidence; readonly diagnostic: LadderDiagnosticEvidence } {
  const tiers = requests.map((request) => tierLogicalEvidence(request, execution.result.tiers.find((entry) => entry.tier === request.tier)));
  return {
    logical: {
      terminatedEarly: execution.result.terminatedEarly,
      terminationReason: execution.result.terminationReason ?? null,
      phaseSequence: execution.phaseEvents.map((event) => `${event.tier}:${event.phase}`),
      tiers,
    },
    diagnostic: { wallMs: execution.wallMs, phaseTimings: phaseTimings(execution.phaseEvents), failureMessages: failureMessages(execution) },
  };
}
