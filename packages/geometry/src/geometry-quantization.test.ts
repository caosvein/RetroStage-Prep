/**
 * RSP-6F-A Section 42/43-51: the full test matrix for the pure position
 * quantization core -- `roundHalfAwayFromZero`/`canonicalizeZero`/
 * `quantizeComponent` unit behavior, `quantizePositions` core transform
 * correctness (positive/negative/mixed/exact-grid/off-grid/half-step-
 * ties-both-signs/zero/-0/tiny/large/zero-vertices/single-vertex/
 * multiple-vertices/non-finite-rejection/invalid-shape-or-step-or-basis
 * rejection), source-buffer immutability, same-host determinism, hand-
 * computable metrics correctness, resource-budget enforcement and
 * ordering discipline, and an architectural regression proving normal/
 * tangent data is never touched by position quantization (Section 25).
 *
 * Mirrors `candidate-ladder.test.ts`/`geometry-preservation.test.ts`'s
 * own discipline: real types, the real exported functions, no mocks,
 * flat `void test(...)` calls with descriptive labels.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type {
  GeometryQuantizationResourceBudget,
  PositionQuantizationBasis,
  PositionQuantizationOutcome,
  PositionQuantizationRequest,
  PositionQuantizationResult,
  ResolvedPositionQuantizationPolicy,
} from "./geometry-precision-types.ts";
import { canonicalizeZero, quantizeComponent, quantizePositions, roundHalfAwayFromZero } from "./geometry-quantization.ts";

// ---------------------------------------------------------------------------
// Fixtures / helpers.
// ---------------------------------------------------------------------------

function uniformBasis(step: number): PositionQuantizationBasis {
  return {
    x: { origin: 0, step },
    y: { origin: 0, step },
    z: { origin: 0, step },
  };
}

const NONE_POLICY: ResolvedPositionQuantizationPolicy = { kind: "NONE" };

function quantizePolicy(step: number): ResolvedPositionQuantizationPolicy {
  return { kind: "QUANTIZE", basis: uniformBasis(step) };
}

function generousBudget(vertexCount: number): GeometryQuantizationResourceBudget {
  const v = Math.max(vertexCount, 1);
  return { maxVertexCount: v, maxScalarCount: v * 3, maxOutputBufferBytes: v * 3 * 4 };
}

function expectSuccess(outcome: PositionQuantizationOutcome): PositionQuantizationResult {
  if (outcome.kind !== "SUCCESS") {
    throw new Error(`expected SUCCESS, got ${outcome.kind}${"reason" in outcome ? `: ${outcome.reason}` : ""}`);
  }
  return outcome.result;
}

function expectInvalidRequest(outcome: PositionQuantizationOutcome): string {
  if (outcome.kind !== "INVALID_REQUEST") {
    throw new Error(`expected INVALID_REQUEST, got ${outcome.kind}`);
  }
  return outcome.reason;
}

function expectResourceLimit(outcome: PositionQuantizationOutcome): string {
  if (outcome.kind !== "RESOURCE_LIMIT") {
    throw new Error(`expected RESOURCE_LIMIT, got ${outcome.kind}`);
  }
  return outcome.reason;
}

// ---------------------------------------------------------------------------
// U: pure numeric helper unit tests.
// ---------------------------------------------------------------------------

void test("U1: roundHalfAwayFromZero rounds ordinary (non-tie) values toward the nearer integer, both signs", () => {
  assert.equal(roundHalfAwayFromZero(1.2), 1);
  assert.equal(roundHalfAwayFromZero(1.8), 2);
  assert.equal(roundHalfAwayFromZero(-1.2), -1);
  assert.equal(roundHalfAwayFromZero(-1.8), -2);
  assert.equal(roundHalfAwayFromZero(0), 0);
});

void test("U2: roundHalfAwayFromZero resolves exact half-step ties AWAY from zero, symmetrically for both signs", () => {
  assert.equal(roundHalfAwayFromZero(0.5), 1);
  assert.equal(roundHalfAwayFromZero(-0.5), -1);
  assert.equal(roundHalfAwayFromZero(1.5), 2);
  assert.equal(roundHalfAwayFromZero(-1.5), -2);
  assert.equal(roundHalfAwayFromZero(2.5), 3);
  assert.equal(roundHalfAwayFromZero(-2.5), -3);
});

void test("U3: roundHalfAwayFromZero deliberately diverges from raw Math.round's own asymmetric negative-tie behavior -- proving this is an explicit, documented choice, not incidental host behavior", () => {
  // JS Math.round rounds ties toward +Infinity, which is asymmetric for
  // negative numbers: Math.round(-2.5) === -2 (toward zero/+Infinity),
  // NOT -3. roundHalfAwayFromZero deliberately differs here.
  assert.equal(Math.round(-2.5), -2, "documents the incidental JS Math.round behavior this module avoids relying on");
  assert.equal(roundHalfAwayFromZero(-2.5), -3, "our explicit, symmetric, away-from-zero rule");
  assert.notEqual(roundHalfAwayFromZero(-2.5), Math.round(-2.5));
});

void test("U4: roundHalfAwayFromZero can itself produce a literal negative zero for small negative ratios in (-0.5, 0) -- this is exactly why the pipeline applies canonicalizeZero afterward", () => {
  const result = roundHalfAwayFromZero(-0.3);
  // Node's assert.equal (node:assert/strict) is aliased to strictEqual,
  // which compares primitives via Object.is and so treats -0 and +0 as
  // DIFFERENT values -- assert.equal(-0, 0) itself throws. Plain `===`
  // does not make that distinction, so it is the right check for "this
  // is numerically zero"; Object.is right below is the deliberate,
  // separate check of the literal sign.
  assert.ok(result === 0, "roundHalfAwayFromZero(-0.3) must be numerically zero");
  assert.equal(Object.is(result, -0), true, "roundHalfAwayFromZero(-0.3) is a literal -0, not +0, before canonicalization");
});

void test("U5: canonicalizeZero forces any exact-zero result (positive or negative) to +0, leaving every non-zero value untouched", () => {
  assert.equal(Object.is(canonicalizeZero(-0), 0), true);
  assert.equal(Object.is(canonicalizeZero(0), 0), true);
  assert.equal(canonicalizeZero(5), 5);
  assert.equal(canonicalizeZero(-5), -5);
  assert.equal(canonicalizeZero(0.001), 0.001);
  assert.equal(canonicalizeZero(-0.001), -0.001);
});

void test("U6: quantizeComponent never divides by zero and stays deterministic for a basis whose origin is itself non-zero", () => {
  assert.equal(quantizeComponent(9.6, { origin: 10, step: 1 }), 10);
  assert.equal(quantizeComponent(8.4, { origin: 10, step: 1 }), 8);
});

void test("U7: quantizeComponent's internal arithmetic can genuinely reach an exact -0 before canonicalization, and canonicalizeZero corrects it -- an end-to-end proof, not just U4/U5 in isolation", () => {
  // origin = -0, step = 1, value = -0.3: ratio = -0.3, roundedRatio = -0
  // (per U4), quantized = (-0) + (-0)*1 = -0 (IEEE754: -0 + -0 = -0) --
  // canonicalizeZero must turn this into +0.
  const result = quantizeComponent(-0.3, { origin: -0, step: 1 });
  assert.equal(result, 0);
  assert.equal(Object.is(result, -0), false, "the emitted component must never be a literal -0");
});

// ---------------------------------------------------------------------------
// Q: quantizePositions core transform + validation behavior.
// ---------------------------------------------------------------------------

void test("Q1: positive-value quantization, step=1 origin=0", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [1.2, 2.3, 3.7], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [1, 2, 4]);
});

void test("Q2: negative-value quantization, step=1 origin=0", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [-1.2, -2.3, -3.7], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [-1, -2, -4]);
});

void test("Q3: mixed positive/negative/zero components within one vertex", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [1.4, -1.4, 0], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [1, -1, 0]);
});

void test("Q4: an already-exact-grid vertex is emitted unchanged, and counted as unchanged", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [3, -5, 7], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [3, -5, 7]);
  assert.equal(result.metrics.changedVertexCount, 0);
  assert.equal(result.metrics.unchangedVertexCount, 1);
});

void test("Q5: off-grid quantization with a non-unit step (0.5)", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [0.2, 0.3, 0.26], policy: quantizePolicy(0.5), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [0, 0.5, 0.5]);
});

void test("Q6: exact half-step ties, positive side, resolve away from zero", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [0.5, 1.5, 2.5], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [1, 2, 3]);
});

void test("Q7: exact half-step ties, negative side, resolve away from zero (the critical divergence-from-Math.round case)", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [-0.5, -1.5, -2.5], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [-1, -2, -3]);
});

void test("Q8: an exact-zero input under QUANTIZE stays exact zero, unchanged", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [0, 0, 0], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.deepEqual(Array.from(result.positions), [0, 0, 0]);
  assert.equal(result.metrics.changedVertexCount, 0);
});

void test("Q9: -0 input components canonicalize to +0 under the NONE policy, and are treated as geometrically unchanged (Section 20: -0/+0 are the same canonical zero)", () => {
  const result = expectSuccess(quantizePositions({ positions: [-0, 1, -0], policy: NONE_POLICY, resourceBudget: generousBudget(1) }));
  assert.equal(Object.is(result.positions[0], 0), true);
  assert.equal(result.positions[1], 1);
  assert.equal(Object.is(result.positions[2], 0), true);
  assert.equal(result.metrics.changedVertexCount, 0, "-0 -> +0 is not a geometric change");
  assert.equal(result.metrics.unchangedVertexCount, 1);
});

void test("Q10: tiny values very near zero quantize cleanly to +0 in both directions, never a subnormal-adjacent artifact or a stray -0", () => {
  const positive = expectSuccess(
    quantizePositions({ positions: [1e-10, 0, 0], policy: quantizePolicy(1e-6), resourceBudget: generousBudget(1) }),
  );
  assert.equal(Object.is(positive.positions[0], 0), true);
  const negative = expectSuccess(
    quantizePositions({ positions: [-1e-10, 0, 0], policy: quantizePolicy(1e-6), resourceBudget: generousBudget(1) }),
  );
  assert.equal(Object.is(negative.positions[0], 0), true);
});

void test("Q11: large-magnitude values quantize correctly with a coarse step", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [123456.789, 0, 0], policy: quantizePolicy(1000), resourceBudget: generousBudget(1) }),
  );
  assert.equal(result.positions[0], 123000);
});

void test("Q12: zero vertices produce a well-defined, non-NaN, empty SUCCESS result", () => {
  const result = expectSuccess(quantizePositions({ positions: [], policy: quantizePolicy(1), resourceBudget: generousBudget(0) }));
  assert.equal(result.positions.length, 0);
  assert.equal(result.metrics.inputVertexCount, 0);
  assert.equal(result.metrics.changedVertexCount, 0);
  assert.equal(result.metrics.unchangedVertexCount, 0);
  assert.equal(result.metrics.maxPositionDisplacement, 0);
  assert.equal(result.metrics.meanPositionDisplacement, 0);
  assert.equal(result.metrics.rmsPositionDisplacement, 0);
  assert.equal(result.metrics.sourceBounds, undefined);
  assert.equal(result.metrics.candidateBounds, undefined);
  assert.equal(result.metrics.maxDisplacementRelativeToSourceBounds, undefined);
});

void test("Q13: a single vertex always has a zero-diagonal source bounding box, so maxDisplacementRelativeToSourceBounds is explicitly undefined even when real displacement occurred (Section 22: never a 0/0 NaN)", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [0.75, 0, 0], policy: quantizePolicy(1), resourceBudget: generousBudget(1) }),
  );
  assert.equal(result.positions[0], 1);
  assert.equal(result.metrics.maxPositionDisplacement, 0.25);
  assert.notEqual(result.metrics.maxPositionDisplacement, 0, "there IS real displacement here");
  assert.deepEqual(result.metrics.sourceBounds, { min: [0.75, 0, 0], max: [0.75, 0, 0] });
  assert.equal(result.metrics.maxDisplacementRelativeToSourceBounds, undefined, "must be explicit undefined, never NaN");
});

void test("Q14: multiple vertices are each quantized independently", () => {
  const result = expectSuccess(
    quantizePositions({
      positions: [1.2, 2.3, 3.7, -1.2, -2.3, -3.7, 3, -5, 7],
      policy: quantizePolicy(1),
      resourceBudget: generousBudget(3),
    }),
  );
  assert.deepEqual(Array.from(result.positions), [1, 2, 4, -1, -2, -4, 3, -5, 7]);
  assert.equal(result.metrics.inputVertexCount, 3);
});

void test("Q15: request.positions.length that is not a multiple of 3 is rejected as INVALID_REQUEST", () => {
  const reason = expectInvalidRequest(
    quantizePositions({ positions: [1, 2, 3, 4], policy: NONE_POLICY, resourceBudget: generousBudget(2) }),
  );
  assert.ok(reason.includes("multiple of 3"), reason);
});

void test("Q16: a zero step on any axis is rejected as INVALID_REQUEST, never silently clamped to a minimum step", () => {
  const reason = expectInvalidRequest(
    quantizePositions({
      positions: [1, 2, 3],
      policy: { kind: "QUANTIZE", basis: { x: { origin: 0, step: 0 }, y: { origin: 0, step: 1 }, z: { origin: 0, step: 1 } } },
      resourceBudget: generousBudget(1),
    }),
  );
  assert.ok(reason.includes("step"), reason);
});

void test("Q17: a negative step is rejected as INVALID_REQUEST", () => {
  const reason = expectInvalidRequest(
    quantizePositions({
      positions: [1, 2, 3],
      policy: { kind: "QUANTIZE", basis: { x: { origin: 0, step: -1 }, y: { origin: 0, step: 1 }, z: { origin: 0, step: 1 } } },
      resourceBudget: generousBudget(1),
    }),
  );
  assert.ok(reason.includes("step"), reason);
});

void test("Q18: a non-finite (NaN/Infinity) origin or step is rejected as INVALID_REQUEST", () => {
  const nanOrigin = expectInvalidRequest(
    quantizePositions({
      positions: [1, 2, 3],
      policy: { kind: "QUANTIZE", basis: { x: { origin: NaN, step: 1 }, y: { origin: 0, step: 1 }, z: { origin: 0, step: 1 } } },
      resourceBudget: generousBudget(1),
    }),
  );
  assert.ok(nanOrigin.includes("origin"), nanOrigin);
  const infiniteStep = expectInvalidRequest(
    quantizePositions({
      positions: [1, 2, 3],
      policy: { kind: "QUANTIZE", basis: { x: { origin: 0, step: Infinity }, y: { origin: 0, step: 1 }, z: { origin: 0, step: 1 } } },
      resourceBudget: generousBudget(1),
    }),
  );
  assert.ok(infiniteStep.includes("step"), infiniteStep);
});

void test("Q19: an unrecognized policy.kind (untyped/deserialized data) is rejected as INVALID_REQUEST, never silently treated as NONE", () => {
  const bogusPolicy = { kind: "SOMETHING_ELSE" } as unknown as ResolvedPositionQuantizationPolicy;
  const reason = expectInvalidRequest(quantizePositions({ positions: [1, 2, 3], policy: bogusPolicy, resourceBudget: generousBudget(1) }));
  assert.ok(reason.includes("kind"), reason);
});

void test("Q20: a malformed resourceBudget (non-positive field) is rejected as INVALID_REQUEST", () => {
  const zeroField = expectInvalidRequest(
    quantizePositions({
      positions: [1, 2, 3],
      policy: NONE_POLICY,
      resourceBudget: { maxVertexCount: 0, maxScalarCount: 3, maxOutputBufferBytes: 12 },
    }),
  );
  assert.ok(zeroField.includes("resourceBudget"), zeroField);
  const negativeField = expectInvalidRequest(
    quantizePositions({
      positions: [1, 2, 3],
      policy: NONE_POLICY,
      resourceBudget: { maxVertexCount: 1, maxScalarCount: -3, maxOutputBufferBytes: 12 },
    }),
  );
  assert.ok(negativeField.includes("resourceBudget"), negativeField);
});

void test("Q21: NaN/Infinity/-Infinity position values are each rejected as INVALID_REQUEST, with no silent clamping", () => {
  const nan = expectInvalidRequest(quantizePositions({ positions: [NaN, 0, 0], policy: NONE_POLICY, resourceBudget: generousBudget(1) }));
  assert.ok(nan.includes("positions[0]"), nan);
  const posInf = expectInvalidRequest(
    quantizePositions({ positions: [0, Infinity, 0], policy: NONE_POLICY, resourceBudget: generousBudget(1) }),
  );
  assert.ok(posInf.includes("positions[1]"), posInf);
  const negInf = expectInvalidRequest(
    quantizePositions({ positions: [0, 0, -Infinity], policy: NONE_POLICY, resourceBudget: generousBudget(1) }),
  );
  assert.ok(negInf.includes("positions[2]"), negInf);
});

void test("Q22: a non-array-like positions value (null) is rejected as INVALID_REQUEST, never an opaque runtime crash", () => {
  const reason = expectInvalidRequest(
    quantizePositions({ positions: null as unknown as number[], policy: NONE_POLICY, resourceBudget: generousBudget(1) }),
  );
  assert.ok(reason.includes("array-like"), reason);
});

void test("Q23: a positions value that is not a real array-like object (a raw string) is rejected as INVALID_REQUEST at the shape check, even though a string technically has a numeric .length", () => {
  const reason = expectInvalidRequest(
    quantizePositions({ positions: "abc" as unknown as number[], policy: NONE_POLICY, resourceBudget: generousBudget(1) }),
  );
  assert.ok(reason.includes("array-like"), reason);
});

void test("Q24: a real array-like whose elements are not actually numbers (e.g. strings) is rejected as INVALID_REQUEST at the per-element finite-number check, rather than silently coerced", () => {
  const reason = expectInvalidRequest(
    quantizePositions({ positions: ["a", "b", "c"] as unknown as number[], policy: NONE_POLICY, resourceBudget: generousBudget(1) }),
  );
  assert.ok(reason.includes("finite number"), reason);
});

// ---------------------------------------------------------------------------
// IM: source-buffer immutability.
// ---------------------------------------------------------------------------

void test("IM1: a Float32Array source is byte-for-byte unchanged after a SUCCESS/QUANTIZE call, and the result is a distinct, newly-allocated buffer", () => {
  const source = new Float32Array([1.2, 2.3, 3.7]);
  const copy = Float32Array.from(source);
  const result = expectSuccess(quantizePositions({ positions: source, policy: quantizePolicy(1), resourceBudget: generousBudget(1) }));
  assert.deepEqual(Array.from(source), Array.from(copy));
  assert.notEqual(result.positions, source, "result.positions must never alias the input buffer");
  assert.ok(result.positions instanceof Float32Array);
});

void test("IM2: a plain-array source is unchanged after a SUCCESS/NONE (no-op-policy) call, and a new owned Float32Array is still allocated", () => {
  const source = [0, 0, 0];
  const copy = [...source];
  const result = expectSuccess(quantizePositions({ positions: source, policy: NONE_POLICY, resourceBudget: generousBudget(1) }));
  assert.deepEqual(source, copy);
  assert.ok(result.positions instanceof Float32Array);
});

void test("IM3: the source is unchanged after an INVALID_REQUEST outcome (including when it contains a NaN)", () => {
  const source = [NaN, 0, 0];
  const copy = [...source];
  const reason = expectInvalidRequest(quantizePositions({ positions: source, policy: quantizePolicy(1), resourceBudget: generousBudget(1) }));
  assert.ok(reason.length > 0);
  assert.equal(source.length, copy.length);
  for (let i = 0; i < source.length; i++) {
    const a = source[i] as number;
    const b = copy[i] as number;
    assert.equal(Number.isNaN(a), Number.isNaN(b));
    if (!Number.isNaN(a)) {
      assert.equal(a, b);
    }
  }
});

void test("IM4: the source is unchanged after a RESOURCE_LIMIT outcome", () => {
  const source = [0, 0, 0, 0, 0, 0];
  const copy = [...source];
  const reason = expectResourceLimit(
    quantizePositions({ positions: source, policy: NONE_POLICY, resourceBudget: { maxVertexCount: 1, maxScalarCount: 6, maxOutputBufferBytes: 24 } }),
  );
  assert.ok(reason.length > 0);
  assert.deepEqual(source, copy);
});

// ---------------------------------------------------------------------------
// DET: determinism across repeated runs (Section 21 -- same-host only; no
// cross-platform bitwise-determinism claim is made anywhere in this file).
// ---------------------------------------------------------------------------

void test("DET1: identical input + identical params produce byte-identical positions and identical metrics across repeated runs", () => {
  const positions = [0, 0, 0, 0.75, 0, 0, -0.5, 1.5, -2.5, 123456.789, -999.125, 0.1];
  const policy = quantizePolicy(1);
  const resourceBudget = generousBudget(4);

  const first = expectSuccess(quantizePositions({ positions: [...positions], policy, resourceBudget }));
  for (let run = 0; run < 5; run++) {
    const next = expectSuccess(quantizePositions({ positions: [...positions], policy, resourceBudget }));
    assert.deepEqual(Array.from(next.positions), Array.from(first.positions), `run ${run}`);
    assert.deepEqual(next.metrics, first.metrics, `run ${run}`);
  }
});

void test("DET2: determinism holds for the NONE (no-op) policy too", () => {
  const positions = [1.5, -2.25, 0, -0, 3.333, 7];
  const first = expectSuccess(quantizePositions({ positions: [...positions], policy: NONE_POLICY, resourceBudget: generousBudget(2) }));
  const second = expectSuccess(quantizePositions({ positions: [...positions], policy: NONE_POLICY, resourceBudget: generousBudget(2) }));
  assert.deepEqual(Array.from(first.positions), Array.from(second.positions));
  assert.deepEqual(first.metrics, second.metrics);
});

// ---------------------------------------------------------------------------
// MET: hand-computable, exact metrics (never merely ">0").
// ---------------------------------------------------------------------------

void test("MET1: a 2-vertex fixture produces exactly hand-computable displacement/bounds metrics", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [0, 0, 0, 0.75, 0, 0], policy: quantizePolicy(1), resourceBudget: generousBudget(2) }),
  );
  assert.deepEqual(Array.from(result.positions), [0, 0, 0, 1, 0, 0]);
  assert.equal(result.metrics.inputVertexCount, 2);
  assert.equal(result.metrics.changedVertexCount, 1);
  assert.equal(result.metrics.unchangedVertexCount, 1);
  assert.equal(result.metrics.maxPositionDisplacement, 0.25);
  assert.equal(result.metrics.meanPositionDisplacement, 0.125);
  assert.equal(result.metrics.rmsPositionDisplacement, Math.sqrt((0 ** 2 + 0.25 ** 2) / 2));
  assert.deepEqual(result.metrics.sourceBounds, { min: [0, 0, 0], max: [0.75, 0, 0] });
  assert.deepEqual(result.metrics.candidateBounds, { min: [0, 0, 0], max: [1, 0, 0] });
  assert.equal(result.metrics.maxDisplacementRelativeToSourceBounds, 0.25 / 0.75);
});

void test("MET2: metrics for the NONE policy report zero displacement everywhere (aside from -0/+0 canonicalization, which is not a displacement)", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [1, 2, 3, -1, -2, -3], policy: NONE_POLICY, resourceBudget: generousBudget(2) }),
  );
  assert.equal(result.metrics.maxPositionDisplacement, 0);
  assert.equal(result.metrics.meanPositionDisplacement, 0);
  assert.equal(result.metrics.rmsPositionDisplacement, 0);
  assert.equal(result.metrics.changedVertexCount, 0);
  assert.equal(result.metrics.unchangedVertexCount, 2);
});

// ---------------------------------------------------------------------------
// RB: resource budget enforcement + ordering discipline (Section 23).
// ---------------------------------------------------------------------------

const RB_POSITIONS = [0, 0, 0, 0.75, 0, 0]; // 2 vertices, 6 scalars, 24 output bytes.

void test("RB1: a request exactly AT every budget limit succeeds (inclusive boundary)", () => {
  expectSuccess(
    quantizePositions({
      positions: RB_POSITIONS,
      policy: quantizePolicy(1),
      resourceBudget: { maxVertexCount: 2, maxScalarCount: 6, maxOutputBufferBytes: 24 },
    }),
  );
});

void test("RB2: exceeding maxVertexCount by one vertex yields RESOURCE_LIMIT naming maxVertexCount", () => {
  const reason = expectResourceLimit(
    quantizePositions({
      positions: RB_POSITIONS,
      policy: quantizePolicy(1),
      resourceBudget: { maxVertexCount: 1, maxScalarCount: 6, maxOutputBufferBytes: 24 },
    }),
  );
  assert.ok(reason.includes("maxVertexCount"), reason);
});

void test("RB3: exceeding maxScalarCount alone (maxVertexCount satisfied) yields RESOURCE_LIMIT naming maxScalarCount", () => {
  const reason = expectResourceLimit(
    quantizePositions({
      positions: RB_POSITIONS,
      policy: quantizePolicy(1),
      resourceBudget: { maxVertexCount: 2, maxScalarCount: 5, maxOutputBufferBytes: 24 },
    }),
  );
  assert.ok(reason.includes("maxScalarCount"), reason);
});

void test("RB4: exceeding maxOutputBufferBytes alone (vertex/scalar counts satisfied) yields RESOURCE_LIMIT naming maxOutputBufferBytes", () => {
  const reason = expectResourceLimit(
    quantizePositions({
      positions: RB_POSITIONS,
      policy: quantizePolicy(1),
      resourceBudget: { maxVertexCount: 2, maxScalarCount: 6, maxOutputBufferBytes: 23 },
    }),
  );
  assert.ok(reason.includes("maxOutputBufferBytes"), reason);
});

void test("RB5: the resource-budget check runs BEFORE the value-finiteness scan -- an over-budget request with a NaN value is reported as RESOURCE_LIMIT, never as INVALID_REQUEST about the NaN (cheap checks before expensive work, Section 23)", () => {
  const outcome = quantizePositions({
    positions: [NaN, 0, 0, 0, 0, 0],
    policy: quantizePolicy(1),
    resourceBudget: { maxVertexCount: 1, maxScalarCount: 6, maxOutputBufferBytes: 24 },
  });
  assert.equal(outcome.kind, "RESOURCE_LIMIT");
  const reason = expectResourceLimit(outcome);
  assert.ok(reason.includes("maxVertexCount"), reason);
});

void test("RB6: malformed config (an invalid policy) is reported as INVALID_REQUEST even when the request also exceeds the resource budget -- malformed config is ALWAYS INVALID_REQUEST, never RESOURCE_LIMIT", () => {
  const outcome = quantizePositions({
    positions: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    policy: quantizePolicy(0), // invalid: zero step
    resourceBudget: { maxVertexCount: 1, maxScalarCount: 3, maxOutputBufferBytes: 12 },
  });
  assert.equal(outcome.kind, "INVALID_REQUEST");
  const reason = expectInvalidRequest(outcome);
  assert.ok(reason.includes("step"), reason);
});

void test("RB7: no source mutation occurs when a request is rejected for exceeding the resource budget, even under a large declared vertex count", () => {
  const source = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const copy = [...source];
  expectResourceLimit(
    quantizePositions({
      positions: source,
      policy: quantizePolicy(1),
      resourceBudget: { maxVertexCount: 1, maxScalarCount: 9, maxOutputBufferBytes: 36 },
    }),
  );
  assert.deepEqual(source, copy);
});

// ---------------------------------------------------------------------------
// NORM: architectural regression proving position quantization never
// touches normal/tangent data (Section 25: position changes do not
// mathematically change a stored normal's own magnitude/direction; RSP-6F-A
// must not recompute normals).
// ---------------------------------------------------------------------------

void test("NORM1: quantizePositions ignores any extraneous normal-shaped property on the request -- proving there is no code path through which normal data could ever be read", () => {
  const basePositions = [0.75, 0, 0, -0.5, 1.5, -2.5];
  const policy = quantizePolicy(1);
  const resourceBudget = generousBudget(2);
  const cleanRequest: PositionQuantizationRequest = { positions: basePositions, policy, resourceBudget };
  const requestWithBogusNormals = {
    ...cleanRequest,
    normals: new Float32Array([9, 9, 9, -9, -9, -9]),
    normal: "not a real field, must never be read",
  } as unknown as PositionQuantizationRequest;

  const cleanResult = expectSuccess(quantizePositions(cleanRequest));
  const bogusResult = expectSuccess(quantizePositions(requestWithBogusNormals));

  assert.deepEqual(Array.from(cleanResult.positions), Array.from(bogusResult.positions));
  assert.deepEqual(cleanResult.metrics, bogusResult.metrics);
});

void test("NORM2: a SUCCESS result's own shape is a fixed, closed set of fields -- no normal/tangent field has been silently added anywhere in the contract", () => {
  const result = expectSuccess(quantizePositions({ positions: [1, 2, 3], policy: NONE_POLICY, resourceBudget: generousBudget(1) }));
  assert.deepEqual(
    Object.keys(result).sort(),
    ["determinismClass", "implementationCapability", "implementationVersion", "metrics", "positions", "resultVersion"].sort(),
  );
  assert.deepEqual(
    Object.keys(result.metrics).sort(),
    [
      "candidateBounds",
      "changedVertexCount",
      "inputVertexCount",
      "maxDisplacementRelativeToSourceBounds",
      "maxPositionDisplacement",
      "meanPositionDisplacement",
      "rmsPositionDisplacement",
      "sourceBounds",
      "unchangedVertexCount",
    ].sort(),
  );
});

// ---------------------------------------------------------------------------
// RSP-6F-A+B CORR3 Blocker 3: NUM1-NUM6 -- a successful candidate must
// NEVER contain NaN/+-Infinity positions, even when every individual input
// component was finite. `quantizeComponent`'s own intermediate arithmetic
// (`(value-origin)/step`, the rounded ratio, `origin + roundedRatio*step`)
// can overflow to +-Infinity as a JS double for a mathematically
// valid-looking combination of extreme value/origin/step (NUM2); separately,
// that arithmetic can stay perfectly finite as a JS double yet still
// overflow once narrowed into the output Float32Array, whose representable
// range is far smaller than a JS double's (NUM3). `quantizePositions`
// checks the ACTUAL EMITTED Float32 value read back from the output array
// for exactly this reason, never the pre-narrowing double local -- these
// tests exercise that postcondition directly, distinct from Q18/Q21 above
// (which reject non-finite INPUTS/basis fields, never a value that
// overflows only during the quantization arithmetic itself) and from
// IM3/IM4 above (whose own immutability proofs cover the pre-existing
// invalid-shape/over-budget rejection paths, not this one).
// ---------------------------------------------------------------------------

void test("NUM1: ordinary finite inputs, origin, and step produce a SUCCESS outcome with entirely finite emitted positions (fixture sanity for the NUM2/NUM3 overflow proofs below)", () => {
  const result = expectSuccess(
    quantizePositions({ positions: [1.23, -4.56, 7.89], policy: quantizePolicy(0.1), resourceBudget: generousBudget(1) }),
  );
  for (const component of Array.from(result.positions)) {
    assert.ok(Number.isFinite(component), `expected every emitted component to be finite, got ${String(component)}`);
  }
});

void test("NUMREAL1 (RSP-6F-A+B CORR4 SS28-31, replacing CORR3's NUM2): a genuinely finite Float32 SOURCE position component -- read back from a real Float32Array, exactly like a genuine glTF POSITION buffer would supply -- combined with a genuinely finite origin and step, still produces intermediate double arithmetic ((value-origin)/step) that overflows to Infinity. CORR3's own NUM2 fixture (a plain `[1e300, 0, 0]` array literal) was never independently proven to represent a value a genuine Float32-backed positions buffer could ever actually contain; this fixture removes that ambiguity by sourcing the component from a real Float32Array and proving it survives that narrowing unchanged", () => {
  const sourceBuffer = new Float32Array([3.0e38, 0, 0]);
  const source = sourceBuffer[0] as number;
  const origin = -3.0e38;
  const step = 1e-300;

  // Fixture sanity, per CORR4 SS28-31's own explicit dual-precondition
  // requirement: source/origin/step are each independently finite, AND
  // source specifically survives Float32 narrowing unchanged (it was
  // already read back from a real Float32Array above -- this simply
  // reconfirms it), AND the intermediate double ratio genuinely
  // overflows -- the exact condition CORR3 Blocker 3 guards against.
  assert.ok(Number.isFinite(source), "fixture sanity: source must be finite");
  assert.ok(Number.isFinite(origin), "fixture sanity: origin must be finite");
  assert.ok(Number.isFinite(step), "fixture sanity: step must be finite");
  assert.ok(Number.isFinite(Math.fround(source)), "fixture sanity: source must remain finite after Float32 narrowing");
  assert.equal((source - origin) / step, Infinity, "fixture sanity: the intermediate double ratio must genuinely overflow");

  const overflowingBasis: PositionQuantizationBasis = {
    x: { origin, step },
    y: { origin: 0, step: 1 },
    z: { origin: 0, step: 1 },
  };
  const reason = expectInvalidRequest(
    quantizePositions({ positions: sourceBuffer, policy: { kind: "QUANTIZE", basis: overflowingBasis }, resourceBudget: generousBudget(1) }),
  );
  assert.ok(reason.includes("non-finite emitted position component"), reason);
  assert.ok(reason.includes("from finite input"), reason);
});

void test("NUMREAL2 (RSP-6F-A+B CORR4 SS28-31, replacing CORR3's NUM3): a genuinely finite Float32 SOURCE, combined with a basis whose own origin lies far outside Float32's representable range (an ordinary, unconstrained plain-double basis parameter -- never itself narrowed through a Float32Array), produces a quantization RESULT that stays a genuinely finite JS double throughout, yet overflows only once narrowed into the output Float32Array -- proving the CORR3 Blocker 3 check reads the ACTUAL EMITTED Float32 value, not the pre-narrowing double. Unlike CORR3's own NUM3 fixture (source=1e39, whose OWN Math.fround is already Infinity, so it was never actually a 'finite Float32' source to begin with), this source is genuinely representable in Float32", () => {
  const sourceBuffer = new Float32Array([1.5, 0, 0]);
  const source = sourceBuffer[0] as number;
  const origin = 5e38;
  const step = 2e39;

  assert.ok(Number.isFinite(source), "fixture sanity: source must be finite");
  assert.ok(Number.isFinite(origin), "fixture sanity: origin must be finite");
  assert.ok(Number.isFinite(step), "fixture sanity: step must be finite");
  assert.equal(Math.fround(source), source, "fixture sanity: source must be exactly representable in Float32 (unlike CORR3's own NUM3 fixture, 1e39, whose own Math.fround is already Infinity)");

  const quantized = origin + roundHalfAwayFromZero((source - origin) / step) * step;
  assert.ok(Number.isFinite(quantized), "fixture sanity: the JS-double quantization result must itself be genuinely finite");
  assert.equal(Math.fround(quantized), Infinity, "fixture sanity: that same finite double must overflow Float32's own representable range once narrowed -- the exact distinction NUMREAL2 exercises");

  const overflowingBasis: PositionQuantizationBasis = {
    x: { origin, step },
    y: { origin: 0, step: 1 },
    z: { origin: 0, step: 1 },
  };
  const reason = expectInvalidRequest(
    quantizePositions({ positions: sourceBuffer, policy: { kind: "QUANTIZE", basis: overflowingBasis }, resourceBudget: generousBudget(1) }),
  );
  assert.ok(reason.includes("non-finite emitted position component"), reason);
});

void test("NUMREAL3 (RSP-6F-A+B CORR4 SS28-31, replacing CORR3's NUM4): the source position buffer is byte-for-byte unchanged after a NUMREAL1/NUMREAL2-style genuine finite-input overflow rejection, mirroring IM3's own immutability proof for this specific rejection path -- using the SAME genuinely finite Float32 source/origin/step construction as NUMREAL2 above, never CORR3's own non-realistic NUM4 fixture (source=1e300, unproven as a genuine Float32-representable value)", () => {
  const source = new Float32Array([1.5, 0, 0]);
  const copy = Float32Array.from(source);
  const overflowingBasis: PositionQuantizationBasis = { x: { origin: 5e38, step: 2e39 }, y: { origin: 0, step: 1 }, z: { origin: 0, step: 1 } };
  const reason = expectInvalidRequest(
    quantizePositions({ positions: source, policy: { kind: "QUANTIZE", basis: overflowingBasis }, resourceBudget: generousBudget(1) }),
  );
  assert.ok(reason.length > 0);
  assert.deepEqual(Array.from(source), Array.from(copy));
});

void test("NUM5: an overflow rejection returns ONLY {kind, reason} -- no metrics, no positions, no partial/poisoned output of any kind computed from the non-finite value, and reuses the existing INVALID_REQUEST vocabulary rather than a new NUMERIC_OVERFLOW kind", () => {
  const overflowingBasis: PositionQuantizationBasis = {
    x: { origin: 0, step: 1e-300 },
    y: { origin: 0, step: 1 },
    z: { origin: 0, step: 1 },
  };
  const outcome = quantizePositions({
    positions: [1e300, 0, 0],
    policy: { kind: "QUANTIZE", basis: overflowingBasis },
    resourceBudget: generousBudget(1),
  });
  assert.equal(outcome.kind, "INVALID_REQUEST");
  assert.deepEqual(Object.keys(outcome).sort(), ["kind", "reason"]);
});

void test("NUM6: the NONE (no-op) policy is unaffected by the CORR3 Blocker 3 finiteness check for ordinary values (no false-positive rejections), while the SAME postcondition still correctly protects an extreme raw NONE-policy input that overflows Float32 on its own -- the finiteness check is a policy-agnostic postcondition on the actual emitted output, not a QUANTIZE-only special case", () => {
  // Ordinary values: unaffected, still SUCCESS, values pass through
  // canonicalizeZero unchanged -- NONE never computes a ratio/step at
  // all, so there is nothing CORR3 Blocker 3 could newly reject here.
  const ordinary = expectSuccess(quantizePositions({ positions: [1.5, -2.5, 100], policy: NONE_POLICY, resourceBudget: generousBudget(1) }));
  assert.deepEqual(Array.from(ordinary.positions), [1.5, -2.5, 100]);

  // An extreme raw value that overflows Float32's own representable range
  // on its own (independent of any quantization basis, since NONE never
  // computes a ratio/step) is still correctly rejected -- proving the
  // finiteness postcondition applies uniformly to whatever ends up in the
  // output array, not only to values that passed through
  // quantizeComponent.
  const reason = expectInvalidRequest(quantizePositions({ positions: [1e300, 0, 0], policy: NONE_POLICY, resourceBudget: generousBudget(1) }));
  assert.ok(reason.includes("non-finite emitted position component"), reason);
});
