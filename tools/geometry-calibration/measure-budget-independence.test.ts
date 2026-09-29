/**
 * Test category: the M7 (execution-budget independence) VERDICT SEMANTICS,
 * RSP-6G-A CORR1: no evidence is not evidence of independence.
 *
 * Everything here is pure and uses synthetic tier rows, so a mismatch can be
 * exercised without touching production candidate generation. The real-worker
 * proof that the representative fixtures are actually compared and stay
 * INDEPENDENT lives in `calibrate.test.ts` (its M7 test).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { NewIdentityIssueError, assertNoNewIdentityIssue, buildSummary } from "./calibrate.ts";
import { NOT_MEASURED } from "./harness-version.ts";
import {
  INSUFFICIENT_EVIDENCE,
  NEW_IDENTITY_ISSUE,
  buildBudgetIndependenceLogical,
  compareBudgetVariants,
  resolveBudgetIndependenceSummaryVerdict,
  resolveBudgetIndependenceVerdict,
  type BudgetVariantResult,
  type BudgetVariantTier,
} from "./measure-budget-independence.ts";

function tier(name: string, output: string | null, preservation: string | null = output === null ? null : `preservation-of-${output}`): BudgetVariantTier {
  return { tier: name, candidateKind: output === null ? "NOT_APPLICABLE" : "GENERATED", outputSha256: output, dataSha256: output, preservationSha256: preservation };
}

function variant(id: string, tiers: readonly BudgetVariantTier[]): BudgetVariantResult {
  return { variantId: id, budgetFactor: 4, timeoutMsPerJob: 1_000, preservationLocationCap: 100, tiers };
}

const GOOD = [tier("Conservative", "out-a"), tier("Balanced", "out-b"), tier("Aggressive", "out-c")] as const;
const FAILED = [tier("Conservative", null), tier("Balanced", null), tier("Aggressive", null)] as const;

void test("ZERO comparable tiers (every non-reference variant failed) is INSUFFICIENT_EVIDENCE, never INDEPENDENT", () => {
  const logical = buildBudgetIndependenceLogical("synthetic", "topology+precision", [variant("base", GOOD), variant("timed-out", FAILED), variant("resource-limited", FAILED)]);
  assert.equal(logical.comparedTierCount, 0);
  assert.equal(logical.verdict, INSUFFICIENT_EVIDENCE);
  assert.notEqual(logical.verdict, "INDEPENDENT");
  assert.notEqual(logical.verdict, NEW_IDENTITY_ISSUE, "a variant that produced no candidate is missing evidence, not a proved identity defect");
  assert.equal(logical.candidateOutputIndependent, null, "nothing was compared, so the boolean must not read as true");
  assert.equal(logical.preservationEvidenceIndependent, null);
});

void test("ZERO comparable tiers also when the reference variant failed, when there is one variant, and when there are none", () => {
  for (const variants of [[variant("base", FAILED), variant("v2", GOOD), variant("v3", GOOD)], [variant("base", GOOD)], []] as const) {
    const logical = buildBudgetIndependenceLogical("synthetic", "topology+precision", variants);
    assert.equal(logical.comparedTierCount, 0);
    assert.equal(logical.verdict, INSUFFICIENT_EVIDENCE);
    assert.equal(logical.candidateOutputIndependent, null);
  }
});

void test("a variant whose tiers are missing is not compared and its preservation hashes are not held against the verdict", () => {
  const failedButDifferentPreservation = [tier("Conservative", null, "x"), tier("Balanced", null, "y"), tier("Aggressive", null, "z")] as const;
  const comparison = compareBudgetVariants([variant("base", GOOD), variant("failed", failedButDifferentPreservation)]);
  assert.deepEqual(comparison, { comparedTierCount: 0, outputMismatchCount: 0, preservationMismatchCount: 0 });
  const shorter = compareBudgetVariants([variant("base", GOOD.slice(0, 1)), variant("longer", GOOD)]);
  assert.equal(shorter.comparedTierCount, 1, "tiers the reference does not have are skipped, not compared");
});

void test("all compared successful candidates equal is INDEPENDENT and the exact compared count is preserved", () => {
  const logical = buildBudgetIndependenceLogical("synthetic", "topology+precision", [variant("base", GOOD), variant("v2", GOOD), variant("v3", GOOD)]);
  assert.equal(logical.comparedTierCount, 6, "two non-reference variants x three tiers, as in the real fixtures");
  assert.equal(logical.verdict, "INDEPENDENT");
  assert.equal(logical.candidateOutputIndependent, true);
  assert.equal(logical.preservationEvidenceIndependent, true);
});

void test("PARTIAL evidence: the verdict reflects only what was compared and the count is not inflated", () => {
  const partial = [tier("Conservative", "out-a"), tier("Balanced", null), tier("Aggressive", null)];
  const logical = buildBudgetIndependenceLogical("synthetic", "topology+precision", [variant("base", GOOD), variant("v2", partial), variant("v3", partial)]);
  assert.equal(logical.comparedTierCount, 2, "only the Conservative tier could be compared, once per non-reference variant");
  assert.equal(logical.verdict, "INDEPENDENT");
});

void test("a genuine compared-output mismatch is NEW_IDENTITY_ISSUE (not softened by failed tiers elsewhere)", () => {
  const differing = [tier("Conservative", "out-a"), tier("Balanced", "out-DIFFERENT"), tier("Aggressive", null)];
  const logical = buildBudgetIndependenceLogical("synthetic", "topology+precision", [variant("base", GOOD), variant("v2", differing), variant("v3", GOOD)]);
  assert.equal(logical.comparedTierCount, 5);
  assert.equal(logical.verdict, NEW_IDENTITY_ISSUE);
  assert.equal(logical.candidateOutputIndependent, false);
});

void test("the hard stop is preserved: NEW_IDENTITY_ISSUE throws NewIdentityIssueError carrying the evidence; INDEPENDENT and INSUFFICIENT_EVIDENCE do not throw", () => {
  const mismatch = buildBudgetIndependenceLogical("synthetic-mismatch", "topology+precision", [variant("base", GOOD), variant("v2", [tier("Conservative", "different")])]);
  assert.equal(mismatch.verdict, NEW_IDENTITY_ISSUE);
  assert.throws(
    () => assertNoNewIdentityIssue(mismatch),
    (error: unknown) => error instanceof NewIdentityIssueError && error.evidence === mismatch && error.message.includes(NEW_IDENTITY_ISSUE) && error.message.includes("synthetic-mismatch"),
  );
  assert.doesNotThrow(() => assertNoNewIdentityIssue(buildBudgetIndependenceLogical("ok", "f", [variant("base", GOOD), variant("v2", GOOD)])));
  assert.doesNotThrow(() => assertNoNewIdentityIssue(buildBudgetIndependenceLogical("none", "f", [variant("base", GOOD), variant("v2", FAILED)])), "missing evidence is not an identity defect");
});

void test("preservation-evidence equality is recorded over the compared pairs and, as before CORR1, does not decide the verdict", () => {
  const otherPreservation = [tier("Conservative", "out-a", "p-other"), tier("Balanced", "out-b"), tier("Aggressive", "out-c")];
  const logical = buildBudgetIndependenceLogical("synthetic", "topology+precision", [variant("base", GOOD), variant("v2", otherPreservation)]);
  assert.equal(logical.verdict, "INDEPENDENT");
  assert.equal(logical.candidateOutputIndependent, true);
  assert.equal(logical.preservationEvidenceIndependent, false);
});

void test("the pure verdict rule rejects inconsistent counts instead of guessing", () => {
  assert.equal(resolveBudgetIndependenceVerdict({ comparedTierCount: 0, outputMismatchCount: 0 }), INSUFFICIENT_EVIDENCE);
  assert.equal(resolveBudgetIndependenceVerdict({ comparedTierCount: 1, outputMismatchCount: 0 }), "INDEPENDENT");
  assert.equal(resolveBudgetIndependenceVerdict({ comparedTierCount: 6, outputMismatchCount: 1 }), NEW_IDENTITY_ISSUE);
  for (const bad of [{ comparedTierCount: 0, outputMismatchCount: 1 }, { comparedTierCount: -1, outputMismatchCount: 0 }, { comparedTierCount: 1.5, outputMismatchCount: 0 }]) {
    assert.throws(() => resolveBudgetIndependenceVerdict(bad), RangeError);
  }
});

void test("EMPTY global M7 set: the run-level verdict is NOT_MEASURED, never INDEPENDENT ([].every is not evidence)", () => {
  assert.equal(resolveBudgetIndependenceSummaryVerdict([]), NOT_MEASURED);
  assert.notEqual(resolveBudgetIndependenceSummaryVerdict([]), "INDEPENDENT");
  const summary = buildSummary({ assets: [], blocked: [], integrity: [], budget: [] });
  assert.equal(summary.budgetIndependenceVerdict, NOT_MEASURED);
  assert.notEqual(summary.budgetIndependenceVerdict, "INDEPENDENT");
});

void test("run-level M7 verdict: only real comparisons make INDEPENDENT; any mismatch wins; otherwise INSUFFICIENT_EVIDENCE", () => {
  const independent = buildBudgetIndependenceLogical("a", "f", [variant("base", GOOD), variant("v2", GOOD)]);
  const insufficient = buildBudgetIndependenceLogical("b", "f", [variant("base", GOOD), variant("v2", FAILED)]);
  const mismatch = buildBudgetIndependenceLogical("c", "f", [variant("base", GOOD), variant("v2", [tier("Conservative", "different")])]);
  assert.equal(resolveBudgetIndependenceSummaryVerdict([independent]), "INDEPENDENT");
  assert.equal(resolveBudgetIndependenceSummaryVerdict([independent, independent]), "INDEPENDENT");
  assert.equal(resolveBudgetIndependenceSummaryVerdict([insufficient]), INSUFFICIENT_EVIDENCE);
  assert.equal(resolveBudgetIndependenceSummaryVerdict([insufficient, insufficient]), INSUFFICIENT_EVIDENCE);
  assert.equal(resolveBudgetIndependenceSummaryVerdict([independent, insufficient]), INSUFFICIENT_EVIDENCE, "one measurement without a comparison keeps the run from claiming independence");
  assert.equal(resolveBudgetIndependenceSummaryVerdict([independent, mismatch]), NEW_IDENTITY_ISSUE);
  assert.equal(resolveBudgetIndependenceSummaryVerdict([insufficient, mismatch]), NEW_IDENTITY_ISSUE);
  assert.equal(resolveBudgetIndependenceSummaryVerdict([{ verdict: "INDEPENDENT", comparedTierCount: 0 }]), INSUFFICIENT_EVIDENCE, "an INDEPENDENT label with zero comparisons is not accepted as evidence");
  assert.equal(buildSummary({ assets: [], blocked: [], integrity: [], budget: [independent, insufficient] }).budgetIndependenceVerdict, INSUFFICIENT_EVIDENCE);
  assert.equal(buildSummary({ assets: [], blocked: [], integrity: [], budget: [independent] }).budgetIndependenceVerdict, "INDEPENDENT");
});
