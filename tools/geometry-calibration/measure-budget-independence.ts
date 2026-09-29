/**
 * M7: a SUCCESSFUL candidate must not depend on execution budgets or timeouts.
 *
 * Execution budgets (domain, preservation, basis, quantization, tangent)
 * and per-job timeouts are orchestration inputs, deliberately NOT part of
 * `RecipeHash`/`LogicalOutputIdentity`. That is only sound if a run that
 * succeeds under one set of budgets produces the identical candidate
 * (indices, positions, tangents AND logical output identities) under
 * another set that also succeeds. This module runs the same ladder under
 * three budget/timeout variants and compares every tier that succeeded in
 * both. Any difference is a NEW IDENTITY ISSUE: the calibrate command stops
 * and says so.
 *
 * EVIDENCE RULE (RSP-6G-A CORR1): no evidence is not evidence of independence.
 *   INDEPENDENT            >= 1 successful cross-variant comparison occurred
 *                          AND every compared successful candidate matched.
 *   NEW IDENTITY ISSUE     >= 1 successful cross-variant comparison occurred
 *                          AND at least one compared candidate differed.
 *   INSUFFICIENT_EVIDENCE  no successful cross-variant comparison exists
 *                          (a variant that failed, timed out or hit a resource
 *                          limit yields no comparable candidate; that is
 *                          missing evidence, NOT a proved identity defect).
 * The verdict is decided by the candidate output digest (indices, positions,
 * tangents and logical output identities), exactly as before CORR1.
 */
import { deriveBudgets, type HarnessExecutionBudgets } from "./budgets.ts";
import { NOT_MEASURED } from "./harness-version.ts";
import type { BuiltCorpusAsset } from "./corpus.ts";
import { buildTargetContext, runFamily, type MeasureContext } from "./measure-asset.ts";
import { findFamily } from "./grid.ts";
import type { PrimitiveTarget } from "./recipes.ts";
import type { TierLogicalEvidence } from "./evidence.ts";

export const NEW_IDENTITY_ISSUE = "NEW IDENTITY ISSUE" as const;

/** M7 ran but produced no successful cross-variant comparison, so independence can be neither concluded nor refuted. */
export const INSUFFICIENT_EVIDENCE = "INSUFFICIENT_EVIDENCE" as const;

/** Verdict of one M7 measurement. `INDEPENDENT` always means at least one real comparison occurred and every compared candidate matched. */
export type BudgetIndependenceVerdict = "INDEPENDENT" | typeof NEW_IDENTITY_ISSUE | typeof INSUFFICIENT_EVIDENCE;

/** Verdict of the whole run's M7 evidence: the per-measurement verdicts plus `NOT_MEASURED` when no M7 measurement ran at all. */
export type BudgetIndependenceSummaryVerdict = BudgetIndependenceVerdict | typeof NOT_MEASURED;

export interface BudgetVariantTier {
  readonly tier: string;
  readonly candidateKind: string;
  readonly outputSha256: string | null;
  readonly dataSha256: string | null;
  readonly preservationSha256: string | null;
}

export interface BudgetVariantResult {
  readonly variantId: string;
  readonly budgetFactor: number;
  readonly timeoutMsPerJob: number;
  readonly preservationLocationCap: number;
  readonly tiers: readonly BudgetVariantTier[];
}

export interface BudgetIndependenceLogical {
  readonly assetId: string;
  readonly familyId: string;
  readonly variants: readonly BudgetVariantResult[];
  /** Number of (variant, tier) pairs where BOTH the reference variant and the compared variant produced a successful candidate output. */
  readonly comparedTierCount: number;
  /**
   * Over the compared pairs only: `true` = every compared candidate has an identical output digest (identity included);
   * `false` = at least one differs; `null` = NOT MEASURED (`comparedTierCount` is 0, so nothing was compared).
   */
  readonly candidateOutputIndependent: boolean | null;
  /**
   * Over the same compared pairs only: `true` = the recorded preservation evidence is identical (location lists are bounded by the cap and are not recorded);
   * `false` = it differs for at least one compared pair; `null` = NOT MEASURED (`comparedTierCount` is 0). It does not change the verdict.
   */
  readonly preservationEvidenceIndependent: boolean | null;
  readonly verdict: BudgetIndependenceVerdict;
}

export interface BudgetIndependenceMeasurement {
  readonly logical: BudgetIndependenceLogical;
}

interface VariantSpec {
  readonly id: string;
  readonly factor: number;
  readonly timeoutMs: number;
  readonly locationCap: number;
}

const VARIANTS: readonly VariantSpec[] = [
  { id: "base", factor: 4, timeoutMs: 120_000, locationCap: 100 },
  { id: "large-budgets-short-timeout", factor: 64, timeoutMs: 60_000, locationCap: 100 },
  { id: "small-location-caps", factor: 4, timeoutMs: 90_000, locationCap: 3 },
];

function variantBudgets(counts: BuiltCorpusAsset["source"]["counts"], spec: VariantSpec): HarnessExecutionBudgets {
  const base = deriveBudgets(counts, spec.factor, spec.timeoutMs);
  return { ...base, preservation: { ...base.preservation, maxReportedMissingEdgeLocations: spec.locationCap, maxReportedThinRegionLocations: spec.locationCap } };
}

function tierRow(tier: TierLogicalEvidence, sha: (value: unknown) => string): BudgetVariantTier {
  return {
    tier: tier.request.tier,
    candidateKind: tier.candidateKind,
    outputSha256: tier.output?.outputSha256 ?? null,
    dataSha256: tier.output?.dataSha256 ?? null,
    preservationSha256: tier.preservation === null ? null : sha(tier.preservation),
  };
}

/** Raw counts of one cross-variant comparison. Only pairs where BOTH sides produced a successful candidate output count as compared. */
export interface BudgetVariantComparison {
  readonly comparedTierCount: number;
  readonly outputMismatchCount: number;
  readonly preservationMismatchCount: number;
}

/**
 * Compares every non-reference variant against the first (reference) variant,
 * tier by tier. A tier where either side has no successful output (failed,
 * timed out, resource limit, not run) is NOT compared and contributes nothing:
 * missing evidence is neither a match nor a mismatch. Preservation evidence is
 * compared only for pairs that were compared for output.
 */
export function compareBudgetVariants(variants: readonly BudgetVariantResult[]): BudgetVariantComparison {
  const reference = variants[0];
  let comparedTierCount = 0;
  let outputMismatchCount = 0;
  let preservationMismatchCount = 0;
  if (reference !== undefined) {
    for (const variant of variants.slice(1)) {
      variant.tiers.forEach((row, index) => {
        const ref = reference.tiers[index];
        if (ref === undefined || ref.outputSha256 === null || row.outputSha256 === null) return;
        comparedTierCount += 1;
        if (ref.outputSha256 !== row.outputSha256) outputMismatchCount += 1;
        if (ref.preservationSha256 !== row.preservationSha256) preservationMismatchCount += 1;
      });
    }
  }
  return { comparedTierCount, outputMismatchCount, preservationMismatchCount };
}

/**
 * The M7 verdict rule, pure. A mismatch can only exist among compared pairs
 * (`outputMismatchCount <= comparedTierCount`); anything else is a caller bug.
 * Zero compared pairs is `INSUFFICIENT_EVIDENCE`, never `INDEPENDENT`.
 */
export function resolveBudgetIndependenceVerdict(comparison: Pick<BudgetVariantComparison, "comparedTierCount" | "outputMismatchCount">): BudgetIndependenceVerdict {
  const { comparedTierCount, outputMismatchCount } = comparison;
  if (!Number.isInteger(comparedTierCount) || !Number.isInteger(outputMismatchCount) || comparedTierCount < 0 || outputMismatchCount < 0 || outputMismatchCount > comparedTierCount) {
    throw new RangeError(`inconsistent M7 comparison counts: compared ${String(comparedTierCount)}, mismatched ${String(outputMismatchCount)}`);
  }
  if (outputMismatchCount > 0) return NEW_IDENTITY_ISSUE;
  if (comparedTierCount === 0) return INSUFFICIENT_EVIDENCE;
  return "INDEPENDENT";
}

/** Builds the logical M7 evidence for one measurement from its variant results (pure; no worker involved). */
export function buildBudgetIndependenceLogical(assetId: string, familyId: string, variants: readonly BudgetVariantResult[]): BudgetIndependenceLogical {
  const comparison = compareBudgetVariants(variants);
  const measured = comparison.comparedTierCount > 0;
  return {
    assetId,
    familyId,
    variants,
    comparedTierCount: comparison.comparedTierCount,
    candidateOutputIndependent: measured ? comparison.outputMismatchCount === 0 : null,
    preservationEvidenceIndependent: measured ? comparison.preservationMismatchCount === 0 : null,
    verdict: resolveBudgetIndependenceVerdict(comparison),
  };
}

/**
 * The run-level M7 verdict over all measurements that ran.
 *   no measurement                      -> NOT_MEASURED (M7 did not run; an empty list is never evidence)
 *   any NEW IDENTITY ISSUE              -> NEW IDENTITY ISSUE
 *   all INDEPENDENT with >= 1 comparison -> INDEPENDENT
 *   otherwise                           -> INSUFFICIENT_EVIDENCE
 */
export function resolveBudgetIndependenceSummaryVerdict(measurements: readonly Pick<BudgetIndependenceLogical, "verdict" | "comparedTierCount">[]): BudgetIndependenceSummaryVerdict {
  if (measurements.length === 0) return NOT_MEASURED;
  if (measurements.some((entry) => entry.verdict === NEW_IDENTITY_ISSUE)) return NEW_IDENTITY_ISSUE;
  if (measurements.every((entry) => entry.verdict === "INDEPENDENT" && entry.comparedTierCount > 0)) return "INDEPENDENT";
  return INSUFFICIENT_EVIDENCE;
}

export async function measureBudgetIndependence(ctx: MeasureContext, asset: BuiltCorpusAsset, target: PrimitiveTarget, sha: (value: unknown) => string): Promise<BudgetIndependenceMeasurement> {
  const tc = await buildTargetContext(ctx, asset, target);
  const family = findFamily("topology+precision");
  const mode = tc.inspection.eligibilityStatus === "ELIGIBLE" ? "HONEST" : "HARNESS_ASSERTED_ELIGIBLE";
  const variants: BudgetVariantResult[] = [];
  for (const spec of VARIANTS) {
    const budgets = variantBudgets(asset.source.counts, spec);
    const result = await runFamily(tc, family, mode, { budgets, timeoutMsPerTier: spec.timeoutMs, runIdSuffix: "m7" });
    variants.push({
      variantId: spec.id,
      budgetFactor: spec.factor,
      timeoutMsPerJob: spec.timeoutMs,
      preservationLocationCap: spec.locationCap,
      tiers: (result.logical.ladder?.tiers ?? []).map((tier) => tierRow(tier, sha)),
    });
  }
  return { logical: buildBudgetIndependenceLogical(asset.entry.id, family.id, variants) };
}
