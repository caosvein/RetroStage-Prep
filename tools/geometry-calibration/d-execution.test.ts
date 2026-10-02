/**
 * Test category: RSP-6G-D execution evidence (D8) on SIMULATED heavy results. No child process, no corpus, no product package: the rungs below are
 * hand-built observations, so these tests prove the DERIVATION RULES (retain / lower / carry-as-unproven, fit against the product timeouts, timing-free
 * logical projection, admission bounds, raster and budget-profile records) and never assert a measured number.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { D_ADMISSION_BOUND_NAMES, deriveExecutionEvidence, heavyLogicalProjection, type DExecutionHeavyRecord, type DExecutionInput } from "./d-execution.ts";
import {
  D_HEAVY_PER_PRIMITIVE_RUNGS,
  D_HEAVY_SOURCE_TOTAL_RUNGS,
  deepProbePlans,
  deriveAdmissionBoundValues,
  summarizeHeavyProgression,
  timeoutFitOf,
  type DHeavyEvidenceCompleteness,
  type DHeavyObservation,
  type DHeavyProductTimeouts,
  type DHeavyRungPlan,
  type DHeavyRungResult,
  type DHeavyRungStatus,
} from "./d-heavy-mechanics.ts";
import type { DCandidateRow } from "./d-measure-core.ts";
import { D_CALIBRATION_STATUSES } from "./d-protocol.ts";

const PRODUCT_TIMEOUTS: DHeavyProductTimeouts = { inspectionMs: 60_000, preparationMs: 30_000, candidateMs: 60_000 };
const PRODUCT_DEEP = { perPrimitive: 500_000, cumulativePerSource: 2_000_000 } as const;

/** Smallest welded UV sphere (2n(n-1) triangles) with at least `triangles` (the child's own sizing rule, restated for the simulation). */
function realizedTriangles(triangles: number): number {
  let n = 3;
  while (2 * n * (n - 1) < triangles) n += 1;
  return 2 * n * (n - 1);
}

interface RungSpec {
  readonly status?: DHeavyRungStatus;
  readonly completeness?: DHeavyEvidenceCompleteness;
  readonly stageMs?: { readonly inspect: number; readonly prepare: number; readonly ladderSpecMax: number };
  readonly wallMs?: number;
  readonly rss?: number;
  readonly noFit?: boolean;
}

function result(plan: DHeavyRungPlan, spec: RungSpec = {}): DHeavyRungResult {
  const status = spec.status ?? "OK";
  if (status === "NOT_EXECUTED_ABOVE_SAFE_BOUND" || status === "NOT_EXECUTED_AFTER_FIRST_NON_OK") {
    return { plan, status, reason: "simulated", observation: null, predictedPeakRssBytes: null, predictedWallMs: null, timeoutFit: null };
  }
  const perPrimitive = realizedTriangles(plan.nominalTrianglesPerPrimitive);
  const observation: DHeavyObservation = {
    status,
    reason: "simulated",
    realizedTrianglesPerPrimitive: perPrimitive,
    realizedTotalTriangles: perPrimitive * plan.primitiveCount,
    sourceBytes: perPrimitive * plan.primitiveCount * 40,
    evidenceCompleteness: status === "OK" ? (spec.completeness ?? "FULL") : null,
    peakObservedRssBytes: spec.rss ?? 500_000_000,
    wallMs: spec.wallMs ?? 5000,
    stageWallMs: spec.stageMs ?? { inspect: 1000, prepare: 500, ladderSpecMax: 800 },
  };
  const slow = spec.noFit === true ? { ...observation, stageWallMs: { inspect: 50_000, prepare: 500, ladderSpecMax: 800 } } : observation;
  return { plan, status, reason: "simulated", observation: slow, predictedPeakRssBytes: null, predictedWallMs: null, timeoutFit: status === "OK" ? timeoutFitOf(slow, PRODUCT_TIMEOUTS) : null };
}

/** An ordinary-ladder simulation: deep analysis ran (FULL) up to the per-primitive budget, then the rungs above it are REDUCED, up to `lastOkPerPrimitive`. */
function ordinaryPerPrimitive(lastOkNominal: number, overrides: Readonly<Record<string, RungSpec>> = {}): DHeavyRungResult[] {
  const out: DHeavyRungResult[] = [];
  let stopped = false;
  for (const plan of D_HEAVY_PER_PRIMITIVE_RUNGS) {
    if (stopped) {
      out.push(result(plan, { status: "NOT_EXECUTED_AFTER_FIRST_NON_OK" }));
      continue;
    }
    const completeness: DHeavyEvidenceCompleteness = realizedTriangles(plan.nominalTrianglesPerPrimitive) <= PRODUCT_DEEP.perPrimitive ? "FULL" : "REDUCED";
    const spec = overrides[plan.rungId] ?? { completeness };
    out.push(result(plan, { completeness, ...spec }));
    if (plan.nominalTrianglesPerPrimitive >= lastOkNominal) stopped = true;
  }
  return out;
}

function ordinarySourceTotal(lastOkCount: number): DHeavyRungResult[] {
  const out: DHeavyRungResult[] = [];
  let stopped = false;
  for (const plan of D_HEAVY_SOURCE_TOTAL_RUNGS) {
    if (stopped) {
      out.push(result(plan, { status: "NOT_EXECUTED_AFTER_FIRST_NON_OK" }));
      continue;
    }
    const total = realizedTriangles(plan.nominalTrianglesPerPrimitive) * plan.primitiveCount;
    out.push(result(plan, { completeness: total <= PRODUCT_DEEP.cumulativePerSource ? "FULL" : "REDUCED" }));
    if (plan.primitiveCount >= lastOkCount) stopped = true;
  }
  return out;
}

function heavyRecord(parts: { readonly perPrimitive: readonly DHeavyRungResult[]; readonly sourceTotal: readonly DHeavyRungResult[]; readonly probes: readonly DHeavyRungResult[] }): DExecutionHeavyRecord {
  return {
    version: "rsp6gd.heavyLadder.v1",
    childConfig: { rasterEdge: 256, deepPerPrimitive: PRODUCT_DEEP.perPrimitive, deepCumulative: PRODUCT_DEEP.cumulativePerSource },
    perPrimitive: { results: parts.perPrimitive, summary: summarizeHeavyProgression(parts.perPrimitive) },
    sourceTotal: { results: parts.sourceTotal, summary: summarizeHeavyProgression(parts.sourceTotal) },
    deepProbes: { results: parts.probes, summary: summarizeHeavyProgression(parts.probes) },
    admissionBounds: deriveAdmissionBoundValues(summarizeHeavyProgression(parts.perPrimitive), summarizeHeavyProgression(parts.sourceTotal)),
  };
}

const probePlans = deepProbePlans(PRODUCT_DEEP);
const probeOk = (spec: RungSpec = {}): DHeavyRungResult[] => probePlans.map((plan) => result(plan, { completeness: "FULL", ...spec }));

const cleanRow = { candidateKind: "GENERATED", runState: "RAN", jobState: "CANDIDATE_OUTCOME", gate: null } as unknown as DCandidateRow;

function input(heavy: DExecutionHeavyRecord | null, overrides: Partial<DExecutionInput> = {}): DExecutionInput {
  return {
    heavy,
    productTimeouts: PRODUCT_TIMEOUTS,
    productDeepAnalysis: PRODUCT_DEEP,
    rasterFinal: { CLOSE_VIEW: 256, MID_VIEW: 256, DISTANT: 128, UNSPECIFIED: 256 },
    rasterStatus: { CLOSE_VIEW: "INSUFFICIENT_EVIDENCE", MID_VIEW: "INSUFFICIENT_EVIDENCE", DISTANT: "CALIBRATED", UNSPECIFIED: "INSUFFICIENT_EVIDENCE" },
    referenceViewCount: 10,
    budgetProfile: { countFactor: 4, attributeScalarsPerVertex: 16 },
    rowsByStage: { E1: [cleanRow, cleanRow], E3: [cleanRow] },
    ...overrides,
  };
}

const fullHeavy = (): DExecutionHeavyRecord => heavyRecord({ perPrimitive: ordinaryPerPrimitive(1_000_000), sourceTotal: ordinarySourceTotal(30), probes: probeOk() });
const find = (derivation: ReturnType<typeof deriveExecutionEvidence>, family: string) => {
  const record = derivation.parameters.find((entry) => entry.family === family);
  assert.ok(record !== undefined, `record ${family}`);
  return record;
};

void test("X1: a budget a FULL-evidence probe at its size proves is RETAINED, never raised", () => {
  const derivation = deriveExecutionEvidence(input(fullHeavy()));
  const perPrimitive = find(derivation, "execution.deepAnalysisTrianglesPerPrimitive");
  assert.equal(perPrimitive.value, 500_000);
  assert.equal(perPrimitive.status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
  assert.deepEqual(perPrimitive.bindingFixtureIds, ["DP-P1-500000"], "the probe is the cheapest proof at the budget (the ordinary rung at that size skipped deep analysis)");
  const cumulative = find(derivation, "execution.deepAnalysisCumulativeTrianglesPerSource");
  assert.equal(cumulative.value, 2_000_000);
  assert.equal(cumulative.status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
  assert.ok(!derivation.findings.some((finding) => finding.startsWith("DEEP_BUDGET")), "no finding when a budget is proven");
  // Evidence reaching far above the budget (the 1M rung ran) never raises it.
  assert.ok(Math.max(...perPrimitive.testedCandidateValues) <= 500_000, "candidates above the existing value are never offered");
});

void test("X2: without a probe at the budget's size the budget is LOWERED to the largest declared candidate FULL evidence supports (and a finding names it)", () => {
  const noProbe = probePlans.map((plan) => result(plan, { status: "NOT_EXECUTED_ABOVE_SAFE_BOUND" }));
  const derivation = deriveExecutionEvidence(input(heavyRecord({ perPrimitive: ordinaryPerPrimitive(1_000_000), sourceTotal: ordinarySourceTotal(30), probes: noProbe })));
  const perPrimitive = find(derivation, "execution.deepAnalysisTrianglesPerPrimitive");
  assert.equal(perPrimitive.value, 200_000, "the ordinary 200k rung (realized 200 344) is the largest FULL rung reaching a declared candidate");
  assert.equal(perPrimitive.status, "CALIBRATED");
  assert.equal(perPrimitive.selectedCandidate, 200_000);
  assert.ok(derivation.findings.some((finding) => finding.startsWith("DEEP_BUDGET_LOWERED: execution.deepAnalysis.trianglesPerPrimitive 500000 -> 200000")));
  const cumulative = find(derivation, "execution.deepAnalysisCumulativeTrianglesPerSource");
  assert.equal(cumulative.value, 1_000_000, "the ordinary 10x100k rung (FULL, 1 008 000) supports 1M; 2M needs the probe");
  assert.equal(cumulative.status, "CALIBRATED");
});

void test("X3: a rung that completed OK but did not fit the product timeouts supports nothing", () => {
  const perPrimitive = ordinaryPerPrimitive(1_000_000, { "P1-200000": { completeness: "FULL", noFit: true } });
  const noProbe = probePlans.map((plan) => result(plan, { status: "NOT_EXECUTED_ABOVE_SAFE_BOUND" }));
  const derivation = deriveExecutionEvidence(input(heavyRecord({ perPrimitive, sourceTotal: ordinarySourceTotal(30), probes: noProbe })));
  assert.equal(find(derivation, "execution.deepAnalysisTrianglesPerPrimitive").value, 100_000, "200k did not fit: the largest fitting FULL rung is 100k");
});

void test("X4: with no heavy evidence nothing is proven: values are carried and marked INSUFFICIENT_EVIDENCE, admission bounds are null (fail closed)", () => {
  const derivation = deriveExecutionEvidence(input(null));
  assert.ok(derivation.findings.some((finding) => finding.startsWith("HEAVY_EVIDENCE_ABSENT")));
  for (const family of ["execution.deepAnalysisTrianglesPerPrimitive", "execution.deepAnalysisCumulativeTrianglesPerSource", "execution.jobTimeoutMs.inspection", "execution.jobTimeoutMs.preparation", "execution.jobTimeoutMs.candidate"]) {
    assert.equal(find(derivation, family).status, "INSUFFICIENT_EVIDENCE", family);
  }
  assert.equal(find(derivation, "execution.deepAnalysisTrianglesPerPrimitive").value, 500_000, "the existing value is carried, not dropped");
  for (const name of D_ADMISSION_BOUND_NAMES) {
    const record = find(derivation, `admission.${name}`);
    assert.equal(record.value, null, name);
    assert.equal(record.status, "INSUFFICIENT_EVIDENCE", name);
  }
});

void test("X5: admission bounds are the largest rung that completed OK within the product timeouts; nothing is extrapolated", () => {
  const heavy = fullHeavy();
  const derivation = deriveExecutionEvidence(input(heavy));
  const bounds = heavy.admissionBounds;
  for (const name of D_ADMISSION_BOUND_NAMES) {
    const record = find(derivation, `admission.${name}`);
    const observed = bounds[name].value;
    const primitiveBound = name.endsWith("PrimitiveTriangles");
    // A per-primitive bound is capped at the per-primitive deep-analysis budget (X13); every other bound is exactly the observed rung.
    assert.equal(record.value, observed !== null && primitiveBound ? Math.min(observed, PRODUCT_DEEP.perPrimitive) : observed, name);
    assert.equal(record.status, observed === null ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED", name);
    assert.equal(record.units, name === "maxSourceBytes" ? "BYTES" : "TRIANGLES");
  }
  const reduced = find(derivation, "admission.reducedEvidenceMaxPrimitiveTriangles").value;
  const full = find(derivation, "admission.fullEvidenceMaxPrimitiveTriangles").value;
  assert.ok(typeof reduced === "number" && typeof full === "number" && reduced >= full, "the reduced-evidence bound is never below the full-evidence bound");
  // The simulation's last OK per-primitive rung is nominal 1 000 000, above the 500 000 deep-analysis budget: the bound is the budget.
  assert.equal(reduced, PRODUCT_DEEP.perPrimitive);
  assert.equal(derivation.block.admission.bounds?.reducedEvidenceMaxPrimitiveTriangles.value, realizedTriangles(1_000_000), "the observed bound stays on record");
});

void test("X13: a per-primitive admission bound never exceeds the calibrated per-primitive deep-analysis budget, and the cap is recorded", () => {
  // Baseline 500k; the ladder supports only 200k, so the budget is lowered to 200 000 while the observed rung realized 200 344.
  const noProbe = probePlans.map((plan) => result(plan, { status: "NOT_EXECUTED_ABOVE_SAFE_BOUND" }));
  const derivation = deriveExecutionEvidence(input(heavyRecord({ perPrimitive: ordinaryPerPrimitive(200_000), sourceTotal: ordinarySourceTotal(30), probes: noProbe })));
  const budget = find(derivation, "execution.deepAnalysisTrianglesPerPrimitive").value;
  assert.equal(budget, 200_000);
  for (const name of ["fullEvidenceMaxPrimitiveTriangles", "reducedEvidenceMaxPrimitiveTriangles"] as const) {
    const record = find(derivation, `admission.${name}`);
    assert.equal(record.value, 200_000, name);
    assert.equal(derivation.block.admission.bounds?.[name].value, realizedTriangles(200_000), `${name}: the observed rung stays on record`);
    assert.deepEqual(derivation.block.admission.cappedByDeepBudget.includes(name), true, name);
    assert.match(record.limitation ?? "", /capped at the calibrated per-primitive deep-analysis budget 200000/);
    assert.ok(derivation.findings.some((finding) => finding.startsWith(`ADMISSION_BOUND_CAPPED_BY_DEEP_BUDGET: admission.${name} observed ${String(realizedTriangles(200_000))} -> 200000`)), name);
  }
  // A source-level bound is not a per-primitive bound: it is never capped by the per-primitive budget.
  assert.ok(!derivation.block.admission.cappedByDeepBudget.includes("fullEvidenceMaxSourceTriangles"));
  assert.ok(!derivation.block.admission.cappedByDeepBudget.includes("maxSourceBytes"));
});

void test("X6: an unexecuted or non-OK ladder leaves its bounds proven only up to the last completed rung", () => {
  const heavy = heavyRecord({ perPrimitive: ordinaryPerPrimitive(100_000), sourceTotal: ordinarySourceTotal(10), probes: probePlans.map((plan) => result(plan, { status: "NOT_EXECUTED_AFTER_FIRST_NON_OK" })) });
  const derivation = deriveExecutionEvidence(input(heavy));
  // The ladder stopped at 100k, so no rung supports the 500k / 200k budgets: the budget is lowered to 100 000 and the per-primitive bound (observed 100 800) is capped at it.
  assert.equal(find(derivation, "execution.deepAnalysisTrianglesPerPrimitive").value, 100_000);
  assert.equal(find(derivation, "admission.reducedEvidenceMaxPrimitiveTriangles").value, 100_000);
  assert.equal(derivation.block.admission.bounds?.reducedEvidenceMaxPrimitiveTriangles.value, realizedTriangles(100_000));
  assert.equal(find(derivation, "admission.reducedEvidenceMaxSourceTriangles").value, realizedTriangles(100_000) * 10, "the 10 x 100k source is the largest source that completed");
  assert.equal(find(derivation, "admission.fullEvidenceMaxSourceTriangles").value, realizedTriangles(100_000) * 10);
});

void test("X7: job timeouts are retained only with a fitting OK rung per stage; a stage that never fits is REVIEW_REQUIRED", () => {
  const derivation = deriveExecutionEvidence(input(fullHeavy()));
  for (const family of ["execution.jobTimeoutMs.inspection", "execution.jobTimeoutMs.preparation", "execution.jobTimeoutMs.candidate"]) {
    assert.equal(find(derivation, family).status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE", family);
  }
  assert.equal(find(derivation, "execution.jobTimeoutMs.inspection").value, 60_000);
  assert.equal(find(derivation, "execution.jobTimeoutMs.preparation").value, 30_000);
  const slowPrepare = ordinaryPerPrimitive(100_000, Object.fromEntries(D_HEAVY_PER_PRIMITIVE_RUNGS.map((plan) => [plan.rungId, { completeness: "FULL" as const, stageMs: { inspect: 1000, prepare: 20_000, ladderSpecMax: 800 }, noFit: false }])));
  const slow = deriveExecutionEvidence(input(heavyRecord({ perPrimitive: slowPrepare, sourceTotal: [], probes: [] })));
  assert.equal(find(slow, "execution.jobTimeoutMs.preparation").status, "REVIEW_REQUIRED");
  assert.equal(find(slow, "execution.jobTimeoutMs.inspection").status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
});

void test("X8: the logical projection carries no timing and no memory figure (so a heavy re-measure of the same outcomes keeps the logical digest)", () => {
  const base = fullHeavy();
  const retimed = heavyRecord({
    perPrimitive: ordinaryPerPrimitive(1_000_000, Object.fromEntries(D_HEAVY_PER_PRIMITIVE_RUNGS.map((plan) => [plan.rungId, { completeness: (realizedTriangles(plan.nominalTrianglesPerPrimitive) <= PRODUCT_DEEP.perPrimitive ? "FULL" : "REDUCED"), stageMs: { inspect: 1200, prepare: 400, ladderSpecMax: 900 }, wallMs: 99_999, rss: 123_456_789 }]))),
    sourceTotal: ordinarySourceTotal(30),
    probes: probeOk({ stageMs: { inspect: 700, prepare: 300, ladderSpecMax: 600 }, wallMs: 1, rss: 1 }),
  });
  assert.deepEqual(heavyLogicalProjection(base), heavyLogicalProjection(retimed));
  assert.equal(deriveExecutionEvidence(input(base)).block.heavyLogicalDigest, deriveExecutionEvidence(input(retimed)).block.heavyLogicalDigest);
  const text = JSON.stringify(heavyLogicalProjection(base));
  assert.doesNotMatch(text, /wallMs|stageWallMs|peakObservedRssBytes|observedMs/);
});

void test("X9: the budget profile is retained only when no calibration row ended in a RESOURCE_LIMIT", () => {
  const clean = deriveExecutionEvidence(input(fullHeavy()));
  assert.equal(find(clean, "execution.budgetProfile.countFactor").status, "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE");
  assert.equal(find(clean, "execution.budgetProfile.countFactor").value, 4);
  assert.equal(find(clean, "execution.budgetProfile.attributeScalarsPerVertex").value, 16);
  const limited = { ...cleanRow, candidateKind: "RESOURCE_LIMIT" } as unknown as DCandidateRow;
  const flagged = deriveExecutionEvidence(input(fullHeavy(), { rowsByStage: { E1: [cleanRow], E3: [limited] } }));
  assert.equal(find(flagged, "execution.budgetProfile.countFactor").status, "REVIEW_REQUIRED");
  assert.ok(flagged.findings.some((finding) => finding.startsWith("BUDGET_PROFILE_RESOURCE_LIMIT_ROWS")));
  assert.deepEqual(flagged.block.budgetProfile.resourceLimitRowCountByStage, { E1: 0, E3: 1 });
  const none = deriveExecutionEvidence(input(fullHeavy(), { rowsByStage: {} }));
  assert.equal(find(none, "execution.budgetProfile.countFactor").status, "INSUFFICIENT_EVIDENCE");
});

void test("X10: the raster budget is derived from the calibrated edges and the rig's view count, and is exactly as proven as its inputs", () => {
  const partial = deriveExecutionEvidence(input(fullHeavy()));
  assert.equal(find(partial, "execution.preservationRaster.maxEdge").value, 256);
  assert.equal(find(partial, "execution.preservationRaster.maxReferenceViewCount").value, 10);
  assert.equal(find(partial, "execution.preservationRaster.maxTotalPixels").value, 10 * 256 * 256);
  assert.equal(find(partial, "execution.preservationRaster.maxTotalPixels").status, "INSUFFICIENT_EVIDENCE", "an INSUFFICIENT_EVIDENCE edge makes the derived budget INSUFFICIENT_EVIDENCE");
  const proven = deriveExecutionEvidence(input(fullHeavy(), { rasterStatus: { CLOSE_VIEW: "CALIBRATED", MID_VIEW: "CALIBRATED", DISTANT: "CALIBRATED", UNSPECIFIED: "CALIBRATED" } }));
  assert.equal(find(proven, "execution.preservationRaster.maxTotalPixels").status, "CALIBRATED");
  assert.equal(find(proven, "execution.preservationRaster.maxTotalPixels").limitation, "maxReferenceViewCount x maxEdge x maxEdge");
});

void test("X11: every emitted record is well-formed provenance (unique rsp6g.geometry id, closed status vocabulary, finite numbers, the shared measurement digest)", () => {
  const derivation = deriveExecutionEvidence(input(fullHeavy()));
  const ids = derivation.parameters.map((entry) => entry.parameterId);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(derivation.parameters.length, 5 + 2 + 3 + 3 + 2);
  for (const record of derivation.parameters) {
    assert.match(record.parameterId, /^rsp6g\.geometry\.(admission|execution)\./);
    assert.ok((D_CALIBRATION_STATUSES as readonly string[]).includes(record.status), record.parameterId);
    assert.ok(record.value === null || (typeof record.value === "number" && Number.isFinite(record.value)), record.parameterId);
    assert.ok(record.testedCandidateValues.every((value) => Number.isFinite(value)));
    assert.equal(record.selectionRule, "rsp6g.geometryCalibrationSelection.v1#executionBudget");
    assert.match(record.measurementDigest, /^[0-9a-f]{64}$/);
    assert.equal(record.role, null);
    assert.equal(record.relevance, null);
  }
});

void test("X12: the derivation is deterministic and never mutates its input", () => {
  const heavy = fullHeavy();
  const before = JSON.stringify(heavy);
  const a = deriveExecutionEvidence(input(heavy));
  const b = deriveExecutionEvidence(input(heavy));
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(heavy), before);
});
