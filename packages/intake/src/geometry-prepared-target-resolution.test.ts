/**
 * RSP-6G-C (C4) DF-1 intake tests: exact-prepared-basis target resolution
 * through the REAL RSP-6B preparation job, and the candidate worker's
 * prepared-basis guard through the REAL candidate worker and ladder. Nothing
 * is mocked except where a test says so explicitly (PB6/PB7 corrupt only the
 * worker's returned VALUE, to prove the host fails closed on an untrusted
 * peer).
 *
 * Every retention fraction below is a TEST_ONLY fixture value; no production
 * default exists.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import { resolveGeometryTierExecutionShape, type CandidateLadderTier, type GeometryTargetResolutionPolicy } from "@retrostage-prep/geometry";

import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, startGeometryCandidateJob, type GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import { isGeometryCandidateWorkerPayload, isGeometryCandidateWorkerResult, type GeometryCandidateWorkerPayload } from "./geometry-candidate-worker-protocol.ts";
import { createGeometryPreparationOnlyTrustedWorkerEntrypoints, startGeometryPreparationJob } from "./geometry-preparation-job.ts";
import type { GeometryPreparationWorkerPayload } from "./geometry-preparation-worker-protocol.ts";
import {
  checkGeometryCandidateOutcomeAgainstResolutionBasis,
  computeGeometryPreparationEvidenceIdentity,
  resolveGeometryTargetsFromExactPreparation,
  type GeometryExactPreparationResolutionOutcome,
} from "./geometry-prepared-target-resolution.ts";
import {
  buildPolicyFixtureLadder,
  policyFixtureCandidateOutcomeOf,
  POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT,
  POLICY_FIXTURE_TIERS,
  runPolicyFixtureLadder,
  type PolicyFixtureLadder,
  type PolicyFixtureTierSpecs,
} from "./geometry-policy-mechanics-ladder-fixture.ts";

const DEGENERATE_COUNT = 2;
/** What an inspection-level triangle count would say: every index triple, degenerates included. */
const INSPECTION_STYLE_TRIANGLE_COUNT = POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT + DEGENERATE_COUNT;

const TEST_POLICY: GeometryTargetResolutionPolicy = {
  policyInputIdentity: "TEST_ONLY:rsp6gc-df1-intake-policy",
  retentionByTier: {
    Conservative: { closeView: 0.6, midView: 0.55, distant: 0.5 },
    Balanced: { closeView: 0.4, midView: 0.35, distant: 0.3 },
    Aggressive: { closeView: 0.25, midView: 0.2, distant: 0.15 },
  },
};

/** The same policy except that Conservative retains everything (fraction 1). */
const NO_REDUCTION_CONSERVATIVE_POLICY: GeometryTargetResolutionPolicy = {
  policyInputIdentity: "TEST_ONLY:rsp6gc-df1-intake-policy-no-reduction-conservative",
  retentionByTier: { ...TEST_POLICY.retentionByTier, Conservative: { closeView: 1, midView: 1, distant: 1 } },
};

function specsWithTargets(targets: Readonly<Record<CandidateLadderTier, number>>): PolicyFixtureTierSpecs {
  return {
    Conservative: { position: true, targetTriangleCount: targets.Conservative },
    Balanced: { position: true, targetTriangleCount: targets.Balanced },
    Aggressive: { position: true, targetTriangleCount: targets.Aggressive },
  };
}

/** A fixture primitive whose index stream holds two zero-area triangles: inspection-style count 258, exact prepared count 256. */
function degenerateFixture(targets: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 150, Balanced: 100, Aggressive: 60 }): PolicyFixtureLadder {
  return buildPolicyFixtureLadder(specsWithTargets(targets), { extraDegenerateTriangleCount: DEGENERATE_COUNT });
}

function preparationPayloadFor(fixture: PolicyFixtureLadder, options: { readonly omitEligibility?: boolean; readonly primitiveIndex?: number } = {}): GeometryPreparationWorkerPayload {
  const base = fixture.basePayload;
  if (base.format !== "gltf") {
    throw new Error("PB fixture: expected a gltf base payload.");
  }
  return {
    format: "gltf",
    gltfJson: base.gltfJson,
    resourceMap: base.resourceMap,
    primitiveLocator: { meshIndex: 0, primitiveIndex: options.primitiveIndex ?? 0 },
    identity: fixture.geometryAnalysisIdentity,
    maxTriangleCountForDeepAnalysis: base.maxTriangleCountForDeepAnalysis,
    applyAutoSafeRepairs: base.applyAutoSafeRepairs,
    ...(options.omitEligibility === true || base.translationEligibility === undefined ? {} : { translationEligibility: base.translationEligibility }),
  };
}

function preparationRunner(): ProcessingJobRunner {
  return new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints());
}

async function resolveFor(fixture: PolicyFixtureLadder, policy: GeometryTargetResolutionPolicy, relevance: "CLOSE_VIEW" | "MID_VIEW" | "DISTANT" | "UNSPECIFIED" = "CLOSE_VIEW"): Promise<GeometryExactPreparationResolutionOutcome> {
  return resolveGeometryTargetsFromExactPreparation({
    runner: preparationRunner(),
    preparationPayload: preparationPayloadFor(fixture),
    role: "STATIC_PROP",
    relevance,
    policy,
    timeoutMs: 30_000,
  });
}

function mustResolve(outcome: GeometryExactPreparationResolutionOutcome): Extract<GeometryExactPreparationResolutionOutcome, { readonly kind: "RESOLVED" }> {
  assert.equal(outcome.kind, "RESOLVED", `expected RESOLVED, got ${JSON.stringify(outcome)}`);
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome;
}

function targetOf(record: { readonly resolved: { readonly kind: string; readonly targetTriangleCount?: number } }): number {
  assert.equal(record.resolved.kind, "TARGET_TRIANGLE_COUNT");
  assert.ok(record.resolved.targetTriangleCount !== undefined);
  return record.resolved.targetTriangleCount;
}

void test("PB1: targets are resolved from the EXACT prepared count (256), not the inspection-style count (258)", async () => {
  const fixture = degenerateFixture();
  const resolved = mustResolve(await resolveFor(fixture, TEST_POLICY));

  assert.equal(resolved.basis.preparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.notEqual(resolved.basis.preparedTriangleCount, INSPECTION_STYLE_TRIANGLE_COUNT);
  assert.deepEqual(resolved.expectedPreparedBasis, { preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT });

  // round(0.6 * 256) = 154, round(0.4 * 256) = 102, round(0.25 * 256) = 64.
  assert.equal(targetOf(resolved.recordsByTier.Conservative), 154);
  assert.equal(targetOf(resolved.recordsByTier.Balanced), 102);
  assert.equal(targetOf(resolved.recordsByTier.Aggressive), 64);
  // The inspection-style count would have produced different numbers (155 / 103 / 65).
  assert.notEqual(targetOf(resolved.recordsByTier.Conservative), Math.round(0.6 * INSPECTION_STYLE_TRIANGLE_COUNT));
  assert.notEqual(targetOf(resolved.recordsByTier.Balanced), Math.round(0.4 * INSPECTION_STYLE_TRIANGLE_COUNT));

  for (const tier of POLICY_FIXTURE_TIERS) {
    const record = resolved.recordsByTier[tier];
    assert.equal(record.tier, tier);
    assert.equal(record.basis.preparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
    assert.equal(record.basis.preparationEvidenceIdentity, resolved.basis.preparationEvidenceIdentity);
    assert.equal(record.policyInputIdentity, TEST_POLICY.policyInputIdentity);
    assert.equal(record.role, "STATIC_PROP");
    assert.equal(record.relevance, "CLOSE_VIEW");
  }
});

void test("PB2: the preparation evidence identity is deterministic across runs and sensitive to the prepared basis", async () => {
  const first = mustResolve(await resolveFor(degenerateFixture(), TEST_POLICY));
  const second = mustResolve(await resolveFor(degenerateFixture(), TEST_POLICY));
  assert.equal(first.basis.preparationEvidenceIdentity, second.basis.preparationEvidenceIdentity);
  assert.deepEqual(first.recordsByTier, second.recordsByTier);

  const clean = mustResolve(await resolveFor(buildPolicyFixtureLadder(specsWithTargets({ Conservative: 150, Balanced: 100, Aggressive: 60 })), TEST_POLICY));
  assert.equal(clean.basis.preparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.notEqual(clean.basis.preparationEvidenceIdentity, first.basis.preparationEvidenceIdentity, "the degenerate-removal fact is part of the evidence identity");
  assert.match(first.basis.preparationEvidenceIdentity, /^rsp6g\.preparedBasisEvidence\.v1:/);
});

void test("PB3: a retention of 1 resolves an explicit NO_REDUCTION_NEEDED (never prepared - 1) and maps to precision-only or no transform candidate", async () => {
  const resolved = mustResolve(await resolveFor(degenerateFixture(), NO_REDUCTION_CONSERVATIVE_POLICY));
  const conservative = resolved.recordsByTier.Conservative;
  assert.equal(conservative.resolved.kind, "NO_REDUCTION_NEEDED");
  if (conservative.resolved.kind === "NO_REDUCTION_NEEDED") {
    assert.equal(conservative.resolved.reason, "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED");
  }
  assert.deepEqual(resolveGeometryTierExecutionShape(conservative, true), { kind: "PRECISION_ONLY_TIER" });
  assert.deepEqual(resolveGeometryTierExecutionShape(conservative, false), { kind: "NO_TRANSFORM_CANDIDATE" });
  // The other tiers still resolve real targets.
  assert.equal(targetOf(resolved.recordsByTier.Balanced), 102);
  assert.equal(targetOf(resolved.recordsByTier.Aggressive), 64);
});

void test("PB4: preparation that cannot be used resolves nothing -- unavailable, not ready, or invalid policy", async () => {
  const fixture = degenerateFixture();

  const missingPrimitive = await resolveGeometryTargetsFromExactPreparation({
    runner: preparationRunner(),
    preparationPayload: preparationPayloadFor(fixture, { primitiveIndex: 9 }),
    role: "STATIC_PROP",
    relevance: "CLOSE_VIEW",
    policy: TEST_POLICY,
    timeoutMs: 30_000,
  });
  assert.equal(missingPrimitive.kind, "PREPARATION_UNAVAILABLE");
  if (missingPrimitive.kind === "PREPARATION_UNAVAILABLE") assert.equal(missingPrimitive.preparationState, "PRIMITIVE_NOT_FOUND");

  const notReady = await resolveGeometryTargetsFromExactPreparation({
    runner: preparationRunner(),
    preparationPayload: preparationPayloadFor(fixture, { omitEligibility: true }),
    role: "STATIC_PROP",
    relevance: "CLOSE_VIEW",
    policy: TEST_POLICY,
    timeoutMs: 30_000,
  });
  assert.equal(notReady.kind, "PREPARATION_NOT_READY_FOR_SIMPLIFICATION");

  const invalidPolicy = await resolveFor(fixture, { ...TEST_POLICY, policyInputIdentity: "" });
  assert.equal(invalidPolicy.kind, "INVALID_RESOLUTION_INPUT");
  if (invalidPolicy.kind === "INVALID_RESOLUTION_INPUT") assert.equal(invalidPolicy.code, "INVALID_POLICY");
});

void test("PB5: real candidate ladder bound to the exact basis -- every tier reproduces 256, the basis check MATCHes, and payloads carry expectedPreparedBasis", async () => {
  const preliminary = degenerateFixture();
  const resolved = mustResolve(await resolveFor(preliminary, TEST_POLICY));
  const targets = {
    Conservative: targetOf(resolved.recordsByTier.Conservative),
    Balanced: targetOf(resolved.recordsByTier.Balanced),
    Aggressive: targetOf(resolved.recordsByTier.Aggressive),
  };
  const fixture = degenerateFixture(targets);
  const bound: PolicyFixtureLadder = { ...fixture, basePayload: { ...fixture.basePayload, expectedPreparedBasis: resolved.expectedPreparedBasis } };

  const run = await runPolicyFixtureLadder(bound);
  assert.equal(run.result.terminatedEarly, false);
  assert.equal(run.dispatched.length, 3);
  for (const tier of POLICY_FIXTURE_TIERS) {
    const outcome = policyFixtureCandidateOutcomeOf(run.result, tier);
    assert.equal(outcome.candidateOutcome.kind, "GENERATED", `${tier} must generate against the exact basis`);
    assert.equal(outcome.preparationResult.metrics.triangleCountAfter, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
    assert.deepEqual(checkGeometryCandidateOutcomeAgainstResolutionBasis(resolved.recordsByTier[tier], outcome), { kind: "MATCH" });
  }
  for (const payload of run.dispatched) {
    assert.deepEqual(payload["expectedPreparedBasis"], { preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT });
  }
  // The dispatched simplification targets are exactly the resolved absolute targets.
  assert.deepEqual(
    run.dispatched.map((payload) => (payload["simplification"] as { readonly targetTriangleCount: number }).targetTriangleCount),
    [targets.Conservative, targets.Balanced, targets.Aggressive],
  );
});

void test("PB6: a target resolved against the inspection-style count (258) is refused terminally -- no candidate, simplifier never runs, ladder stops", async () => {
  const preliminary = degenerateFixture();
  const resolved = mustResolve(await resolveFor(preliminary, TEST_POLICY));
  const fixture = degenerateFixture({ Conservative: 155, Balanced: 103, Aggressive: 65 });
  const wrongBasis = { preparedTriangleCount: INSPECTION_STYLE_TRIANGLE_COUNT };
  const bound: PolicyFixtureLadder = { ...fixture, basePayload: { ...fixture.basePayload, expectedPreparedBasis: wrongBasis } };

  const run = await runPolicyFixtureLadder(bound);
  assert.equal(run.dispatched.length, 1, "later tiers must not be dispatched after a terminal basis mismatch");
  assert.equal(run.result.terminatedEarly, true);
  const first = run.result.tiers[0];
  assert.ok(first !== undefined && first.state === "RAN");
  if (first === undefined || first.state !== "RAN") throw new Error("unreachable");
  assert.equal(first.outcome.state, "PREPARED_BASIS_MISMATCH");
  if (first.outcome.state !== "PREPARED_BASIS_MISMATCH") throw new Error("unreachable");
  assert.equal(first.outcome.reasonCode, "PREPARED_BASIS_MISMATCH");
  assert.equal(first.outcome.field, "PREPARED_TRIANGLE_COUNT");
  assert.equal(first.outcome.expectedPreparedTriangleCount, INSPECTION_STYLE_TRIANGLE_COUNT);
  assert.equal(first.outcome.actualPreparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.equal("candidateOutcome" in first.outcome, false, "no candidate may exist on a basis mismatch");
  assert.equal(run.result.tiers[1]?.state, "NOT_RUN");
  assert.equal(run.result.tiers[2]?.state, "NOT_RUN");

  assert.deepEqual(checkGeometryCandidateOutcomeAgainstResolutionBasis(resolved.recordsByTier.Conservative, first.outcome), {
    kind: "MISMATCH",
    standing: { disposition: "NOT_EVALUATED", reasonCode: "PREPARED_BASIS_MISMATCH", field: "PREPARED_TRIANGLE_COUNT", expected: String(INSPECTION_STYLE_TRIANGLE_COUNT), actual: String(POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT) },
  });
});

/** Runs one candidate job through a real runner whose SUCCEEDED worker value is replaced -- a corrupted/forged untrusted peer. */
async function runWithForgedWorkerValue(payload: GeometryCandidateWorkerPayload, forged: unknown): Promise<GeometryCandidateJobOutcome> {
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const original = runner.startJob.bind(runner);
  runner.startJob = (startOptions) => {
    const handle = original(startOptions);
    return {
      ...handle,
      outcome: handle.outcome.then((outcome) => (outcome.state === "SUCCEEDED" ? { ...outcome, result: { ...outcome.result, value: forged as never } } : outcome)),
    };
  };
  return startGeometryCandidateJob({ runner, payload, timeoutMs: 30_000 }).outcome;
}

void test("PB7: the host fails closed on a forged PREPARED_BASIS_MISMATCH -- unsolicited or disagreeing with the payload's own expectation is MALFORMED_WORKER_RESULT", async () => {
  const fixture = degenerateFixture();
  const run = await runPolicyFixtureLadder({ ...fixture, basePayload: { ...fixture.basePayload, expectedPreparedBasis: { preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT } } });
  const dispatched = run.dispatched[0];
  assert.ok(dispatched !== undefined);
  assert.ok(isGeometryCandidateWorkerPayload(dispatched), "a real dispatched payload with expectedPreparedBasis must satisfy the payload guard");
  const withExpectation = dispatched as unknown as GeometryCandidateWorkerPayload;
  const { expectedPreparedBasis: _omitted, ...withoutExpectationFields } = dispatched;
  void _omitted;
  const withoutExpectation = withoutExpectationFields as unknown as GeometryCandidateWorkerPayload;

  const forgedMismatch = (expected: number): unknown => ({
    outcome: "PREPARED_BASIS_MISMATCH",
    reasonCode: "PREPARED_BASIS_MISMATCH",
    field: "PREPARED_TRIANGLE_COUNT",
    expectedPreparedTriangleCount: expected,
    actualPreparedTriangleCount: 100,
  });

  assert.equal((await runWithForgedWorkerValue(withoutExpectation, forgedMismatch(256))).state, "MALFORMED_WORKER_RESULT", "unsolicited mismatch");
  assert.equal((await runWithForgedWorkerValue(withExpectation, forgedMismatch(300))).state, "MALFORMED_WORKER_RESULT", "disagreeing expectation");
  const relayed = await runWithForgedWorkerValue(withExpectation, forgedMismatch(256));
  assert.equal(relayed.state, "PREPARED_BASIS_MISMATCH", "a consistent, solicited mismatch is relayed verbatim");
  if (relayed.state === "PREPARED_BASIS_MISMATCH") {
    assert.equal(relayed.expectedPreparedTriangleCount, 256);
    assert.equal(relayed.actualPreparedTriangleCount, 100);
  }
});

void test("PB8: wire guards -- expectedPreparedBasis is a closed positive-integer shape; the mismatch result is closed and self-consistent", async () => {
  const fixture = degenerateFixture();
  const run = await runPolicyFixtureLadder({ ...fixture, basePayload: { ...fixture.basePayload, expectedPreparedBasis: { preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT } } });
  const real = run.dispatched[0];
  assert.ok(real !== undefined);

  const withBasis = (basis: unknown): unknown => ({ ...real, expectedPreparedBasis: basis });
  assert.equal(isGeometryCandidateWorkerPayload(withBasis({ preparedTriangleCount: 256 })), true);
  for (const bad of [{ preparedTriangleCount: 0 }, { preparedTriangleCount: -1 }, { preparedTriangleCount: 1.5 }, { preparedTriangleCount: "256" }, { preparedTriangleCount: 256, extra: 1 }, {}, null, 256]) {
    assert.equal(isGeometryCandidateWorkerPayload(withBasis(bad)), false, `must reject ${JSON.stringify(bad)}`);
  }

  const good = { outcome: "PREPARED_BASIS_MISMATCH", reasonCode: "PREPARED_BASIS_MISMATCH", field: "PREPARED_TRIANGLE_COUNT", expectedPreparedTriangleCount: 258, actualPreparedTriangleCount: 256 };
  assert.equal(isGeometryCandidateWorkerResult(good), true);
  const { actualPreparedTriangleCount: _actual, ...withoutActual } = good;
  void _actual;
  assert.equal(isGeometryCandidateWorkerResult(withoutActual), true, "an absent observed count is a legal mismatch");
  assert.equal(isGeometryCandidateWorkerResult({ ...good, actualPreparedTriangleCount: 258 }), false, "actual equal to expected is not a mismatch");
  assert.equal(isGeometryCandidateWorkerResult({ ...good, reasonCode: "SOMETHING_ELSE" }), false);
  assert.equal(isGeometryCandidateWorkerResult({ ...good, field: "PREPARATION_EVIDENCE_IDENTITY" }), false);
  assert.equal(isGeometryCandidateWorkerResult({ ...good, expectedPreparedTriangleCount: 0 }), false);
  assert.equal(isGeometryCandidateWorkerResult({ ...good, actualPreparedTriangleCount: -1 }), false);
  const { expectedPreparedTriangleCount: _expected, ...withoutExpected } = good;
  void _expected;
  assert.equal(isGeometryCandidateWorkerResult(withoutExpected), false);
});

void test("PB9: the resolver never consults an inspection triangle count (no inspection import, no inspection-count input)", () => {
  const source = readFileSync(new URL("./geometry-prepared-target-resolution.ts", import.meta.url), "utf8");
  assert.equal(/@retrostage-prep\/inspection/.test(source), false, "the resolver must not import inspection");
  assert.equal(/inspectionTriangleCount|inspectedTriangleCount|estimatedTriangleCount/.test(source), false, "the resolver must not accept an inspection count");
});

void test("PB10: computeGeometryPreparationEvidenceIdentity is a pure function of the prepared evidence", async () => {
  const fixture = degenerateFixture();
  const runner = preparationRunner();
  const outcome = await startGeometryPreparationJob({ runner, payload: preparationPayloadFor(fixture), timeoutMs: 30_000 }).outcome;
  assert.equal(outcome.state, "PREPARED");
  if (outcome.state !== "PREPARED") throw new Error("unreachable");
  const once = computeGeometryPreparationEvidenceIdentity(outcome.preparationResult);
  const twice = computeGeometryPreparationEvidenceIdentity(outcome.preparationResult);
  assert.equal(once, twice);
  assert.equal(outcome.preparationResult.metrics.triangleCountBefore, INSPECTION_STYLE_TRIANGLE_COUNT);
  assert.equal(outcome.preparationResult.metrics.triangleCountAfter, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.notEqual(computeGeometryPreparationEvidenceIdentity({ ...outcome.preparationResult, readyForDownstreamSimplification: false }), once);
});
