/**
 * RSP-6G-D test group H: the progressive heavy-ladder MECHANICS, driven by a
 * SIMULATED executor (no child process, no real memory, no clock).
 *
 * Every figure below is a clearly labelled `SIMULATED_` value. These tests
 * prove stopping and bound-derivation behavior only; real measurements are
 * produced by the explicit heavy command and recorded in the calibration
 * evidence.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  D_HEAVY_EXECUTED_STATUSES,
  D_HEAVY_NOT_EXECUTED_STATUSES,
  D_HEAVY_LIFTED_DEEP_BUDGET,
  D_HEAVY_PER_PRIMITIVE_RUNGS,
  D_HEAVY_PREDICTION_MARGIN,
  D_HEAVY_RSS_CEILING_FRACTION,
  D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES,
  D_HEAVY_SOURCE_TOTAL_RUNGS,
  D_HEAVY_TIMEOUT_HEADROOM_FACTOR,
  D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG,
  declaredHeavyPolicy,
  decideDeepProbe,
  decideHeavyRung,
  deepProbePlans,
  deriveAdmissionBoundValues,
  predictPeakRssBytes,
  predictWallMs,
  runHeavyProgression,
  summarizeHeavyProgression,
  timeoutFitOf,
  type DHeavyExecutor,
  type DHeavyObservation,
  type DHeavyRungPlan,
  type DHeavyRungResult,
} from "./d-heavy-mechanics.ts";

const SIMULATED_BYTES_PER_TRIANGLE = 40;
const SIMULATED_RSS_BASE = 100_000_000;
const SIMULATED_RSS_PER_TRIANGLE = 1500;
const GIB = 1024 ** 3;

function observation(plan: DHeavyRungPlan, overrides: Partial<DHeavyObservation> = {}): DHeavyObservation {
  return {
    status: "OK",
    reason: null,
    realizedTrianglesPerPrimitive: plan.nominalTrianglesPerPrimitive,
    realizedTotalTriangles: plan.nominalTotalTriangles,
    sourceBytes: plan.nominalTotalTriangles * SIMULATED_BYTES_PER_TRIANGLE,
    evidenceCompleteness: "FULL",
    peakObservedRssBytes: SIMULATED_RSS_BASE + plan.nominalTotalTriangles * SIMULATED_RSS_PER_TRIANGLE,
    wallMs: plan.nominalTotalTriangles / 1000,
    stageWallMs: { inspect: 1, prepare: 1, ladder: 1 },
    ...overrides,
  };
}

function recordingExecutor(behavior: (plan: DHeavyRungPlan) => Partial<DHeavyObservation>): { readonly executor: DHeavyExecutor; readonly calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    executor: (plan) => {
      calls.push(plan.rungId);
      return Promise.resolve(observation(plan, behavior(plan)));
    },
  };
}

const PLAN = D_HEAVY_PER_PRIMITIVE_RUNGS;
const BIG_HOST = declaredHeavyPolicy(1024 * GIB);

void test("H1: the declared rungs are ascending, unique, and the declared constants are in their documented ranges", () => {
  for (const rungs of [D_HEAVY_PER_PRIMITIVE_RUNGS, D_HEAVY_SOURCE_TOTAL_RUNGS]) {
    const totals = rungs.map((plan) => plan.nominalTotalTriangles);
    assert.deepEqual([...totals].sort((a, b) => a - b), totals);
    assert.equal(new Set(rungs.map((plan) => plan.rungId)).size, rungs.length);
  }
  assert.equal(D_HEAVY_PER_PRIMITIVE_RUNGS.every((plan) => plan.primitiveCount === 1), true);
  assert.equal(D_HEAVY_SOURCE_TOTAL_RUNGS.every((plan) => plan.nominalTrianglesPerPrimitive === D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES && plan.primitiveCount > 1), true);
  assert.equal(D_HEAVY_PER_PRIMITIVE_RUNGS.at(-1)?.nominalTotalTriangles, 30_000_000, "the largest rung is declared even though it may never execute");
  assert.ok(D_HEAVY_PREDICTION_MARGIN >= 1);
  assert.ok(D_HEAVY_RSS_CEILING_FRACTION > 0 && D_HEAVY_RSS_CEILING_FRACTION < 1);
  assert.equal(new Set<string>([...D_HEAVY_EXECUTED_STATUSES, ...D_HEAVY_NOT_EXECUTED_STATUSES]).size, D_HEAVY_EXECUTED_STATUSES.length + D_HEAVY_NOT_EXECUTED_STATUSES.length);
});

void test("H2: a progression that never fails executes every rung exactly once, in order", async () => {
  const { executor, calls } = recordingExecutor(() => ({}));
  const results = await runHeavyProgression(PLAN, BIG_HOST, executor);
  assert.deepEqual(calls, PLAN.map((plan) => plan.rungId));
  assert.equal(results.every((result) => result.status === "OK"), true);
  assert.equal(results.length, PLAN.length);
});

for (const failure of ["TIMED_OUT", "OUT_OF_MEMORY", "CRASHED", "REFUSED_RESOURCE_LIMIT", "FAILED"] as const) {
  void test(`H3 (${failure}): the first non-OK rung stops the progression; later rungs are NOT_EXECUTED_AFTER_FIRST_NON_OK and nothing is retried`, async () => {
    const failingRung = "P1-500000";
    const { executor, calls } = recordingExecutor((plan) => (plan.rungId === failingRung ? { status: failure, reason: `SIMULATED_${failure}`, evidenceCompleteness: null } : {}));
    const results = await runHeavyProgression(PLAN, BIG_HOST, executor);
    const failedIndex = PLAN.findIndex((plan) => plan.rungId === failingRung);
    assert.deepEqual(calls, PLAN.slice(0, failedIndex + 1).map((plan) => plan.rungId), "no rung after the failure is executed, and the failing rung ran once");
    assert.equal(results[failedIndex]?.status, failure);
    for (const result of results.slice(failedIndex + 1)) {
      assert.equal(result.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
      assert.equal(result.observation, null);
    }
    const summary = summarizeHeavyProgression(results);
    assert.deepEqual(summary.firstNonOk, { rungId: failingRung, status: failure });
    assert.equal(summary.largestOkTrianglesPerPrimitive, 200_000);
  });
}

void test("H4: an executor that throws is a FAILED rung and stops the progression", async () => {
  const calls: string[] = [];
  const results = await runHeavyProgression(PLAN, BIG_HOST, (plan) => {
    calls.push(plan.rungId);
    if (plan.rungId === "P1-100000") return Promise.reject(new Error("SIMULATED_EXECUTOR_BUG"));
    return Promise.resolve(observation(plan));
  });
  assert.deepEqual(calls, ["P1-20000", "P1-50000", "P1-100000"]);
  const failed = results.find((result) => result.plan.rungId === "P1-100000");
  assert.equal(failed?.status, "FAILED");
  assert.match(failed?.reason ?? "", /SIMULATED_EXECUTOR_BUG/);
  assert.equal(results.at(-1)?.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
});

void test("H5: the predicted-memory guard records NOT_EXECUTED_ABOVE_SAFE_BOUND for a rung it would not run, without executing it, and without calling the rest a failure", async () => {
  const { executor, calls } = recordingExecutor(() => ({}));
  // 1 GiB host, 0.7 ceiling, SIMULATED 1500 bytes/triangle + 100 MB base: roughly 400k triangles of headroom with the margin.
  const small = declaredHeavyPolicy(1 * GIB);
  const results = await runHeavyProgression(PLAN, small, executor);
  const notExecuted = results.filter((result) => result.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND");
  assert.ok(notExecuted.length > 0);
  assert.equal(results.some((result) => result.status === "NOT_EXECUTED_AFTER_FIRST_NON_OK"), false, "a guarded rung is not an executed failure");
  for (const result of notExecuted) {
    assert.equal(calls.includes(result.plan.rungId), false);
    assert.equal(result.observation, null);
    assert.ok((result.predictedPeakRssBytes ?? 0) > Math.floor((small.hostMemoryBytes ?? 0) * small.rssCeilingFraction));
    assert.match(result.reason ?? "", /nothing is claimed about it/);
  }
  const firstGuarded = results.findIndex((result) => result.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND");
  for (const result of results.slice(firstGuarded)) assert.equal(result.status, "NOT_EXECUTED_ABOVE_SAFE_BOUND", "a larger rung can never be predicted below a guarded smaller one");
  const summary = summarizeHeavyProgression(results);
  assert.equal(summary.firstNonOk, null);
  assert.equal(summary.notExecuted.length, notExecuted.length);
});

void test("H6: the first rung is never predicted, and an unknown host memory never skips a rung", async () => {
  assert.equal(predictPeakRssBytes([], PLAN[0] as DHeavyRungPlan), null);
  const decision = decideHeavyRung([], PLAN[0] as DHeavyRungPlan, declaredHeavyPolicy(1));
  assert.equal(decision.execute, true);
  const { executor, calls } = recordingExecutor(() => ({}));
  await runHeavyProgression(PLAN, declaredHeavyPolicy(null), executor);
  assert.equal(calls.length, PLAN.length);
});

void test("H7: the prediction is linear in triangles from the largest OK rung and honors a superlinear secant, times the margin", () => {
  const rungs = PLAN.slice(0, 2);
  const results: DHeavyRungResult[] = rungs.map((plan) => ({ plan, status: "OK", reason: null, observation: observation(plan), predictedPeakRssBytes: null }));
  const next = PLAN[2] as DHeavyRungPlan;
  const linear = predictPeakRssBytes(results, next, 1);
  assert.ok(linear !== null);
  // For an affine (base + per-triangle) model the PROPORTIONAL estimate from the largest rung (which includes the base in its ratio) is the larger of the two
  // and wins: the guard over-predicts rather than under-predicts. The secant alone would be exact.
  const largest = rungs[1] as DHeavyRungPlan;
  const proportional = ((SIMULATED_RSS_BASE + largest.nominalTotalTriangles * SIMULATED_RSS_PER_TRIANGLE) / largest.nominalTotalTriangles) * next.nominalTotalTriangles;
  const secantOnly = SIMULATED_RSS_BASE + next.nominalTotalTriangles * SIMULATED_RSS_PER_TRIANGLE;
  assert.ok(proportional > secantOnly);
  assert.ok(Math.abs((linear ?? 0) - Math.ceil(proportional)) <= 1);
  const superlinear: DHeavyRungResult[] = [
    { plan: rungs[0] as DHeavyRungPlan, status: "OK", reason: null, observation: observation(rungs[0] as DHeavyRungPlan, { peakObservedRssBytes: 100_000_000 }), predictedPeakRssBytes: null },
    { plan: rungs[1] as DHeavyRungPlan, status: "OK", reason: null, observation: observation(rungs[1] as DHeavyRungPlan, { peakObservedRssBytes: 1_000_000_000 }), predictedPeakRssBytes: null },
  ];
  const withTrend = predictPeakRssBytes(superlinear, next, 1) ?? 0;
  const linearOnly = (1_000_000_000 / (rungs[1] as DHeavyRungPlan).nominalTotalTriangles) * next.nominalTotalTriangles;
  assert.ok(withTrend > linearOnly, "the secant slope is steeper than the proportional estimate and must win");
  assert.equal(predictPeakRssBytes(results, next, 1.25), Math.ceil((linear ?? 0) * 1.25));
});

void test("H8: a failing rung before a guarded one wins: AFTER_FIRST_NON_OK takes precedence over the memory guard", () => {
  const failed: DHeavyRungResult = { plan: PLAN[0] as DHeavyRungPlan, status: "TIMED_OUT", reason: "SIMULATED", observation: observation(PLAN[0] as DHeavyRungPlan, { status: "TIMED_OUT" }), predictedPeakRssBytes: null };
  const decision = decideHeavyRung([failed], PLAN[1] as DHeavyRungPlan, declaredHeavyPolicy(1));
  assert.equal(decision.execute, false);
  assert.equal(decision.execute ? "" : decision.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
});

void test("H9: the summary and the derived admission bounds are the largest rungs that actually completed OK, per evidence level", async () => {
  const perPrimitive = await runHeavyProgression(PLAN, BIG_HOST, (plan) => {
    if (plan.nominalTrianglesPerPrimitive > 1_000_000) return Promise.resolve(observation(plan, { status: "TIMED_OUT", evidenceCompleteness: null, realizedTotalTriangles: null }));
    return Promise.resolve(observation(plan, plan.nominalTrianglesPerPrimitive > 500_000 ? { evidenceCompleteness: "REDUCED" } : {}));
  });
  const sourceTotal = await runHeavyProgression(D_HEAVY_SOURCE_TOTAL_RUNGS, BIG_HOST, (plan) => {
    if (plan.nominalTotalTriangles > 2_000_000) return Promise.resolve(observation(plan, { status: "OUT_OF_MEMORY", evidenceCompleteness: null, realizedTotalTriangles: null }));
    return Promise.resolve(observation(plan, plan.nominalTotalTriangles > 1_000_000 ? { evidenceCompleteness: "REDUCED" } : {}));
  });
  const perPrimitiveSummary = summarizeHeavyProgression(perPrimitive);
  const sourceTotalSummary = summarizeHeavyProgression(sourceTotal);
  assert.equal(perPrimitiveSummary.largestOkTrianglesPerPrimitive, 1_000_000);
  assert.equal(perPrimitiveSummary.largestFullEvidenceOkTrianglesPerPrimitive, 500_000);
  assert.equal(perPrimitiveSummary.firstNonOk?.rungId, "P1-2000000");
  assert.equal(sourceTotalSummary.largestOkTotalTriangles, 2_000_000);
  assert.equal(sourceTotalSummary.largestFullEvidenceOkTotalTriangles, 1_000_000);

  const bounds = deriveAdmissionBoundValues(perPrimitiveSummary, sourceTotalSummary);
  assert.equal(bounds.fullEvidenceMaxPrimitiveTriangles.value, 500_000);
  assert.equal(bounds.reducedEvidenceMaxPrimitiveTriangles.value, 1_000_000);
  assert.equal(bounds.fullEvidenceMaxSourceTriangles.value, 1_000_000);
  assert.equal(bounds.reducedEvidenceMaxSourceTriangles.value, 2_000_000);
  assert.equal(bounds.maxSourceBytes.value, 2_000_000 * SIMULATED_BYTES_PER_TRIANGLE);
  // The bounds satisfy the admission policy's own ordering constraints.
  assert.ok((bounds.reducedEvidenceMaxPrimitiveTriangles.value ?? 0) >= (bounds.fullEvidenceMaxPrimitiveTriangles.value ?? 0));
  assert.ok((bounds.reducedEvidenceMaxSourceTriangles.value ?? 0) >= (bounds.fullEvidenceMaxSourceTriangles.value ?? 0));
  assert.ok((bounds.fullEvidenceMaxSourceTriangles.value ?? 0) >= (bounds.fullEvidenceMaxPrimitiveTriangles.value ?? 0));
});

void test("H10: nothing completed -> every bound is null with an honest basis (not proven), never a default", async () => {
  const failFirst = await runHeavyProgression(PLAN, BIG_HOST, (plan) => Promise.resolve(observation(plan, { status: "CRASHED", evidenceCompleteness: null, sourceBytes: null, realizedTotalTriangles: null, realizedTrianglesPerPrimitive: null })));
  const empty = summarizeHeavyProgression(failFirst);
  assert.equal(empty.okRungCount, 0);
  const bounds = deriveAdmissionBoundValues(empty, empty);
  for (const value of [bounds.fullEvidenceMaxPrimitiveTriangles, bounds.reducedEvidenceMaxPrimitiveTriangles, bounds.fullEvidenceMaxSourceTriangles, bounds.reducedEvidenceMaxSourceTriangles, bounds.maxSourceBytes]) {
    assert.equal(value.value, null);
    assert.match(value.basis, /no rung completed OK/);
  }
});

void test("H11: the progression is deterministic and does not mutate its inputs", async () => {
  const before = JSON.stringify(PLAN);
  const run = () => runHeavyProgression(PLAN, declaredHeavyPolicy(2 * GIB), (plan) => Promise.resolve(observation(plan)));
  const first = await run();
  const second = await run();
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(PLAN), before);
});

void test("H13: another progression's OK rungs seed the prediction (so a second progression never starts blind) but never stop it", async () => {
  const seedPlan = D_HEAVY_PER_PRIMITIVE_RUNGS[3] as DHeavyRungPlan; // 200k
  const seed: DHeavyRungResult[] = [
    { plan: seedPlan, status: "OK", reason: null, observation: observation(seedPlan), predictedPeakRssBytes: null },
    { plan: D_HEAVY_PER_PRIMITIVE_RUNGS[4] as DHeavyRungPlan, status: "TIMED_OUT", reason: "SIMULATED", observation: observation(D_HEAVY_PER_PRIMITIVE_RUNGS[4] as DHeavyRungPlan, { status: "TIMED_OUT" }), predictedPeakRssBytes: null },
  ];
  const first = D_HEAVY_SOURCE_TOTAL_RUNGS[0] as DHeavyRungPlan;
  assert.ok((predictPeakRssBytes(seed, first) ?? 0) > 0);
  // a failure elsewhere does NOT stop this progression
  const { executor, calls } = recordingExecutor(() => ({}));
  const results = await runHeavyProgression(D_HEAVY_SOURCE_TOTAL_RUNGS, BIG_HOST, executor, seed);
  assert.equal(results.every((result) => result.status === "OK"), true);
  assert.equal(calls.length, D_HEAVY_SOURCE_TOTAL_RUNGS.length);
  // ... but the seeded memory prediction CAN guard the very first rung of the second progression
  const guarded = await runHeavyProgression(D_HEAVY_SOURCE_TOTAL_RUNGS, declaredHeavyPolicy(256 * 1024 * 1024), recordingExecutor(() => ({})).executor, seed);
  assert.equal(guarded[0]?.status, "NOT_EXECUTED_ABOVE_SAFE_BOUND");
  assert.equal(guarded[0]?.observation, null);
});

void test("H12: a source-total rung is judged by TOTAL triangles (the guard prediction scales with the whole source, not one primitive)", () => {
  const smaller = D_HEAVY_SOURCE_TOTAL_RUNGS[0] as DHeavyRungPlan;
  const larger = D_HEAVY_SOURCE_TOTAL_RUNGS[3] as DHeavyRungPlan;
  const completed: DHeavyRungResult[] = [{ plan: smaller, status: "OK", reason: null, observation: observation(smaller), predictedPeakRssBytes: null }];
  const predicted = predictPeakRssBytes(completed, larger, 1) ?? 0;
  assert.ok(predicted > (completed[0]?.observation?.peakObservedRssBytes ?? 0) * (larger.nominalTotalTriangles / smaller.nominalTotalTriangles) - 1);
});

// ---------------------------------------------------------------------------
// Rules 5 and 6: product-timeout fit and the predicted-wall guard (SIMULATED figures)
// ---------------------------------------------------------------------------

const SIMULATED_TIMEOUTS = { inspectionMs: 60_000, preparationMs: 30_000, candidateMs: 60_000 } as const;
const FITTING_STAGES = { inspect: 10_000, prepare: 5_000, ladder: 25_000, ladderSpecMax: 10_000 } as const;
const TIMEOUT_POLICY = declaredHeavyPolicy(1024 * GIB, SIMULATED_TIMEOUTS);

void test("H14: timeoutFitOf judges each job stage times the declared headroom against ITS product timeout; an unobserved stage is not a fit", () => {
  const plan = PLAN[0] as DHeavyRungPlan;
  const fitting = timeoutFitOf(observation(plan, { stageWallMs: FITTING_STAGES }), SIMULATED_TIMEOUTS);
  assert.equal(fitting.fits, true);
  assert.equal(fitting.headroomFactor, D_HEAVY_TIMEOUT_HEADROOM_FACTOR);
  assert.deepEqual(fitting.stages.map((entry) => entry.stage), ["inspect", "prepare", "ladderSpecMax"]);
  // exactly at the headroom boundary still fits; one millisecond over does not
  assert.equal(timeoutFitOf(observation(plan, { stageWallMs: { ...FITTING_STAGES, inspect: 60_000 / D_HEAVY_TIMEOUT_HEADROOM_FACTOR } }), SIMULATED_TIMEOUTS).fits, true);
  const slowInspect = timeoutFitOf(observation(plan, { stageWallMs: { ...FITTING_STAGES, inspect: 60_000 / D_HEAVY_TIMEOUT_HEADROOM_FACTOR + 1 } }), SIMULATED_TIMEOUTS);
  assert.equal(slowInspect.fits, false);
  assert.deepEqual(slowInspect.stages.filter((entry) => !entry.fits).map((entry) => entry.stage), ["inspect"]);
  // preparation has the tighter product timeout
  assert.equal(timeoutFitOf(observation(plan, { stageWallMs: { ...FITTING_STAGES, prepare: 30_000 / D_HEAVY_TIMEOUT_HEADROOM_FACTOR + 1 } }), SIMULATED_TIMEOUTS).fits, false);
  // no observation is not a fit
  const missing = timeoutFitOf(observation(plan, { stageWallMs: { inspect: 1, prepare: 1, ladder: 1 } }), SIMULATED_TIMEOUTS);
  assert.equal(missing.fits, false);
  assert.equal(missing.stages.find((entry) => entry.stage === "ladderSpecMax")?.observedMs, null);
});

void test("H15: a rung that completes OK but does not fit the product timeouts stops the progression (rule 5); later rungs are not executed and the reason names the non-fit", async () => {
  const slowRung = "P1-100000";
  const { executor, calls } = recordingExecutor((plan) => ({ stageWallMs: plan.rungId === slowRung ? { ...FITTING_STAGES, inspect: 50_000 } : FITTING_STAGES }));
  const results = await runHeavyProgression(PLAN, TIMEOUT_POLICY, executor);
  assert.deepEqual(calls, PLAN.slice(0, 3).map((plan) => plan.rungId), "nothing after the first non-fitting rung is executed");
  assert.equal(results[2]?.status, "OK", "the non-fitting rung itself completed OK");
  assert.equal(results[2]?.timeoutFit?.fits, false);
  assert.equal(results[1]?.timeoutFit?.fits, true);
  for (const later of results.slice(3)) {
    assert.equal(later.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
    assert.match(later.reason ?? "", /did not fit the product job timeouts/);
    assert.match(later.reason ?? "", /inspect: 50000 ms x 4 > 60000 ms/);
    assert.equal(later.observation, null);
  }
});

void test("H16: a non-fitting OK rung supports NO admission bound; the largest fitting rung does (rule 3 + rule 5)", async () => {
  const slowRung = "P1-200000";
  const { executor } = recordingExecutor((plan) => ({ stageWallMs: plan.rungId === slowRung ? { ...FITTING_STAGES, ladderSpecMax: 20_000 } : FITTING_STAGES }));
  const results = await runHeavyProgression(PLAN, TIMEOUT_POLICY, executor);
  const summary = summarizeHeavyProgression(results);
  assert.deepEqual(summary.okRungsExceedingProductTimeouts, [slowRung]);
  assert.equal(summary.largestOkTrianglesPerPrimitive, 100_000, "the 200k rung completed OK but only the 100k rung fits");
  assert.equal(summary.largestFullEvidenceOkTrianglesPerPrimitive, 100_000);
  assert.equal(summary.okRungCount, 3);
  const bounds = deriveAdmissionBoundValues(summary, summarizeHeavyProgression([]));
  assert.equal(bounds.fullEvidenceMaxPrimitiveTriangles.value, 100_000);
  assert.equal(bounds.reducedEvidenceMaxPrimitiveTriangles.value, 100_000);
});

void test("H17: without product timeouts no fit is judged (every OK rung counts) and no timeoutFit is recorded", async () => {
  const { executor, calls } = recordingExecutor(() => ({ stageWallMs: { inspect: 10_000_000, prepare: 10_000_000, ladder: 10_000_000 } }));
  const results = await runHeavyProgression(PLAN, BIG_HOST, executor);
  assert.equal(calls.length, PLAN.length);
  assert.equal(results.every((result) => result.timeoutFit === null), true);
  assert.deepEqual(summarizeHeavyProgression(results).okRungsExceedingProductTimeouts, []);
});

void test("H18: the predicted-wall guard (rule 6) skips a rung whose predicted wall time exceeds the per-rung cap, uses only its OWN progression, and never touches the first rung", async () => {
  // Wall time grows steeply (SIMULATED quadratic-ish figures), so a later rung's prediction exceeds the cap.
  const { executor, calls } = recordingExecutor((plan) => ({ wallMs: (plan.nominalTotalTriangles / 1000) ** 2 }));
  const results = await runHeavyProgression(PLAN, BIG_HOST, executor);
  assert.equal(results[0]?.status, "OK", "the first rung is never predicted");
  assert.equal(results[0]?.predictedWallMs, null);
  const guarded = results.find((result) => result.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND");
  assert.ok(guarded !== undefined, "some rung is guarded by the predicted wall time");
  assert.match(guarded.reason ?? "", /predicted wall time/);
  assert.ok((guarded.predictedWallMs ?? 0) > D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG);
  assert.equal(calls.includes(guarded.plan.rungId), false, "a guarded rung is never executed");
  // another progression's wall times never predict this one's
  const other = PLAN.slice(0, 3).map((plan): DHeavyRungResult => ({ plan, status: "OK", reason: null, observation: observation(plan, { wallMs: 1e12 }), predictedPeakRssBytes: null }));
  const sourceTotalFirst = D_HEAVY_SOURCE_TOTAL_RUNGS[0] as DHeavyRungPlan;
  assert.equal(predictWallMs(other, sourceTotalFirst), null);
  assert.ok((predictWallMs(other, PLAN[3] as DHeavyRungPlan) ?? 0) > D_HEAVY_WALL_TIMEOUT_MS_PER_RUNG);
});

void test("H19: the extended policy and result fields keep the progression deterministic", async () => {
  const run = () => runHeavyProgression(PLAN, TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, { stageWallMs: FITTING_STAGES })));
  assert.deepEqual(await run(), await run());
  assert.equal(TIMEOUT_POLICY.productTimeouts?.inspectionMs, 60_000);
  assert.equal(declaredHeavyPolicy(1).productTimeouts, null);
});

// ---------------------------------------------------------------------------
// Deep probes (rule 7)
// ---------------------------------------------------------------------------

const SIMULATED_BUDGETS = { perPrimitive: 500_000, cumulativePerSource: 2_000_000 } as const;

void test("H20: the deep-probe plans are sized from the budgets themselves (never from a hard-coded size) and lift the budgets to a size no rung reaches", () => {
  const [perPrimitive, cumulative] = deepProbePlans(SIMULATED_BUDGETS);
  assert.ok(perPrimitive !== undefined && cumulative !== undefined);
  assert.equal(perPrimitive.progression, "PER_PRIMITIVE_SIZE");
  assert.equal(perPrimitive.rungId, "DP-P1-500000");
  assert.equal(perPrimitive.primitiveCount, 1);
  assert.equal(perPrimitive.nominalTotalTriangles, 500_000);
  assert.equal(cumulative.progression, "SOURCE_TOTAL_SIZE");
  assert.equal(cumulative.rungId, `DP-P2-20x${String(D_HEAVY_SOURCE_TOTAL_PRIMITIVE_TRIANGLES)}`);
  assert.equal(cumulative.nominalTotalTriangles, 2_000_000);
  assert.ok(D_HEAVY_LIFTED_DEEP_BUDGET > 30_000_000, "lifted well above the largest declared rung");
  // another budget moves the probes with it
  const moved = deepProbePlans({ perPrimitive: 200_000, cumulativePerSource: 1_050_000 });
  assert.equal(moved[0]?.nominalTotalTriangles, 200_000);
  assert.equal(moved[1]?.primitiveCount, 11, "ceil(1 050 000 / 100 000)");
  // the probes of the product budgets coincide with ordinary ladder sizes (so a probe has an ordinary rung to be gated by)
  assert.ok(PLAN.some((plan) => plan.nominalTotalTriangles === perPrimitive.nominalTotalTriangles));
  assert.ok(D_HEAVY_SOURCE_TOTAL_RUNGS.some((plan) => plan.nominalTotalTriangles === cumulative.nominalTotalTriangles));
});

void test("H21: a probe runs only after the ordinary rung of the same size completed OK within the product timeouts", async () => {
  const { executor } = recordingExecutor(() => ({ stageWallMs: FITTING_STAGES }));
  const ordinary = await runHeavyProgression(PLAN, TIMEOUT_POLICY, executor);
  const [perPrimitiveProbe] = deepProbePlans(SIMULATED_BUDGETS);
  assert.ok(perPrimitiveProbe !== undefined);
  assert.deepEqual(decideDeepProbe(ordinary, perPrimitiveProbe), { execute: true });
});

void test("H21b: a probe may also run after the product's own REFUSED_RESOURCE_LIMIT at the same size (the budget declined it before any heavy work), and still never after any other non-OK", async () => {
  const [perPrimitiveProbe] = deepProbePlans(SIMULATED_BUDGETS);
  assert.ok(perPrimitiveProbe !== undefined);
  const refused = await runHeavyProgression(PLAN, TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, plan.rungId === "P1-500000" ? { status: "REFUSED_RESOURCE_LIMIT", evidenceCompleteness: "REDUCED", stageWallMs: {} } : { stageWallMs: FITTING_STAGES })));
  assert.equal(refused.find((result) => result.plan.rungId === "P1-500000")?.status, "REFUSED_RESOURCE_LIMIT");
  assert.equal(refused.find((result) => result.plan.rungId === "P1-1000000")?.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK", "the ordinary progression still stops at the refusal");
  assert.deepEqual(decideDeepProbe(refused, perPrimitiveProbe), { execute: true });
  for (const status of ["TIMED_OUT", "OUT_OF_MEMORY", "CRASHED", "FAILED"] as const) {
    const other = await runHeavyProgression(PLAN, TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, plan.rungId === "P1-500000" ? { status, stageWallMs: {} } : { stageWallMs: FITTING_STAGES })));
    assert.equal(decideDeepProbe(other, perPrimitiveProbe).execute, false, status);
  }
});

void test("H22: a probe is not executed when the ordinary rung of its size did not complete OK within the product timeouts, or was not executed", async () => {
  const [perPrimitiveProbe] = deepProbePlans(SIMULATED_BUDGETS);
  assert.ok(perPrimitiveProbe !== undefined);
  // (a) the ordinary 500k rung timed out: a probe is never executed after it
  const timedOut = await runHeavyProgression(PLAN, TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, plan.rungId === "P1-500000" ? { status: "TIMED_OUT", stageWallMs: {} } : { stageWallMs: FITTING_STAGES })));
  const a = decideDeepProbe(timedOut, perPrimitiveProbe);
  assert.equal(a.execute, false);
  if (!a.execute) assert.equal(a.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
  // (b) the ordinary 500k rung was never executed (the progression stopped at 200k): the probe inherits that status
  const stopped = await runHeavyProgression(PLAN, TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, plan.rungId === "P1-200000" ? { status: "CRASHED", stageWallMs: {} } : { stageWallMs: FITTING_STAGES })));
  const b = decideDeepProbe(stopped, perPrimitiveProbe);
  assert.equal(b.execute, false);
  if (!b.execute) assert.equal(b.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
  // (c) the ordinary rung completed OK but did not fit the product timeouts
  const nonFit = await runHeavyProgression(PLAN, TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, { stageWallMs: plan.rungId === "P1-500000" ? { ...FITTING_STAGES, inspect: 50_000 } : FITTING_STAGES })));
  const c = decideDeepProbe(nonFit, perPrimitiveProbe);
  assert.equal(c.execute, false);
  // (d) no ordinary rung of that size exists at all
  const d = decideDeepProbe([], perPrimitiveProbe);
  assert.equal(d.execute, false);
  if (!d.execute) {
    assert.equal(d.status, "NOT_EXECUTED_ABOVE_SAFE_BOUND");
    assert.match(d.reason, /not known to be safe/);
  }
  // (e) the ordinary rung was above the safe bound (never executed): the same status, no execution
  const guardedHost = declaredHeavyPolicy(2 * GIB, TIMEOUT_POLICY.productTimeouts ?? null);
  const guarded = await runHeavyProgression(PLAN, guardedHost, (plan) => Promise.resolve(observation(plan, { stageWallMs: FITTING_STAGES })));
  const aboveBound = guarded.find((result) => result.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND");
  assert.ok(aboveBound !== undefined);
  const probeOfGuarded = decideDeepProbe(guarded, { ...perPrimitiveProbe, nominalTotalTriangles: aboveBound.plan.nominalTotalTriangles, nominalTrianglesPerPrimitive: aboveBound.plan.nominalTrianglesPerPrimitive });
  assert.equal(probeOfGuarded.execute, false);
  if (!probeOfGuarded.execute) assert.equal(probeOfGuarded.status, "NOT_EXECUTED_ABOVE_SAFE_BOUND");
});

void test("H23: a probe's own result is summarized and bounded like any rung (it supports a bound only if it fit)", async () => {
  const [perPrimitiveProbe] = deepProbePlans(SIMULATED_BUDGETS);
  assert.ok(perPrimitiveProbe !== undefined);
  const fits = await runHeavyProgression([perPrimitiveProbe], TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, { stageWallMs: FITTING_STAGES })));
  assert.equal(summarizeHeavyProgression(fits).okRungCount, 1);
  const slow = await runHeavyProgression([perPrimitiveProbe], TIMEOUT_POLICY, (plan) => Promise.resolve(observation(plan, { stageWallMs: { ...FITTING_STAGES, inspect: 50_000 } })));
  assert.equal(summarizeHeavyProgression(slow).okRungCount, 0);
  assert.deepEqual(summarizeHeavyProgression(slow).okRungsExceedingProductTimeouts, [perPrimitiveProbe.rungId]);
});
