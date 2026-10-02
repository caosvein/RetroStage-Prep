/**
 * RSP-6G-D test group M: the heavy-source ADMISSION mechanics.
 *
 * Every bound below is a clearly labelled `TEST_ONLY_` value that exists only to
 * exercise the mechanics. The shipped bounds come from the calibrated catalog
 * and are validated against the heavy-ladder evidence by the calibration tooling.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
  GEOMETRY_CANDIDATE_DISPOSITIONS,
  GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES,
  GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
  GEOMETRY_POLICY_CATALOG_VERSION,
  type GeometryPolicyCatalog,
  type GeometryPolicyCatalogEntry,
} from "@retrostage-prep/geometry";

import {
  GEOMETRY_ADMISSION_BOUND_NAMES,
  GEOMETRY_ADMISSION_OUTCOMES,
  GEOMETRY_ADMISSION_REASON_CODES,
  GEOMETRY_ADMISSION_VERSION,
  evaluateGeometryAdmission,
  findGeometryAdmissionBoundsInvalidity,
  findGeometryAdmissionFactsInvalidity,
  geometryAdmissionBoundParameterId,
  isGeometryAdmissionOutcome,
  resolveGeometryAdmissionBoundsFromCatalog,
  type GeometryAdmissionBounds,
  type GeometryAdmissionBoundName,
  type GeometryAdmissionDecision,
  type GeometryAdmissionFacts,
} from "./geometry-admission-policy.ts";

const TEST_ONLY_BOUNDS: GeometryAdmissionBounds = {
  maxSourceBytes: 1_000_000,
  fullEvidenceMaxSourceTriangles: 1000,
  fullEvidenceMaxPrimitiveTriangles: 600,
  reducedEvidenceMaxSourceTriangles: 4000,
  reducedEvidenceMaxPrimitiveTriangles: 2500,
};

function facts(primitiveTriangleCounts: readonly number[], sourceBytes = 10_000): GeometryAdmissionFacts {
  return { sourceBytes, primitiveTriangleCounts };
}

function withBounds(overrides: Partial<Record<GeometryAdmissionBoundName, number | null>>): GeometryAdmissionBounds {
  return { ...TEST_ONLY_BOUNDS, ...overrides };
}

void test("M1: the admission vocabulary is closed, versioned, and disjoint from the candidate-disposition vocabulary", () => {
  assert.equal(GEOMETRY_ADMISSION_VERSION, "rsp6g.heavySourceAdmission.v1");
  assert.deepEqual([...GEOMETRY_ADMISSION_OUTCOMES], ["PROCESS", "PROCESS_REDUCED_EVIDENCE", "DEFER_TO_SUBSET", "REJECT_WITH_DIAGNOSTIC"]);
  for (const outcome of GEOMETRY_ADMISSION_OUTCOMES) assert.equal(isGeometryAdmissionOutcome(outcome), true);
  for (const notAnOutcome of ["READY", "ACCEPT", "recommended", "", undefined, null, 1]) assert.equal(isGeometryAdmissionOutcome(notAnOutcome), false);
  const dispositions = new Set<string>(GEOMETRY_CANDIDATE_DISPOSITIONS);
  const dispositionReasons = new Set<string>(GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES);
  for (const outcome of GEOMETRY_ADMISSION_OUTCOMES) {
    assert.equal(dispositions.has(outcome), false, `${outcome} must not be a candidate disposition`);
    assert.equal(dispositionReasons.has(outcome), false, `${outcome} must not be a candidate-disposition reason code`);
  }
  for (const code of GEOMETRY_ADMISSION_REASON_CODES) {
    assert.equal(dispositions.has(code), false, `${code} must not be a candidate disposition`);
  }
  assert.equal(new Set(GEOMETRY_ADMISSION_REASON_CODES).size, GEOMETRY_ADMISSION_REASON_CODES.length);
  assert.equal(new Set(GEOMETRY_ADMISSION_BOUND_NAMES).size, GEOMETRY_ADMISSION_BOUND_NAMES.length);
});

void test("M2: PROCESS when every fact is inside the full-evidence bounds (boundary values are inside)", () => {
  const decision = evaluateGeometryAdmission(facts([600, 400]), TEST_ONLY_BOUNDS);
  assert.equal(decision.outcome, "PROCESS");
  assert.deepEqual(decision.reasons.map((reason) => reason.code), ["WITHIN_FULL_EVIDENCE_BOUNDS"]);
  assert.deepEqual(decision.facts, { sourceBytes: 10_000, primitiveCount: 2, sourceTriangleCount: 1000, largestPrimitiveTriangleCount: 600, smallestPrimitiveTriangleCount: 400, primitivesWithinFullEvidenceBoundCount: 2 });
  assert.equal(evaluateGeometryAdmission(facts([1]), TEST_ONLY_BOUNDS).outcome, "PROCESS");
  assert.equal(evaluateGeometryAdmission(facts([600, 400], 1_000_000), TEST_ONLY_BOUNDS).outcome, "PROCESS", "the byte bound is inclusive");
});

void test("M3: PROCESS_REDUCED_EVIDENCE when full evidence is exceeded but reduced evidence is proven", () => {
  const bySource = evaluateGeometryAdmission(facts([500, 500, 500]), TEST_ONLY_BOUNDS);
  assert.equal(bySource.outcome, "PROCESS_REDUCED_EVIDENCE");
  assert.ok(bySource.reasons.some((reason) => reason.code === "SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND" && reason.observed === 1500 && reason.limit === 1000));
  const byPrimitive = evaluateGeometryAdmission(facts([2500]), TEST_ONLY_BOUNDS);
  assert.equal(byPrimitive.outcome, "PROCESS_REDUCED_EVIDENCE");
  assert.ok(byPrimitive.reasons.some((reason) => reason.code === "PRIMITIVE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"));
  assert.equal(evaluateGeometryAdmission(facts([2500, 1500]), TEST_ONLY_BOUNDS).outcome, "PROCESS_REDUCED_EVIDENCE");
});

void test("M4: DEFER_TO_SUBSET only when the whole is unproven but a strict subset of primitives is inside the full-evidence bound; nothing is picked", () => {
  const decision = evaluateGeometryAdmission(facts([300, 300, 9000]), TEST_ONLY_BOUNDS);
  assert.equal(decision.outcome, "DEFER_TO_SUBSET");
  assert.ok(decision.reasons.some((reason) => reason.code === "STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS" && reason.observed === 300 && reason.limit === 600));
  // Counts only: the decision names no primitive and creates no subset.
  const serialized = JSON.stringify(decision);
  assert.equal(/subsetIndices|selectedPrimitives|primitiveIndex|recommend|best|rank/i.test(serialized), false);
  assert.deepEqual(Object.keys(decision).sort(), ["facts", "outcome", "reasons", "version"]);
});

void test("M5: REJECT_WITH_DIAGNOSTIC when nothing is proven: a lone oversize primitive, no primitive inside the full bound, or too many bytes with no strict subset", () => {
  const lone = evaluateGeometryAdmission(facts([9000]), TEST_ONLY_BOUNDS);
  assert.equal(lone.outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.ok(lone.reasons.some((reason) => reason.code === "NO_PROCESSABLE_SUBSET"));
  const allOversize = evaluateGeometryAdmission(facts([9000, 8000]), TEST_ONLY_BOUNDS);
  assert.equal(allOversize.outcome, "REJECT_WITH_DIAGNOSTIC");
  const heavyBytes = evaluateGeometryAdmission(facts([10], 1_000_001), TEST_ONLY_BOUNDS);
  assert.equal(heavyBytes.outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.deepEqual(heavyBytes.reasons.map((reason) => reason.code), ["SOURCE_BYTES_ABOVE_SAFE_BOUND", "NO_PROCESSABLE_SUBSET"], "a single primitive has no strict subset");
});

function reasonCodes(decision: GeometryAdmissionDecision): readonly string[] {
  return decision.reasons.map((reason) => reason.code);
}

/** Independent brute-force oracle: does some non-empty STRICT subset of the primitives satisfy BOTH full-evidence triangle bounds? (Counts are all positive.) */
function strictSubsetFitsFullEvidence(counts: readonly number[], bounds: GeometryAdmissionBounds): boolean {
  const fullSource = bounds.fullEvidenceMaxSourceTriangles;
  const fullPrimitive = bounds.fullEvidenceMaxPrimitiveTriangles;
  if (fullSource === null || fullPrimitive === null) return false;
  const subsetCount = 2 ** counts.length;
  for (let mask = 1; mask < subsetCount - 1; mask += 1) {
    let sum = 0;
    let max = 0;
    for (const [index, count] of counts.entries()) {
      if (Math.floor(mask / 2 ** index) % 2 === 1) {
        sum += count;
        max = Math.max(max, count);
      }
    }
    if (sum <= fullSource && max <= fullPrimitive) return true;
  }
  return false;
}

void test("M15 (CORR1 case A): source bytes above the safe bound with a valid strict subset is DEFER_TO_SUBSET -- bytes do not outrank subset availability", () => {
  const decision = evaluateGeometryAdmission(facts([300, 300, 9000], 5_000_000), TEST_ONLY_BOUNDS);
  assert.equal(decision.outcome, "DEFER_TO_SUBSET");
  assert.ok(reasonCodes(decision).includes("SOURCE_BYTES_ABOVE_SAFE_BOUND"));
  assert.ok(reasonCodes(decision).includes("STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS"));
  // Triangles all inside the full-evidence bounds, only the bytes are above: whole-source processing is still not proven, but two primitives give a strict subset.
  const bytesOnly = evaluateGeometryAdmission(facts([300, 300], 5_000_000), TEST_ONLY_BOUNDS);
  assert.equal(bytesOnly.outcome, "DEFER_TO_SUBSET");
  assert.deepEqual(reasonCodes(bytesOnly), ["SOURCE_BYTES_ABOVE_SAFE_BOUND", "STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS"]);
  // Byte size must never turn into PROCESS / PROCESS_REDUCED_EVIDENCE, whatever the triangles say.
  for (const counts of [[300, 300], [500, 500, 500], [10, 20, 30, 40], [2500, 100]]) {
    const outcome = evaluateGeometryAdmission(facts(counts, 1_000_001), TEST_ONLY_BOUNDS).outcome;
    assert.notEqual(outcome, "PROCESS", JSON.stringify(counts));
    assert.notEqual(outcome, "PROCESS_REDUCED_EVIDENCE", JSON.stringify(counts));
  }
  // An unproven byte bound is "not proven", not "exceeded": the same continuation applies and the reason says so.
  const unprovenBytes = evaluateGeometryAdmission(facts([300, 300]), withBounds({ maxSourceBytes: null }));
  assert.equal(unprovenBytes.outcome, "DEFER_TO_SUBSET");
  assert.deepEqual(reasonCodes(unprovenBytes), ["BOUND_NOT_PROVEN", "STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS"]);
});

void test("M16 (CORR1 case B): source bytes above the safe bound with a single triangle-carrying primitive is REJECT_WITH_DIAGNOSTIC (no strict subset of one primitive)", () => {
  for (const counts of [[10], [600], [9000], [0, 10], [10, 0, 0]]) {
    const decision = evaluateGeometryAdmission(facts(counts, 1_000_001), TEST_ONLY_BOUNDS);
    assert.equal(decision.outcome, "REJECT_WITH_DIAGNOSTIC", JSON.stringify(counts));
    assert.deepEqual(reasonCodes(decision).filter((code) => code === "SOURCE_BYTES_ABOVE_SAFE_BOUND" || code === "NO_PROCESSABLE_SUBSET"), ["SOURCE_BYTES_ABOVE_SAFE_BOUND", "NO_PROCESSABLE_SUBSET"]);
  }
});

void test("M17 (CORR1 case C): source bytes above the safe bound with several primitives but no strict subset inside the full-evidence bounds is REJECT_WITH_DIAGNOSTIC", () => {
  const nothingFits = evaluateGeometryAdmission(facts([9000, 8000, 7000], 5_000_000), TEST_ONLY_BOUNDS);
  assert.equal(nothingFits.outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.deepEqual(reasonCodes(nothingFits).filter((code) => code === "SOURCE_BYTES_ABOVE_SAFE_BOUND" || code === "NO_PROCESSABLE_SUBSET"), ["SOURCE_BYTES_ABOVE_SAFE_BOUND", "NO_PROCESSABLE_SUBSET"]);
  // The smallest primitive is just above the primitive bound: no subset can fit.
  assert.equal(evaluateGeometryAdmission(facts([601, 700], 5_000_000), TEST_ONLY_BOUNDS).outcome, "REJECT_WITH_DIAGNOSTIC");
  // Full-evidence bounds not proven: a subset is never proven processable, however small it is.
  const noFullProof = withBounds({ fullEvidenceMaxSourceTriangles: null, fullEvidenceMaxPrimitiveTriangles: null });
  const unproven = evaluateGeometryAdmission(facts([10, 10], 5_000_000), noFullProof);
  assert.equal(unproven.outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.ok(reasonCodes(unproven).includes("NO_PROCESSABLE_SUBSET"));
  assert.ok(reasonCodes(unproven).includes("BOUND_NOT_PROVEN"));
});

void test("M18 (CORR1 case D): aggregate triangles above every whole-source bound with every primitive individually inside the bound is DEFER_TO_SUBSET when a strict subset fits", () => {
  const sevenAtBound = [600, 600, 600, 600, 600, 600, 600];
  const decision = evaluateGeometryAdmission(facts(sevenAtBound), TEST_ONLY_BOUNDS);
  assert.equal(decision.facts.sourceTriangleCount, 4200);
  assert.equal(decision.facts.primitivesWithinFullEvidenceBoundCount, 7, "every primitive fits the primitive bound");
  assert.equal(decision.outcome, "DEFER_TO_SUBSET");
  assert.ok(reasonCodes(decision).includes("SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"));
  assert.ok(reasonCodes(decision).includes("SOURCE_TRIANGLES_ABOVE_REDUCED_EVIDENCE_BOUND"));
  assert.equal(reasonCodes(decision).includes("PRIMITIVE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"), false);
  assert.ok(reasonCodes(decision).includes("STRICT_SUBSET_WITHIN_FULL_EVIDENCE_BOUNDS_EXISTS"));
  // One or two primitives are a valid continuation even though three at the bound are not (a continuation decision, not a choice of which).
  assert.equal(strictSubsetFitsFullEvidence(sevenAtBound, TEST_ONLY_BOUNDS), true);
  // The old "some primitive safe AND some other unsafe" predicate would have rejected this: no primitive is individually unsafe.
  assert.equal(decision.facts.largestPrimitiveTriangleCount <= (TEST_ONLY_BOUNDS.fullEvidenceMaxPrimitiveTriangles ?? 0), true);
});

void test("M19 (CORR1 case E): PROCESS and its boundary are unchanged -- the strict-subset rule is not consulted when the whole source is within every bound", () => {
  const decision = evaluateGeometryAdmission(facts([300, 300, 400]), TEST_ONLY_BOUNDS);
  assert.equal(decision.outcome, "PROCESS");
  assert.deepEqual(reasonCodes(decision), ["WITHIN_FULL_EVIDENCE_BOUNDS"]);
  assert.equal(evaluateGeometryAdmission(facts([600, 400], 1_000_000), TEST_ONLY_BOUNDS).outcome, "PROCESS");
  assert.equal(evaluateGeometryAdmission(facts([]), TEST_ONLY_BOUNDS).outcome, "PROCESS", "a source with no triangle-carrying primitive is trivially within the bounds");
});

void test("M20 (CORR1 case F): PROCESS_REDUCED_EVIDENCE only when bytes are proven and reduced evidence fits; a byte exceed turns the same triangles into DEFER_TO_SUBSET or REJECT", () => {
  const reduced = evaluateGeometryAdmission(facts([500, 500, 500]), TEST_ONLY_BOUNDS);
  assert.equal(reduced.outcome, "PROCESS_REDUCED_EVIDENCE");
  assert.ok(reasonCodes(reduced).includes("SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"));
  assert.equal(evaluateGeometryAdmission(facts([2500]), TEST_ONLY_BOUNDS).outcome, "PROCESS_REDUCED_EVIDENCE");
  assert.equal(evaluateGeometryAdmission(facts([500, 500, 500], 5_000_000), TEST_ONLY_BOUNDS).outcome, "DEFER_TO_SUBSET");
  assert.equal(evaluateGeometryAdmission(facts([2500], 5_000_000), TEST_ONLY_BOUNDS).outcome, "REJECT_WITH_DIAGNOSTIC");
});

void test("M21 (CORR1 case G): invalid policy and invalid facts still reject, in the order policy then facts, before anything about bytes or subsets", () => {
  const invalidPolicy = withBounds({ fullEvidenceMaxPrimitiveTriangles: 0 });
  const withSubset = evaluateGeometryAdmission(facts([300, 300, 9000], 5_000_000), invalidPolicy);
  assert.equal(withSubset.outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.deepEqual(reasonCodes(withSubset), ["INVALID_POLICY"]);
  const invalidFacts = evaluateGeometryAdmission({ sourceBytes: 5_000_000, primitiveTriangleCounts: [300, -1] }, TEST_ONLY_BOUNDS);
  assert.equal(invalidFacts.outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.deepEqual(reasonCodes(invalidFacts), ["INVALID_FACTS"]);
  const both = evaluateGeometryAdmission({ sourceBytes: -1, primitiveTriangleCounts: [] }, invalidPolicy);
  assert.deepEqual(reasonCodes(both), ["INVALID_POLICY"], "an invalid policy is reported before invalid facts");
});

void test("M22 (CORR1 case H): no automatic subset selection, extraction, creation or retry -- the decision is counts-only plain data and the module exports no such capability", async () => {
  const counts: readonly number[] = Object.freeze([300, 300, 9000]);
  const frozenFacts: GeometryAdmissionFacts = Object.freeze({ sourceBytes: 5_000_000, primitiveTriangleCounts: counts });
  const first = evaluateGeometryAdmission(frozenFacts, TEST_ONLY_BOUNDS);
  const second = evaluateGeometryAdmission(frozenFacts, TEST_ONLY_BOUNDS);
  assert.deepEqual(first, second, "calling again neither retries with relaxed bounds nor changes the answer");
  assert.equal(first.outcome, "DEFER_TO_SUBSET");
  assert.deepEqual(Object.keys(first).sort(), ["facts", "outcome", "reasons", "version"]);
  assert.deepEqual([...counts], [300, 300, 9000], "the input is not reordered or mutated");
  assert.equal(/subsetIndices|selectedPrimitives|primitiveIndex|primitiveIds|recommend|best|rank|retry/i.test(JSON.stringify(first)), false);
  for (const reason of first.reasons) {
    for (const key of Object.keys(reason)) assert.ok(["code", "bound", "observed", "limit", "detail"].includes(key), `unexpected reason field ${key}`);
  }
  const exported = Object.keys(await import("./geometry-admission-policy.ts"));
  assert.deepEqual(exported.filter((name) => /subset|select|extract|pick|retry|relax|rank|recommend|choose|create/i.test(name)), [], "no subset selection / extraction / retry export");
});

void test("M23 (CORR1): over small enumerated sources the DEFER predicate equals an independent brute-force 'a strict subset fits both full-evidence bounds' oracle, and byte size never changes whether a subset exists", () => {
  const values = [1, 300, 600, 601, 1000, 1001, 5000];
  const all: number[][] = [];
  const extend = (prefix: number[], remaining: number): void => {
    if (prefix.length > 0) all.push(prefix);
    if (remaining === 0) return;
    for (const value of values) extend([...prefix, value], remaining - 1);
  };
  extend([], 4);
  assert.ok(all.length > 2000);
  let deferred = 0;
  let rejected = 0;
  for (const counts of all) {
    const oracle = counts.length >= 2 && strictSubsetFitsFullEvidence(counts, TEST_ONLY_BOUNDS);
    const overBytes = evaluateGeometryAdmission(facts(counts, 5_000_000), TEST_ONLY_BOUNDS);
    assert.equal(overBytes.outcome, oracle ? "DEFER_TO_SUBSET" : "REJECT_WITH_DIAGNOSTIC", `bytes above the bound: ${JSON.stringify(counts)}`);
    const inBounds = evaluateGeometryAdmission(facts(counts), TEST_ONLY_BOUNDS);
    // Whenever the whole source is not admissible even with bytes inside the bound, the continuation is decided by the very same predicate.
    if (inBounds.outcome === "DEFER_TO_SUBSET" || inBounds.outcome === "REJECT_WITH_DIAGNOSTIC") {
      assert.equal(inBounds.outcome, oracle ? "DEFER_TO_SUBSET" : "REJECT_WITH_DIAGNOSTIC", `bytes within the bound: ${JSON.stringify(counts)}`);
    }
    if (oracle) deferred += 1;
    else rejected += 1;
  }
  assert.ok(deferred > 100 && rejected > 100, "the enumeration exercises both continuations and rejections");
});

void test("M6: a tiny bound fails closed -- a large source never passes a tiny policy", () => {
  const tiny = withBounds({ maxSourceBytes: 1, fullEvidenceMaxSourceTriangles: 1, fullEvidenceMaxPrimitiveTriangles: 1, reducedEvidenceMaxSourceTriangles: 1, reducedEvidenceMaxPrimitiveTriangles: 1 });
  assert.equal(findGeometryAdmissionBoundsInvalidity(tiny), undefined);
  assert.equal(evaluateGeometryAdmission(facts([1000, 1000]), tiny).outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.equal(evaluateGeometryAdmission(facts([50]), tiny).outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.equal(evaluateGeometryAdmission(facts([1], 2), tiny).outcome, "REJECT_WITH_DIAGNOSTIC");
  for (const value of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    for (const name of GEOMETRY_ADMISSION_BOUND_NAMES) {
      const bad = withBounds({ [name]: value });
      assert.notEqual(findGeometryAdmissionBoundsInvalidity(bad), undefined, `${name}=${String(value)}`);
      const decision = evaluateGeometryAdmission(facts([1]), bad);
      assert.equal(decision.outcome, "REJECT_WITH_DIAGNOSTIC", `${name}=${String(value)}`);
      assert.deepEqual(decision.reasons.map((reason) => reason.code), ["INVALID_POLICY"]);
    }
  }
});

void test("M7: a null (not proven) bound is never satisfied, even by an empty source", () => {
  const allNull: GeometryAdmissionBounds = { maxSourceBytes: null, fullEvidenceMaxSourceTriangles: null, fullEvidenceMaxPrimitiveTriangles: null, reducedEvidenceMaxSourceTriangles: null, reducedEvidenceMaxPrimitiveTriangles: null };
  assert.equal(findGeometryAdmissionBoundsInvalidity(allNull), undefined);
  for (const candidate of [facts([1]), facts([]), facts([0], 0), facts([], 0)]) {
    const decision = evaluateGeometryAdmission(candidate, allNull);
    assert.equal(decision.outcome, "REJECT_WITH_DIAGNOSTIC");
    assert.ok(decision.reasons.some((reason) => reason.code === "BOUND_NOT_PROVEN"));
  }
  // Only the reduced-evidence bounds proven: nothing is admitted with FULL evidence.
  const reducedOnly = withBounds({ fullEvidenceMaxSourceTriangles: null, fullEvidenceMaxPrimitiveTriangles: null });
  assert.equal(evaluateGeometryAdmission(facts([10]), reducedOnly).outcome, "PROCESS_REDUCED_EVIDENCE");
  // A reduced bound that is null while a full bound is proven is a contradictory policy, not a loophole.
  const contradictory = withBounds({ reducedEvidenceMaxSourceTriangles: null });
  assert.notEqual(findGeometryAdmissionBoundsInvalidity(contradictory), undefined);
  assert.equal(evaluateGeometryAdmission(facts([1]), contradictory).outcome, "REJECT_WITH_DIAGNOSTIC");
  // No source-bytes proof, no admission.
  assert.equal(evaluateGeometryAdmission(facts([1]), withBounds({ maxSourceBytes: null })).outcome, "REJECT_WITH_DIAGNOSTIC");
});

void test("M8: mis-ordered bounds make the POLICY invalid", () => {
  assert.notEqual(findGeometryAdmissionBoundsInvalidity(withBounds({ reducedEvidenceMaxSourceTriangles: 999 })), undefined);
  assert.notEqual(findGeometryAdmissionBoundsInvalidity(withBounds({ reducedEvidenceMaxPrimitiveTriangles: 599 })), undefined);
  assert.notEqual(findGeometryAdmissionBoundsInvalidity(withBounds({ fullEvidenceMaxSourceTriangles: 500 })), undefined);
  assert.notEqual(findGeometryAdmissionBoundsInvalidity(withBounds({ reducedEvidenceMaxSourceTriangles: 2000 })), undefined);
  assert.equal(findGeometryAdmissionBoundsInvalidity(TEST_ONLY_BOUNDS), undefined);
  assert.notEqual(findGeometryAdmissionBoundsInvalidity(null as unknown as GeometryAdmissionBounds), undefined);
});

void test("M9: invalid facts are rejected with a diagnostic, never coerced", () => {
  const cases: readonly GeometryAdmissionFacts[] = [
    { sourceBytes: -1, primitiveTriangleCounts: [1] },
    { sourceBytes: 1.5, primitiveTriangleCounts: [1] },
    { sourceBytes: Number.NaN, primitiveTriangleCounts: [1] },
    { sourceBytes: 1, primitiveTriangleCounts: [1.5] },
    { sourceBytes: 1, primitiveTriangleCounts: [-1] },
    { sourceBytes: 1, primitiveTriangleCounts: [Number.POSITIVE_INFINITY] },
    { sourceBytes: 1, primitiveTriangleCounts: "1" as unknown as readonly number[] },
  ];
  for (const candidate of cases) {
    assert.notEqual(findGeometryAdmissionFactsInvalidity(candidate), undefined);
    const decision = evaluateGeometryAdmission(candidate, TEST_ONLY_BOUNDS);
    assert.equal(decision.outcome, "REJECT_WITH_DIAGNOSTIC");
    assert.deepEqual(decision.reasons.map((reason) => reason.code), ["INVALID_FACTS"]);
  }
  assert.equal(findGeometryAdmissionFactsInvalidity(facts([0, 5])), undefined, "a primitive without triangles is allowed and ignored");
  assert.notEqual(findGeometryAdmissionFactsInvalidity(null as unknown as GeometryAdmissionFacts), undefined);
});

void test("M10: monotone in size -- growing a source never moves an outcome toward admission", () => {
  const rank: Readonly<Record<string, number>> = { PROCESS: 0, PROCESS_REDUCED_EVIDENCE: 1, DEFER_TO_SUBSET: 2, REJECT_WITH_DIAGNOSTIC: 3 };
  let previous = -1;
  for (const triangles of [1, 100, 600, 601, 1000, 1001, 2500, 2501, 4000, 4001, 100_000]) {
    const outcome = evaluateGeometryAdmission(facts([triangles]), TEST_ONLY_BOUNDS).outcome;
    const current = rank[outcome] ?? Number.NaN;
    assert.ok(current >= previous, `${String(triangles)} -> ${outcome}`);
    previous = current;
  }
  // A single primitive can never be deferred (there is no strict subset of one primitive).
  for (const triangles of [601, 2501, 100_000]) assert.notEqual(evaluateGeometryAdmission(facts([triangles]), TEST_ONLY_BOUNDS).outcome, "DEFER_TO_SUBSET");
});

void test("M11: pure and deterministic -- no retry or relaxation, repeated calls and input order do not change the outcome, inputs are not mutated", () => {
  const counts = [300, 9000, 300];
  const before = JSON.stringify({ counts, bounds: TEST_ONLY_BOUNDS });
  const first = evaluateGeometryAdmission(facts(counts), TEST_ONLY_BOUNDS);
  const second = evaluateGeometryAdmission(facts(counts), TEST_ONLY_BOUNDS);
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify({ counts, bounds: TEST_ONLY_BOUNDS }), before);
  assert.deepEqual(evaluateGeometryAdmission(facts([...counts].reverse()), TEST_ONLY_BOUNDS), first);
  assert.equal(first.outcome, "DEFER_TO_SUBSET");
  // A rejection stays a rejection for the same inputs: there is no hidden second pass with relaxed bounds.
  const rejected = evaluateGeometryAdmission(facts([9000]), TEST_ONLY_BOUNDS);
  assert.equal(evaluateGeometryAdmission(facts([9000]), TEST_ONLY_BOUNDS).outcome, rejected.outcome);
});

function boundEntry(name: GeometryAdmissionBoundName, value: number | null, status: GeometryPolicyCatalogEntry["status"] = "CALIBRATED"): GeometryPolicyCatalogEntry {
  return { parameterId: geometryAdmissionBoundParameterId(name), role: null, relevance: null, context: null, value, status, derivation: "MEASURED", fixtureSetId: null, bindingFixtureSetId: null, selectedCandidate: value, limitation: null };
}

function admissionCatalog(entries: readonly GeometryPolicyCatalogEntry[]): GeometryPolicyCatalog {
  return {
    catalogVersion: GEOMETRY_POLICY_CATALOG_VERSION,
    statusLabel: GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
    selectionRuleVersion: GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
    protocolVersion: "TEST_ONLY",
    gridVersion: "TEST_ONLY",
    evidenceDigest: "TEST_ONLY_DIGEST",
    grids: {},
    fixtureSets: {},
    families: entries.map((entry) => ({ family: entry.parameterId.replace("rsp6g.geometry.", ""), units: "COUNT", selectionRule: `${GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION}#test-only`, measurementDigest: "TEST_ONLY", gridId: null, entries: [entry] })),
  };
}

void test("M12: bounds are read from the catalog by parameterId; a non-CALIBRATED entry resolves to null (not proven); a missing entry is CATALOG_INCOMPLETE", () => {
  const entries = GEOMETRY_ADMISSION_BOUND_NAMES.map((name) => boundEntry(name, TEST_ONLY_BOUNDS[name]));
  for (const name of GEOMETRY_ADMISSION_BOUND_NAMES) assert.equal(geometryAdmissionBoundParameterId(name), `rsp6g.geometry.admission.${name}`);

  const resolved = resolveGeometryAdmissionBoundsFromCatalog(admissionCatalog(entries));
  assert.equal(resolved.kind, "RESOLVED");
  if (resolved.kind !== "RESOLVED") return;
  assert.deepEqual(resolved.bounds, TEST_ONLY_BOUNDS);
  for (const name of GEOMETRY_ADMISSION_BOUND_NAMES) assert.equal(resolved.statusByBound[name], "CALIBRATED");

  const unproven = entries.map((entry) => (entry.parameterId === geometryAdmissionBoundParameterId("fullEvidenceMaxSourceTriangles") ? { ...entry, status: "INSUFFICIENT_EVIDENCE" as const, value: 1234 } : entry));
  const unprovenResolved = resolveGeometryAdmissionBoundsFromCatalog(admissionCatalog(unproven));
  assert.equal(unprovenResolved.kind, "RESOLVED");
  if (unprovenResolved.kind === "RESOLVED") {
    assert.equal(unprovenResolved.bounds.fullEvidenceMaxSourceTriangles, null, "a value without CALIBRATED status is not proof");
    assert.equal(unprovenResolved.statusByBound.fullEvidenceMaxSourceTriangles, "INSUFFICIENT_EVIDENCE");
  }

  const nullValue = resolveGeometryAdmissionBoundsFromCatalog(admissionCatalog(entries.map((entry) => (entry.parameterId.endsWith("maxSourceBytes") ? { ...entry, status: "NONE_WITH_EVIDENCE" as const, value: null } : entry))));
  assert.equal(nullValue.kind === "RESOLVED" ? nullValue.bounds.maxSourceBytes : "unexpected", null);

  const incomplete = resolveGeometryAdmissionBoundsFromCatalog(admissionCatalog(entries.filter((entry) => !entry.parameterId.endsWith("reducedEvidenceMaxSourceTriangles"))));
  assert.deepEqual(incomplete, { kind: "CATALOG_INCOMPLETE", missing: ["reducedEvidenceMaxSourceTriangles"] });
});

void test("M13: an unproven catalog bound fails closed end to end", () => {
  const entries = GEOMETRY_ADMISSION_BOUND_NAMES.map((name) => boundEntry(name, null, "INSUFFICIENT_EVIDENCE"));
  const resolved = resolveGeometryAdmissionBoundsFromCatalog(admissionCatalog(entries));
  assert.equal(resolved.kind, "RESOLVED");
  if (resolved.kind !== "RESOLVED") return;
  assert.equal(evaluateGeometryAdmission(facts([1]), resolved.bounds).outcome, "REJECT_WITH_DIAGNOSTIC");
});

void test("M14: the admission module has no I/O, clock, retry, recommendation or catalog-default surface", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("./geometry-admission-policy.ts", import.meta.url), "utf8");
  const code = source
    .split("\n")
    .filter((line) => !/^\s*(\*|\/\*|\/\/)/.test(line))
    .join("\n");
  assert.equal(/\b(node:fs|node:child_process|node:os|node:worker_threads|process\.|Date\.now|performance\.now|setTimeout|Math\.random)\b/.test(code), false);
  assert.equal(/\b(retry|relax|autoSubset|recommend|selectBest|rank|DEFAULT_)/i.test(code), false);
});
