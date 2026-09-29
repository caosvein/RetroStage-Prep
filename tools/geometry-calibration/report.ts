/**
 * The calibration report: raw shape, deterministic projection, digest,
 * run-twice comparison and Markdown rendering.
 *
 * Two evidence classes are kept apart BY CONSTRUCTION:
 *
 *   LogicalReport     deterministic facts. No timestamp, no wall clock, no
 *                     host name, nothing environment dependent. This is what
 *                     run-twice equality, the logical digest and every test
 *                     assertion refer to.
 *   DiagnosticReport  environment metadata and timings. Labelled diagnostic,
 *                     never asserted, never hashed into the logical digest.
 *
 * `projectLogicalEvidence` is the ONE explicit function that yields the
 * logical evidence from a raw report: it takes `report.logical` only,
 * rejects any key that looks like a timing or clock field, and rounds every
 * non-integer number to LOGICAL_ROUNDING_DECIMALS. No cross-platform bitwise
 * claim is made: equality is same-host, same-Node, same-dependency.
 */
import { arch, availableParallelism, platform, release, totalmem, version as osVersion } from "node:os";
import { canonicalJsonStringify, roundDerived, sha256OfCanonicalJson } from "./canonical-json.ts";
import { HARNESS_VERSION, LOGICAL_ROUNDING_DECIMALS, NOT_MEASURED } from "./harness-version.ts";
import type { CORPUS_MANIFEST_VERSION, CORPUS_NOT_GOLDEN_STATEMENT, REPORT_SCHEMA_VERSION, TEST_GRID_NOT_PRODUCT_STATEMENT, TEST_GRID_VERSION, TIMING_DIAGNOSTIC_STATEMENT } from "./harness-version.ts";
import type { CorpusProfile } from "./corpus.ts";
import type { AssetMeasurementDiagnostic, AssetMeasurementLogical } from "./measure-asset.ts";
import type { BlockedClassLogical } from "./measure-blocked.ts";
import type { IntegrityLogical } from "./measure-integrity.ts";
import type { BudgetIndependenceLogical, BudgetIndependenceSummaryVerdict } from "./measure-budget-independence.ts";
import type { StorageAuditLogical } from "./measure-attribute-storage.ts";
import type { ProgressiveLogical, RungDiagnostic, SafeStopMechanicsLogical } from "./heavy-ladder.ts";
import type { PinnedVersions } from "./pinned-versions.ts";
import type { TestGrid } from "./grid.ts";
import type { UNEXPOSED_PHASES } from "./evidence.ts";

export type RunMode = "NORMAL" | "HEAVY";

export type M9Logical =
  | { readonly state: "NOT_RUN"; readonly reason: string }
  | { readonly state: "RAN"; readonly mechanics: SafeStopMechanicsLogical; readonly progression: ProgressiveLogical };

export interface ReportSummary {
  readonly assetCount: number;
  readonly targetCount: number;
  readonly honestEligibilityCounts: Readonly<Record<string, number>>;
  readonly ladderRunCount: number;
  readonly tierCount: number;
  /** Candidate outcome kind -> tier count, per eligibility mode. */
  readonly candidateKindCounts: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly allSourcesUnchanged: boolean;
  /** M5 regression guard, HONEST path only: must be false. */
  readonly blockedClassesReachedStage40: boolean;
  /** M5 finding, forced-eligibility probe: whether the blocked classes reach Stage 40 once 6A eligibility is asserted. */
  readonly blockedClassesReachedStage40UnderAssertedProbe: boolean;
  /** M7 run-level verdict: NOT_MEASURED when no M7 measurement ran; INDEPENDENT only when at least one real cross-budget comparison occurred and everything compared matched. */
  readonly budgetIndependenceVerdict: BudgetIndependenceSummaryVerdict;
  readonly df1TargetsWithDifferingCounts: number;
}

export interface LogicalReport {
  readonly reportSchemaVersion: typeof REPORT_SCHEMA_VERSION;
  readonly harnessVersion: typeof HARNESS_VERSION;
  readonly corpusStatement: typeof CORPUS_NOT_GOLDEN_STATEMENT;
  readonly corpusManifestVersion: typeof CORPUS_MANIFEST_VERSION;
  readonly corpusManifestSha256: string;
  readonly testGridVersion: typeof TEST_GRID_VERSION;
  readonly testGridStatement: typeof TEST_GRID_NOT_PRODUCT_STATEMENT;
  readonly testGrid: TestGrid;
  readonly pinnedVersions: PinnedVersions;
  readonly harnessToolchainIdentity: string;
  readonly profile: CorpusProfile;
  readonly mode: RunMode;
  readonly phasesNotMeasured: typeof UNEXPOSED_PHASES;
  readonly summary: ReportSummary;
  readonly assets: readonly AssetMeasurementLogical[];
  readonly m5BlockedClasses: readonly BlockedClassLogical[];
  readonly m6Integrity: readonly IntegrityLogical[];
  readonly m7BudgetIndependence: readonly BudgetIndependenceLogical[];
  readonly m8AttributeStorage: StorageAuditLogical;
  readonly m9: M9Logical;
}

export interface EnvironmentMetadata {
  readonly harnessVersion: string;
  readonly nodeVersion: string;
  readonly v8Version: string;
  readonly platform: string;
  readonly osRelease: string;
  readonly osVersion: string;
  readonly arch: string;
  readonly cpuCount: number;
  readonly totalMemoryBytes: number;
}

export interface DiagnosticReport {
  readonly timingStatement: typeof TIMING_DIAGNOSTIC_STATEMENT;
  readonly environment: EnvironmentMetadata;
  readonly totalWallMs: number;
  readonly assets: readonly AssetMeasurementDiagnostic[];
  readonly m9: { readonly mechanics: SafeStopMechanicsDiagnostic; readonly progression: readonly RungDiagnostic[] } | null;
}

export interface SafeStopMechanicsDiagnostic {
  readonly forcedWallBudget: readonly RungDiagnostic[];
  readonly forcedTierTimeout: readonly RungDiagnostic[];
  readonly forcedResourceLimit: readonly RungDiagnostic[];
}

export interface CalibrationReport {
  readonly logical: LogicalReport;
  readonly diagnostic: DiagnosticReport;
}

export function collectEnvironment(): EnvironmentMetadata {
  return {
    harnessVersion: HARNESS_VERSION,
    nodeVersion: process.version,
    v8Version: process.versions.v8,
    platform: platform(),
    osRelease: release(),
    osVersion: osVersion(),
    arch: arch(),
    cpuCount: availableParallelism(),
    totalMemoryBytes: totalmem(),
  };
}

// ---------------------------------------------------------------------------
// Projection
// ---------------------------------------------------------------------------

export class LogicalEvidenceError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "LogicalEvidenceError";
  }
}

/** Keys that mark timing, clock or sampling data: they must never appear inside logical evidence. */
const FORBIDDEN_LOGICAL_KEY = /(?:Ms|Samples|Median|Timestamp|timestamp|Date|Time|Hostname)$|^(?:date|time|hostname|pid)$/;

function normalize(value: unknown, path: string): unknown {
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new LogicalEvidenceError(`non-finite number in logical evidence at ${path}`);
    return Number.isInteger(value) ? (Object.is(value, -0) ? 0 : value) : roundDerived(value, LOGICAL_ROUNDING_DECIMALS);
  }
  if (Array.isArray(value)) return (value as readonly unknown[]).map((item, index) => normalize(item, `${path}[${String(index)}]`));
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, member] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_LOGICAL_KEY.test(key)) throw new LogicalEvidenceError(`timing/clock-like key "${key}" found in logical evidence at ${path}`);
      if (member === undefined) continue;
      result[key] = normalize(member, `${path}.${key}`);
    }
    return result;
  }
  throw new LogicalEvidenceError(`unsupported value (${typeof value}) in logical evidence at ${path}`);
}

/** The explicit logical projection of a raw report (see this module's header). */
export function projectLogicalEvidence(report: CalibrationReport): LogicalReport {
  return normalize(report.logical, "$") as LogicalReport;
}

export function logicalDigest(projection: LogicalReport): string {
  return sha256OfCanonicalJson(projection);
}

export function logicalJson(projection: LogicalReport, indent = 2): string {
  return canonicalJsonStringify(projection, indent);
}

export interface RunComparison {
  readonly logicalEqual: boolean;
  readonly digestA: string;
  readonly digestB: string;
  readonly firstDifference: string | null;
}

function firstDifference(a: unknown, b: unknown, path: string): string | null {
  if (a === b) return null;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return path;
  if (Array.isArray(a) !== Array.isArray(b)) return path;
  const recordA = a as Record<string, unknown>;
  const recordB = b as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(recordA), ...Object.keys(recordB)])].sort();
  for (const key of keys) {
    const found = firstDifference(recordA[key], recordB[key], Array.isArray(a) ? `${path}[${key}]` : `${path}.${key}`);
    if (found !== null) return found;
  }
  return null;
}

/** Run-twice equality: two reports are logically equal iff their projections are structurally identical. */
export function compareLogicalEvidence(a: CalibrationReport, b: CalibrationReport): RunComparison {
  const projectionA = projectLogicalEvidence(a);
  const projectionB = projectLogicalEvidence(b);
  const digestA = logicalDigest(projectionA);
  const digestB = logicalDigest(projectionB);
  return { logicalEqual: digestA === digestB, digestA, digestB, firstDifference: digestA === digestB ? null : firstDifference(projectionA, projectionB, "$") };
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

function cell(value: unknown): string {
  if (value === null || value === undefined) return "-";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(roundDerived(value, LOGICAL_ROUNDING_DECIMALS));
  if (typeof value === "string") return value.replace(/\|/g, "\\|");
  if (typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function table(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const head = `| ${headers.join(" | ")} |`;
  const rule = `| ${headers.map(() => "---").join(" | ")} |`;
  return [head, rule, ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`)].join("\n");
}

function fmt(value: number | null | undefined, digits = 4): string {
  return value === null || value === undefined ? "-" : String(Number(value.toFixed(digits)));
}

export function renderMarkdown(report: CalibrationReport): string {
  const logical = projectLogicalEvidence(report);
  const environment = report.diagnostic.environment;
  const lines: string[] = [];
  lines.push("# RSP-6G-A measurement report");
  lines.push("");
  lines.push(`> ${logical.corpusStatement}`);
  lines.push(`> ${logical.testGridStatement}`);
  lines.push(`> ${report.diagnostic.timingStatement}`);
  lines.push("");
  lines.push(`Harness ${logical.harnessVersion} | report schema ${logical.reportSchemaVersion} | corpus ${logical.corpusManifestVersion} (${logical.corpusManifestSha256.slice(0, 16)}...) | grid ${logical.testGridVersion} | profile ${logical.profile} | mode ${logical.mode}`);
  lines.push(`Logical digest: \`${logicalDigest(logical)}\``);
  lines.push("");
  lines.push("## Environment (diagnostic, not logical evidence)");
  lines.push("");
  lines.push(
    table(
      ["field", "value"],
      [
        ["node", environment.nodeVersion],
        ["v8", environment.v8Version],
        ["platform", environment.platform],
        ["os release", environment.osRelease],
        ["arch", environment.arch],
        ["cpu count", environment.cpuCount],
        ["total memory bytes", environment.totalMemoryBytes],
        ["harness version", environment.harnessVersion],
        ["total wall ms (diagnostic)", fmt(report.diagnostic.totalWallMs, 0)],
      ],
    ),
  );
  lines.push("");
  lines.push("## Pinned production dependencies");
  lines.push("");
  lines.push(table(["dependency", "version"], [["validator", logical.pinnedVersions.gltfValidator], ["glTF-Transform core", logical.pinnedVersions.gltfTransformCore], ["simplifier", logical.pinnedVersions.meshoptimizer]]));
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  const summary = logical.summary;
  lines.push(
    table(
      ["metric", "value"],
      [
        ["assets / targets", `${String(summary.assetCount)} / ${String(summary.targetCount)}`],
        ["honest eligibility", JSON.stringify(summary.honestEligibilityCounts)],
        ["ladder runs / tiers", `${String(summary.ladderRunCount)} / ${String(summary.tierCount)}`],
        ["candidate kinds by mode", JSON.stringify(summary.candidateKindCounts)],
        ["all sources unchanged (M6)", summary.allSourcesUnchanged],
        ["blocked classes reached Stage 40, honest path (M5 guard)", summary.blockedClassesReachedStage40],
        ["blocked classes reached Stage 40, forced-eligibility probe (M5 finding)", summary.blockedClassesReachedStage40UnderAssertedProbe],
        ["budget independence (M7)", summary.budgetIndependenceVerdict],
        ["targets whose inspection and prepared triangle counts differ (DF-1)", summary.df1TargetsWithDifferingCounts],
      ],
    ),
  );
  lines.push("");
  lines.push("## Corpus, honest eligibility and DF-1 counts (M4)");
  lines.push("");
  lines.push(
    table(
      ["asset", "primitive", "tris (inspection)", "tris (prepared)", "differ", "honest eligibility", "reason codes", "prep ready", "source sha256 (16)"],
      logical.assets.map((asset) => [
        asset.assetId,
        `m${String(asset.target.meshIndex)}p${String(asset.target.primitiveIndex)}`,
        asset.df1.inspectionTriangleCount,
        asset.df1.preparedTriangleCount,
        asset.df1.differ,
        asset.inspection.eligibilityStatus,
        asset.inspection.eligibilityReasonCodes.join(","),
        asset.preparation.map((entry) => `${entry.eligibilityMode === "HONEST" ? "H" : "A"}:${String(entry.readyForDownstreamSimplification)}`).join(" "),
        asset.sourceSha256.slice(0, 16),
      ]),
    ),
  );
  lines.push("");
  lines.push("## Ladder, precision and preservation grid (M1-M3)");
  lines.push("");
  lines.push("Mode `H` = HONEST eligibility; `A` = HARNESS_ASSERTED_ELIGIBLE probe (eligibility forced, never a production path). `xor` = worst measured view xorOverUnion; `step` = requested absolute step; `maxDisp` = measured max position displacement.");
  lines.push("");
  const gridRows: unknown[][] = [];
  for (const asset of logical.assets) {
    for (const run of asset.runs) {
      if (run.ladder === null) {
        gridRows.push([asset.assetId, run.familyId, run.eligibilityMode === "HONEST" ? "H" : "A", "-", "-", "-", "-", "-", `SKIPPED: ${run.skipReason ?? ""}`, "-", "-", "-", "-"]);
        continue;
      }
      for (const tier of run.ladder.tiers) {
        gridRows.push([
          asset.assetId,
          run.familyId,
          run.eligibilityMode === "HONEST" ? "H" : "A",
          tier.request.tier,
          tier.request.requestedTargetTriangleCount,
          tier.topology?.candidateTriangleCount ?? tier.candidateKind,
          tier.topology?.targetReached ?? "-",
          tier.topology?.meshoptimizerResultError ?? "-",
          tier.candidateKind === "GENERATED" || tier.candidateKind === "NO_REDUCTION" ? tier.candidateKind : tier.reason ?? tier.jobState,
          tier.request.requestedPositionStep ?? "-",
          tier.precision?.maxPositionDisplacement ?? tier.precision?.kind ?? "-",
          tier.preservation?.overallStatus ?? tier.preservation?.outcomeKind ?? "-",
          tier.preservation?.worstXorOverUnion ?? "-",
        ]);
      }
    }
  }
  lines.push(table(["asset", "family", "mode", "slot", "target tris", "candidate tris", "reached", "meshopt err", "outcome/reason", "step", "maxDisp", "6E status", "xor"], gridRows));
  lines.push("");
  lines.push("## M5 blocked classes");
  lines.push("");
  lines.push(
    table(
      ["asset", "honest eligibility", "reason codes", "honest path blocked", "honest reached Stage 40", "probe: candidate generated", "probe: reached Stage 40", "probe candidate kinds"],
      logical.m5BlockedClasses.map((entry) => [
        entry.assetId,
        entry.summary.honestEligibilityStatus,
        entry.summary.honestEligibilityReasonCodes.join(","),
        entry.summary.honestPathBlocked,
        entry.summary.honestPathReachedStage40,
        entry.summary.assertedProbeGeneratedCandidate,
        entry.summary.assertedProbeReachedStage40,
        entry.summary.assertedProbeCandidateKinds.join(","),
      ]),
    ),
  );
  lines.push("");
  lines.push("## M6 source integrity and shared accessors");
  lines.push("");
  lines.push(
    table(
      ["asset", "sources unchanged", "resource bytes intact", "shared accessors", "duplicated accessors", "order independent", "shared == duplicated (data)", "every target produced output", "in-worker accessor state"],
      logical.m6Integrity.map((entry) => [entry.assetId, entry.sourcesUnchanged, entry.resourceBytesIntact, entry.sharedAccessorCount, entry.duplicatedAccessorCount, entry.orderIndependent, entry.sharedEqualsDuplicatedData, entry.everyTargetProducedOutput, entry.inWorkerAccessorStateAfterApply]),
    ),
  );
  lines.push("");
  lines.push("## M7 execution-budget independence");
  lines.push("");
  lines.push("INDEPENDENT means at least one successful cross-budget candidate comparison actually occurred and every compared candidate matched. Zero comparisons is INSUFFICIENT_EVIDENCE (or NOT_MEASURED when M7 did not run); a failed, timed-out or resource-limited variant yields no comparison and is not, by itself, a mismatch. A compared mismatch is NEW IDENTITY ISSUE and stops the run. The absence of a measured mismatch is not evidence of independence.");
  lines.push("");
  if (logical.m7BudgetIndependence.length === 0) {
    lines.push(`${NOT_MEASURED}: no M7 fixture was part of this run (run-level verdict ${logical.summary.budgetIndependenceVerdict}).`);
  } else {
    lines.push(table(["asset", "compared tiers", "candidate output independent", "preservation evidence independent", "verdict"], logical.m7BudgetIndependence.map((entry) => [entry.assetId, entry.comparedTierCount, entry.candidateOutputIndependent ?? NOT_MEASURED, entry.preservationEvidenceIndependent ?? NOT_MEASURED, entry.verdict])));
  }
  lines.push("");
  lines.push("## M8 NORMAL/TEXCOORD storage audit");
  lines.push("");
  lines.push(`Validator: ${logical.m8AttributeStorage.validatorPackage}`);
  lines.push("");
  lines.push(
    table(
      ["asset", "extension", "validator errors", "validator issue codes", "inspection", "6A eligibility", "attribute-aware kinds", "candidate tris", "topology == float32 control", "Jaccard vs float32 control", "topology == decoded control", "Jaccard vs decoded control"],
      logical.m8AttributeStorage.rows.map((row) => [
        row.assetId,
        row.variant === "EXTENSION_UNDECLARED" ? "undeclared" : "KHR_mesh_quantization used+required",
        row.validator.errorCount,
        row.validator.issueCodes.join(","),
        row.inspection.state,
        row.inspection.eligibilityStatus,
        row.attributeAwareFamily.candidateKinds.join(","),
        row.attributeAwareFamily.candidateTriangleCounts.map((count) => cell(count)).join(","),
        row.matchesFloat32ControlTopology,
        row.triangleSetJaccardWithControl.map((value) => cell(value)).join(","),
        row.topologyMatchesDecodedFloat32Control,
        row.triangleSetJaccardWithDecodedControl.map((value) => cell(value)).join(","),
      ]),
    ),
  );
  lines.push("");
  lines.push("## M9 safe-stop mechanics");
  lines.push("");
  if (logical.m9.state === "NOT_RUN") {
    lines.push(`Not run: ${logical.m9.reason}`);
  } else {
    const probes = logical.m9.mechanics;
    const rows: unknown[][] = [];
    for (const [name, progressive] of [["forced wall budget", probes.forcedWallBudget], ["forced 1 ms tier timeout", probes.forcedTierTimeout], ["forced tiny domain limit", probes.forcedResourceLimit], ["heavy progression", logical.m9.progression]] as const) {
      for (const rung of progressive.rungs) rows.push([name, rung.rungId, rung.triangleCount, rung.status, rung.stopCause, rung.notRunReason, rung.ladder?.tiers.map((tier) => tier.candidateKind === "NOT_APPLICABLE" ? tier.jobState : tier.candidateKind).join(",") ?? "-"]);
    }
    lines.push(table(["probe", "rung", "triangles", "status", "stop cause", "not-run reason", "tier outcomes"], rows));
  }
  lines.push("");
  lines.push("## Phases the production path does not expose");
  lines.push("");
  lines.push(table(["phase", "value"], logical.phasesNotMeasured.map((entry) => [entry.phase, entry.value])));
  lines.push("");
  lines.push("## Diagnostic timings (approximate, environment dependent)");
  lines.push("");
  lines.push(
    table(
      ["asset", "primitive", "inspection ms", "prep ms median of 3", "slowest ladder ms", "slowest ladder / prep"],
      report.diagnostic.assets.map((asset) => {
        const ladderTimes = asset.runs.map((run) => run.ladder?.wallMs ?? 0);
        const slowest = Math.max(0, ...ladderTimes);
        return [asset.assetId, `m${String(asset.target.meshIndex)}p${String(asset.target.primitiveIndex)}`, fmt(asset.inspectionMs, 0), fmt(asset.preparationMsMedian, 0), fmt(slowest, 0), asset.preparationMsMedian > 0 ? fmt(slowest / asset.preparationMsMedian, 1) : "-"];
      }),
    ),
  );
  lines.push("");
  const m9 = report.diagnostic.m9;
  if (m9 !== null) {
    lines.push("### M9 rung timings (diagnostic)");
    lines.push("");
    const rungRows = (label: string, rungs: readonly RungDiagnostic[]): (readonly unknown[])[] => rungs.map((rung) => [label, rung.rungId, rung.wallMs === null ? "not run" : fmt(rung.wallMs, 0), rung.rssBytesAfter === null ? "-" : fmt(rung.rssBytesAfter / (1024 * 1024), 0)]);
    lines.push(
      table(
        ["probe", "rung", "wall ms", "rss MiB after"],
        [...rungRows("forced wall budget", m9.mechanics.forcedWallBudget), ...rungRows("forced 1 ms tier timeout", m9.mechanics.forcedTierTimeout), ...rungRows("forced tiny domain limit", m9.mechanics.forcedResourceLimit), ...rungRows("heavy progression", m9.progression)],
      ),
    );
    lines.push("");
  }
  return lines.join("\n");
}
