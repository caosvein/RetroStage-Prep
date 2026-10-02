/**
 * RSP-6G-D (D11): the REAL-WORKER budget-independence proof for catalog-resolved recipes.
 *
 * For each declared proof case (a fixture, an explicit role, an explicit relevance and an explicit Geometry Precision level) this module
 *   1. resolves the policy through the REAL pure resolver over a catalog (`resolveGeometryPolicy`),
 *   2. resolves every tier's topology target through the REAL DF-1 resolver against the EXACT prepared basis,
 *   3. builds the Reference View Rig and the full-coverage gate policy through the REAL production builders (never `gatePolicy: {}`),
 *   4. assembles the tier requests from those absolute numbers (no search, no retry, no clamp),
 *   5. runs the ladder through the REAL `ProcessingJobRunner` worker under budget A and under a MUCH LARGER, still sufficient budget B, and
 *   6. hands both observations to the pure comparator (`d-budget-compare.ts`).
 *
 * The recipe is built ONCE per case and run under both budgets, so the recipe bytes are identical by construction and the only varying input is the
 * execution budget profile and the per-job timeout. Execution budgets must not change a single candidate byte, so any difference found is a
 * NEW IDENTITY ISSUE. The module chooses nothing: every number comes from the catalog resolution; the cases are declared here (fixture ids and explicit
 * labels, never detected) and are not calibration inputs.
 *
 * LABEL NOTE. The harness assembles recipes through its own `buildResolvedRecipe`, whose `geometryPrecisionIntent` label is the harness constant; the
 * production builder (`buildGeometryCalibratedTierRecipeOperations`, proved separately by its own tests) writes the catalog's label. A label is the same
 * for both budgets here, so it cannot affect this proof; the ABSOLUTE numbers (target, targetError, position step, NORMAL levels, UV step, gate limits,
 * rig views) are the catalog's.
 */
import type { HarnessExecutionBudgets } from "./budgets.ts";
import { geometry } from "./built-packages.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import {
  buildCaseEvidence,
  buildTierComparison,
  catalogNumbersDigest,
  resolvedNumbersDigest,
  summarizeBudgetIndependence,
  type DBudgetCaseEvidence,
  type DBudgetIndependenceEvidence,
  type DBudgetObservation,
  type DBudgetProfileRecord,
  type DBudgetResolvedNumbers,
} from "./d-budget-compare.ts";
import { buildDFixtureAsset, fixtureById } from "./d-fixtures.ts";
import { assembleDPrepared, D_BUDGET_COUNT_FACTOR, D_MEASURE_RUN_ID, dBudgets } from "./d-measure-core.ts";
import type { DFixture } from "./d-protocol.ts";
import { tierLogicalEvidence, type TierLogicalEvidence } from "./evidence.ts";
import { runLadder } from "./jobs.ts";
import { buildTargetContext, eligibilityFor, type MeasureContext } from "./measure-asset.ts";
import type { GatePolicyJson } from "./policy-mechanics-recipes.ts";
import { assembleHarnessLadder, HarnessSetupError, LADDER_TIER_SLOTS, type AttributeRequest, type TierRequest } from "./recipes.ts";

// ---------------------------------------------------------------------------
// Budget profiles (A = the D calibration budget; B = much larger and still sufficient)
// ---------------------------------------------------------------------------

/** Multiplier on every count-derived limit of budget B (A runs with `D_BUDGET_COUNT_FACTOR`). */
export const D_BUDGET_B_COUNT_FACTOR = 64 as const;
/** Per-job timeout of budget B (A keeps the harness default). */
export const D_BUDGET_B_TIMEOUT_MS = 240_000 as const;
export const D_BUDGET_B_MAX_REFERENCE_VIEW_COUNT = 32 as const;
export const D_BUDGET_B_MAX_RASTER_EDGE = 1024 as const;
/** Multiplier on the deep-topology-analysis limits of budget B (the harness floors them, so the factor alone would not enlarge them for small assets). */
export const D_BUDGET_B_DEEP_ANALYSIS_MULTIPLIER = 4 as const;

export function budgetProfileA(budgets: HarnessExecutionBudgets): DBudgetProfileRecord {
  return {
    budgetId: "A",
    countFactor: D_BUDGET_COUNT_FACTOR,
    timeoutMsPerJob: budgets.timeoutMsPerJob,
    maxReferenceViewCount: budgets.preservation.maxReferenceViewCount,
    maxRasterEdge: budgets.preservation.maxRasterWidth,
    maxTotalRasterPixels: budgets.preservation.maxTotalRasterPixels,
    deepAnalysisMultiplier: 1,
  };
}

export function budgetProfileB(): DBudgetProfileRecord {
  return {
    budgetId: "B",
    countFactor: D_BUDGET_B_COUNT_FACTOR,
    timeoutMsPerJob: D_BUDGET_B_TIMEOUT_MS,
    maxReferenceViewCount: D_BUDGET_B_MAX_REFERENCE_VIEW_COUNT,
    maxRasterEdge: D_BUDGET_B_MAX_RASTER_EDGE,
    maxTotalRasterPixels: D_BUDGET_B_MAX_REFERENCE_VIEW_COUNT * D_BUDGET_B_MAX_RASTER_EDGE * D_BUDGET_B_MAX_RASTER_EDGE,
    deepAnalysisMultiplier: D_BUDGET_B_DEEP_ANALYSIS_MULTIPLIER,
  };
}

/** Budget A: exactly the budgets every D measurement ran under. */
export function budgetVariantA(counts: { readonly triangleCount: number; readonly vertexCount: number }): HarnessExecutionBudgets {
  return dBudgets(counts, D_BUDGET_COUNT_FACTOR);
}

/** Budget B: every count-derived limit 16x larger than A's, larger raster / view caps, a longer per-job timeout and larger deep-analysis limits. The location-list caps stay equal so recorded preservation evidence stays comparable. */
export function budgetVariantB(counts: { readonly triangleCount: number; readonly vertexCount: number }): HarnessExecutionBudgets {
  const base = dBudgets(counts, D_BUDGET_B_COUNT_FACTOR);
  return {
    ...base,
    timeoutMsPerJob: D_BUDGET_B_TIMEOUT_MS,
    preservation: {
      ...base.preservation,
      maxReferenceViewCount: D_BUDGET_B_MAX_REFERENCE_VIEW_COUNT,
      maxRasterWidth: D_BUDGET_B_MAX_RASTER_EDGE,
      maxRasterHeight: D_BUDGET_B_MAX_RASTER_EDGE,
      maxTotalRasterPixels: D_BUDGET_B_MAX_REFERENCE_VIEW_COUNT * D_BUDGET_B_MAX_RASTER_EDGE * D_BUDGET_B_MAX_RASTER_EDGE,
    },
    deepAnalysis: {
      maxTriangleCountForDeepTopologyAnalysis: base.deepAnalysis.maxTriangleCountForDeepTopologyAnalysis * D_BUDGET_B_DEEP_ANALYSIS_MULTIPLIER,
      maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource: base.deepAnalysis.maxCumulativeTriangleCountForDeepTopologyAnalysisPerSource * D_BUDGET_B_DEEP_ANALYSIS_MULTIPLIER,
    },
  };
}

// ---------------------------------------------------------------------------
// Declared proof cases
// ---------------------------------------------------------------------------

export interface DBudgetCaseSpec {
  readonly caseId: string;
  readonly fixtureId: string;
  readonly role: geometry.GeometryAssetRole;
  readonly relevance: geometry.GeometryRelevanceHint;
  readonly precisionLevel: geometry.GeometryPrecisionIntent;
}

/**
 * The declared proof cases: both roles, the UNSPECIFIED role / relevance pair, all three relevances, every precision level the catalog calibrates plus
 * `PRECISION_NONE`, a normal-mapped fixture (so tangent regeneration is compared) and an environment module. Explicit labels, never detected, and not
 * calibration inputs (no selection reads them).
 */
export const D_BUDGET_INDEPENDENCE_CASES: readonly DBudgetCaseSpec[] = [
  { caseId: "BI-1", fixtureId: "L1-sphere-uv-seam-5k", role: "STATIC_PROP", relevance: "MID_VIEW", precisionLevel: "PRECISION_HIGH" },
  { caseId: "BI-2", fixtureId: "L1-sphere-uv-seam-5k", role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: "PRECISION_COARSE" },
  { caseId: "BI-3", fixtureId: "L1-normalmap-welded-sphere-5k", role: "STATIC_PROP", relevance: "CLOSE_VIEW", precisionLevel: "PRECISION_MEDIUM" },
  { caseId: "BI-4", fixtureId: "L1-room-module-4k", role: "ENVIRONMENT_MODULE", relevance: "DISTANT", precisionLevel: "PRECISION_COARSE" },
  { caseId: "BI-5", fixtureId: "L1-sphere-welded-1k", role: "UNSPECIFIED", relevance: "UNSPECIFIED", precisionLevel: "PRECISION_NONE" },
  { caseId: "BI-6", fixtureId: "L0-normalmap-no-tangents-sphere", role: "STATIC_PROP", relevance: "MID_VIEW", precisionLevel: "PRECISION_MEDIUM" },
];

/**
 * Fixtures the proof uses that are NOT calibration fixtures (the calibration set `D_FIXTURES` is untouched): a normal-mapped sphere WITHOUT a TANGENT
 * attribute (tangent-regeneration territory), so the regenerated-tangent digest is part of what the two budgets are compared on.
 */
export const D_BUDGET_PROOF_FIXTURES: readonly DFixture[] = [
  { id: "L0-normalmap-no-tangents-sphere", fixtureClass: "CORE_PROP", role: "STATIC_PROP", reason: "proof-only fixture: normalTexture material without TANGENT (tangent regeneration territory); not a calibration fixture" },
];

function proofFixtureById(id: string): DFixture {
  return D_BUDGET_PROOF_FIXTURES.find((fixture) => fixture.id === id) ?? fixtureById(id);
}

// ---------------------------------------------------------------------------
// One tier's observation
// ---------------------------------------------------------------------------

/** Reads one observation out of an assembled tier (its pre-run identities) and the tier's logical evidence (what the worker produced). */
export function observeTier(assembledTier: { readonly recipeHash: unknown; readonly logicalOutputIdentity: unknown }, logical: TierLogicalEvidence): DBudgetObservation {
  const output = logical.output;
  return {
    jobState: logical.jobState,
    candidateKind: logical.candidateKind,
    recipeHash: String(assembledTier.recipeHash),
    logicalOutputIdentity: String(assembledTier.logicalOutputIdentity),
    topologyLogicalOutputIdentity: output?.topologyLogicalOutputIdentity ?? null,
    precisionLogicalOutputIdentity: output?.precisionLogicalOutputIdentity ?? null,
    topologyIndicesSha256: output?.topologyIndicesSha256 ?? null,
    finalIndicesSha256: output?.finalIndicesSha256 ?? null,
    finalPositionsSha256: output?.finalPositionsSha256 ?? null,
    tangentsSha256: output?.tangentsSha256 ?? null,
    dataSha256: output?.dataSha256 ?? null,
    outputSha256: output?.outputSha256 ?? null,
    preservationSha256: logical.preservation === null ? null : sha256OfCanonicalJson(logical.preservation),
  };
}

// ---------------------------------------------------------------------------
// One case
// ---------------------------------------------------------------------------

interface CaseBase {
  readonly caseId: string;
  readonly fixtureId: string;
  readonly role: string;
  readonly relevance: string;
  readonly precisionLevel: string;
}

function skippedCase(base: CaseBase, reason: string): DBudgetCaseEvidence {
  return buildCaseEvidence({ ...base, skipReason: reason, resolved: null, resolvedNumbersDigest: null, tiers: [] });
}

interface BuiltTierRequests {
  readonly requests: readonly [TierRequest, TierRequest, TierRequest];
  readonly resolved: DBudgetResolvedNumbers;
}

/** The tier requests of one resolution: absolute numbers only. */
function buildTierRequests(resolution: geometry.GeometryPolicyResolution, rig: geometry.GeometryReferenceRig, targets: readonly [number, number, number]): BuiltTierRequests {
  const { precision } = resolution;
  const attributes: AttributeRequest | undefined =
    precision.normal.policy === "QUANTIZE" || precision.texcoord.policy === "QUANTIZE"
      ? {
          ...(precision.normal.policy === "QUANTIZE" ? { normalLevels: precision.normal.levels } : {}),
          ...(precision.texcoord.policy === "QUANTIZE" ? { texcoord: { step: precision.texcoord.step, sets: [...precision.texcoord.sets] } } : {}),
        }
      : undefined;
  const positionStep = precision.position.policy === "QUANTIZE" ? precision.position.step : undefined;
  const requests = LADDER_TIER_SLOTS.map((tier, slot): TierRequest => {
    const tierPolicy = resolution.tiers[tier];
    const gate = geometry.buildFullCoverageGatePolicy({
      tier: { protectUvSeams: resolution.simplification.protectUvSeams, referenceViewCount: rig.views.length, thinPartPolicyPresent: true, attributeQuantizationRequested: tierPolicy.attributeQuantizationRequested },
      constraints: tierPolicy.gateConstraints,
      incompleteEvidenceAction: resolution.incompleteEvidenceAction,
    });
    if (gate.kind !== "BUILT") throw new HarnessSetupError(`full-coverage gate policy refused tier ${tier}: ${gate.code}: ${gate.reason}`);
    const target = targets[slot];
    if (target === undefined) throw new HarnessSetupError(`no resolved target for ladder slot ${String(slot)}`);
    return {
      tier,
      targetTriangleCount: target,
      targetError: tierPolicy.targetError,
      preservationSimplification: {
        mode: resolution.simplification.mode,
        protectPrimitiveBorders: resolution.simplification.protectPrimitiveBorders,
        protectUvSeams: resolution.simplification.protectUvSeams,
        attributeWeights: resolution.simplification.attributeWeights.map((entry) => ({ semantic: entry.semantic, weight: entry.weight })),
        fallback: resolution.simplification.fallback,
      },
      preservationValidation: {
        referenceViews: rig.views,
        thinPartPolicy: { thinRegionMaxDistancePixels: resolution.thinPartPolicy.thinRegionMaxDistancePixels, minimumLostThinPixelsToFlag: resolution.thinPartPolicy.minimumLostThinPixelsToFlag },
        gatePolicy: JSON.parse(JSON.stringify(gate.gatePolicy)) as GatePolicyJson,
      },
      ...(positionStep === undefined ? {} : { precisionStep: positionStep }),
      ...(attributes === undefined ? {} : { attributes }),
    };
  });
  const [first, second, third] = requests;
  if (first === undefined || second === undefined || third === undefined) throw new HarnessSetupError("a ladder needs exactly three tiers");
  const rasterEdge = rig.views[0]?.rasterWidth;
  if (rasterEdge === undefined) throw new HarnessSetupError("the rig has no views");
  return {
    requests: [first, second, third],
    resolved: {
      rasterEdge,
      positionStep: positionStep ?? null,
      normalLevels: precision.normal.policy === "QUANTIZE" ? precision.normal.levels : null,
      texcoordStep: precision.texcoord.policy === "QUANTIZE" ? precision.texcoord.step : null,
      requestsQuantization: precision.requestsQuantization,
    },
  };
}

export interface DBudgetCounts {
  readonly triangleCount: number;
  readonly vertexCount: number;
}
export interface DBudgetVariants {
  readonly A: (counts: DBudgetCounts) => HarnessExecutionBudgets;
  readonly B: (counts: DBudgetCounts) => HarnessExecutionBudgets;
}

async function runCase(ctx: MeasureContext, catalog: geometry.GeometryPolicyCatalog, spec: DBudgetCaseSpec, variants: DBudgetVariants, log: (line: string) => void): Promise<DBudgetCaseEvidence> {
  const base: CaseBase = { caseId: spec.caseId, fixtureId: spec.fixtureId, role: spec.role, relevance: spec.relevance, precisionLevel: spec.precisionLevel };
  const fixture = proofFixtureById(spec.fixtureId);
  const asset = buildDFixtureAsset(fixture.id);
  const target = asset.entry.targets[0];
  if (target === undefined) throw new HarnessSetupError(`fixture ${fixture.id} has no target`);
  log(`BI ${spec.caseId} prepare ${fixture.id}`);
  const tc = await buildTargetContext(ctx, asset, target);
  const budgetsA = variants.A(asset.source.counts);
  const budgetsB = variants.B(asset.source.counts);
  const prepared = await assembleDPrepared(ctx, { fixture, asset, target, tc, budgets: budgetsA, withOracle: false });
  if (prepared.resolution === null || prepared.preparedTriangleCount === null) return skippedCase(base, "EXACT_PREPARATION_NOT_RESOLVED");

  const bounds = { min: tc.bounds.min, max: tc.bounds.max };
  const policy = geometry.resolveGeometryPolicy(
    { role: spec.role, relevance: spec.relevance, precisionLevel: spec.precisionLevel, preparedBounds: bounds, preparedTriangleCount: prepared.preparedTriangleCount, attributePresence: { normal: prepared.hasNormal, texcoordSet0: prepared.hasUv } },
    catalog,
  );
  if (policy.kind !== "RESOLVED") return skippedCase(base, `POLICY_RESOLUTION_${policy.code}`);
  const resolution = policy.resolution;

  const targets: number[] = [];
  for (const tier of LADDER_TIER_SLOTS) {
    const df1 = geometry.resolveGeometryTopologyTarget({ basis: prepared.resolution.basis, tier, role: spec.role, relevance: spec.relevance, policy: resolution.targetResolutionPolicy });
    if (df1.kind !== "RESOLVED") return skippedCase(base, `DF1_${tier}_${df1.code}`);
    if (df1.record.resolved.kind !== "TARGET_TRIANGLE_COUNT") return skippedCase(base, `DF1_${tier}_NO_REDUCTION_NEEDED`);
    targets.push(df1.record.resolved.targetTriangleCount);
  }
  const [t0, t1, t2] = targets;
  if (t0 === undefined || t1 === undefined || t2 === undefined) throw new HarnessSetupError("three DF-1 targets expected");

  // The rig is built under budget A's raster caps (the stricter ones), so one rig is valid under both budgets; its views are recipe material and are identical for both runs.
  const rigOutcome = geometry.buildGeometryReferenceRig({
    bounds,
    rasterPolicy: resolution.rasterPolicy,
    relevance: spec.relevance,
    role: spec.role,
    rasterBudget: { maxReferenceViewCount: budgetsA.preservation.maxReferenceViewCount, maxRasterWidth: budgetsA.preservation.maxRasterWidth, maxRasterHeight: budgetsA.preservation.maxRasterHeight, maxTotalRasterPixels: budgetsA.preservation.maxTotalRasterPixels },
  });
  if (rigOutcome.kind !== "BUILT") return skippedCase(base, `RIG_${rigOutcome.kind}`);
  const built = buildTierRequests(resolution, rigOutcome.rig, [t0, t1, t2]);

  const eligibility = eligibilityFor(prepared.tc, prepared.mode);
  const observed = new Map<"A" | "B", readonly DBudgetObservation[]>();
  for (const [budgetId, budgets] of [["A", budgetsA], ["B", budgetsB]] as const) {
    const assembled = assembleHarnessLadder({ source: prepared.tc.sgInput, runId: `${D_MEASURE_RUN_ID}-bi`, target, tiers: built.requests, toolchain: ctx.toolchain });
    log(`BI ${spec.caseId} run budget ${budgetId}`);
    const execution = await runLadder({
      runner: ctx.runner,
      source: asset.source,
      target,
      assembled,
      eligibility: eligibility === undefined ? undefined : { identity: assembled.identity, eligibility: eligibility.eligibility },
      budgets,
      options: { applyToDocument: false },
      expectedPreparedBasis: { preparedTriangleCount: prepared.preparedTriangleCount },
    });
    observed.set(
      budgetId,
      built.requests.map((request, index) => {
        const result = execution.result.tiers.find((entry) => entry.tier === request.tier);
        const assembledTier = assembled.ladder.tiers[index];
        if (assembledTier === undefined) throw new HarnessSetupError(`no assembled tier ${String(index)}`);
        return observeTier(assembledTier, tierLogicalEvidence(request, result));
      }),
    );
  }
  const a = observed.get("A") ?? [];
  const b = observed.get("B") ?? [];
  return buildCaseEvidence({
    ...base,
    skipReason: null,
    resolved: built.resolved,
    resolvedNumbersDigest: resolvedNumbersDigest(resolution),
    tiers: built.requests.map((request, index) => buildTierComparison({ tier: request.tier, targetTriangleCount: request.targetTriangleCount, targetError: request.targetError, budgetA: a[index] ?? null, budgetB: b[index] ?? null })),
  });
}

// ---------------------------------------------------------------------------
// The proof
// ---------------------------------------------------------------------------

export interface DBudgetIndependenceInput {
  /** The catalog the cases are resolved through (the in-memory catalog generated from the just-derived evidence during calibration, or the shipped one when validating). */
  readonly catalog: geometry.GeometryPolicyCatalog;
  readonly cases?: readonly DBudgetCaseSpec[];
  readonly log?: (line: string) => void;
  /**
   * Test seam: replaces the two budget variants (default: `budgetVariantA` / `budgetVariantB`). The shipped proof never sets it; a test uses it to show that an
   * INSUFFICIENT budget yields missing evidence (one-sided tiers), never a claim of independence or a NEW IDENTITY ISSUE.
   */
  readonly variants?: DBudgetVariants;
}

/**
 * Runs the declared cases sequentially through the real worker under both budgets and returns the deterministic evidence block. A case the catalog
 * resolution makes impossible is reported as SKIPPED (and the run-level verdict then cannot be INDEPENDENT): nothing is fabricated to fill it.
 */
export async function measureBudgetIndependence(ctx: MeasureContext, input: DBudgetIndependenceInput): Promise<DBudgetIndependenceEvidence> {
  const log = input.log ?? ((): void => undefined);
  const variants: DBudgetVariants = input.variants ?? { A: budgetVariantA, B: budgetVariantB };
  const cases: DBudgetCaseEvidence[] = [];
  for (const spec of input.cases ?? D_BUDGET_INDEPENDENCE_CASES) cases.push(await runCase(ctx, input.catalog, spec, variants, log));
  return summarizeBudgetIndependence({
    profiles: { A: budgetProfileA(budgetVariantA({ triangleCount: 12, vertexCount: 12 })), B: budgetProfileB() },
    catalogNumbersDigest: catalogNumbersDigest(input.catalog),
    cases,
  });
}
