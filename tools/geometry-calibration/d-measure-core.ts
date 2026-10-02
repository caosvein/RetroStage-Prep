/**
 * RSP-6G-D (D2): the measurement core.
 *
 * Everything here MEASURES; nothing selects. It drives the SAME built production job/worker path the A/B/C harness uses (real `node:worker_threads`
 * workers behind `ProcessingJobRunner`; the real exact RSP-6B preparation, the real DF-1 resolver, the real full-coverage gate-policy builder, the real
 * rig builder, the real preservation evaluator) and adds ONE independent instrument: the deviation oracle (`deviation-probe.ts`).
 *
 * A measurement row carries the candidate spec that produced it, the production gate measures, the oracle deviation (normalized by the primitive's
 * bounds diagonal) and the quantization metrics. Gate limits used to RUN a measurement are MEASUREMENT-ONLY (never violable) so every dimension is
 * always measured; whether a measure passes a limit is decided later, offline, by the pure selection functions.
 *
 * Nothing here is a product default; every number a spec carries comes from a declared calibration grid (`d-protocol.ts`) or from an earlier pure
 * selection.
 */
import type { HarnessExecutionBudgets } from "./budgets.ts";
import { deriveBudgets } from "./budgets.ts";
import { contracts, geometry, intake, projectDomain } from "./built-packages.ts";
import { buildDFixtureAsset } from "./d-fixtures.ts";
import { D_INTENT_CANDIDATES, type DFixture, type DIntentCandidate, type DMeasuredRelevance, type DMeasuredRole } from "./d-protocol.ts";
import { boundsOfPositions, prepareProbeSource, probeDeviation, type ProbeSource } from "./deviation-probe.ts";
import { tierLogicalEvidence, type EligibilityMode } from "./evidence.ts";
import { runLadder } from "./jobs.ts";
import { buildTargetContext, eligibilityFor, type MeasureContext, type TargetContext } from "./measure-asset.ts";
import { detectOrientationFlipsAgainstSourceVertexNormals, summarizeTriangleQuality } from "./orientation-sliver.ts";
import { parsePrecisionOnlyHarnessTier, runPrecisionOnlyTier, type GatePolicyJson } from "./policy-mechanics-recipes.ts";
import { extractGateEvaluation, type GateEvaluationEvidence, type GateMeasuresEvidence } from "./policy-mechanics-evidence.ts";
import { assembleHarnessLadder, HarnessSetupError, LADDER_TIER_SLOTS, type AttributeRequest, type PrimitiveTarget, type TierRequest } from "./recipes.ts";
import { primitiveGeometryBuffers, type PrimitiveGeometryBuffers } from "./source-facts.ts";
import { roundDerived } from "./canonical-json.ts";

export const D_MEASURE_RUN_ID = "rsp6gd" as const;
/** Significant digits kept in every recorded measure (stable, compact; timings are never recorded). */
export const D_MEASURE_SIGNIFICANT_DIGITS = 9 as const;

const sig = (value: number): number => (Number.isFinite(value) ? Number(value.toPrecision(D_MEASURE_SIGNIFICANT_DIGITS)) : value);
const sigOrNull = (value: number | null | undefined): number | null => (value === null || value === undefined ? null : sig(value));
void roundDerived;

// ---------------------------------------------------------------------------
// Budgets (D-owned calibration inputs: raised raster caps for the rig experiment)
// ---------------------------------------------------------------------------

export const D_MAX_REFERENCE_VIEW_COUNT = 16 as const;
export const D_MAX_RASTER_EDGE = 384 as const;
/** The count factor of the harness budget derivation every D measurement runs under (the A/B/C harness default; budget independence is proven against a larger one). */
export const D_BUDGET_COUNT_FACTOR = 4 as const;

/** Harness budgets for D: the A/B/C derivation, with the preservation raster caps raised to the experiment's reference raster and the governed ten-view rig. */
export function dBudgets(counts: { readonly triangleCount: number; readonly vertexCount: number }, factor: number = D_BUDGET_COUNT_FACTOR): HarnessExecutionBudgets {
  const base = deriveBudgets(counts, factor);
  return {
    ...base,
    preservation: { ...base.preservation, maxReferenceViewCount: D_MAX_REFERENCE_VIEW_COUNT, maxRasterWidth: D_MAX_RASTER_EDGE, maxRasterHeight: D_MAX_RASTER_EDGE, maxTotalRasterPixels: D_MAX_REFERENCE_VIEW_COUNT * D_MAX_RASTER_EDGE * D_MAX_RASTER_EDGE },
  };
}

// ---------------------------------------------------------------------------
// Prepared fixture
// ---------------------------------------------------------------------------

type ExactResolution = intake.GeometryExactPreparationResolutionOutcome;
export type ResolvedExact = Extract<ExactResolution, { readonly kind: "RESOLVED" }>;
type PreparationPayload = Parameters<typeof intake.startGeometryPreparationJob>[0]["payload"];

export interface DPrepared {
  readonly fixture: DFixture;
  readonly assetId: string;
  readonly sourceSha256: string;
  readonly target: PrimitiveTarget;
  readonly tc: TargetContext;
  readonly mode: EligibilityMode;
  readonly budgets: HarnessExecutionBudgets;
  readonly attributes: readonly string[];
  readonly hasUv: boolean;
  readonly hasNormal: boolean;
  readonly boundsDiagonal: number;
  readonly source: PrimitiveGeometryBuffers | null;
  /** True when the exact preparation left the primitive unchanged, so the decoded source buffers ARE the prepared buffers (the oracle is only valid then). */
  readonly preparedEqualsSource: boolean;
  readonly resolution: ResolvedExact | null;
  readonly preparedTriangleCount: number | null;
  readonly sourceTriangleCount: number | null;
  readonly sourceVertexCount: number | null;
  readonly probe: ProbeSource | null;
  readonly asset: ReturnType<typeof buildDFixtureAsset>;
}

/** A policy whose every retention cell equals `fraction`: it lets the REAL DF-1 resolver turn one explicit fraction into an absolute target. */
export function probeRetentionPolicy(fraction: number): geometry.GeometryTargetResolutionPolicy {
  const table = { closeView: fraction, midView: fraction, distant: fraction };
  return { policyInputIdentity: `rsp6gd.probe.retention.${String(fraction)}`, retentionByTier: { Conservative: table, Balanced: table, Aggressive: table } };
}

async function resolveExactBasis(ctx: MeasureContext, prepared: Pick<DPrepared, "asset" | "target" | "tc" | "budgets" | "mode">): Promise<ExactResolution> {
  const { asset, target, tc, budgets } = prepared;
  const eligibility = eligibilityFor(tc, prepared.mode);
  const preparationPayload: PreparationPayload = {
    format: "gltf",
    gltfJson: asset.source.gltfJson,
    resourceMap: asset.source.resourceMap,
    primitiveLocator: { meshIndex: target.meshIndex, primitiveIndex: target.primitiveIndex },
    identity: tc.identity,
    maxTriangleCountForDeepAnalysis: budgets.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis,
    applyAutoSafeRepairs: true,
    ...(eligibility === undefined ? {} : { translationEligibility: eligibility }),
  };
  return intake.resolveGeometryTargetsFromExactPreparation({ runner: ctx.runner, preparationPayload, role: "STATIC_PROP", relevance: "MID_VIEW", policy: probeRetentionPolicy(0.5), timeoutMs: budgets.timeoutMsPerJob });
}

export interface DPreparedInput {
  readonly fixture: DFixture;
  readonly asset: DPrepared["asset"];
  readonly target: PrimitiveTarget;
  readonly tc: TargetContext;
  readonly budgets: HarnessExecutionBudgets;
  /** Decode the source buffers and build the deviation oracle (the calibration measurements). The heavy-ladder cost runs set this false: they measure the production path only. */
  readonly withOracle: boolean;
}

export async function prepareDFixture(ctx: MeasureContext, fixture: DFixture, log: (line: string) => void = (): void => undefined): Promise<DPrepared> {
  const asset = buildDFixtureAsset(fixture.id);
  const target = asset.entry.targets[0];
  if (target === undefined) throw new HarnessSetupError(`fixture ${fixture.id} has no target`);
  log(`D prepare ${fixture.id}`);
  const tc = await buildTargetContext(ctx, asset, target);
  return assembleDPrepared(ctx, { fixture, asset, target, tc, budgets: dBudgets(asset.source.counts), withOracle: true });
}

/** Resolves the exact prepared basis (the real RSP-6B job) and assembles the prepared-fixture record from an already-built target context. */
export async function assembleDPrepared(ctx: MeasureContext, input: DPreparedInput): Promise<DPrepared> {
  const { fixture, asset, target, tc, budgets } = input;
  const mode: EligibilityMode = tc.inspection.eligibilityStatus === "ELIGIBLE" ? "HONEST" : "HARNESS_ASSERTED_ELIGIBLE";
  let source: PrimitiveGeometryBuffers | null = null;
  if (input.withOracle) {
    try {
      source = primitiveGeometryBuffers(asset.source, target);
    } catch {
      source = null;
    }
  }
  const base = { asset, target, tc, budgets, mode };
  const exact = await resolveExactBasis(ctx, base);
  const resolution = exact.kind === "RESOLVED" ? exact : null;
  const preparedTriangleCount = resolution === null ? null : resolution.basis.preparedTriangleCount;
  const sourceTriangleCount = source === null ? null : source.indices.length / 3;
  const sourceVertexCount = source === null ? null : source.positions.length / 3;
  // The decoded source buffers are the prepared buffers only when preparation changed nothing: same triangle count and no technical-cleanup vertex removal.
  const preparedEqualsSource = source !== null && preparedTriangleCount !== null && sourceTriangleCount === preparedTriangleCount && tc.inspection.vertexCount === sourceVertexCount;
  return {
    fixture,
    assetId: asset.entry.id,
    sourceSha256: asset.digest,
    target,
    tc,
    mode,
    budgets,
    attributes: tc.attributes,
    hasUv: tc.attributes.includes("TEXCOORD_0"),
    hasNormal: tc.attributes.includes("NORMAL"),
    boundsDiagonal: tc.bounds.diagonal,
    source,
    preparedEqualsSource,
    resolution,
    preparedTriangleCount,
    sourceTriangleCount,
    sourceVertexCount,
    probe: preparedEqualsSource && source !== null ? prepareProbeSource(source) : null,
    asset,
  };
}

// ---------------------------------------------------------------------------
// Candidate specs
// ---------------------------------------------------------------------------

export interface DCandidateSpec {
  readonly specId: string;
  /** DF-1 retention fraction, or null for a precision-only tier (no topology reduction). */
  readonly retention: number | null;
  readonly targetError: number;
  readonly intentId: string;
  /** Square rig raster edge (all three relevance entries equal it, so the measured relevance only labels the DF-1 record). */
  readonly raster: number;
  readonly thin: { readonly distancePixels: number; readonly minLostPixels: number };
  readonly role: DMeasuredRole;
  readonly relevance: DMeasuredRelevance;
  readonly positionStep?: number;
  readonly normalLevels?: number;
  readonly texcoordStep?: number;
}

export interface DOracleMeasures {
  /** All distances divided by the primitive's bounds diagonal. */
  readonly symmetricMax: number | null;
  readonly sourceToCandidateMax: number | null;
  readonly candidateToSourceMax: number | null;
  readonly sourceToCandidateMean: number | null;
  readonly samplingDensity: string;
}

export interface DAttributeMeasures {
  readonly kind: string;
  readonly normalMaxAngularDeviationRadians: number | null;
  readonly normalMeanAngularDeviationRadians: number | null;
  readonly normalChangedVertexCount: number | null;
  readonly texcoordMaxUvDisplacement: number | null;
  readonly texcoordIntroducedDegenerateTriangleCount: number | null;
  readonly texcoordSourceDegenerateTriangleCount: number | null;
}

/** Triangle-quality summary of a candidate (the C harness' evidence-only sliver classification); used to reason about gate blind spots, never as a gate key. */
export interface DSliverMeasures {
  readonly triangleCount: number;
  readonly exactDegenerateCount: number;
  readonly belowProductionEpsilonCount: number;
  readonly nearSliverCount: number;
}

export interface DCandidateRow {
  readonly fixtureId: string;
  readonly spec: DCandidateSpec;
  /** The rig's finest pixel size in object units divided by the bounds diagonal (the unit the tolerance anchors use). */
  readonly pixelOverDiagonal: number | null;
  readonly resolvedKind: "TARGET_TRIANGLE_COUNT" | "NO_REDUCTION_NEEDED" | "NOT_RESOLVED";
  readonly targetTriangleCount: number | null;
  readonly runState: string;
  readonly jobState: string;
  readonly candidateKind: string;
  readonly reason: string | null;
  readonly preparedTriangleCount: number | null;
  readonly candidateTriangleCount: number | null;
  readonly targetReached: boolean | null;
  readonly meshoptimizerResultError: number | null;
  readonly achievedRetention: number | null;
  readonly oracle: DOracleMeasures | null;
  readonly flippedAreaFraction: number | null;
  /** Absent in rows measured before the sliver summary was added (E1, E2, E2b, which never read it). */
  readonly sliver?: DSliverMeasures | null;
  readonly precision: { readonly kind: string; readonly maxPositionDisplacementOverDiagonal: number | null; readonly changedVertexCount: number | null } | null;
  readonly attribute: DAttributeMeasures | null;
  readonly gate: DGateMeasures | null;
  readonly dataSha256: string | null;
}

export interface DGateMeasures {
  readonly outcomeKind: string;
  readonly overallStatus: string | null;
  readonly requiredKindsConfigured: readonly string[];
  readonly unmeasuredKinds: readonly string[];
  readonly measures: GateMeasuresEvidence | null;
  readonly finalZeroAreaTriangleCount: number | null;
}

// ---------------------------------------------------------------------------
// Rig, thin policy, measurement-only gate policy
// ---------------------------------------------------------------------------

export function buildDRig(prepared: Pick<DPrepared, "tc" | "budgets">, raster: number, relevance: geometry.GeometryRelevanceHint, role: geometry.GeometryAssetRole): geometry.GeometryReferenceRig {
  const { budgets, tc } = prepared;
  const edge = { width: raster, height: raster };
  const outcome = geometry.buildGeometryReferenceRig({
    bounds: { min: tc.bounds.min, max: tc.bounds.max },
    rasterPolicy: { closeView: edge, midView: edge, distant: edge },
    relevance,
    role,
    rasterBudget: { maxReferenceViewCount: budgets.preservation.maxReferenceViewCount, maxRasterWidth: budgets.preservation.maxRasterWidth, maxRasterHeight: budgets.preservation.maxRasterHeight, maxTotalRasterPixels: budgets.preservation.maxTotalRasterPixels },
  });
  if (outcome.kind !== "BUILT") throw new HarnessSetupError(`governed reference rig did not build at raster ${String(raster)}: ${outcome.kind}: ${"reason" in outcome ? outcome.reason : ""}`);
  return outcome.rig;
}

/** The rig's FINEST pixel edge in mesh-local units: min over views and both image axes of `2 / (|row| * rasterEdge)`; the strictest (smallest) pixel, so a tolerance in pixels never loosens by view choice. */
export function rigFinestPixelSize(rig: geometry.GeometryReferenceRig): number {
  let finest = Infinity;
  for (const view of rig.views) {
    const m = view.clipFromPreparedPosition;
    const rowX = Math.hypot(m[0] ?? 0, m[4] ?? 0, m[8] ?? 0);
    const rowY = Math.hypot(m[1] ?? 0, m[5] ?? 0, m[9] ?? 0);
    if (rowX > 0) finest = Math.min(finest, 2 / (rowX * view.rasterWidth));
    if (rowY > 0) finest = Math.min(finest, 2 / (rowY * view.rasterHeight));
  }
  return finest;
}

/** MEASUREMENT-ONLY gate constraint: a limit no finite measurement can violate. It exists only so every required dimension is always measured; it is never a product limit. */
export function measurementOnlyConstraint(kind: geometry.GeometryPreservationGateCoverageKind): { readonly limit: number; readonly onViolation: "REVIEW_REQUIRED" } {
  if (kind === "SILHOUETTE_XOR_OVER_UNION" || kind === "LOST_SILHOUETTE_RATIO") return { limit: 1, onViolation: "REVIEW_REQUIRED" };
  if (kind === "NORMAL_QUANTIZATION_DEVIATION") return { limit: Math.PI, onViolation: "REVIEW_REQUIRED" };
  return { limit: 1_000_000, onViolation: "REVIEW_REQUIRED" };
}

export function buildMeasurementGatePolicy(input: { readonly attributes: { readonly normal: boolean; readonly texcoord: boolean }; readonly referenceViewCount: number }): { readonly gatePolicy: GatePolicyJson; readonly requiredKinds: readonly geometry.GeometryPreservationGateCoverageKind[] } {
  const tier = { protectUvSeams: true, referenceViewCount: input.referenceViewCount, thinPartPolicyPresent: true, attributeQuantizationRequested: input.attributes };
  const constraints: geometry.FullCoverageConstraintValues = {};
  for (const kind of geometry.findRequiredGateCoverageKinds(tier)) constraints[kind] = measurementOnlyConstraint(kind);
  const outcome = geometry.buildFullCoverageGatePolicy({ tier, constraints, incompleteEvidenceAction: "REVIEW_REQUIRED" });
  if (outcome.kind !== "BUILT") throw new HarnessSetupError(`full-coverage gate policy did not build: ${outcome.code}: ${outcome.reason}`);
  return { gatePolicy: JSON.parse(JSON.stringify(outcome.gatePolicy)) as GatePolicyJson, requiredKinds: outcome.requiredKinds };
}

export function intentById(intentId: string): DIntentCandidate {
  const intent = D_INTENT_CANDIDATES.find((candidate) => candidate.intentId === intentId);
  if (intent === undefined) throw new RangeError(`unknown preservation intent "${intentId}"`);
  return intent;
}

// ---------------------------------------------------------------------------
// Target resolution through the REAL DF-1 resolver
// ---------------------------------------------------------------------------

export function resolveRetention(prepared: DPrepared, spec: Pick<DCandidateSpec, "retention" | "role" | "relevance">): { readonly kind: "TARGET_TRIANGLE_COUNT"; readonly targetTriangleCount: number } | { readonly kind: "NO_REDUCTION_NEEDED" } | { readonly kind: "NOT_RESOLVED" } {
  if (prepared.resolution === null || spec.retention === null) return { kind: "NOT_RESOLVED" };
  const outcome = geometry.resolveGeometryTopologyTarget({ basis: prepared.resolution.basis, tier: "Conservative", role: spec.role, relevance: spec.relevance, policy: probeRetentionPolicy(spec.retention) });
  if (outcome.kind !== "RESOLVED") throw new HarnessSetupError(`DF-1 refused retention ${String(spec.retention)}: ${outcome.code}: ${outcome.reason}`);
  return outcome.record.resolved.kind === "TARGET_TRIANGLE_COUNT" ? { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: outcome.record.resolved.targetTriangleCount } : { kind: "NO_REDUCTION_NEEDED" };
}

// ---------------------------------------------------------------------------
// Tier request / precision-only assembly
// ---------------------------------------------------------------------------

function attributeRequestFor(spec: DCandidateSpec): AttributeRequest | undefined {
  if (spec.normalLevels === undefined && spec.texcoordStep === undefined) return undefined;
  return { ...(spec.normalLevels === undefined ? {} : { normalLevels: spec.normalLevels }), ...(spec.texcoordStep === undefined ? {} : { texcoord: { step: spec.texcoordStep, sets: [0] } }) };
}

export function specTierRequest(prepared: DPrepared, spec: DCandidateSpec, slot: number, targetTriangleCount: number): { readonly request: TierRequest; readonly rig: geometry.GeometryReferenceRig; readonly gateRequiredKinds: readonly string[] } {
  const tier = LADDER_TIER_SLOTS[slot];
  if (tier === undefined) throw new RangeError(`no ladder slot ${String(slot)}`);
  const rig = buildDRig(prepared, spec.raster, spec.relevance, spec.role);
  const intent = intentById(spec.intentId);
  const gate = buildMeasurementGatePolicy({ attributes: { normal: spec.normalLevels !== undefined, texcoord: spec.texcoordStep !== undefined }, referenceViewCount: rig.views.length });
  const attributes = attributeRequestFor(spec);
  const request: TierRequest = {
    tier,
    targetTriangleCount,
    targetError: spec.targetError,
    preservationSimplification: { mode: intent.mode, protectPrimitiveBorders: intent.protectPrimitiveBorders, protectUvSeams: true, attributeWeights: intent.attributeWeights, fallback: intent.fallback },
    preservationValidation: { referenceViews: rig.views, thinPartPolicy: { thinRegionMaxDistancePixels: spec.thin.distancePixels, minimumLostThinPixelsToFlag: spec.thin.minLostPixels }, gatePolicy: gate.gatePolicy },
    ...(spec.positionStep === undefined ? {} : { precisionStep: spec.positionStep }),
    ...(attributes === undefined ? {} : { attributes }),
  };
  return { request, rig, gateRequiredKinds: gate.requiredKinds };
}

// ---------------------------------------------------------------------------
// Row extraction
// ---------------------------------------------------------------------------

type CandidateOutcome = Extract<intake.GeometryCandidateJobOutcome, { readonly state: "CANDIDATE_OUTCOME" }>;

function candidateBuffers(prepared: DPrepared, outcome: CandidateOutcome): { readonly positions: ArrayLike<number>; readonly indices: ArrayLike<number> } | null {
  if (prepared.source === null || !prepared.preparedEqualsSource) return null;
  const precision = outcome.geometryPrecisionOutcome;
  if (precision?.kind === "GENERATED") return { positions: precision.candidate.positions, indices: precision.candidate.indices };
  if (outcome.candidateOutcome.kind === "GENERATED") return { positions: prepared.source.positions, indices: outcome.candidateOutcome.candidate.indices };
  return null;
}

function oracleFor(prepared: DPrepared, buffers: { readonly positions: ArrayLike<number>; readonly indices: ArrayLike<number> } | null): { readonly oracle: DOracleMeasures | null; readonly flipped: number | null; readonly sliver: DSliverMeasures | null } {
  if (prepared.probe === null || prepared.source === null || buffers === null) return { oracle: null, flipped: null, sliver: null };
  const diagonal = prepared.boundsDiagonal;
  if (!(diagonal > 0)) return { oracle: null, flipped: null, sliver: null };
  const result = probeDeviation(prepared.probe, buffers);
  const norm = (value: number): number | null => (Number.isFinite(value) ? sig(value / diagonal) : null);
  const flip = detectOrientationFlipsAgainstSourceVertexNormals(prepared.source.positions, prepared.source.indices, buffers.positions, buffers.indices);
  const quality = summarizeTriangleQuality(buffers.positions, buffers.indices);
  return {
    oracle: { symmetricMax: norm(result.symmetricMax), sourceToCandidateMax: norm(result.sourceToCandidateMax), candidateToSourceMax: norm(result.candidateToSourceMax), sourceToCandidateMean: norm(result.sourceToCandidateMean), samplingDensity: prepared.probe.density },
    flipped: sig(flip.flippedAreaFraction),
    sliver: { triangleCount: quality.triangleCount, exactDegenerateCount: quality.exactDegenerateCount, belowProductionEpsilonCount: quality.belowProductionEpsilonCount, nearSliverCount: quality.nearSliverCount },
  };
}

function gateMeasuresOf(gate: GateEvaluationEvidence | null): DGateMeasures | null {
  if (gate === null) return null;
  return {
    outcomeKind: gate.outcomeKind,
    overallStatus: gate.overallStatus,
    requiredKindsConfigured: gate.coverage === null ? [] : [...gate.coverage.configuredKinds],
    unmeasuredKinds: gate.coverage === null ? [] : [...gate.coverage.unmeasuredKinds],
    measures: gate.measures,
    finalZeroAreaTriangleCount: gate.degeneracyCounts === null ? null : gate.degeneracyCounts.finalZeroAreaTriangleCount,
  };
}

function attributeMeasuresOf(outcome: CandidateOutcome): DAttributeMeasures | null {
  const attribute = outcome.geometryAttributeOutcome;
  if (attribute === undefined) return null;
  if (attribute.kind !== "GENERATED") return { kind: attribute.kind, normalMaxAngularDeviationRadians: null, normalMeanAngularDeviationRadians: null, normalChangedVertexCount: null, texcoordMaxUvDisplacement: null, texcoordIntroducedDegenerateTriangleCount: null, texcoordSourceDegenerateTriangleCount: null };
  const normal = attribute.candidate.normal?.metrics;
  const sets = attribute.candidate.texcoordSets;
  return {
    kind: "GENERATED",
    normalMaxAngularDeviationRadians: normal === undefined ? null : sig(normal.maxAngularDeviationRadians),
    normalMeanAngularDeviationRadians: normal === undefined ? null : sig(normal.meanAngularDeviationRadians),
    normalChangedVertexCount: normal === undefined ? null : normal.changedVertexCount,
    texcoordMaxUvDisplacement: sets.length === 0 ? null : sig(Math.max(...sets.map((set) => set.metrics.maxUvDisplacement))),
    texcoordIntroducedDegenerateTriangleCount: sets.length === 0 ? null : sets.reduce((sum, set) => sum + set.metrics.introducedUvDegenerateTriangleCount, 0),
    texcoordSourceDegenerateTriangleCount: sets.length === 0 ? null : sets.reduce((sum, set) => sum + set.metrics.sourceUvDegenerateTriangleCount, 0),
  };
}

function precisionMeasuresOf(prepared: DPrepared, outcome: CandidateOutcome): DCandidateRow["precision"] {
  const precision = outcome.geometryPrecisionOutcome;
  if (precision === undefined) return null;
  if (precision.kind !== "GENERATED") return { kind: precision.kind, maxPositionDisplacementOverDiagonal: null, changedVertexCount: null };
  const m = precision.candidate.quantizationMetrics;
  return { kind: "GENERATED", maxPositionDisplacementOverDiagonal: prepared.boundsDiagonal > 0 ? sig(m.maxPositionDisplacement / prepared.boundsDiagonal) : null, changedVertexCount: m.changedVertexCount };
}

function emptyRow(prepared: DPrepared, spec: DCandidateSpec, pixelOverDiagonal: number | null, resolvedKind: DCandidateRow["resolvedKind"], reason: string | null): DCandidateRow {
  return {
    fixtureId: prepared.assetId,
    spec,
    pixelOverDiagonal,
    resolvedKind,
    targetTriangleCount: null,
    runState: "NOT_RUN",
    jobState: "NOT_RUN",
    candidateKind: "NOT_APPLICABLE",
    reason,
    preparedTriangleCount: prepared.preparedTriangleCount,
    candidateTriangleCount: null,
    targetReached: null,
    meshoptimizerResultError: null,
    achievedRetention: null,
    oracle: null,
    flippedAreaFraction: null,
    precision: null,
    attribute: null,
    gate: null,
    dataSha256: null,
  };
}

function rowFromTier(prepared: DPrepared, spec: DCandidateSpec, request: TierRequest, result: Parameters<typeof tierLogicalEvidence>[1], rig: geometry.GeometryReferenceRig, targetTriangleCount: number | null): DCandidateRow {
  const common = tierLogicalEvidence(request, result);
  const pixelOverDiagonal = prepared.boundsDiagonal > 0 ? sig(rigFinestPixelSize(rig) / prepared.boundsDiagonal) : null;
  const outcome = result?.state === "RAN" && result.outcome.state === "CANDIDATE_OUTCOME" ? result.outcome : undefined;
  const gate = outcome === undefined ? null : extractGateEvaluation(outcome.preservationEvaluation, rig.viewNames);
  const buffers = outcome === undefined ? null : candidateBuffers(prepared, outcome);
  const { oracle, flipped, sliver } = oracleFor(prepared, buffers);
  const topology = common.topology;
  return {
    fixtureId: prepared.assetId,
    spec,
    pixelOverDiagonal,
    resolvedKind: "TARGET_TRIANGLE_COUNT",
    targetTriangleCount,
    runState: common.runState,
    jobState: common.jobState,
    candidateKind: common.candidateKind,
    reason: common.reason,
    preparedTriangleCount: topology?.preparedTriangleCount ?? prepared.preparedTriangleCount,
    candidateTriangleCount: topology?.candidateTriangleCount ?? null,
    targetReached: topology?.targetReached ?? null,
    meshoptimizerResultError: sigOrNull(topology?.meshoptimizerResultError),
    achievedRetention: topology?.candidateTriangleCount === null || topology === null || topology.preparedTriangleCount === 0 ? null : sig((topology.candidateTriangleCount ?? 0) / topology.preparedTriangleCount),
    oracle,
    flippedAreaFraction: flipped,
    sliver,
    precision: outcome === undefined ? null : precisionMeasuresOf(prepared, outcome),
    attribute: outcome === undefined ? null : attributeMeasuresOf(outcome),
    gate: gateMeasuresOf(gate),
    dataSha256: common.output?.dataSha256 ?? null,
  };
}

// ---------------------------------------------------------------------------
// Runners
// ---------------------------------------------------------------------------

/**
 * Runs simplification specs through the real ladder worker path, three at a time (one ladder = three recipes). A ladder with fewer than three specs is
 * padded with copies of its last spec; the padding results are discarded. Specs the DF-1 resolver turns into NO_REDUCTION_NEEDED run no job and are
 * recorded as such.
 */
export async function runSimplificationSpecs(ctx: MeasureContext, prepared: DPrepared, specs: readonly DCandidateSpec[], log: (line: string) => void = (): void => undefined): Promise<readonly DCandidateRow[]> {
  const rows = new Map<string, DCandidateRow>();
  const runnable: { readonly spec: DCandidateSpec; readonly target: number }[] = [];
  if (prepared.resolution === null) {
    return specs.map((spec) => emptyRow(prepared, spec, null, "NOT_RESOLVED", "exact preparation did not resolve"));
  }
  for (const spec of specs) {
    const resolved = resolveRetention(prepared, spec);
    if (resolved.kind === "TARGET_TRIANGLE_COUNT") runnable.push({ spec, target: resolved.targetTriangleCount });
    else rows.set(spec.specId, emptyRow(prepared, spec, null, resolved.kind, resolved.kind === "NO_REDUCTION_NEEDED" ? "DF-1 resolved NO_REDUCTION_NEEDED" : "retention not resolvable"));
  }
  const eligibility = eligibilityFor(prepared.tc, prepared.mode);
  for (let start = 0; start < runnable.length; start += 3) {
    const chunk = runnable.slice(start, start + 3);
    const padded = [...chunk];
    while (padded.length < 3) padded.push(chunk[chunk.length - 1] as (typeof chunk)[number]);
    const built = padded.map((entry, slot) => ({ entry, ...specTierRequest(prepared, entry.spec, slot, entry.target) }));
    const [first, second, third] = built;
    if (first === undefined || second === undefined || third === undefined) throw new HarnessSetupError("a ladder needs exactly three tiers");
    const assembled = assembleHarnessLadder({ source: prepared.tc.sgInput, runId: `${D_MEASURE_RUN_ID}-s${String(start / 3)}`, target: prepared.target, tiers: [first.request, second.request, third.request], toolchain: ctx.toolchain });
    log(`D ${prepared.assetId} ladder ${String(start / 3 + 1)}/${String(Math.ceil(runnable.length / 3))}`);
    const execution = await runLadder({
      runner: ctx.runner,
      source: prepared.asset.source,
      target: prepared.target,
      assembled,
      eligibility: eligibility === undefined ? undefined : { identity: assembled.identity, eligibility: eligibility.eligibility },
      budgets: prepared.budgets,
      options: { applyToDocument: false },
      expectedPreparedBasis: { preparedTriangleCount: prepared.preparedTriangleCount ?? 0 },
    });
    chunk.forEach((entry, index) => {
      const item = built[index];
      if (item === undefined) return;
      const result = execution.result.tiers.find((tier) => tier.tier === item.request.tier);
      rows.set(entry.spec.specId, rowFromTier(prepared, entry.spec, item.request, result, item.rig, entry.target));
    });
  }
  return specs.map((spec) => rows.get(spec.specId) ?? emptyRow(prepared, spec, null, "NOT_RESOLVED", "no result recorded"));
}

/** Runs one precision-only spec (DI-1: no `SimplifyMesh`; the exact prepared topology is the basis) through the real precision-only worker path. */
export async function runPrecisionOnlySpec(ctx: MeasureContext, prepared: DPrepared, spec: DCandidateSpec, log: (line: string) => void = (): void => undefined): Promise<DCandidateRow> {
  const rig = buildDRig(prepared, spec.raster, spec.relevance, spec.role);
  const pixelOverDiagonal = prepared.boundsDiagonal > 0 ? sig(rigFinestPixelSize(rig) / prepared.boundsDiagonal) : null;
  if (prepared.resolution === null) return emptyRow(prepared, spec, pixelOverDiagonal, "NOT_RESOLVED", "exact preparation did not resolve");
  const gate = buildMeasurementGatePolicy({ attributes: { normal: spec.normalLevels !== undefined, texcoord: spec.texcoordStep !== undefined }, referenceViewCount: rig.views.length });
  const parsed = parsePrecisionOnlyHarnessTier({
    source: prepared.tc.sgInput,
    runId: `${D_MEASURE_RUN_ID}-po`,
    target: prepared.target,
    spec: { ...(spec.positionStep === undefined ? {} : { positionStep: spec.positionStep }), ...(spec.normalLevels === undefined ? {} : { normalLevels: spec.normalLevels }), ...(spec.texcoordStep === undefined ? {} : { texcoordStep: spec.texcoordStep }) },
    rig,
    gatePolicy: gate.gatePolicy,
    toolchain: ctx.toolchain,
  });
  log(`D ${prepared.assetId} precision-only ${spec.specId}`);
  const outcome = await runPrecisionOnlyTier({
    runner: ctx.runner,
    source: prepared.asset.source,
    target: prepared.target,
    parsed,
    toolchain: ctx.toolchain,
    eligibility: eligibilityFor(prepared.tc, prepared.mode),
    budgets: prepared.budgets,
    hasAttributes: spec.normalLevels !== undefined || spec.texcoordStep !== undefined,
    expectedPreparedBasis: prepared.resolution.expectedPreparedBasis,
  });
  const base = emptyRow(prepared, spec, pixelOverDiagonal, "NO_REDUCTION_NEEDED", null);
  if (outcome.state !== "PRECISION_ONLY_OUTCOME") return { ...base, runState: "RAN", jobState: outcome.state, reason: "reason" in outcome ? String(outcome.reason) : null };
  const generated = outcome.geometryPrecisionOutcome?.kind === "GENERATED" ? outcome.geometryPrecisionOutcome.candidate : undefined;
  const buffers = generated === undefined || prepared.source === null || !prepared.preparedEqualsSource ? null : { positions: generated.positions, indices: generated.indices };
  const { oracle, flipped, sliver } = oracleFor(prepared, buffers);
  const gateEvidence = extractGateEvaluation(outcome.preservationEvaluation, rig.viewNames);
  const attribute = outcome.geometryAttributeOutcome;
  const attributeMeasures: DAttributeMeasures | null =
    attribute === undefined
      ? null
      : attribute.kind !== "GENERATED"
        ? { kind: attribute.kind, normalMaxAngularDeviationRadians: null, normalMeanAngularDeviationRadians: null, normalChangedVertexCount: null, texcoordMaxUvDisplacement: null, texcoordIntroducedDegenerateTriangleCount: null, texcoordSourceDegenerateTriangleCount: null }
        : {
            kind: "GENERATED",
            normalMaxAngularDeviationRadians: attribute.candidate.normal === undefined ? null : sig(attribute.candidate.normal.metrics.maxAngularDeviationRadians),
            normalMeanAngularDeviationRadians: attribute.candidate.normal === undefined ? null : sig(attribute.candidate.normal.metrics.meanAngularDeviationRadians),
            normalChangedVertexCount: attribute.candidate.normal === undefined ? null : attribute.candidate.normal.metrics.changedVertexCount,
            texcoordMaxUvDisplacement: attribute.candidate.texcoordSets.length === 0 ? null : sig(Math.max(...attribute.candidate.texcoordSets.map((set) => set.metrics.maxUvDisplacement))),
            texcoordIntroducedDegenerateTriangleCount: attribute.candidate.texcoordSets.length === 0 ? null : attribute.candidate.texcoordSets.reduce((sum, set) => sum + set.metrics.introducedUvDegenerateTriangleCount, 0),
            texcoordSourceDegenerateTriangleCount: attribute.candidate.texcoordSets.length === 0 ? null : attribute.candidate.texcoordSets.reduce((sum, set) => sum + set.metrics.sourceUvDegenerateTriangleCount, 0),
          };
  const stage = outcome.topologyStage;
  return {
    ...base,
    runState: "RAN",
    jobState: outcome.state,
    candidateKind: generated === undefined ? "NOT_GENERATED" : "GENERATED",
    reason: null,
    preparedTriangleCount: stage.kind === "NO_TOPOLOGY_REDUCTION" ? stage.preparedTriangleCount : prepared.preparedTriangleCount,
    candidateTriangleCount: stage.kind === "NO_TOPOLOGY_REDUCTION" ? stage.preparedTriangleCount : null,
    oracle,
    flippedAreaFraction: flipped,
    sliver,
    precision: outcome.geometryPrecisionOutcome === undefined ? null : generated === undefined ? { kind: outcome.geometryPrecisionOutcome.kind, maxPositionDisplacementOverDiagonal: null, changedVertexCount: null } : { kind: "GENERATED", maxPositionDisplacementOverDiagonal: prepared.boundsDiagonal > 0 ? sig(generated.quantizationMetrics.maxPositionDisplacement / prepared.boundsDiagonal) : null, changedVertexCount: generated.quantizationMetrics.changedVertexCount },
    attribute: attributeMeasures,
    gate: gateMeasuresOf(gateEvidence),
    dataSha256: null,
  };
}

/** Marker so unused-import linting stays honest for the contracts / projectDomain re-exports this module may need in later experiments. */
export const D_MEASURE_CORE_IMPORTS = { contracts, projectDomain, boundsOfPositions } as const;
