/**
 * Test category: the harness's use of the REAL worker-backed production
 * jobs (inspection, preparation, candidate ladder) and the guards around it:
 * identity binding, trusted parsers, phase sequence and run-to-run equality.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { buildCorpusAsset, findCorpusEntry } from "./corpus.ts";
import { deriveBudgets } from "./budgets.ts";
import { extractLadderEvidence } from "./evidence.ts";
import { planFamily } from "./family-tiers.ts";
import { findFamily } from "./grid.ts";
import { HarnessSetupError, assembleHarnessLadder, buildHarnessToolchain, type TierRequest } from "./recipes.ts";
import { bindEligibility, buildLadderBasePayload, createHarnessRunner, findPrimitiveSemantics, inspectSource, runLadder } from "./jobs.ts";
import { buildTargetContext, eligibilityFor, type MeasureContext } from "./measure-asset.ts";

const ctx: MeasureContext = { runner: createHarnessRunner(), toolchain: buildHarnessToolchain(), runId: "rsp6ga-test", profile: "standard" };

async function contextFor(id: string) {
  const entry = findCorpusEntry(id);
  const target = entry.targets[0];
  assert.ok(target !== undefined);
  return buildTargetContext(ctx, buildCorpusAsset(entry), target);
}

function tiersOf(tc: Awaited<ReturnType<typeof contextFor>>, familyId: string): readonly [TierRequest, TierRequest, TierRequest] {
  const plan = planFamily({ family: findFamily(familyId), baseTriangleCount: tc.inspection.triangleCount ?? 0, bounds: tc.bounds, attributes: tc.attributes });
  if (plan.kind !== "PLANNED") throw new Error(plan.reason);
  return plan.tiers;
}

void test("inspection through the real worker finds the primitive and its eligibility binds to the ladder identity", async () => {
  const tc = await contextFor("L0-lowpoly-sphere-64");
  assert.equal(tc.inspection.state, "INSPECTED");
  assert.equal(tc.inspection.primitiveFound, true);
  assert.equal(tc.inspection.triangleCount, 64);
  assert.equal(tc.honestEligibility?.eligibility.status, "ELIGIBLE");
  assert.deepEqual(tc.honestEligibility?.identity, tc.identity);
});

void test("binding refuses an inspection report whose identity does not match the ladder identity", async () => {
  const tc = await contextFor("L0-lowpoly-sphere-64");
  const outcome = await inspectSource({ runner: ctx.runner, source: tc.asset.source, sourceGraphHash: tc.identity.sourceGraphHash, budgets: deriveBudgets(tc.asset.source.counts) });
  const entry = findPrimitiveSemantics(outcome.value, tc.identity);
  assert.ok(entry !== undefined);
  assert.doesNotThrow(() => bindEligibility(entry, tc.identity));
  assert.throws(() => bindEligibility(entry, { ...tc.identity, primitiveLocatorValue: "other" }), HarnessSetupError);
  assert.throws(() => bindEligibility(entry, { ...tc.identity, sourceGraphHash: "other" }), HarnessSetupError);
});

void test("a wrong-graph inspection yields no matching primitive entry (never a silent identity rebind)", async () => {
  const tc = await contextFor("L0-lowpoly-sphere-64");
  const outcome = await inspectSource({ runner: ctx.runner, source: tc.asset.source, sourceGraphHash: "not-the-recipe-graph", budgets: deriveBudgets(tc.asset.source.counts) });
  assert.equal(findPrimitiveSemantics(outcome.value, tc.identity), undefined);
});

void test("a REVIEW_REQUIRED primitive is not ready for simplification on the honest path: every tier is recorded, none is a candidate", async () => {
  const tc = await contextFor("L0-quad-2");
  assert.equal(tc.inspection.eligibilityStatus, "REVIEW_REQUIRED");
  const tiers = tiersOf(tc, "topology-loose");
  const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: "rsp6ga-test-honest", target: tc.target, tiers, toolchain: ctx.toolchain });
  const execution = await runLadder({ runner: ctx.runner, source: tc.asset.source, target: tc.target, assembled, eligibility: eligibilityFor(tc, "HONEST"), budgets: tc.budgets });
  const { logical } = extractLadderEvidence(execution, tiers);
  for (const tier of logical.tiers) {
    assert.notEqual(tier.candidateKind, "GENERATED");
    assert.equal(tier.candidateKind, "NOT_READY_FOR_SIMPLIFICATION");
  }
});

void test("preservation requests must be uniform: validation without simplification is refused by the recipe parser, and a tier with no preservation beside preserving tiers is refused before the payload is built", async () => {
  const tc = await contextFor("L0-lowpoly-sphere-64");
  const [first, second, third] = tiersOf(tc, "topology-loose");
  const { preservationSimplification: _simplification, ...validationOnly } = second;
  void _simplification;
  assert.throws(() => assembleHarnessLadder({ source: tc.sgInput, runId: "rsp6ga-test-mixed-a", target: tc.target, tiers: [first, validationOnly, third], toolchain: ctx.toolchain }), /preservation\.simplification is required/);

  const { preservationSimplification: _s, preservationValidation: _v, ...neither } = second;
  void _s;
  void _v;
  const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: "rsp6ga-test-mixed-b", target: tc.target, tiers: [first, neither, third], toolchain: ctx.toolchain });
  assert.throws(() => buildLadderBasePayload({ source: tc.asset.source, target: tc.target, assembled, eligibility: eligibilityFor(tc, "HONEST"), budgets: tc.budgets, applyToDocument: false }), HarnessSetupError);
});

void test("progress phases follow the production order: precision and preservation phases appear only when requested", async () => {
  const tc = await contextFor("L0-lowpoly-sphere-64");
  const run = async (familyId: string, runId: string) => {
    const tiers = tiersOf(tc, familyId);
    const assembled = assembleHarnessLadder({ source: tc.sgInput, runId, target: tc.target, tiers, toolchain: ctx.toolchain });
    const execution = await runLadder({ runner: ctx.runner, source: tc.asset.source, target: tc.target, assembled, eligibility: eligibilityFor(tc, "HONEST"), budgets: tc.budgets });
    return extractLadderEvidence(execution, tiers).logical;
  };
  const combined = await run("topology+precision", "rsp6ga-test-phases-a");
  const conservative = combined.phaseSequence.filter((entry) => entry.startsWith("Conservative:")).map((entry) => entry.slice("Conservative:".length));
  assert.equal(conservative[0], "PARSING");
  assert.equal(conservative[conservative.length - 1], "CANDIDATE_READY");
  assert.ok(conservative.includes("QUANTIZING_GEOMETRY"));
  assert.ok(conservative.includes("VALIDATING_PRESERVATION"));
  assert.ok(conservative.indexOf("SIMPLIFYING") < conservative.indexOf("QUANTIZING_GEOMETRY"));
  assert.ok(conservative.indexOf("QUANTIZING_GEOMETRY") < conservative.indexOf("VALIDATING_PRESERVATION"));
  const topologyOnly = await run("very-low-targets", "rsp6ga-test-phases-b");
  const phases = topologyOnly.phaseSequence.map((entry) => entry.split(":")[1]);
  assert.ok(!phases.includes("QUANTIZING_GEOMETRY"));
  assert.ok(!phases.includes("VALIDATING_PRESERVATION"));
});

void test("two ladder runs of the same request give logically identical evidence (candidate digests included)", async () => {
  const tc = await contextFor("L0-lowpoly-sphere-64");
  const tiers = tiersOf(tc, "topology+precision");
  const once = async () => {
    const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: "rsp6ga-test-twice", target: tc.target, tiers, toolchain: ctx.toolchain });
    const execution = await runLadder({ runner: ctx.runner, source: tc.asset.source, target: tc.target, assembled, eligibility: eligibilityFor(tc, "HONEST"), budgets: tc.budgets });
    return extractLadderEvidence(execution, tiers).logical;
  };
  const a = await once();
  const b = await once();
  assert.deepEqual(a, b);
  for (const tier of a.tiers) {
    assert.equal(tier.candidateKind, "GENERATED");
    assert.match(tier.output?.outputSha256 ?? "", /^[0-9a-f]{64}$/);
  }
});

void test("a forged (untrusted, structurally copied) precision binding is refused by the production ladder", async () => {
  const tc = await contextFor("L0-lowpoly-sphere-64");
  const tiers = tiersOf(tc, "precision-only");
  const assembled = assembleHarnessLadder({ source: tc.sgInput, runId: "rsp6ga-test-forged", target: tc.target, tiers, toolchain: ctx.toolchain });
  const forgedBindings = {
    Conservative: { ...assembled.bindings.Conservative },
    Balanced: { ...assembled.bindings.Balanced },
    Aggressive: { ...assembled.bindings.Aggressive },
  } as typeof assembled.bindings;
  const execution = await runLadder({ runner: ctx.runner, source: tc.asset.source, target: tc.target, assembled: { ...assembled, bindings: forgedBindings }, eligibility: eligibilityFor(tc, "HONEST"), budgets: tc.budgets });
  const { logical } = extractLadderEvidence(execution, tiers);
  assert.equal(logical.terminatedEarly, true);
  for (const tier of logical.tiers) {
    assert.equal(tier.runState, "NOT_RUN");
    assert.equal(tier.candidateKind, "NOT_APPLICABLE");
    assert.equal(tier.output, null);
    assert.match(tier.reason ?? "", /not trusted-parser-provenanced/);
  }
});
