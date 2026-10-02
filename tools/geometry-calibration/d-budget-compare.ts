/**
 * RSP-6G-D (D11): the PURE core of the budget-independence proof.
 *
 * WHAT IS PROVED. Execution budgets (domain, preservation, basis, quantization, tangent, deep-analysis limits) and the per-job timeout are orchestration
 * inputs. They are deliberately NOT part of `RecipeHash`, `LogicalOutputIdentity` or any aesthetic output identity. That is only sound if a recipe that
 * fully SUCCEEDS under a sufficient budget A produces the identical candidate under a larger sufficient budget B:
 *
 *   same source + same recipe + same toolchain + budget A (sufficient) + budget B > A (sufficient)
 *     -> RecipeHash equal, LogicalOutputIdentity equal, every candidate data digest equal (indices, positions, tangents), output SHA equal.
 *
 * A difference is a NEW IDENTITY ISSUE: it is never "fixed" by putting the budget profile into an identity (that would turn an execution parameter into
 * aesthetic identity); the run STOPS and reports it.
 *
 * EVIDENCE RULE (RSP-6G-A CORR1, unchanged): no evidence is not evidence of independence.
 *   INDEPENDENT            at least one pair of tiers succeeded under BOTH budgets and every compared field of every compared pair is equal, and no tier
 *                          succeeded under one budget only.
 *   NEW IDENTITY ISSUE     at least one compared field differs (a pre-run identity at all; a candidate output digest when both sides succeeded).
 *   INSUFFICIENT_EVIDENCE  no pair succeeded under both budgets, or a tier succeeded under one budget only (a larger budget must never turn a success into a
 *                          failure, and a smaller one never into a success that disappears: that is missing evidence and is reported, not concluded).
 *
 * This module is pure: observations in, verdicts and digests out. It runs nothing; `d-budget-independence.ts` runs the real worker and feeds it.
 * Preservation evidence (the location lists are bounded by caps that differ by budget and are therefore not recorded) is compared and reported but
 * never decides the verdict, exactly as in the RSP-6G-A M7 proof.
 */
import { geometry } from "./built-packages.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { NOT_MEASURED } from "./harness-version.ts";
import { INSUFFICIENT_EVIDENCE, NEW_IDENTITY_ISSUE, type BudgetIndependenceSummaryVerdict, type BudgetIndependenceVerdict } from "./measure-budget-independence.ts";

export const D_BUDGET_INDEPENDENCE_VERSION = "rsp6gd.budgetIndependence.v1" as const;

/**
 * The two sufficient budget profiles every proof case runs under, as plain numbers (they are configuration, so they are part of the logical evidence).
 * The count-derived limits (domain, preservation, basis, quantization, tangent, attribute budgets) are `countFactor` times the asset's counts, so they are
 * fixed by the factor and the corpus; the fixed caps are recorded here.
 */
export interface DBudgetProfileRecord {
  readonly budgetId: "A" | "B";
  /** Multiplier on every count-derived limit (the harness derivation's `factor`). */
  readonly countFactor: number;
  readonly timeoutMsPerJob: number;
  readonly maxReferenceViewCount: number;
  readonly maxRasterEdge: number;
  readonly maxTotalRasterPixels: number;
  /** Multiplier applied to the harness derivation's deep-topology-analysis limits (per primitive and cumulative per source). */
  readonly deepAnalysisMultiplier: number;
}

/** What one tier produced under one budget. Everything here is deterministic (no timing, no path, no memory). */
export interface DBudgetObservation {
  readonly jobState: string;
  readonly candidateKind: string;
  /** Known BEFORE any worker runs (from the assembled recipe); a budget cannot reach it. */
  readonly recipeHash: string;
  /** Known BEFORE any worker runs (the RSP-4 exit equation over the recipe, source graph and toolchain). */
  readonly logicalOutputIdentity: string;
  readonly topologyLogicalOutputIdentity: string | null;
  readonly precisionLogicalOutputIdentity: string | null;
  readonly topologyIndicesSha256: string | null;
  readonly finalIndicesSha256: string | null;
  readonly finalPositionsSha256: string | null;
  readonly tangentsSha256: string | null;
  /** Digest of the data digests only (the candidate bytes' digests). */
  readonly dataSha256: string | null;
  /** Digest of the data digests AND the logical output identities; `null` iff the tier produced no candidate output. */
  readonly outputSha256: string | null;
  /** Digest of the preservation evidence, informational only. */
  readonly preservationSha256: string | null;
}

/** The fields compared when both sides produced an output; the first two are compared even when neither did (they exist before the worker runs). */
export const D_BUDGET_PRE_RUN_FIELDS = ["recipeHash", "logicalOutputIdentity"] as const;
export const D_BUDGET_OUTPUT_FIELDS = ["topologyLogicalOutputIdentity", "precisionLogicalOutputIdentity", "topologyIndicesSha256", "finalIndicesSha256", "finalPositionsSha256", "tangentsSha256", "dataSha256", "outputSha256"] as const;
export type DBudgetPreRunField = (typeof D_BUDGET_PRE_RUN_FIELDS)[number];
export type DBudgetOutputField = (typeof D_BUDGET_OUTPUT_FIELDS)[number];

export type DBudgetTierStatus = "MATCH" | "MISMATCH" | "ONE_SIDED" | "NOT_COMPARED";

export interface DBudgetTierComparison {
  readonly tier: string;
  readonly targetTriangleCount: number;
  readonly targetError: number;
  readonly budgetA: DBudgetObservation | null;
  readonly budgetB: DBudgetObservation | null;
  readonly status: DBudgetTierStatus;
  readonly differingFields: readonly string[];
  /** `null` unless both sides produced an output. Informational. */
  readonly preservationEvidenceEqual: boolean | null;
}

function hasOutput(observation: DBudgetObservation | null): observation is DBudgetObservation {
  return observation !== null && observation.outputSha256 !== null;
}

/**
 * Compares one tier's two observations. Pure.
 *   - a pre-run identity (RecipeHash, LogicalOutputIdentity) that differs is a MISMATCH even when no candidate exists (a budget can never reach it);
 *   - when BOTH sides produced an output, every output field is compared (any difference is a MISMATCH, all equal is a MATCH);
 *   - exactly one side producing an output is ONE_SIDED (missing evidence, never a match);
 *   - neither side producing an output is NOT_COMPARED.
 */
export function compareBudgetObservations(a: DBudgetObservation | null, b: DBudgetObservation | null): { readonly status: DBudgetTierStatus; readonly differingFields: readonly string[]; readonly preservationEvidenceEqual: boolean | null } {
  const differing: string[] = [];
  if (a !== null && b !== null) {
    for (const field of D_BUDGET_PRE_RUN_FIELDS) if (a[field] !== b[field]) differing.push(field);
  }
  const aOk = hasOutput(a);
  const bOk = hasOutput(b);
  if (aOk && bOk) {
    for (const field of D_BUDGET_OUTPUT_FIELDS) if (a[field] !== b[field]) differing.push(field);
    return { status: differing.length === 0 ? "MATCH" : "MISMATCH", differingFields: differing, preservationEvidenceEqual: a.preservationSha256 === b.preservationSha256 };
  }
  if (differing.length > 0) return { status: "MISMATCH", differingFields: differing, preservationEvidenceEqual: null };
  if (aOk !== bOk) return { status: "ONE_SIDED", differingFields: [], preservationEvidenceEqual: null };
  return { status: "NOT_COMPARED", differingFields: [], preservationEvidenceEqual: null };
}

export function buildTierComparison(input: { readonly tier: string; readonly targetTriangleCount: number; readonly targetError: number; readonly budgetA: DBudgetObservation | null; readonly budgetB: DBudgetObservation | null }): DBudgetTierComparison {
  const compared = compareBudgetObservations(input.budgetA, input.budgetB);
  return { tier: input.tier, targetTriangleCount: input.targetTriangleCount, targetError: input.targetError, budgetA: input.budgetA, budgetB: input.budgetB, status: compared.status, differingFields: compared.differingFields, preservationEvidenceEqual: compared.preservationEvidenceEqual };
}

export interface DBudgetCaseCounts {
  /** Tiers that produced an output under BOTH budgets. */
  readonly comparedTierCount: number;
  /** Tiers with at least one differing compared field. */
  readonly mismatchCount: number;
  /** Tiers that produced an output under exactly one budget. */
  readonly oneSidedCount: number;
}

export function countTierComparisons(tiers: readonly Pick<DBudgetTierComparison, "status" | "budgetA" | "budgetB">[]): DBudgetCaseCounts {
  let comparedTierCount = 0;
  let mismatchCount = 0;
  let oneSidedCount = 0;
  for (const tier of tiers) {
    if (tier.status === "MISMATCH") mismatchCount += 1;
    if (tier.status === "ONE_SIDED") oneSidedCount += 1;
    if (hasOutput(tier.budgetA) && hasOutput(tier.budgetB)) comparedTierCount += 1;
  }
  return { comparedTierCount, mismatchCount, oneSidedCount };
}

/** The verdict rule of ONE proof case (a skipped case has no tiers and is INSUFFICIENT_EVIDENCE). Pure. */
export function resolveBudgetCaseVerdict(counts: DBudgetCaseCounts): BudgetIndependenceVerdict {
  for (const value of [counts.comparedTierCount, counts.mismatchCount, counts.oneSidedCount]) {
    if (!Number.isInteger(value) || value < 0) throw new RangeError(`inconsistent budget-independence counts: ${JSON.stringify(counts)}`);
  }
  if (counts.mismatchCount > 0) return NEW_IDENTITY_ISSUE;
  if (counts.oneSidedCount > 0) return INSUFFICIENT_EVIDENCE;
  if (counts.comparedTierCount === 0) return INSUFFICIENT_EVIDENCE;
  return "INDEPENDENT";
}

/** The run-level verdict over every case: no case -> NOT_MEASURED; any NEW IDENTITY ISSUE wins; all INDEPENDENT (each with at least one comparison) -> INDEPENDENT; otherwise INSUFFICIENT_EVIDENCE. Pure. */
export function resolveBudgetSummaryVerdict(cases: readonly { readonly verdict: BudgetIndependenceVerdict; readonly comparedTierCount: number }[]): BudgetIndependenceSummaryVerdict {
  if (cases.length === 0) return NOT_MEASURED;
  if (cases.some((entry) => entry.verdict === NEW_IDENTITY_ISSUE)) return NEW_IDENTITY_ISSUE;
  if (cases.every((entry) => entry.verdict === "INDEPENDENT" && entry.comparedTierCount > 0)) return "INDEPENDENT";
  return INSUFFICIENT_EVIDENCE;
}

/** The resolved absolute numbers one case ran with (all read from the catalog resolution; nothing is chosen here). */
export interface DBudgetResolvedNumbers {
  readonly rasterEdge: number;
  readonly positionStep: number | null;
  readonly normalLevels: number | null;
  readonly texcoordStep: number | null;
  readonly requestsQuantization: boolean;
}

export interface DBudgetCaseEvidence {
  readonly caseId: string;
  readonly fixtureId: string;
  readonly role: string;
  readonly relevance: string;
  readonly precisionLevel: string;
  /** `COMPARED`, or `SKIPPED` when the catalog resolution made a ladder impossible (for example a tier resolving to NO_REDUCTION_NEEDED); a skipped case is reported, never hidden. */
  readonly status: "COMPARED" | "SKIPPED";
  readonly skipReason: string | null;
  readonly resolved: DBudgetResolvedNumbers | null;
  /** Digest of the numbers (parameter id + value) the resolution reported; independent of any catalog label or evidence digest. */
  readonly resolvedNumbersDigest: string | null;
  readonly tiers: readonly DBudgetTierComparison[];
  readonly comparedTierCount: number;
  readonly mismatchCount: number;
  readonly oneSidedCount: number;
  readonly verdict: BudgetIndependenceVerdict;
}

export function buildCaseEvidence(input: {
  readonly caseId: string;
  readonly fixtureId: string;
  readonly role: string;
  readonly relevance: string;
  readonly precisionLevel: string;
  readonly skipReason: string | null;
  readonly resolved: DBudgetResolvedNumbers | null;
  readonly resolvedNumbersDigest: string | null;
  readonly tiers: readonly DBudgetTierComparison[];
}): DBudgetCaseEvidence {
  const counts = countTierComparisons(input.tiers);
  return {
    caseId: input.caseId,
    fixtureId: input.fixtureId,
    role: input.role,
    relevance: input.relevance,
    precisionLevel: input.precisionLevel,
    status: input.skipReason === null ? "COMPARED" : "SKIPPED",
    skipReason: input.skipReason,
    resolved: input.resolved,
    resolvedNumbersDigest: input.resolvedNumbersDigest,
    tiers: input.tiers,
    comparedTierCount: counts.comparedTierCount,
    mismatchCount: counts.mismatchCount,
    oneSidedCount: counts.oneSidedCount,
    verdict: resolveBudgetCaseVerdict(counts),
  };
}

/**
 * Re-derives a recorded case from its recorded per-tier OBSERVATIONS only: every tier status, every count and the case verdict are recomputed with the
 * comparator above, so a hand-edited status, count or verdict in the evidence document cannot survive validation. Pure.
 */
export function rederiveBudgetCaseEvidence(entry: DBudgetCaseEvidence): DBudgetCaseEvidence {
  return buildCaseEvidence({
    caseId: entry.caseId,
    fixtureId: entry.fixtureId,
    role: entry.role,
    relevance: entry.relevance,
    precisionLevel: entry.precisionLevel,
    skipReason: entry.skipReason,
    resolved: entry.resolved,
    resolvedNumbersDigest: entry.resolvedNumbersDigest,
    tiers: entry.tiers.map((tier) => buildTierComparison({ tier: tier.tier, targetTriangleCount: tier.targetTriangleCount, targetError: tier.targetError, budgetA: tier.budgetA, budgetB: tier.budgetB })),
  });
}

/** The D budget-independence evidence block (a member of the D logical evidence; deterministic, no timing). */
export interface DBudgetIndependenceEvidence {
  readonly version: typeof D_BUDGET_INDEPENDENCE_VERSION;
  readonly rule: string;
  readonly profiles: { readonly A: DBudgetProfileRecord; readonly B: DBudgetProfileRecord };
  /** Digest of every (parameterId, value) of the catalog the cases were resolved through; the shipped catalog must carry the SAME numbers (checked by the catalog validation). */
  readonly catalogNumbersDigest: string;
  readonly cases: readonly DBudgetCaseEvidence[];
  readonly comparedTierCount: number;
  readonly mismatchCount: number;
  readonly oneSidedCount: number;
  readonly verdict: BudgetIndependenceSummaryVerdict;
}

export const D_BUDGET_INDEPENDENCE_RULE_TEXT =
  "A catalog-resolved ladder runs through the real worker under budget A and a much larger, still sufficient budget B (profiles recorded). Per tier that produced a candidate under both: RecipeHash, LogicalOutputIdentity, topology and precision logical output identities, every candidate data digest and the output SHA must be equal. Any difference is a NEW IDENTITY ISSUE (stop). A tier that succeeded under one budget only, or no compared tier at all, is INSUFFICIENT_EVIDENCE, never independence.";

export function summarizeBudgetIndependence(input: { readonly profiles: DBudgetIndependenceEvidence["profiles"]; readonly catalogNumbersDigest: string; readonly cases: readonly DBudgetCaseEvidence[] }): DBudgetIndependenceEvidence {
  let comparedTierCount = 0;
  let mismatchCount = 0;
  let oneSidedCount = 0;
  for (const entry of input.cases) {
    comparedTierCount += entry.comparedTierCount;
    mismatchCount += entry.mismatchCount;
    oneSidedCount += entry.oneSidedCount;
  }
  return {
    version: D_BUDGET_INDEPENDENCE_VERSION,
    rule: D_BUDGET_INDEPENDENCE_RULE_TEXT,
    profiles: input.profiles,
    catalogNumbersDigest: input.catalogNumbersDigest,
    cases: input.cases,
    comparedTierCount,
    mismatchCount,
    oneSidedCount,
    verdict: resolveBudgetSummaryVerdict(input.cases),
  };
}

/** Digest of every (parameterId, value) pair of a catalog, in catalog order. Labels, versions, statuses and evidence digests are excluded: only the numbers a recipe can receive. Pure. */
export function catalogNumbersDigest(catalog: geometry.GeometryPolicyCatalog): string {
  return sha256OfCanonicalJson(geometry.listGeometryPolicyProvenance(catalog).map((record) => [record.parameterId, record.value]));
}

/** Digest of the numbers one resolution reported (its per-number references), independent of catalog labels. Pure. */
export function resolvedNumbersDigest(resolution: Pick<geometry.GeometryPolicyResolution, "numbers">): string {
  return sha256OfCanonicalJson(resolution.numbers.map((reference) => [reference.parameterId, reference.value]));
}

/** Narrow shape guard for an evidence block read back from JSON (the catalog validation reads it); returns `null` when the block is absent or malformed. */
export function readBudgetIndependenceEvidence(value: unknown): DBudgetIndependenceEvidence | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Partial<DBudgetIndependenceEvidence>;
  if (candidate.version !== D_BUDGET_INDEPENDENCE_VERSION) return null;
  if (typeof candidate.catalogNumbersDigest !== "string" || !Array.isArray(candidate.cases) || typeof candidate.verdict !== "string") return null;
  if (typeof candidate.comparedTierCount !== "number" || typeof candidate.mismatchCount !== "number" || typeof candidate.oneSidedCount !== "number") return null;
  return candidate as DBudgetIndependenceEvidence;
}
