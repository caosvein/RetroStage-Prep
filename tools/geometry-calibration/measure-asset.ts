/**
 * M1-M4: per-primitive grid measurement.
 *
 *   M1  candidate ladder (Conservative/Balanced/Aggressive slots)
 *   M2  position precision at test-only ABSOLUTE steps (DF-2)
 *   M3  preservation evidence against harness-only hand-built views
 *   M4  DF-1 inspection-vs-prepared triangle counts, and the cost of one
 *       preparation pass versus a full ladder run (diagnostic only)
 *
 * Eligibility modes (see evidence.ts `EligibilityMode`):
 *   HONEST                     what production would do; measured for every asset
 *   HARNESS_ASSERTED_ELIGIBLE  measured only where HONEST is not ELIGIBLE, so the
 *                              ladder mechanics stay measurable on assets 6A does
 *                              not accept; clearly labelled, never a production path
 */
import { performance } from "node:perf_hooks";
import { assembleHarnessLadder, sourceGraphHashFor, type HarnessToolchain, type PrimitiveTarget } from "./recipes.ts";
import { bindEligibility, findPrimitiveSemantics, inspectSource, prepareTarget, runLadder, type LadderExecution, type PrimitiveSemanticsEntry } from "./jobs.ts";
import type { geometry, processingJobs } from "./built-packages.ts";
import { deriveBudgets, type HarnessExecutionBudgets } from "./budgets.ts";
import { extractLadderEvidence, type EligibilityMode, type LadderDiagnosticEvidence, type LadderLogicalEvidence } from "./evidence.ts";
import { planFamily } from "./family-tiers.ts";
import { PROFILE_FAMILY_IDS, TEST_GRID, type GridFamily } from "./grid.ts";
import { primitiveAttributeSemantics, primitiveBounds, type PrimitiveBounds } from "./source-facts.ts";
import type { BuiltCorpusAsset, CorpusProfile } from "./corpus.ts";


export interface MeasureContext {
  readonly runner: processingJobs.ProcessingJobRunner;
  readonly toolchain: HarnessToolchain;
  /** Constant per run: recipe ids embed it, so it must be fixed for run-twice equality. */
  readonly runId: string;
  readonly profile: CorpusProfile;
  /** When set, replaces the profile's family selection (M8 runs two families). */
  readonly familyIds?: readonly string[];
  /** Forwarded to the ladder (candidate applied to the worker's own transient Document; M6 sets it). */
  readonly applyToDocument?: boolean;
}

export interface InspectionFacts {
  readonly state: string;
  readonly primitiveFound: boolean;
  readonly eligibilityStatus: string;
  readonly eligibilityReasonCodes: readonly string[];
  readonly triangleCount: number | null;
  readonly vertexCount: number | null;
  readonly primitiveMode: string | null;
  readonly occurrenceCount: number | null;
}

export interface PreparationFacts {
  readonly eligibilityMode: EligibilityMode;
  readonly state: string;
  readonly readyForDownstreamSimplification: boolean | null;
  readonly vertexCountBefore: number | null;
  readonly vertexCountAfter: number | null;
  readonly triangleCountBefore: number | null;
  readonly triangleCountAfter: number | null;
  readonly countsChangedOnlyDueToTechnicalCleanup: boolean | null;
  readonly appliedRepairKinds: readonly string[];
  readonly readinessBlockedReasonCodes: readonly string[];
}

export interface FamilyRunLogical {
  readonly familyId: string;
  readonly eligibilityMode: EligibilityMode;
  readonly status: "RAN" | "SKIPPED";
  readonly skipReason: string | null;
  readonly retentionBaseTriangleCount: number | null;
  readonly stepBoundsDiagonal: number | null;
  readonly ladder: LadderLogicalEvidence | null;
}

export interface FamilyRunDiagnostic {
  readonly familyId: string;
  readonly eligibilityMode: EligibilityMode;
  readonly ladder: LadderDiagnosticEvidence | null;
  /** Full ladder wall time divided by the median single preparation pass (M4 cost comparison). */
  readonly ladderToPreparationRatio: number | null;
}

export interface AssetMeasurementLogical {
  readonly assetId: string;
  readonly layer: string;
  readonly target: PrimitiveTarget;
  readonly sourceSha256: string;
  readonly sourceSha256AfterMeasurement: string;
  readonly attributes: readonly string[];
  readonly boundsDiagonal: number;
  readonly inspection: InspectionFacts;
  readonly preparation: readonly PreparationFacts[];
  /** DF-1: the inspection-reported triangle count versus the prepared count the ladder starts from. */
  readonly df1: { readonly inspectionTriangleCount: number | null; readonly preparedTriangleCount: number | null; readonly differ: boolean | null };
  readonly runs: readonly FamilyRunLogical[];
}

export interface AssetMeasurementDiagnostic {
  readonly assetId: string;
  readonly target: PrimitiveTarget;
  readonly inspectionMs: number;
  readonly preparationMsSamples: readonly number[];
  readonly preparationMsMedian: number;
  readonly runs: readonly FamilyRunDiagnostic[];
}

export interface AssetMeasurement {
  readonly logical: AssetMeasurementLogical;
  readonly diagnostic: AssetMeasurementDiagnostic;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[mid - 1] ?? 0) + upper) / 2;
}

export function targetKey(assetId: string, target: PrimitiveTarget): string {
  return `${assetId}#m${String(target.meshIndex)}p${String(target.primitiveIndex)}`;
}

function inspectionFacts(state: string, entry: PrimitiveSemanticsEntry | undefined): InspectionFacts {
  if (entry === undefined) {
    return { state, primitiveFound: false, eligibilityStatus: "NOT_AVAILABLE", eligibilityReasonCodes: [], triangleCount: null, vertexCount: null, primitiveMode: null, occurrenceCount: null };
  }
  const metrics = entry.report.metrics;
  return {
    state,
    primitiveFound: true,
    eligibilityStatus: entry.report.eligibility.status,
    eligibilityReasonCodes: entry.report.eligibility.reasons.map((reason) => reason.code),
    triangleCount: metrics.triangleCount ?? null,
    vertexCount: metrics.vertexCount,
    primitiveMode: String(metrics.mode),
    occurrenceCount: metrics.occurrenceCount,
  };
}

function preparationFacts(mode: EligibilityMode, outcome: Awaited<ReturnType<typeof prepareTarget>>["value"]): PreparationFacts {
  if (outcome.state !== "PREPARED") {
    return {
      eligibilityMode: mode,
      state: outcome.state,
      readyForDownstreamSimplification: null,
      vertexCountBefore: null,
      vertexCountAfter: null,
      triangleCountBefore: null,
      triangleCountAfter: null,
      countsChangedOnlyDueToTechnicalCleanup: null,
      appliedRepairKinds: [],
      readinessBlockedReasonCodes: [],
    };
  }
  const result = outcome.preparationResult;
  return {
    eligibilityMode: mode,
    state: "PREPARED",
    readyForDownstreamSimplification: result.readyForDownstreamSimplification,
    vertexCountBefore: result.metrics.vertexCountBefore,
    vertexCountAfter: result.metrics.vertexCountAfter,
    triangleCountBefore: result.metrics.triangleCountBefore ?? null,
    triangleCountAfter: result.metrics.triangleCountAfter ?? null,
    countsChangedOnlyDueToTechnicalCleanup: result.metrics.countsChangedOnlyDueToTechnicalCleanup,
    appliedRepairKinds: [...outcome.appliedRepairKinds],
    readinessBlockedReasonCodes: result.downstreamReadinessBlockedReasons.map((reason) => reason.code),
  };
}

/** Harness-only probe evidence: eligibility forced to ELIGIBLE. Labelled `HARNESS_ASSERTED_ELIGIBLE` everywhere it is used. */
export function assertedEligibility(identity: geometry.GeometryAnalysisIdentity): geometry.GeometryPreparationTranslationEligibilityEvidence {
  return { identity, eligibility: { status: "ELIGIBLE", reasons: [] } };
}

const PROBE_TIER = { targetTriangleCount: 1, targetError: 1 } as const;

export function selectFamilies(profile: CorpusProfile, override?: readonly string[]): readonly GridFamily[] {
  const ids = override ?? PROFILE_FAMILY_IDS[profile];
  return TEST_GRID.families.filter((family) => ids.includes(family.id));
}

export interface TargetContext {
  readonly ctx: MeasureContext;
  readonly asset: BuiltCorpusAsset;
  readonly target: PrimitiveTarget;
  readonly sgInput: { readonly assetId: string; readonly sourceDigest: string };
  readonly identity: geometry.GeometryAnalysisIdentity;
  readonly budgets: HarnessExecutionBudgets;
  readonly attributes: readonly string[];
  readonly bounds: PrimitiveBounds;
  readonly inspection: InspectionFacts;
  readonly inspectionMs: number;
  readonly honestEligibility: geometry.GeometryPreparationTranslationEligibilityEvidence | undefined;
}

/** Inspects the target once (real worker) and derives everything a family run needs. */
export async function buildTargetContext(ctx: MeasureContext, asset: BuiltCorpusAsset, target: PrimitiveTarget, budgetsOverride?: HarnessExecutionBudgets): Promise<TargetContext> {
  const { source, entry } = asset;
  const sgInput = { assetId: targetKey(entry.id, target), sourceDigest: asset.digest };
  // RSP-6G-D: the optional override lets the heavy-source cost runs inspect with explicit (product-default) deep-analysis budgets; omitted, the derivation is the unchanged A/B/C one.
  const budgets = budgetsOverride ?? deriveBudgets(source.counts);
  const probe = assembleHarnessLadder({
    source: sgInput,
    runId: ctx.runId,
    target,
    tiers: [
      { tier: "Conservative", ...PROBE_TIER },
      { tier: "Balanced", ...PROBE_TIER },
      { tier: "Aggressive", ...PROBE_TIER },
    ],
    toolchain: ctx.toolchain,
  });
  const inspected = await inspectSource({ runner: ctx.runner, source, sourceGraphHash: sourceGraphHashFor(sgInput), budgets });
  const semanticsEntry = findPrimitiveSemantics(inspected.value, probe.identity);
  return {
    ctx,
    asset,
    target,
    sgInput,
    identity: probe.identity,
    budgets,
    attributes: primitiveAttributeSemantics(source, target),
    bounds: primitiveBounds(source, target),
    inspection: inspectionFacts(inspected.value.state, semanticsEntry),
    inspectionMs: inspected.wallMs,
    honestEligibility: semanticsEntry === undefined ? undefined : bindEligibility(semanticsEntry, probe.identity),
  };
}

export function eligibilityFor(tc: TargetContext, mode: EligibilityMode): geometry.GeometryPreparationTranslationEligibilityEvidence | undefined {
  return mode === "HONEST" ? tc.honestEligibility : assertedEligibility(tc.identity);
}

export interface FamilyRunOptions {
  readonly applyToDocument?: boolean;
  readonly budgets?: HarnessExecutionBudgets;
  readonly timeoutMsPerTier?: number;
  /** Distinguishes recipe ids of otherwise identical runs (kept constant across run-twice comparisons). */
  readonly runIdSuffix?: string;
}

export interface FamilyRunResult {
  readonly logical: FamilyRunLogical;
  readonly diagnostic: FamilyRunDiagnostic;
  /** The raw ladder execution (candidate buffers), for callers that compare outputs directly. Never serialized into a report. */
  readonly execution?: LadderExecution;
}

/** One ladder run of one grid family in one eligibility mode. */
export async function runFamily(tc: TargetContext, family: GridFamily, mode: EligibilityMode, options: FamilyRunOptions = {}, preparationMsMedian = 0): Promise<FamilyRunResult> {
  const baseTriangleCount = tc.inspection.triangleCount ?? 0;
  const plan = planFamily({ family, baseTriangleCount, bounds: tc.bounds, attributes: tc.attributes });
  if (plan.kind === "SKIPPED") {
    return {
      logical: { familyId: family.id, eligibilityMode: mode, status: "SKIPPED", skipReason: plan.reason, retentionBaseTriangleCount: null, stepBoundsDiagonal: null, ladder: null },
      diagnostic: { familyId: family.id, eligibilityMode: mode, ladder: null, ladderToPreparationRatio: null },
    };
  }
  const suffix = options.runIdSuffix === undefined ? "" : `-${options.runIdSuffix}`;
  const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: `${tc.ctx.runId}-${family.id}${suffix}`, target: tc.target, tiers: plan.tiers, toolchain: tc.ctx.toolchain });
  const eligibility = eligibilityFor(tc, mode);
  const eligibilityForRun = eligibility === undefined ? undefined : { identity: assembled.identity, eligibility: eligibility.eligibility };
  const applyToDocument = options.applyToDocument ?? tc.ctx.applyToDocument;
  const execution = await runLadder({
    runner: tc.ctx.runner,
    source: tc.asset.source,
    target: tc.target,
    assembled,
    eligibility: eligibilityForRun,
    budgets: options.budgets ?? tc.budgets,
    options: { ...(applyToDocument === undefined ? {} : { applyToDocument }), ...(options.timeoutMsPerTier === undefined ? {} : { timeoutMsPerTier: options.timeoutMsPerTier }) },
  });
  const extracted = extractLadderEvidence(execution, plan.tiers);
  return {
    logical: {
      familyId: family.id,
      eligibilityMode: mode,
      status: "RAN",
      skipReason: null,
      retentionBaseTriangleCount: plan.retentionBaseTriangleCount,
      stepBoundsDiagonal: plan.boundsDiagonal === null ? null : Number(plan.boundsDiagonal.toPrecision(9)),
      ladder: extracted.logical,
    },
    diagnostic: { familyId: family.id, eligibilityMode: mode, ladder: extracted.diagnostic, ladderToPreparationRatio: preparationMsMedian > 0 ? extracted.diagnostic.wallMs / preparationMsMedian : null },
    execution,
  };
}

export async function measureAssetTarget(ctx: MeasureContext, asset: BuiltCorpusAsset, target: PrimitiveTarget, digestOf: () => string): Promise<AssetMeasurement> {
  const { source, entry } = asset;
  const tc = await buildTargetContext(ctx, asset, target);
  const honestlyEligible = tc.inspection.eligibilityStatus === "ELIGIBLE";

  // Which modes are measured: HONEST always; the asserted probe only where HONEST is not ELIGIBLE.
  const modes: EligibilityMode[] = honestlyEligible ? ["HONEST"] : ["HONEST", "HARNESS_ASSERTED_ELIGIBLE"];

  const preparation: PreparationFacts[] = [];
  let preparationMsSamples: number[] = [];
  for (const mode of modes) {
    const samples: number[] = [];
    let facts: PreparationFacts | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const timed = await prepareTarget({ runner: ctx.runner, source, target, identity: tc.identity, eligibility: eligibilityFor(tc, mode), budgets: tc.budgets });
      samples.push(timed.wallMs);
      facts ??= preparationFacts(mode, timed.value);
    }
    if (facts !== undefined) preparation.push(facts);
    // The cost comparison uses the LAST mode measured (the asserted probe where it exists, since that is the mode the grid runs in).
    preparationMsSamples = samples;
  }
  const preparationMsMedian = median(preparationMsSamples);

  const primaryPreparation = preparation[preparation.length - 1];
  const df1Prepared = primaryPreparation?.triangleCountAfter ?? null;
  const df1Inspection = tc.inspection.triangleCount;

  const families = selectFamilies(ctx.profile, ctx.familyIds);
  const runs: FamilyRunLogical[] = [];
  const runDiagnostics: FamilyRunDiagnostic[] = [];
  for (const mode of modes) {
    // Under HONEST on a non-eligible asset the outcome is the same for every family (the ladder is not ready), so one family is enough evidence.
    const familyList = mode === "HONEST" && !honestlyEligible ? families.slice(0, 1) : families;
    for (const family of familyList) {
      const result = await runFamily(tc, family, mode, {}, preparationMsMedian);
      runs.push(result.logical);
      runDiagnostics.push(result.diagnostic);
    }
  }

  return {
    logical: {
      assetId: entry.id,
      layer: entry.layer,
      target,
      sourceSha256: asset.digest,
      sourceSha256AfterMeasurement: digestOf(),
      attributes: tc.attributes,
      boundsDiagonal: Number(tc.bounds.diagonal.toPrecision(9)),
      inspection: tc.inspection,
      preparation,
      df1: { inspectionTriangleCount: df1Inspection, preparedTriangleCount: df1Prepared, differ: df1Inspection === null || df1Prepared === null ? null : df1Inspection !== df1Prepared },
      runs,
    },
    diagnostic: { assetId: entry.id, target, inspectionMs: tc.inspectionMs, preparationMsSamples, preparationMsMedian, runs: runDiagnostics },
  };
}

/** Wall-clock helper for orchestration-level totals (diagnostic only). */
export function nowMs(): number {
  return performance.now();
}
