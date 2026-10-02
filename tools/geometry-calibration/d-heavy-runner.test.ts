/**
 * RSP-6G-D test group HR: the heavy-ladder RUNNER (the parent side), driven by SIMULATED executors and a SIMULATED environment record.
 *
 * No child process is spawned and no real memory is touched here: every figure is a clearly labelled `SIMULATED_` value. These tests prove the runner's
 * flow (sequential execution, one attempt per rung, first non-OK stops, probe gating and probe executor separation) and that the product values it
 * reads come from the built product modules. Real measurements are produced only by the explicit heavy command.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { gltfTransformJobModule, intake } from "./built-packages.ts";
import {
  D_HEAVY_CHILD_MAX_OLD_SPACE_MB,
  readProductDeepAnalysisBudgets,
  readProductTimeouts,
  recordHeavyEnvironment,
  runHeavyEvidence,
  type DHeavyEnvironmentRecord,
} from "./d-heavy-runner.ts";
import { D_HEAVY_PER_PRIMITIVE_RUNGS, D_HEAVY_SOURCE_TOTAL_RUNGS, type DHeavyExecutor, type DHeavyObservation, type DHeavyRungPlan } from "./d-heavy-mechanics.ts";

const GIB = 1024 ** 3;
const SIMULATED_RSS_BASE = 100_000_000;
const SIMULATED_RSS_PER_TRIANGLE = 1500;

const SIMULATED_ENVIRONMENT: DHeavyEnvironmentRecord = {
  nodeVersion: "SIMULATED",
  platform: "SIMULATED",
  osRelease: "SIMULATED",
  arch: "SIMULATED",
  logicalCores: 8,
  cpuModel: "SIMULATED",
  totalMemoryBytes: 8 * GIB,
  freeMemoryBytesAtStart: 4 * GIB,
  childMaxOldSpaceMb: D_HEAVY_CHILD_MAX_OLD_SPACE_MB,
  note: "SIMULATED",
};

const CONFIG = { rasterEdge: 256, deepPerPrimitive: 500_000, deepCumulative: 2_000_000, timeoutMsPerJob: 600_000 } as const;
const GENEROUS_TIMEOUTS = { inspectionMs: 1_000_000, preparationMs: 1_000_000, candidateMs: 1_000_000 } as const;

function okObservation(plan: DHeavyRungPlan, overrides: Partial<DHeavyObservation> = {}): DHeavyObservation {
  return {
    status: "OK",
    reason: null,
    realizedTrianglesPerPrimitive: plan.nominalTrianglesPerPrimitive,
    realizedTotalTriangles: plan.nominalTotalTriangles,
    sourceBytes: plan.nominalTotalTriangles * 40,
    evidenceCompleteness: "FULL",
    peakObservedRssBytes: SIMULATED_RSS_BASE + plan.nominalTotalTriangles * SIMULATED_RSS_PER_TRIANGLE,
    wallMs: plan.nominalTotalTriangles / 1000,
    stageWallMs: { inspect: 1, prepare: 1, ladderSpecMax: 1 },
    ...overrides,
  };
}

interface Recorder {
  readonly executor: DHeavyExecutor;
  readonly calls: string[];
  maxInFlight: number;
}

function recorder(behavior: (plan: DHeavyRungPlan) => Partial<DHeavyObservation> = () => ({})): Recorder {
  const calls: string[] = [];
  let inFlight = 0;
  const state: Recorder = {
    calls,
    maxInFlight: 0,
    executor: async (plan) => {
      calls.push(plan.rungId);
      inFlight += 1;
      state.maxInFlight = Math.max(state.maxInFlight, inFlight);
      await new Promise((resolve) => setImmediate(resolve));
      inFlight -= 1;
      return okObservation(plan, behavior(plan));
    },
  };
  return state;
}

function runWith(ordinary: Recorder, probe: Recorder, overrides: { readonly environment?: DHeavyEnvironmentRecord } = {}): ReturnType<typeof runHeavyEvidence> {
  return runHeavyEvidence(CONFIG, { executor: ordinary.executor, probeExecutor: probe.executor, environment: overrides.environment ?? SIMULATED_ENVIRONMENT, productTimeouts: GENEROUS_TIMEOUTS });
}

void test("HR1: the product timeouts and deep-analysis budgets are READ from the built product modules, never copied", () => {
  const timeouts = readProductTimeouts();
  assert.equal(timeouts.inspectionMs, intake.DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS);
  assert.equal(timeouts.preparationMs, intake.DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS);
  assert.equal(timeouts.candidateMs, intake.DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS);
  for (const value of [timeouts.inspectionMs, timeouts.preparationMs, timeouts.candidateMs]) assert.ok(Number.isFinite(value) && value > 0);
  const budgets = readProductDeepAnalysisBudgets();
  assert.equal(budgets.perPrimitive, gltfTransformJobModule.DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET);
  assert.equal(budgets.cumulativePerSource, gltfTransformJobModule.DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE);
  assert.ok(Number.isInteger(budgets.perPrimitive) && budgets.perPrimitive > 0);
  assert.ok(budgets.cumulativePerSource >= budgets.perPrimitive);
});

void test("HR2: the environment record names the host class honestly and claims no universal limit", () => {
  const environment = recordHeavyEnvironment();
  assert.equal(environment.nodeVersion, process.version);
  assert.ok(environment.logicalCores > 0);
  assert.ok(environment.totalMemoryBytes > 0);
  assert.equal(environment.childMaxOldSpaceMb, D_HEAVY_CHILD_MAX_OLD_SPACE_MB);
  assert.match(environment.note, /not a universal polygon limit/);
});

void test("HR3: rungs run strictly one at a time and each at most once (no retry, no concurrency)", async () => {
  const ordinary = recorder();
  const probe = recorder();
  await runWith(ordinary, probe);
  assert.equal(ordinary.maxInFlight, 1);
  assert.equal(probe.maxInFlight, 1);
  assert.equal(new Set(ordinary.calls).size, ordinary.calls.length);
  assert.equal(new Set(probe.calls).size, probe.calls.length);
});

void test("HR4: ordinary rungs never go to the probe executor and probes never go to the ordinary executor", async () => {
  const ordinary = recorder();
  const probe = recorder();
  const evidence = await runWith(ordinary, probe);
  assert.ok(ordinary.calls.length > 0);
  assert.ok(ordinary.calls.every((id) => !id.startsWith("DP-")));
  assert.ok(probe.calls.length > 0);
  assert.ok(probe.calls.every((id) => id.startsWith("DP-")));
  assert.deepEqual(
    evidence.deepProbes.results.map((entry) => entry.plan.rungId),
    ["DP-P1-500000", "DP-P2-20x100000"],
  );
  assert.deepEqual(probe.calls, ["DP-P1-500000", "DP-P2-20x100000"]);
  assert.deepEqual(evidence.deepAnalysisBudgets, { perPrimitive: CONFIG.deepPerPrimitive, cumulativePerSource: CONFIG.deepCumulative });
  assert.equal(evidence.childConfig, CONFIG);
});

void test("HR5: the first non-OK rung stops its progression; later rungs are NOT_EXECUTED_AFTER_FIRST_NON_OK and never reach the executor", async () => {
  const failingRung = "P1-200000";
  const ordinary = recorder((plan) => (plan.rungId === failingRung ? { status: "OUT_OF_MEMORY", reason: "SIMULATED_OOM", peakObservedRssBytes: null } : {}));
  const probe = recorder();
  const evidence = await runWith(ordinary, probe);
  const results = evidence.perPrimitive.results;
  const failedIndex = results.findIndex((entry) => entry.plan.rungId === failingRung);
  assert.ok(failedIndex > 0);
  assert.equal(results[failedIndex]?.status, "OUT_OF_MEMORY");
  for (const later of results.slice(failedIndex + 1)) {
    assert.equal(later.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
    assert.equal(later.observation, null);
    assert.ok(!ordinary.calls.includes(later.plan.rungId));
  }
  assert.equal(results.length, D_HEAVY_PER_PRIMITIVE_RUNGS.length);
  // The second progression is independent: a failure in the first says nothing proven about it.
  assert.equal(evidence.sourceTotal.results.length, D_HEAVY_SOURCE_TOTAL_RUNGS.length);
  assert.equal(evidence.sourceTotal.results[0]?.status, "OK");
});

void test("HR6: a probe never runs when the ordinary rung of its size did not complete OK, and the probe is recorded with the matching not-executed status", async () => {
  const budgetRung = `P1-${String(CONFIG.deepPerPrimitive)}`;
  const ordinary = recorder((plan) => (plan.rungId === budgetRung ? { status: "CRASHED", reason: "SIMULATED_CRASH", peakObservedRssBytes: null } : {}));
  const probe = recorder();
  const evidence = await runWith(ordinary, probe);
  const perPrimitiveProbe = evidence.deepProbes.results.find((entry) => entry.plan.progression === "PER_PRIMITIVE_SIZE");
  assert.ok(perPrimitiveProbe !== undefined);
  assert.equal(perPrimitiveProbe.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
  assert.equal(perPrimitiveProbe.observation, null);
  assert.ok(!probe.calls.includes(perPrimitiveProbe.plan.rungId));
});

void test("HR6b: when the product's own budget REFUSES the ordinary rung at the budget's size, the guarded probe still runs (with the lifted-budget executor) and is recorded", async () => {
  const budgetRung = `P1-${String(CONFIG.deepPerPrimitive)}`;
  const ordinary = recorder((plan) => (plan.rungId === budgetRung ? { status: "REFUSED_RESOURCE_LIMIT", reason: "SIMULATED_REFUSAL", evidenceCompleteness: "REDUCED", stageWallMs: {} } : {}));
  const probe = recorder();
  const evidence = await runWith(ordinary, probe);
  assert.equal(evidence.perPrimitive.results.find((entry) => entry.plan.rungId === budgetRung)?.status, "REFUSED_RESOURCE_LIMIT");
  assert.ok(probe.calls.includes(`DP-${budgetRung}`));
  assert.equal(evidence.deepProbes.results.find((entry) => entry.plan.rungId === `DP-${budgetRung}`)?.status, "OK");
  assert.ok(!ordinary.calls.some((id) => id.startsWith("DP-")));
});

void test("HR7: a probe whose size has no ordinary rung is NOT_EXECUTED_ABOVE_SAFE_BOUND (an unproven size is never run)", async () => {
  const ordinary = recorder();
  const probe = recorder();
  const evidence = await runHeavyEvidence({ ...CONFIG, deepPerPrimitive: 777_777 }, { executor: ordinary.executor, probeExecutor: probe.executor, environment: SIMULATED_ENVIRONMENT, productTimeouts: GENEROUS_TIMEOUTS });
  const perPrimitiveProbe = evidence.deepProbes.results.find((entry) => entry.plan.progression === "PER_PRIMITIVE_SIZE");
  assert.ok(perPrimitiveProbe !== undefined);
  assert.equal(perPrimitiveProbe.status, "NOT_EXECUTED_ABOVE_SAFE_BOUND");
  assert.ok(!probe.calls.includes(perPrimitiveProbe.plan.rungId));
});

void test("HR8: a tiny host-memory record fails closed: once a prediction exists, rungs above the safe bound are not executed", async () => {
  const ordinary = recorder();
  const probe = recorder();
  const tiny: DHeavyEnvironmentRecord = { ...SIMULATED_ENVIRONMENT, totalMemoryBytes: 600_000_000 };
  const evidence = await runWith(ordinary, probe, { environment: tiny });
  const notExecuted = evidence.perPrimitive.results.filter((entry) => entry.status === "NOT_EXECUTED_ABOVE_SAFE_BOUND");
  assert.ok(notExecuted.length > 0);
  for (const entry of notExecuted) {
    assert.equal(entry.observation, null);
    assert.ok(entry.predictedPeakRssBytes !== null && entry.predictedPeakRssBytes > Math.floor(tiny.totalMemoryBytes * evidence.policy.rssCeilingFraction));
    assert.ok(!ordinary.calls.includes(entry.plan.rungId));
  }
  // Nothing is claimed above the last completed rung: the bound derives only from executed OK rungs.
  const lastOk = evidence.perPrimitive.summary.largestOkTotalTriangles;
  for (const entry of notExecuted) assert.ok(entry.plan.nominalTotalTriangles > (lastOk ?? 0));
});

void test("HR9: an executor that throws is a FAILED rung (the progression stops), never an unhandled rejection", async () => {
  const throwing: DHeavyExecutor = (plan) => (plan.rungId === "P1-50000" ? Promise.reject(new Error("SIMULATED_THROW")) : Promise.resolve(okObservation(plan)));
  const probe = recorder();
  const evidence = await runHeavyEvidence(CONFIG, { executor: throwing, probeExecutor: probe.executor, environment: SIMULATED_ENVIRONMENT, productTimeouts: GENEROUS_TIMEOUTS });
  const failed = evidence.perPrimitive.results.find((entry) => entry.plan.rungId === "P1-50000");
  assert.equal(failed?.status, "FAILED");
  assert.match(failed?.reason ?? "", /SIMULATED_THROW/);
  assert.equal(evidence.perPrimitive.results.find((entry) => entry.plan.rungId === "P1-100000")?.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
});

void test("HR10: an OK rung that does not fit the product timeouts with headroom stops progression and supports no bound beyond it", async () => {
  const tightTimeouts = { inspectionMs: 1_000_000, preparationMs: 1_000_000, candidateMs: 1_000_000 };
  const slow = recorder((plan) => (plan.rungId === "P1-100000" ? { stageWallMs: { inspect: 400_000, prepare: 1, ladderSpecMax: 1 } } : {}));
  const probe = recorder();
  const evidence = await runHeavyEvidence(CONFIG, { executor: slow.executor, probeExecutor: probe.executor, environment: SIMULATED_ENVIRONMENT, productTimeouts: tightTimeouts });
  const slowResult = evidence.perPrimitive.results.find((entry) => entry.plan.rungId === "P1-100000");
  assert.equal(slowResult?.status, "OK");
  assert.equal(slowResult?.timeoutFit?.fits, false);
  assert.equal(evidence.perPrimitive.results.find((entry) => entry.plan.rungId === "P1-200000")?.status, "NOT_EXECUTED_AFTER_FIRST_NON_OK");
  assert.ok(!slow.calls.includes("P1-200000"));
});

void test("HR11: the admission bound values derive only from executed OK rungs of the run (no extrapolation to unexecuted rungs)", async () => {
  const ordinary = recorder((plan) => (plan.nominalTotalTriangles > 1_000_000 ? { status: "TIMED_OUT", reason: "SIMULATED_TIMEOUT", peakObservedRssBytes: null } : {}));
  const probe = recorder();
  const evidence = await runWith(ordinary, probe);
  const largestOk = evidence.perPrimitive.summary.largestOkTotalTriangles;
  assert.ok(largestOk !== null && largestOk <= 1_000_000);
  const executedOk = evidence.perPrimitive.results.filter((entry) => entry.status === "OK").map((entry) => entry.plan.nominalTotalTriangles);
  assert.equal(largestOk, Math.max(...executedOk));
  assert.equal(evidence.admissionBounds.reducedEvidenceMaxPrimitiveTriangles.value, largestOk);
  assert.ok((evidence.admissionBounds.reducedEvidenceMaxSourceTriangles.value ?? 0) >= largestOk);
});
