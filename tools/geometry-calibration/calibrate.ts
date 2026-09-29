/**
 * The calibration orchestrator: runs the M1-M9 measurements for one profile
 * and assembles a `CalibrationReport`.
 *
 * Order matters: M7 (execution-budget independence) runs FIRST. If a
 * successful candidate differs between two budget/timeout variants, that is
 * an identity defect in the existing stack and the harness STOPS with
 * "NEW IDENTITY ISSUE" instead of producing calibration data on top of it.
 * A measurement with no successful cross-variant comparison is
 * INSUFFICIENT_EVIDENCE: it does not stop the run (nothing proved an identity
 * defect) and it is never reported as INDEPENDENT. The run-level verdict is
 * NOT_MEASURED when no M7 measurement ran.
 *
 * Normal mode measures safe L0/L1 assets only. Heavy mode (M9's progressive
 * safe-stop run) is a separate opt-in and never runs from `validate`.
 */
import { performance } from "node:perf_hooks";
import { buildCorpusAsset, buildCorpusManifest, buildDecodedControlAsset, corpusEntriesForProfile, type BuiltCorpusAsset, type CorpusEntry, type CorpusProfile } from "./corpus.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { HARNESS_VERSION, CORPUS_MANIFEST_VERSION, CORPUS_NOT_GOLDEN_STATEMENT, REPORT_SCHEMA_VERSION, TEST_GRID_NOT_PRODUCT_STATEMENT, TEST_GRID_VERSION, TIMING_DIAGNOSTIC_STATEMENT } from "./harness-version.ts";
import { sourceDigest } from "./gltf-source.ts";
import { TEST_GRID } from "./grid.ts";
import { HEAVY_EXTENDED_RUNG, HEAVY_PROGRESSION_RUNGS, runProgressive, runSafeStopMechanics, type ProgressiveMeasurement } from "./heavy-ladder.ts";
import { createHarnessRunner } from "./jobs.ts";
import { measureAssetTarget, type AssetMeasurementDiagnostic, type AssetMeasurementLogical, type MeasureContext } from "./measure-asset.ts";
import { measureAttributeStorage } from "./measure-attribute-storage.ts";
import { measureBlockedClass, type BlockedClassLogical } from "./measure-blocked.ts";
import { measureBudgetIndependence, NEW_IDENTITY_ISSUE, resolveBudgetIndependenceSummaryVerdict, type BudgetIndependenceLogical } from "./measure-budget-independence.ts";
import { measureIntegrity, type IntegrityLogical } from "./measure-integrity.ts";
import { readPinnedVersions } from "./pinned-versions.ts";
import { buildHarnessToolchain } from "./recipes.ts";
import { UNEXPOSED_PHASES } from "./evidence.ts";
import { collectEnvironment, type CalibrationReport, type M9Logical, type ReportSummary, type RunMode } from "./report.ts";

export interface CalibrateOptions {
  readonly profile: CorpusProfile;
  /** Opt-in heavy mode: adds M9's safe-stop mechanics and the small-rung progression. */
  readonly heavy: boolean;
  /** Restricts the run to these corpus entry ids (tests). */
  readonly entryIds?: readonly string[];
  /** Progress lines (the CLI writes them to stderr). */
  readonly log?: (line: string) => void;
}

/** Raised the moment M7 finds a successful candidate that depends on execution budgets. */
export class NewIdentityIssueError extends Error {
  public readonly evidence: BudgetIndependenceLogical;

  public constructor(evidence: BudgetIndependenceLogical) {
    super(`${NEW_IDENTITY_ISSUE}: a successful candidate for ${evidence.assetId} differs between execution-budget variants`);
    this.name = "NewIdentityIssueError";
    this.evidence = evidence;
  }
}

/**
 * The M7 hard stop: throws `NewIdentityIssueError` if (and only if) the
 * measurement proved a successful candidate differing across budget variants.
 * `INSUFFICIENT_EVIDENCE` and `INDEPENDENT` do not throw.
 */
export function assertNoNewIdentityIssue(measurement: BudgetIndependenceLogical): void {
  if (measurement.verdict === NEW_IDENTITY_ISSUE) throw new NewIdentityIssueError(measurement);
}

/** The run id embedded in every harness recipe id. Constant, so two runs are comparable. */
export const HARNESS_RUN_ID = "rsp6ga";

function countBy<T>(items: readonly T[], keyOf: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    const key = keyOf(item);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

export function buildSummary(input: {
  readonly assets: readonly AssetMeasurementLogical[];
  readonly blocked: readonly BlockedClassLogical[];
  readonly integrity: readonly IntegrityLogical[];
  readonly budget: readonly BudgetIndependenceLogical[];
}): ReportSummary {
  const runs = input.assets.flatMap((asset) => asset.runs.filter((run) => run.status === "RAN"));
  const tiers = runs.flatMap((run) => (run.ladder?.tiers ?? []).map((tier) => ({ mode: run.eligibilityMode, tier })));
  const byMode: Record<string, Record<string, number>> = {};
  for (const mode of ["HONEST", "HARNESS_ASSERTED_ELIGIBLE"]) {
    byMode[mode] = countBy(
      tiers.filter((entry) => entry.mode === mode),
      (entry) => (entry.tier.candidateKind === "NOT_APPLICABLE" ? `job:${entry.tier.jobState}` : entry.tier.candidateKind),
    );
  }
  const allSourcesUnchanged =
    input.assets.every((asset) => asset.sourceSha256 === asset.sourceSha256AfterMeasurement) &&
    input.blocked.every((entry) => entry.measurement.sourceSha256 === entry.measurement.sourceSha256AfterMeasurement) &&
    input.integrity.every((entry) => entry.sourcesUnchanged);
  return {
    assetCount: new Set(input.assets.map((asset) => asset.assetId)).size,
    targetCount: input.assets.length,
    honestEligibilityCounts: countBy(input.assets, (asset) => asset.inspection.eligibilityStatus),
    ladderRunCount: runs.length,
    tierCount: tiers.length,
    candidateKindCounts: byMode,
    allSourcesUnchanged,
    blockedClassesReachedStage40: input.blocked.some((entry) => entry.summary.honestPathReachedStage40),
    blockedClassesReachedStage40UnderAssertedProbe: input.blocked.some((entry) => entry.summary.assertedProbeReachedStage40),
    budgetIndependenceVerdict: resolveBudgetIndependenceSummaryVerdict(input.budget),
    df1TargetsWithDifferingCounts: input.assets.filter((asset) => asset.df1.differ === true).length,
  };
}

export async function calibrate(options: CalibrateOptions): Promise<CalibrationReport> {
  const log = options.log ?? ((): void => undefined);
  const started = performance.now();
  const runner = createHarnessRunner();
  const toolchain = buildHarnessToolchain();
  const ctx: MeasureContext = { runner, toolchain, runId: HARNESS_RUN_ID, profile: options.profile };
  const allEntries = corpusEntriesForProfile(options.profile);
  const entries = options.entryIds === undefined ? allEntries : allEntries.filter((entry) => options.entryIds?.includes(entry.id) === true);
  const built = new Map<string, BuiltCorpusAsset>();
  const assetOf = (entry: CorpusEntry): BuiltCorpusAsset => {
    const cached = built.get(entry.id);
    if (cached !== undefined) return cached;
    const asset = buildCorpusAsset(entry);
    built.set(entry.id, asset);
    return asset;
  };
  const withRole = (role: CorpusEntry["roles"][number]): readonly CorpusEntry[] => entries.filter((entry) => entry.roles.includes(role));
  const sha = (value: unknown): string => sha256OfCanonicalJson(value);

  // M7 first: an identity defect stops everything.
  const budget: BudgetIndependenceLogical[] = [];
  for (const entry of withRole("M7_BUDGET_INDEPENDENCE")) {
    const target = entry.targets[0];
    if (target === undefined) continue;
    log(`M7 ${entry.id}`);
    const measurement = await measureBudgetIndependence(ctx, assetOf(entry), target, sha);
    budget.push(measurement.logical);
    assertNoNewIdentityIssue(measurement.logical);
  }

  const assets: AssetMeasurementLogical[] = [];
  const assetDiagnostics: AssetMeasurementDiagnostic[] = [];
  for (const entry of withRole("GRID")) {
    const asset = assetOf(entry);
    for (const target of entry.targets) {
      log(`M1-M4 ${entry.id} m${String(target.meshIndex)}p${String(target.primitiveIndex)}`);
      const measurement = await measureAssetTarget(ctx, asset, target, () => sourceDigest(asset.source));
      assets.push(measurement.logical);
      assetDiagnostics.push(measurement.diagnostic);
    }
  }

  const blocked: BlockedClassLogical[] = [];
  for (const entry of withRole("M5_BLOCKED_CLASS")) {
    const asset = assetOf(entry);
    for (const target of entry.targets) {
      log(`M5 ${entry.id}`);
      const measurement = await measureBlockedClass(ctx, asset, target, () => sourceDigest(asset.source));
      blocked.push(measurement.logical);
      assetDiagnostics.push(measurement.diagnostic);
    }
  }

  const integrity: IntegrityLogical[] = [];
  for (const entry of withRole("M6_SHARED_ACCESSORS")) {
    log(`M6 ${entry.id}`);
    integrity.push((await measureIntegrity(ctx, entry, assetOf(entry))).logical);
  }

  const storageEntries = withRole("M8_STORAGE_AUDIT");
  log(`M8 ${String(storageEntries.length)} storage variants`);
  const storage = await measureAttributeStorage(
    ctx,
    storageEntries.flatMap((entry) =>
      entry.targets.slice(0, 1).map((target) => {
        const decodedControl = buildDecodedControlAsset(entry);
        const asset = assetOf(entry);
        return decodedControl === undefined || entry.id === "L0-storage-normal-float32" ? { asset, target } : { asset, target, decodedControl };
      }),
    ),
  );

  let m9: M9Logical = { state: "NOT_RUN", reason: "heavy mode not requested (pass --heavy); normal mode measures safe L0/L1 assets only and never runs the progression" };
  let m9Diagnostic: CalibrationReport["diagnostic"]["m9"] = null;
  if (options.heavy) {
    log("M9 safe-stop mechanics (tiny rungs)");
    const mechanics = await runSafeStopMechanics(ctx);
    log("M9 progressive small-rung run");
    const rungs = options.profile === "extended" ? [...HEAVY_PROGRESSION_RUNGS, HEAVY_EXTENDED_RUNG] : HEAVY_PROGRESSION_RUNGS;
    const progression: ProgressiveMeasurement = await runProgressive(ctx, { rungs, wallBudgetMsPerRung: 300_000, timeoutMsPerTier: 120_000, familyId: "topology+precision" });
    m9 = { state: "RAN", mechanics: mechanics.logical, progression: progression.logical };
    m9Diagnostic = { mechanics: mechanics.diagnostic, progression: progression.diagnostic.rungs };
  }

  const mode: RunMode = options.heavy ? "HEAVY" : "NORMAL";
  const measuredEntries = entries.filter((entry) => built.has(entry.id));
  return {
    logical: {
      reportSchemaVersion: REPORT_SCHEMA_VERSION,
      harnessVersion: HARNESS_VERSION,
      corpusStatement: CORPUS_NOT_GOLDEN_STATEMENT,
      corpusManifestVersion: CORPUS_MANIFEST_VERSION,
      corpusManifestSha256: sha(buildCorpusManifest(measuredEntries)),
      testGridVersion: TEST_GRID_VERSION,
      testGridStatement: TEST_GRID_NOT_PRODUCT_STATEMENT,
      testGrid: TEST_GRID,
      pinnedVersions: readPinnedVersions(),
      harnessToolchainIdentity: String(toolchain.identity),
      profile: options.profile,
      mode,
      phasesNotMeasured: UNEXPOSED_PHASES,
      summary: buildSummary({ assets, blocked, integrity, budget }),
      assets,
      m5BlockedClasses: blocked,
      m6Integrity: integrity,
      m7BudgetIndependence: budget,
      m8AttributeStorage: storage.logical,
      m9,
    },
    diagnostic: { timingStatement: TIMING_DIAGNOSTIC_STATEMENT, environment: collectEnvironment(), totalWallMs: performance.now() - started, assets: assetDiagnostics, m9: m9Diagnostic },
  };
}
