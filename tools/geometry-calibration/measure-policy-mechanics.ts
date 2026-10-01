/**
 * RSP-6G-C policy-mechanics evidence (`geometry:policy-mechanics`, CLI `--policy-mechanics`).
 *
 * A SEPARATE, additive measurement beside RSP-6G-A's M1-M9 and RSP-6G-B's completeness evidence. It exercises, through the SAME built production
 * job/worker path the rest of the harness uses (real `node:worker_threads` workers; nothing mocked, nothing re-implemented, no production behavior
 * changed), the mechanics RSP-6G-C added:
 *
 *   RIG            the Geometry Preservation Reference View Rig: the governed ten views for every relevance, rebuilt twice and compared.
 *   GATE           the full-coverage gate: for each asset x variant (topology only / position step / position step + NORMAL + TEXCOORD quantization)
 *                  x TEST-ONLY limit profile (LOOSE / STRICT), the REAL production builder supplies the policy, DF-1 supplies the targets, and the
 *                  evaluator's `gateCoverage` (configured / evaluated / unmeasured) and every gate-compared measure are recorded.
 *   DF1_BASIS      DF-1 ratification: targets resolved from the EXACT RSP-6B prepared triangle count, contrasted with the inspection estimate; a
 *                  candidate run bound to that exact basis MATCHES, a run bound to a WRONG basis fails closed with `PREPARED_BASIS_MISMATCH`.
 *   NO_REDUCTION   `NO_REDUCTION_NEEDED` resolutions: with a precision request they become a precision-only tier (DI-1: no `SimplifyMesh`, the
 *                  simplifier is never invoked, topology unchanged); without one nothing is dispatched.
 *
 * It also records EVIDENCE-ONLY orientation-flip and sliver diagnostics (`orientation-sliver.ts`); those are NOT gate keys.
 *
 * EVIDENCE ONLY: every number is a TEST-ONLY mechanics value (see `POLICY_MECHANICS_TEST_ONLY_STATEMENT`). Nothing here is a product default, tier,
 * calibrated limit or recommendation; nothing selects, ranks, recommends or adopts a candidate. The RSP-6G-A report schema, the corpus manifest and
 * the test-only grid are untouched.
 */
import { roundDerived, sha256OfCanonicalJson, sha256OfTypedArray } from "./canonical-json.ts";
import { geometry, intake } from "./built-packages.ts";
import { buildCorpusAsset, findCorpusEntry, type BuiltCorpusAsset } from "./corpus.ts";
import { tierLogicalEvidence, type EligibilityMode } from "./evidence.ts";
import { buildSource, primitiveFromMesh, sourceDigest } from "./gltf-source.ts";
import { LOGICAL_ROUNDING_DECIMALS, POLICY_MECHANICS_EVIDENCE_VERSION, POLICY_MECHANICS_TEST_ONLY_STATEMENT } from "./harness-version.ts";
import { runLadder, type LadderExecution } from "./jobs.ts";
import { buildTargetContext, eligibilityFor, type MeasureContext, type TargetContext } from "./measure-asset.ts";
import { torus, type MeshData } from "./mesh-generators.ts";
import {
  compareSliverTransitionsByIndex,
  detectOrientationFlipsAgainstSourceVertexNormals,
  detectOrientationFlipsBySharedIndexStream,
  ORIENTATION_SLIVER_EVIDENCE_STATEMENT,
  ORIENTATION_SLIVER_EVIDENCE_VERSION,
  summarizeTriangleQuality,
  TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD,
  type OrientationFlipEvidence,
  type SliverSummary,
} from "./orientation-sliver.ts";
import {
  buildPolicyMechanicsRig,
  buildPolicyMechanicsGatePolicy,
  buildPolicyMechanicsTierRequests,
  LIMIT_PROFILES,
  parsePrecisionOnlyHarnessTier,
  policyMechanicsBudgets,
  POLICY_MECHANICS_ATTRIBUTE_GRID,
  POLICY_MECHANICS_MAX_REFERENCE_VIEW_COUNT,
  POLICY_MECHANICS_NO_REDUCTION_POLICY,
  POLICY_MECHANICS_POSITION_STEP_DIAGONAL_FRACTION,
  POLICY_MECHANICS_RASTER_POLICY,
  POLICY_MECHANICS_RELEVANCE,
  POLICY_MECHANICS_RETENTION_POLICY,
  POLICY_MECHANICS_ROLE,
  POLICY_MECHANICS_THIN_PART_POLICY,
  runPrecisionOnlyTier,
  testOnlyGateConstraint,
  type LimitProfile,
  type PolicyMechanicsAttributeRequest,
  type PolicyMechanicsGatePolicy,
} from "./policy-mechanics-recipes.ts";
import {
  buildPolicyMechanicsSummary,
  computeObliqueSensitivity,
  extractGateEvaluation,
  GAP_PROBE_PROFILE,
  resolutionEvidence,
  rigViewsSha256,
  TEST_ONLY_MATERIAL_FLIPPED_AREA_FRACTION,
  TEST_ONLY_MATERIAL_TRIANGLE_FRACTION,
  type BasisCheckLabel,
  type Df1CaseLogical,
  type Df1TierLogical,
  type GateCaseLogical,
  type GateEvaluationEvidence,
  type GateTierLogical,
  type GateVariant,
  type NoReductionCaseLogical,
  type PolicyMechanicsLogical,
  type PrecisionOnlyRunLogical,
  type RigCaseLogical,
  type SourceOrientationSliverEvidence,
  type TargetListEntry,
  type TierOrientationSliverEvidence,
} from "./policy-mechanics-evidence.ts";
import { assembleHarnessLadder, HarnessSetupError, LADDER_TIER_SLOTS, type LadderTier, type PrimitiveTarget, type TierRequest } from "./recipes.ts";
import { primitiveGeometryBuffers, type PrimitiveGeometryBuffers } from "./source-facts.ts";

const round = (value: number): number => roundDerived(value, LOGICAL_ROUNDING_DECIMALS);

/** Constant run id embedded in every policy-mechanics recipe id (see `POLICY_MECHANICS_RUN_ID`). */
export { POLICY_MECHANICS_RUN_ID } from "./policy-mechanics-recipes.ts";

// ---------------------------------------------------------------------------
// TEST-ONLY asset sets (never product numbers)
// ---------------------------------------------------------------------------

/** Assets every profile measures (all carry POSITION, NORMAL and TEXCOORD_0, so every gate kind can be required). */
export const POLICY_MECHANICS_SMOKE_ASSETS: readonly string[] = ["L0-lowpoly-sphere-64", "L0-normalmap-tangents-sphere", "L1-sphere-welded-1k"];

/**
 * A derived thin wire loop WITH NORMAL and TEXCOORD_0 (the corpus' `L1-wire-loop-thin-2k` is welded and has no UVs, so the full-coverage gate can never
 * be required for it: that asset demonstrates the PRESERVATION_INPUT_UNAVAILABLE fail-closed path, this one measures thin-part and oblique sensitivity).
 */
export const POLICY_MECHANICS_THIN_WIRE_UV_ASSET_ID = "DERIVED-wire-loop-thin-uv" as const;

/** Extra assets the `standard` / `extended` profiles add (thin parts, UV seams, a larger normal-mapped sphere). */
export const POLICY_MECHANICS_STANDARD_EXTRA_ASSETS: readonly string[] = ["L1-wire-loop-thin-2k", POLICY_MECHANICS_THIN_WIRE_UV_ASSET_ID, "L1-blade-thin-2k", "L1-sphere-uv-seam-5k", "L1-normalmap-welded-sphere-5k"];

/** DF-1 cases: an asset whose exact prepared count differs from the inspection count, an unreferenced-vertex asset, and a control where they agree. */
export const POLICY_MECHANICS_DF1_ASSETS: readonly string[] = ["L0-degenerate-triangles-cube", "L0-unreferenced-vertex-sphere", "L0-lowpoly-sphere-64"];

/** NO_REDUCTION_NEEDED / precision-only cases (plus the derived one-triangle asset). */
export const POLICY_MECHANICS_NO_REDUCTION_ASSETS: readonly string[] = ["L0-lowpoly-sphere-64", "L0-normalmap-tangents-sphere"];

export const POLICY_MECHANICS_ONE_TRIANGLE_ASSET_ID = "NRN-one-triangle" as const;

export const POLICY_MECHANICS_RELEVANCES: readonly geometry.GeometryRelevanceHint[] = ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"];

const GATE_VARIANTS: readonly GateVariant[] = ["TOPOLOGY_ONLY", "POSITION_STEP", "POSITION_STEP_ATTRIBUTES"];
const VARIANT_CODES: Readonly<Record<GateVariant, string>> = { TOPOLOGY_ONLY: "to", POSITION_STEP: "ps", POSITION_STEP_ATTRIBUTES: "pa" };
const PROFILE_CODES: Readonly<Record<LimitProfile, string>> = { LOOSE: "l", MODERATE: "m", STRICT: "s" };
/** The precision-only tier runs on this slot (Balanced); the TEST-ONLY attribute grid value for that slot is used. */
const PRECISION_ONLY_SLOT = 1;

const targetKeyOf = (assetId: string, target: PrimitiveTarget): string => `${assetId}#m${String(target.meshIndex)}p${String(target.primitiveIndex)}`;

const variantAttributes = (variant: GateVariant): PolicyMechanicsAttributeRequest => (variant === "POSITION_STEP_ATTRIBUTES" ? { normal: true, texcoord: true } : { normal: false, texcoord: false });

// ---------------------------------------------------------------------------
// Prepared case (one inspection + one exact preparation per asset)
// ---------------------------------------------------------------------------

type PreparationPayload = Parameters<typeof intake.startGeometryPreparationJob>[0]["payload"];
type ExactResolution = intake.GeometryExactPreparationResolutionOutcome;
type ResolvedExact = Extract<ExactResolution, { readonly kind: "RESOLVED" }>;
type LadderTierResult = LadderExecution["result"]["tiers"][number];

interface PreparedCase {
  readonly asset: BuiltCorpusAsset;
  readonly target: PrimitiveTarget;
  readonly tc: TargetContext;
  readonly mode: EligibilityMode;
  readonly budgets: ReturnType<typeof policyMechanicsBudgets>;
  readonly source: PrimitiveGeometryBuffers | null;
}

async function prepareCase(ctx: MeasureContext, asset: BuiltCorpusAsset, log: (line: string) => void): Promise<PreparedCase> {
  const target = asset.entry.targets[0];
  if (target === undefined) throw new HarnessSetupError(`corpus entry ${asset.entry.id} has no target`);
  log(`C inspect ${targetKeyOf(asset.entry.id, target)}`);
  const tc = await buildTargetContext(ctx, asset, target);
  let source: PrimitiveGeometryBuffers | null = null;
  try {
    source = primitiveGeometryBuffers(asset.source, target);
  } catch {
    source = null;
  }
  return { asset, target, tc, mode: tc.inspection.eligibilityStatus === "ELIGIBLE" ? "HONEST" : "HARNESS_ASSERTED_ELIGIBLE", budgets: policyMechanicsBudgets(asset.source.counts), source };
}

/** DF-1: resolves every tier's target from the EXACT RSP-6B preparation of the governed primitive (the REAL production resolver and preparation job). */
async function resolveExact(ctx: MeasureContext, prepared: PreparedCase, policy: geometry.GeometryTargetResolutionPolicy): Promise<ExactResolution> {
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
  return intake.resolveGeometryTargetsFromExactPreparation({ runner: ctx.runner, preparationPayload, role: POLICY_MECHANICS_ROLE, relevance: POLICY_MECHANICS_RELEVANCE, policy, timeoutMs: budgets.timeoutMsPerJob });
}

// ---------------------------------------------------------------------------
// Buffers, orientation and sliver (evidence only)
// ---------------------------------------------------------------------------

function sameIndexStream(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

function roundSliver(summary: SliverSummary): SliverSummary {
  return { ...summary, minimumQuality: summary.minimumQuality === null ? null : round(summary.minimumQuality) };
}

function roundFlip(evidence: OrientationFlipEvidence): OrientationFlipEvidence {
  return { ...evidence, flippedAreaFraction: round(evidence.flippedAreaFraction) };
}

interface PreparationFacts {
  readonly mutationApplied: boolean;
  readonly appliedRepairKinds: readonly unknown[];
  readonly preparationResult: { readonly metrics: { readonly triangleCountAfter?: number | undefined; readonly vertexCountAfter: number } };
}

/** The decoded source buffers ARE the prepared buffers only when RSP-6B applied no repair and the counts are unchanged. */
function preparationLeftSourceUnchanged(outcomes: readonly PreparationFacts[], source: PrimitiveGeometryBuffers | null): boolean {
  if (source === null || outcomes.length === 0) return false;
  return outcomes.every(
    (outcome) =>
      !outcome.mutationApplied &&
      outcome.appliedRepairKinds.length === 0 &&
      outcome.preparationResult.metrics.triangleCountAfter === source.indices.length / 3 &&
      outcome.preparationResult.metrics.vertexCountAfter === source.positions.length / 3,
  );
}

function sourceEvidence(source: PrimitiveGeometryBuffers | null, preparedEqualsSource: boolean): SourceOrientationSliverEvidence | null {
  if (source === null) return null;
  return { sliver: roundSliver(summarizeTriangleQuality(source.positions, source.indices)), preparedEqualsSource };
}

function tierOrientationSliver(input: { readonly source: PrimitiveGeometryBuffers; readonly sourceSliver: SliverSummary; readonly candidate: { readonly positions: ArrayLike<number>; readonly indices: ArrayLike<number> }; readonly gate: GateEvaluationEvidence | null }): TierOrientationSliverEvidence {
  const { source, candidate } = input;
  const same = sameIndexStream(source.indices, candidate.indices);
  const candidateSliver = roundSliver(summarizeTriangleQuality(candidate.positions, candidate.indices));
  const orientation = roundFlip(same ? detectOrientationFlipsBySharedIndexStream(source.positions, source.indices, candidate.positions, candidate.indices) : detectOrientationFlipsAgainstSourceVertexNormals(source.positions, source.indices, candidate.positions, candidate.indices));
  const worse = (summary: SliverSummary): number => summary.nearSliverCount + summary.exactDegenerateCount + summary.belowProductionEpsilonCount;
  const productionFinal = input.gate?.degeneracyCounts?.finalZeroAreaTriangleCount ?? null;
  return {
    candidateIndexStream: same ? "SAME_AS_SOURCE" : "SIMPLIFIED",
    candidate: candidateSliver,
    orientation,
    transitions: same ? compareSliverTransitionsByIndex(source.positions, candidate.positions, source.indices) : null,
    productionFinalZeroAreaTriangleCount: productionFinal,
    zeroAreaCountsAgree: productionFinal === null ? null : candidateSliver.productionComparableZeroAreaCount === productionFinal,
    nearSliverOrWorseIncrease: Math.max(0, worse(candidateSliver) - worse(input.sourceSliver)),
  };
}

const basisLabel = (check: ReturnType<typeof intake.checkGeometryCandidateOutcomeAgainstResolutionBasis>): BasisCheckLabel => check.kind;

// ---------------------------------------------------------------------------
// Governed rig
// ---------------------------------------------------------------------------

function rigCasesFor(prepared: PreparedCase): readonly RigCaseLogical[] {
  const { asset, target, tc, budgets } = prepared;
  const bounds = { min: tc.bounds.min, max: tc.bounds.max };
  return POLICY_MECHANICS_RELEVANCES.map((relevance): RigCaseLogical => {
    const caseId = `rig/${targetKeyOf(asset.entry.id, target)}/${relevance}`;
    const base = { caseId, assetId: asset.entry.id, relevance, role: POLICY_MECHANICS_ROLE, boundsDiagonal: Number(tc.bounds.diagonal.toPrecision(9)) };
    try {
      const first = buildPolicyMechanicsRig({ bounds, relevance, budgets });
      const second = buildPolicyMechanicsRig({ bounds, relevance, budgets });
      const digest = rigViewsSha256(first.views);
      return {
        ...base,
        outcomeKind: "BUILT",
        rigVersion: first.rigVersion,
        viewIdPrefix: first.viewIdPrefix,
        projection: first.projection,
        framingMarginFraction: first.framingMarginFraction,
        matrixSignificantDigits: first.matrixSignificantDigits,
        rasterRule: first.rasterRule,
        rasterWidth: first.rasterSize.width,
        rasterHeight: first.rasterSize.height,
        viewCount: first.views.length,
        viewNames: first.viewNames,
        viewsSha256: digest,
        rebuildEqual: digest === rigViewsSha256(second.views),
      };
    } catch (error) {
      if (!(error instanceof HarnessSetupError)) throw error;
      return { ...base, outcomeKind: "NOT_BUILT", rigVersion: null, viewIdPrefix: null, projection: null, framingMarginFraction: null, matrixSignificantDigits: null, rasterRule: null, rasterWidth: null, rasterHeight: null, viewCount: 0, viewNames: [], viewsSha256: null, rebuildEqual: false };
    }
  });
}

// ---------------------------------------------------------------------------
// Gate ladder execution (shared by GATE and DF1_BASIS cases)
// ---------------------------------------------------------------------------

interface GateLadderSpec {
  readonly slug: string;
  readonly prepared: PreparedCase;
  readonly resolution: ResolvedExact;
  readonly variant: GateVariant;
  readonly profile: LimitProfile;
  /** The prepared triangle count the worker must prove it prepared (the exact count for a bound run, a wrong one for the fail-closed proof). */
  readonly expectedPreparedTriangleCount: number;
}

interface GateLadderRun {
  readonly execution: LadderExecution;
  readonly tiers: readonly [TierRequest, TierRequest, TierRequest];
  readonly rig: geometry.GeometryReferenceRig;
  readonly gate: PolicyMechanicsGatePolicy;
}

async function executeGateLadder(ctx: MeasureContext, spec: GateLadderSpec): Promise<GateLadderRun> {
  const { prepared, resolution, variant, profile } = spec;
  const { asset, target, tc, budgets } = prepared;
  const rig = buildPolicyMechanicsRig({ bounds: { min: tc.bounds.min, max: tc.bounds.max }, relevance: POLICY_MECHANICS_RELEVANCE, budgets });
  const attributes = variantAttributes(variant);
  const gate = buildPolicyMechanicsGatePolicy({ attributeQuantizationRequested: attributes, referenceViewCount: rig.views.length, limitProfile: profile });
  const targetFor = (tier: LadderTier): number => {
    const record = resolution.recordsByTier[tier];
    if (record.resolved.kind !== "TARGET_TRIANGLE_COUNT") throw new HarnessSetupError(`${tc.sgInput.assetId}: tier ${tier} resolved to ${record.resolved.kind}; a gate ladder needs a simplification target on every tier`);
    return record.resolved.targetTriangleCount;
  };
  const tiers = buildPolicyMechanicsTierRequests({
    targets: [targetFor("Conservative"), targetFor("Balanced"), targetFor("Aggressive")],
    rig,
    gate,
    attributes,
    ...(variant === "TOPOLOGY_ONLY" ? {} : { precisionStep: Number((tc.bounds.diagonal * POLICY_MECHANICS_POSITION_STEP_DIAGONAL_FRACTION).toPrecision(9)) }),
  });
  const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: `${ctx.runId}-${spec.slug}`, target, tiers, toolchain: ctx.toolchain });
  const eligibility = eligibilityFor(tc, prepared.mode);
  const eligibilityForRun = eligibility === undefined ? undefined : { identity: assembled.identity, eligibility: eligibility.eligibility };
  const execution = await runLadder({
    runner: ctx.runner,
    source: asset.source,
    target,
    assembled,
    eligibility: eligibilityForRun,
    budgets,
    options: { applyToDocument: false },
    expectedPreparedBasis: { preparedTriangleCount: spec.expectedPreparedTriangleCount },
  });
  return { execution, tiers, rig, gate };
}

function tierResultOf(run: GateLadderRun, tier: LadderTier): LadderTierResult | undefined {
  return run.execution.result.tiers.find((entry) => entry.tier === tier);
}

function ranCandidateOutcomes(run: GateLadderRun): readonly Extract<intake.GeometryCandidateJobOutcome, { readonly state: "CANDIDATE_OUTCOME" }>[] {
  return run.execution.result.tiers.flatMap((entry) => (entry.state === "RAN" && entry.outcome.state === "CANDIDATE_OUTCOME" ? [entry.outcome] : []));
}

function gateTiersLogical(run: GateLadderRun, resolution: ResolvedExact, prepared: PreparedCase, preparedEqualsSource: boolean): readonly GateTierLogical[] {
  const { source } = prepared;
  const sourceSliver = source === null ? null : roundSliver(summarizeTriangleQuality(source.positions, source.indices));
  return run.tiers.map((request): GateTierLogical => {
    const result = tierResultOf(run, request.tier);
    const common = tierLogicalEvidence(request, result);
    const record = resolution.recordsByTier[request.tier];
    const outcome = result?.state === "RAN" ? result.outcome : undefined;
    const candidate = outcome?.state === "CANDIDATE_OUTCOME" ? outcome : undefined;
    const gate = candidate === undefined ? null : extractGateEvaluation(candidate.preservationEvaluation, run.rig.viewNames);
    const precision = candidate?.geometryPrecisionOutcome;
    let buffers: { readonly positions: ArrayLike<number>; readonly indices: ArrayLike<number> } | null = null;
    if (candidate !== undefined && source !== null) {
      if (precision?.kind === "GENERATED") buffers = { positions: precision.candidate.positions, indices: precision.candidate.indices };
      else if (candidate.candidateOutcome.kind === "GENERATED") buffers = { positions: source.positions, indices: candidate.candidateOutcome.candidate.indices };
    }
    const orientationSliver = preparedEqualsSource && source !== null && sourceSliver !== null && buffers !== null ? tierOrientationSliver({ source, sourceSliver, candidate: buffers, gate }) : null;
    return {
      tier: request.tier,
      resolution: resolutionEvidence(record),
      runState: common.runState,
      jobState: common.jobState,
      candidateKind: common.candidateKind,
      reason: common.reason,
      basisCheck: outcome === undefined ? "NOT_APPLICABLE" : basisLabel(intake.checkGeometryCandidateOutcomeAgainstResolutionBasis(record, outcome)),
      preparedTriangleCount: common.topology?.preparedTriangleCount ?? null,
      candidateTriangleCount: common.topology?.candidateTriangleCount ?? null,
      precisionKind: common.precision?.kind ?? null,
      attributeKind: candidate?.geometryAttributeOutcome?.kind ?? null,
      tangentRepairKind: common.tangent?.kind ?? null,
      dataSha256: common.output?.dataSha256 ?? null,
      gate,
      oblique: gate === null ? null : computeObliqueSensitivity(gate),
      orientationSliver,
    };
  });
}

async function runGateCase(ctx: MeasureContext, prepared: PreparedCase, resolution: ResolvedExact, variant: GateVariant, profile: LimitProfile, log: (line: string) => void): Promise<GateCaseLogical> {
  const { asset, target, tc } = prepared;
  const caseId = `gate/${targetKeyOf(asset.entry.id, target)}/${variant}/${profile}`;
  log(`C ${caseId}`);
  const run = await executeGateLadder(ctx, { slug: `${VARIANT_CODES[variant]}-${PROFILE_CODES[profile]}`, prepared, resolution, variant, profile, expectedPreparedTriangleCount: resolution.expectedPreparedBasis.preparedTriangleCount });
  const preparedEqualsSource = preparationLeftSourceUnchanged(ranCandidateOutcomes(run), prepared.source);
  return {
    caseId,
    assetId: asset.entry.id,
    target,
    sourceSha256: asset.digest,
    sourceSha256AfterMeasurement: sourceDigest(asset.source),
    attributeSemantics: tc.attributes,
    honestEligibility: tc.inspection.eligibilityStatus,
    eligibilityMode: prepared.mode,
    variant,
    limitProfile: profile,
    requiredKinds: run.gate.requiredKinds,
    relevance: POLICY_MECHANICS_RELEVANCE,
    basis: { preparedTriangleCount: resolution.basis.preparedTriangleCount, preparationEvidenceIdentity: resolution.basis.preparationEvidenceIdentity },
    source: sourceEvidence(prepared.source, preparedEqualsSource),
    tiers: gateTiersLogical(run, resolution, prepared, preparedEqualsSource),
  };
}

/** The variants an asset can carry: attributes need NORMAL and TEXCOORD_0. */
function variantsFor(tc: TargetContext): readonly GateVariant[] {
  const hasAttributes = tc.attributes.includes("NORMAL") && tc.attributes.includes("TEXCOORD_0");
  return GATE_VARIANTS.filter((variant) => variant !== "POSITION_STEP_ATTRIBUTES" || hasAttributes);
}

// ---------------------------------------------------------------------------
// DF-1 basis cases
// ---------------------------------------------------------------------------

const targetEntry = (record: geometry.GeometryTargetResolutionRecord): TargetListEntry => ({
  tier: record.tier,
  resolvedKind: record.resolved.kind,
  targetTriangleCount: record.resolved.kind === "TARGET_TRIANGLE_COUNT" ? record.resolved.targetTriangleCount : null,
});

function df1TiersOf(run: GateLadderRun, resolution: ResolvedExact): readonly Df1TierLogical[] {
  return run.tiers.map((request): Df1TierLogical => {
    const result = tierResultOf(run, request.tier);
    const common = tierLogicalEvidence(request, result);
    const outcome = result?.state === "RAN" ? result.outcome : undefined;
    const check = outcome === undefined ? undefined : intake.checkGeometryCandidateOutcomeAgainstResolutionBasis(resolution.recordsByTier[request.tier], outcome);
    return {
      tier: request.tier,
      runState: common.runState,
      jobState: common.jobState,
      basisCheck: check === undefined ? "NOT_APPLICABLE" : check.kind,
      standing: check?.kind === "MISMATCH" ? { ...check.standing } : null,
    };
  });
}

async function runDf1Case(ctx: MeasureContext, prepared: PreparedCase, log: (line: string) => void): Promise<Df1CaseLogical> {
  const { asset, target, tc } = prepared;
  const caseId = `df1/${targetKeyOf(asset.entry.id, target)}`;
  log(`C ${caseId}`);
  const resolution = await resolveExact(ctx, prepared, POLICY_MECHANICS_RETENTION_POLICY);
  const head = { caseId, assetId: asset.entry.id, target, sourceSha256: asset.digest, honestEligibility: tc.inspection.eligibilityStatus, eligibilityMode: prepared.mode, inspectionTriangleCount: tc.inspection.triangleCount };
  if (resolution.kind !== "RESOLVED") {
    return {
      ...head,
      sourceSha256AfterMeasurement: sourceDigest(asset.source),
      preparedTriangleCount: null,
      differsFromInspection: null,
      preparationEvidenceIdentity: null,
      resolutionKind: resolution.kind === "PREPARATION_UNAVAILABLE" ? `${resolution.kind}:${resolution.preparationState}` : resolution.kind,
      exactBasisTargets: [],
      inspectionEstimateTargets: [],
      targetsDifferFromInspectionEstimate: null,
      exactBasisRun: null,
      wrongBasisRun: null,
    };
  }
  const exactBasisTargets = LADDER_TIER_SLOTS.map((tier) => targetEntry(resolution.recordsByTier[tier]));
  const preparedTriangleCount = resolution.basis.preparedTriangleCount;

  // CONTRAST ONLY: the same PURE resolver fed the inspection estimate DF-1 forbids using.
  const inspectionCount = tc.inspection.triangleCount;
  const inspectionEstimateTargets: TargetListEntry[] = [];
  if (inspectionCount !== null && Number.isInteger(inspectionCount) && inspectionCount > 0) {
    for (const tier of LADDER_TIER_SLOTS) {
      const contrast = geometry.resolveGeometryTopologyTarget({
        basis: { identity: tc.identity, preparedTriangleCount: inspectionCount, preparationEvidenceIdentity: "INSPECTION_ESTIMATE_CONTRAST_ONLY" },
        tier,
        role: POLICY_MECHANICS_ROLE,
        relevance: POLICY_MECHANICS_RELEVANCE,
        policy: POLICY_MECHANICS_RETENTION_POLICY,
      });
      if (contrast.kind === "RESOLVED") inspectionEstimateTargets.push(targetEntry(contrast.record));
    }
  }

  const canRun = exactBasisTargets.every((entry) => entry.resolvedKind === "TARGET_TRIANGLE_COUNT");
  let exactBasisRun: Df1CaseLogical["exactBasisRun"] = null;
  let wrongBasisRun: Df1CaseLogical["wrongBasisRun"] = null;
  if (canRun) {
    const exact = await executeGateLadder(ctx, { slug: "df1-ok", prepared, resolution, variant: "TOPOLOGY_ONLY", profile: "LOOSE", expectedPreparedTriangleCount: preparedTriangleCount });
    const exactTiers = df1TiersOf(exact, resolution);
    exactBasisRun = { tiers: exactTiers, allMatch: exactTiers.every((entry) => entry.basisCheck === "MATCH") };
    const injected = preparedTriangleCount + 1;
    const wrong = await executeGateLadder(ctx, { slug: "df1-bad", prepared, resolution, variant: "TOPOLOGY_ONLY", profile: "LOOSE", expectedPreparedTriangleCount: injected });
    const wrongTiers = df1TiersOf(wrong, resolution);
    const first = wrongTiers[0];
    wrongBasisRun = {
      injectedPreparedTriangleCount: injected,
      tiers: wrongTiers,
      firstTierFailedClosed: first !== undefined && first.basisCheck === "MISMATCH" && first.standing?.reasonCode === "PREPARED_BASIS_MISMATCH" && first.standing.field === "PREPARED_TRIANGLE_COUNT",
      laterTiersNotRun: wrongTiers.slice(1).every((entry) => entry.runState === "NOT_RUN"),
    };
  }
  return {
    ...head,
    sourceSha256AfterMeasurement: sourceDigest(asset.source),
    preparedTriangleCount,
    differsFromInspection: inspectionCount === null ? null : inspectionCount !== preparedTriangleCount,
    preparationEvidenceIdentity: resolution.basis.preparationEvidenceIdentity,
    resolutionKind: "RESOLVED",
    exactBasisTargets,
    inspectionEstimateTargets,
    targetsDifferFromInspectionEstimate: inspectionEstimateTargets.length === exactBasisTargets.length ? inspectionEstimateTargets.some((entry, index) => entry.targetTriangleCount !== exactBasisTargets[index]?.targetTriangleCount) : null,
    exactBasisRun,
    wrongBasisRun,
  };
}

// ---------------------------------------------------------------------------
// NO_REDUCTION_NEEDED and precision-only (DI-1)
// ---------------------------------------------------------------------------

async function runPrecisionOnlyCase(ctx: MeasureContext, prepared: PreparedCase, resolution: ResolvedExact, variant: GateVariant, profile: LimitProfile): Promise<PrecisionOnlyRunLogical> {
  const { asset, target, tc, budgets, source } = prepared;
  const tier = LADDER_TIER_SLOTS[PRECISION_ONLY_SLOT];
  if (tier === undefined) throw new HarnessSetupError("no precision-only slot");
  const record = resolution.recordsByTier[tier];
  const rig = buildPolicyMechanicsRig({ bounds: { min: tc.bounds.min, max: tc.bounds.max }, relevance: POLICY_MECHANICS_RELEVANCE, budgets });
  const attributes = variantAttributes(variant);
  const gate = buildPolicyMechanicsGatePolicy({ attributeQuantizationRequested: attributes, referenceViewCount: rig.views.length, limitProfile: profile });
  const positionStep = Number((tc.bounds.diagonal * POLICY_MECHANICS_POSITION_STEP_DIAGONAL_FRACTION).toPrecision(9));
  const normalLevels = POLICY_MECHANICS_ATTRIBUTE_GRID.normalLevels[PRECISION_ONLY_SLOT];
  const texcoordStep = POLICY_MECHANICS_ATTRIBUTE_GRID.texcoordSteps[PRECISION_ONLY_SLOT];
  const parsed = parsePrecisionOnlyHarnessTier({
    source: tc.sgInput,
    runId: `${ctx.runId}-nrn-${VARIANT_CODES[variant]}-${PROFILE_CODES[profile]}`,
    target,
    spec: { positionStep, ...(attributes.normal ? { normalLevels } : {}), ...(attributes.texcoord ? { texcoordStep } : {}) },
    rig,
    gatePolicy: gate.gatePolicy,
    toolchain: ctx.toolchain,
  });
  const outcome = await runPrecisionOnlyTier({
    runner: ctx.runner,
    source: asset.source,
    target,
    parsed,
    toolchain: ctx.toolchain,
    eligibility: eligibilityFor(tc, prepared.mode),
    budgets,
    hasAttributes: attributes.normal || attributes.texcoord,
    expectedPreparedBasis: resolution.expectedPreparedBasis,
  });
  const head = { tier, variant, limitProfile: profile, requiredKinds: gate.requiredKinds, jobState: outcome.state, basisCheck: basisLabel(intake.checkGeometryCandidateOutcomeAgainstResolutionBasis(record, outcome)) };
  if (outcome.state !== "PRECISION_ONLY_OUTCOME") {
    return { ...head, topologyStageKind: null, simplifierInvoked: null, preparedTriangleCount: null, preparedVertexCount: null, precisionKind: null, topologyBasisKind: null, changedVertexCount: null, maxPositionDisplacement: null, attributeKind: null, indicesEqualSource: null, dataSha256: null, gate: null, orientationSliver: null };
  }
  const { topologyStage: stage } = outcome;
  const generated = outcome.geometryPrecisionOutcome?.kind === "GENERATED" ? outcome.geometryPrecisionOutcome.candidate : undefined;
  const gateEvidence = extractGateEvaluation(outcome.preservationEvaluation, rig.viewNames);
  const unchanged = preparationLeftSourceUnchanged([outcome], source);
  return {
    ...head,
    topologyStageKind: stage.kind,
    simplifierInvoked: stage.kind === "NO_TOPOLOGY_REDUCTION" ? stage.simplifierInvoked : null,
    preparedTriangleCount: stage.kind === "NO_TOPOLOGY_REDUCTION" ? stage.preparedTriangleCount : null,
    preparedVertexCount: stage.kind === "NO_TOPOLOGY_REDUCTION" ? stage.preparedVertexCount : null,
    precisionKind: outcome.geometryPrecisionOutcome?.kind ?? null,
    topologyBasisKind: generated?.topologyBasisKind ?? null,
    changedVertexCount: generated?.quantizationMetrics.changedVertexCount ?? null,
    maxPositionDisplacement: generated === undefined ? null : round(generated.quantizationMetrics.maxPositionDisplacement),
    attributeKind: outcome.geometryAttributeOutcome?.kind ?? null,
    indicesEqualSource: generated !== undefined && source !== null && unchanged ? sameIndexStream(source.indices, generated.indices) : null,
    dataSha256: generated === undefined ? null : sha256OfCanonicalJson({ positionsSha256: sha256OfTypedArray(generated.positions), indicesSha256: sha256OfTypedArray(generated.indices) }),
    gate: gateEvidence,
    orientationSliver:
      generated !== undefined && source !== null && unchanged
        ? tierOrientationSliver({ source, sourceSliver: roundSliver(summarizeTriangleQuality(source.positions, source.indices)), candidate: { positions: generated.positions, indices: generated.indices }, gate: gateEvidence })
        : null,
  };
}

async function runNoReductionCases(ctx: MeasureContext, prepared: PreparedCase, policy: geometry.GeometryTargetResolutionPolicy, options: { readonly variants: readonly GateVariant[] }, log: (line: string) => void): Promise<readonly NoReductionCaseLogical[]> {
  const { asset, target } = prepared;
  const key = targetKeyOf(asset.entry.id, target);
  const resolution = await resolveExact(ctx, prepared, policy);
  const head = { assetId: asset.entry.id, target, sourceSha256: asset.digest, eligibilityMode: prepared.mode, policyInputIdentity: policy.policyInputIdentity };
  if (resolution.kind !== "RESOLVED") {
    return [
      {
        ...head,
        caseId: `nrn/${key}/unresolved`,
        sourceSha256AfterMeasurement: sourceDigest(asset.source),
        resolutionKind: resolution.kind === "PREPARATION_UNAVAILABLE" ? `${resolution.kind}:${resolution.preparationState}` : resolution.kind,
        preparedTriangleCount: null,
        tierShapes: [],
        precisionRequested: false,
        dispatchedJobCount: 0,
        precisionOnlyRuns: [],
      },
    ];
  }
  const shapesFor = (precisionRequested: boolean): NoReductionCaseLogical["tierShapes"] =>
    LADDER_TIER_SLOTS.map((tier) => {
      const record = resolution.recordsByTier[tier];
      return {
        tier,
        resolvedKind: record.resolved.kind,
        noReductionReason: record.resolved.kind === "NO_REDUCTION_NEEDED" ? record.resolved.reason : null,
        executionShape: geometry.resolveGeometryTierExecutionShape(record, precisionRequested).kind,
      };
    });
  const precisionSlot = LADDER_TIER_SLOTS[PRECISION_ONLY_SLOT];
  const cases: NoReductionCaseLogical[] = [];
  const run = async (precisionRequested: boolean, variants: readonly GateVariant[], suffix: string): Promise<void> => {
    const tierShapes = shapesFor(precisionRequested);
    const runs: PrecisionOnlyRunLogical[] = [];
    // The harness dispatches a job ONLY for a tier whose production execution shape is the precision-only tier.
    if (tierShapes.find((shape) => shape.tier === precisionSlot)?.executionShape === "PRECISION_ONLY_TIER") {
      for (const variant of variants) {
        for (const profile of LIMIT_PROFILES) {
          log(`C nrn/${key}/${suffix}/${variant}/${profile}`);
          runs.push(await runPrecisionOnlyCase(ctx, prepared, resolution, variant, profile));
        }
      }
    }
    cases.push({
      ...head,
      caseId: `nrn/${key}/${suffix}`,
      sourceSha256AfterMeasurement: sourceDigest(asset.source),
      resolutionKind: "RESOLVED",
      preparedTriangleCount: resolution.basis.preparedTriangleCount,
      tierShapes,
      precisionRequested,
      dispatchedJobCount: runs.filter((entry) => entry.jobState !== "REJECTED_BEFORE_DISPATCH").length,
      precisionOnlyRuns: runs,
    });
  };
  await run(false, [], "no-precision");
  await run(true, options.variants, "precision");
  return cases;
}

/** The corpus' thin wire loop (4 mm tube on a 1 m loop), rebuilt from the UNWELDED torus generator so it carries NORMAL and TEXCOORD_0 (with UV seams). */
export function thinWireWithUvAsset(): BuiltCorpusAsset {
  const base = findCorpusEntry("L1-wire-loop-thin-2k");
  const source = buildSource({ meshes: [{ name: "wire-uv", primitives: [primitiveFromMesh(torus({ majorSegments: 128, minorSegments: 6, majorRadius: 1, minorRadius: 0.004 }))] }] });
  return {
    entry: { ...base, id: POLICY_MECHANICS_THIN_WIRE_UV_ASSET_ID, description: "Derived in measure-policy-mechanics.ts: the thin wire loop from the unwelded torus generator, so it has NORMAL and TEXCOORD_0 (and UV seams).", generator: "derived: torus({majorSegments:128,minorSegments:6,majorRadius:1,minorRadius:0.004})", categories: ["thin-geometry", "wire", "uv-seams"], targets: [{ meshIndex: 0, primitiveIndex: 0 }] },
    source,
    digest: sourceDigest(source),
  };
}

/** The harness-derived assets (not in the corpus); `undefined` for a corpus id. */
function derivedAsset(id: string): BuiltCorpusAsset | undefined {
  if (id === POLICY_MECHANICS_ONE_TRIANGLE_ASSET_ID) return oneTriangleAsset();
  if (id === POLICY_MECHANICS_THIN_WIRE_UV_ASSET_ID) return thinWireWithUvAsset();
  return undefined;
}

/** A derived one-indexed-triangle source (NORMAL + TEXCOORD_0): the prepared count is below the minimum for any reduction. */
export function oneTriangleAsset(): BuiltCorpusAsset {
  const base = findCorpusEntry("L0-quad-2");
  const mesh: MeshData = {
    positions: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0),
    indices: Uint32Array.of(0, 1, 2),
    normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1),
    uv0: Float32Array.of(0, 0, 1, 0, 0, 1),
  };
  const source = buildSource({ meshes: [{ name: "one-triangle", primitives: [primitiveFromMesh(mesh)] }] });
  return {
    entry: { ...base, id: POLICY_MECHANICS_ONE_TRIANGLE_ASSET_ID, description: "Derived in measure-policy-mechanics.ts: one indexed triangle with NORMAL and TEXCOORD_0 (NO_REDUCTION_NEEDED below-minimum case).", generator: "derived: one indexed triangle", categories: ["NO_REDUCTION_NEEDED"], targets: [{ meshIndex: 0, primitiveIndex: 0 }] },
    source,
    digest: sourceDigest(source),
  };
}

// ---------------------------------------------------------------------------
// The measurement
// ---------------------------------------------------------------------------

function testOnlyBlock(): Readonly<Record<string, unknown>> {
  const limits = (profile: LimitProfile): Record<string, unknown> => Object.fromEntries(geometry.GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.map((kind) => [kind, testOnlyGateConstraint(kind, profile)]));
  return {
    role: POLICY_MECHANICS_ROLE,
    relevance: POLICY_MECHANICS_RELEVANCE,
    rasterPolicy: POLICY_MECHANICS_RASTER_POLICY,
    thinPartPolicy: POLICY_MECHANICS_THIN_PART_POLICY,
    retentionPolicy: POLICY_MECHANICS_RETENTION_POLICY,
    noReductionPolicy: POLICY_MECHANICS_NO_REDUCTION_POLICY,
    attributeGrid: POLICY_MECHANICS_ATTRIBUTE_GRID,
    positionStepDiagonalFraction: POLICY_MECHANICS_POSITION_STEP_DIAGONAL_FRACTION,
    maxReferenceViewCount: POLICY_MECHANICS_MAX_REFERENCE_VIEW_COUNT,
    precisionOnlySlot: LADDER_TIER_SLOTS[PRECISION_ONLY_SLOT] ?? null,
    nearSliverQualityThreshold: TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD,
    limitProfiles: { LOOSE: limits("LOOSE"), MODERATE: limits("MODERATE"), STRICT: limits("STRICT") },
    gapProbe: { profile: GAP_PROBE_PROFILE, materialFlippedAreaFraction: TEST_ONLY_MATERIAL_FLIPPED_AREA_FRACTION, materialTriangleFraction: TEST_ONLY_MATERIAL_TRIANGLE_FRACTION },
    gateAssets: { smoke: POLICY_MECHANICS_SMOKE_ASSETS, standardExtra: POLICY_MECHANICS_STANDARD_EXTRA_ASSETS },
    df1Assets: POLICY_MECHANICS_DF1_ASSETS,
    noReductionAssets: [...POLICY_MECHANICS_NO_REDUCTION_ASSETS, POLICY_MECHANICS_ONE_TRIANGLE_ASSET_ID],
  };
}

export async function measurePolicyMechanics(ctx: MeasureContext, log: (line: string) => void = (): void => undefined): Promise<PolicyMechanicsLogical> {
  const gateIds = ctx.profile === "smoke" ? POLICY_MECHANICS_SMOKE_ASSETS : [...POLICY_MECHANICS_SMOKE_ASSETS, ...POLICY_MECHANICS_STANDARD_EXTRA_ASSETS];
  const prepareById = new Map<string, Promise<PreparedCase>>();
  const prepare = (id: string): Promise<PreparedCase> => {
    const cached = prepareById.get(id);
    if (cached !== undefined) return cached;
    const pending = prepareCase(ctx, derivedAsset(id) ?? buildCorpusAsset(findCorpusEntry(id)), log);
    prepareById.set(id, pending);
    return pending;
  };

  const rigCases: RigCaseLogical[] = [];
  const gateCases: GateCaseLogical[] = [];
  for (const id of gateIds) {
    const prepared = await prepare(id);
    rigCases.push(...rigCasesFor(prepared));
    const resolution = await resolveExact(ctx, prepared, POLICY_MECHANICS_RETENTION_POLICY);
    if (resolution.kind !== "RESOLVED") {
      log(`C ${id}: exact-basis resolution ${resolution.kind}; no gate cases`);
      continue;
    }
    for (const variant of variantsFor(prepared.tc)) {
      for (const profile of LIMIT_PROFILES) gateCases.push(await runGateCase(ctx, prepared, resolution, variant, profile, log));
    }
  }

  const df1Cases: Df1CaseLogical[] = [];
  for (const id of POLICY_MECHANICS_DF1_ASSETS) df1Cases.push(await runDf1Case(ctx, await prepare(id), log));

  const noReductionCases: NoReductionCaseLogical[] = [];
  for (const id of POLICY_MECHANICS_NO_REDUCTION_ASSETS) {
    const prepared = await prepare(id);
    noReductionCases.push(...(await runNoReductionCases(ctx, prepared, POLICY_MECHANICS_NO_REDUCTION_POLICY, { variants: variantsFor(prepared.tc).filter((variant) => variant !== "TOPOLOGY_ONLY") }, log)));
  }
  // The below-minimum reason: the TEST-ONLY retention table applied to a one-triangle prepared basis.
  noReductionCases.push(...(await runNoReductionCases(ctx, await prepare(POLICY_MECHANICS_ONE_TRIANGLE_ASSET_ID), POLICY_MECHANICS_RETENTION_POLICY, { variants: ["POSITION_STEP"] }, log)));

  const firstRig = rigCases[0];
  return {
    evidenceVersion: POLICY_MECHANICS_EVIDENCE_VERSION,
    statement: POLICY_MECHANICS_TEST_ONLY_STATEMENT,
    orientationSliverVersion: ORIENTATION_SLIVER_EVIDENCE_VERSION,
    orientationSliverStatement: ORIENTATION_SLIVER_EVIDENCE_STATEMENT,
    provenance: {
      evaluatorImplementationVersion: geometry.RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
      evaluationShapeVersion: geometry.GEOMETRY_PRESERVATION_EVALUATION_VERSION,
      rigVersion: geometry.GEOMETRY_REFERENCE_RIG_VERSION,
      rigViewIdPrefix: geometry.GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX,
      rigProjection: "ORTHOGRAPHIC",
      rigFramingMarginFraction: geometry.GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION,
      rigMatrixSignificantDigits: geometry.GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS,
      rigViewCount: firstRig?.viewCount ?? 0,
      rigViewNames: firstRig?.viewNames ?? [],
      policyMechanicsVersion: geometry.GEOMETRY_POLICY_MECHANICS_VERSION,
      targetResolutionVersion: geometry.GEOMETRY_TARGET_RESOLUTION_VERSION,
      precisionOnlyTierShapeVersion: intake.GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION,
      dispositionVersion: geometry.GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
      dispositionRulesVersion: geometry.GEOMETRY_DISPOSITION_RULES_VERSION,
      preparationEvidenceIdentityFormatTag: intake.GEOMETRY_PREPARATION_EVIDENCE_IDENTITY_FORMAT_TAG,
      prepEngineVersion: ctx.toolchain.manifest.prepEngineVersion,
      profile: ctx.profile,
    },
    harnessToolchainIdentity: String(ctx.toolchain.identity),
    testOnly: testOnlyBlock(),
    summary: buildPolicyMechanicsSummary({ rigCases, gateCases, df1Cases, noReductionCases }),
    rigCases,
    gateCases,
    df1Cases,
    noReductionCases,
  };
}

export { renderPolicyMechanicsMarkdown } from "./policy-mechanics-evidence.ts";
