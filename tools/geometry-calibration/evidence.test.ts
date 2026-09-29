/**
 * Test category: logical versus diagnostic evidence extraction, including the
 * paths a healthy run never takes (NOT_RUN, TIMED_OUT, FAILED, BLOCKED) and
 * the NOT_MEASURED vocabulary for phases the production path does not expose.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { intake } from "./built-packages.ts";
import { UNEXPOSED_PHASES, extractLadderEvidence, tierLogicalEvidence, tierRequestEvidence } from "./evidence.ts";
import { NOT_MEASURED } from "./harness-version.ts";
import type { LadderExecution } from "./jobs.ts";
import type { TierRequest } from "./recipes.ts";

type TierResult = intake.CandidateLadderRunResult["tiers"][number];

const request: TierRequest = { tier: "Conservative", targetTriangleCount: 10, targetError: 0.5, precisionStep: 0.25, preservationSimplification: { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [], fallback: "NONE" } };

function requests(): readonly TierRequest[] {
  return [request, { ...request, tier: "Balanced" }, { ...request, tier: "Aggressive" }];
}

void test("the request record states what was asked, with no derived meaning", () => {
  assert.deepEqual(tierRequestEvidence(request), {
    tier: "Conservative",
    requestedTargetTriangleCount: 10,
    requestedTargetError: 0.5,
    requestedPositionStep: 0.25,
    preservationSimplification: "BASELINE",
    preservationEvaluationRequested: false,
  });
  assert.equal(tierRequestEvidence({ tier: "Balanced", targetTriangleCount: 1, targetError: 0 }).requestedPositionStep, null);
});

void test("a missing tier result and a NOT_RUN tier are recorded as NOT_RUN with the reason, never as success", () => {
  const missing = tierLogicalEvidence(request, undefined);
  assert.equal(missing.runState, "NOT_RUN");
  assert.equal(missing.candidateKind, "NOT_APPLICABLE");
  assert.equal(missing.output, null);
  const notRun: TierResult = { tier: "Conservative", state: "NOT_RUN", reason: "earlier tier ended TIMED_OUT" };
  const evidence = tierLogicalEvidence(request, notRun);
  assert.equal(evidence.runState, "NOT_RUN");
  assert.equal(evidence.reason, "earlier tier ended TIMED_OUT");
});

void test("terminal job states (TIMED_OUT, FAILED, BLOCKED extension) are recorded with their own state and reason", () => {
  const timedOut = tierLogicalEvidence(request, { tier: "Conservative", state: "RAN", outcome: { state: "TIMED_OUT", timeoutMs: 1 } });
  assert.equal(timedOut.jobState, "TIMED_OUT");
  assert.equal(timedOut.candidateKind, "NOT_APPLICABLE");
  assert.equal(timedOut.reason, "timeout");
  const failed = tierLogicalEvidence(request, { tier: "Conservative", state: "RAN", outcome: { state: "FAILED", failure: { code: "WORKER_ERROR", message: "boom" } } });
  assert.equal(failed.jobState, "FAILED");
  assert.equal(failed.reason, "WORKER_ERROR");
  const blocked = tierLogicalEvidence(request, { tier: "Conservative", state: "RAN", outcome: { state: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: "KHR_mesh_quantization" } });
  assert.equal(blocked.jobState, "BLOCKED_MISSING_REQUIRED_EXTENSION");
  assert.equal(blocked.reason, "KHR_mesh_quantization");
  for (const evidence of [timedOut, failed, blocked]) {
    assert.equal(evidence.topology, null);
    assert.equal(evidence.precision, null);
    assert.equal(evidence.preservation, null);
    assert.equal(evidence.output, null);
  }
});

void test("ladder extraction separates logical evidence from diagnostic timing", () => {
  const execution = (wallMs: number, atMs: number): LadderExecution => ({
    result: {
      terminatedEarly: true,
      terminationReason: "tier Conservative ended TIMED_OUT",
      tiers: [
        { tier: "Conservative", state: "RAN", outcome: { state: "FAILED", failure: { code: "WORKER_ERROR", message: "boom" } } },
        { tier: "Balanced", state: "NOT_RUN", reason: "stopped" },
        { tier: "Aggressive", state: "NOT_RUN", reason: "stopped" },
      ],
    },
    wallMs,
    phaseEvents: [
      { tier: "Conservative", phase: "PARSING", completed: 1, total: 4, atMs },
      { tier: "Conservative", phase: "SIMPLIFYING", completed: 3, total: 4, atMs: atMs + 5 },
    ],
  });
  const fast = extractLadderEvidence(execution(10, 1), requests());
  const slow = extractLadderEvidence(execution(9999, 400), requests());
  assert.deepEqual(fast.logical, slow.logical, "timing must not leak into logical evidence");
  assert.notDeepEqual(fast.diagnostic, slow.diagnostic);
  assert.deepEqual(fast.logical.phaseSequence, ["Conservative:PARSING", "Conservative:SIMPLIFYING"]);
  assert.equal(fast.logical.terminatedEarly, true);
  assert.equal(fast.logical.terminationReason, "tier Conservative ended TIMED_OUT");
  assert.deepEqual(
    fast.logical.tiers.map((tier) => tier.runState),
    ["RAN", "NOT_RUN", "NOT_RUN"],
  );
  assert.deepEqual(fast.diagnostic.failureMessages, ["Conservative: boom"]);
  assert.equal(fast.diagnostic.phaseTimings.length, 2);
  assert.equal(fast.diagnostic.phaseTimings[1]?.approxMs, 5);
  assert.doesNotMatch(JSON.stringify(fast.logical), /wallMs|atMs|approxMs/);
});

void test("phases the production path does not expose are NOT_MEASURED, never estimated", () => {
  assert.equal(UNEXPOSED_PHASES.length, 5);
  for (const entry of UNEXPOSED_PHASES) assert.equal(entry.value, NOT_MEASURED);
  assert.ok(UNEXPOSED_PHASES.some((entry) => /worker spawn/.test(entry.phase)));
  assert.ok(UNEXPOSED_PHASES.some((entry) => /meshoptimizer simplify call alone/.test(entry.phase)));
});
