/**
 * RSP-6G-B2: the pure attribute-quantization test matrix -- NORMAL
 * (octahedral-grid snap), TEXCOORD_n (UV-unit grid snap), the attribute-
 * domain classifier, configuration validation, and the assembled
 * Stage-40 attribute candidate. Pure functions only: no glTF concept, no
 * I/O. The glTF adapter/worker/recipe layers are proven in
 * `packages/intake`'s own `geometry-attribute-*.test.ts` files.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";

import {
  GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION,
  GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
} from "./geometry-attribute-quantization-version.ts";
import {
  NORMAL_QUANTIZATION_MAX_LEVELS,
  TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO,
  TEXCOORD_QUANTIZATION_MAX_SET_INDEX,
  type GeometryAttributeResourceBudget,
  type ResolvedGeometryAttributeParameters,
} from "./geometry-attribute-quantization-types.ts";
import {
  classifyGeometryAttributeDomain,
  createGeometryAttributeCandidate,
  quantizeNormals,
  quantizeTexcoords,
} from "./geometry-attribute-quantization.ts";
import {
  findGeometryAttributeResourceBudgetInvalidity,
  findNormalQuantizationPolicyInvalidity,
  findResolvedGeometryAttributeParametersInvalidity,
  findTexcoordQuantizationPolicyInvalidity,
  findTexcoordSetsInvalidity,
} from "./geometry-attribute-validation.ts";
import { quantizeComponent } from "./geometry-quantization.ts";
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";

const IDENTITY: GeometryAnalysisIdentity = {
  sourceGraphHash: "sourceGraph:attr-test",
  primitiveLocatorValue: "primitive:0/0",
  meshLocatorValue: "mesh:0",
  contentSelectionIdentityValue: "contentSelection:attr-test",
};
const LOGICAL_OUTPUT_IDENTITY = "rsp4.logicalOutputIdentity.v1:attr-fixture" as unknown as LogicalOutputIdentity;

const AMPLE_BUDGET: GeometryAttributeResourceBudget = {
  maxVertexCount: 100_000,
  maxIndexCount: 300_000,
  maxTexcoordSetCount: 8,
  maxScalarCount: 2_000_000,
  maxOutputBufferBytes: 16_000_000,
};

function sha256(view: Float32Array | Uint32Array): string {
  return createHash("sha256").update(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)).digest("hex");
}

function normalPolicy(levels: number) {
  return { kind: "QUANTIZE", levels } as const;
}

function parameters(overrides: Partial<ResolvedGeometryAttributeParameters> = {}): ResolvedGeometryAttributeParameters {
  return {
    parametersVersion: GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
    intent: "PRECISION_COARSE",
    normal: { kind: "NONE" },
    texcoord: { kind: "NONE" },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// NORMAL
// ---------------------------------------------------------------------------

const SIX_NORMALS = new Float32Array([0.3, 0.5, 0.81, -0.6, 0.2, -0.77, 0, 0, 1, 0, 0, -1, 0.1, -0.9, -0.2, 3, 4, 0]);

void test("AN1 (golden): pinned octahedral snap outputs at levels=4 -- non-unit input is renormalized, axis vectors are fixed points", () => {
  const outcome = quantizeNormals({ normals: SIX_NORMALS, policy: normalPolicy(4), resourceBudget: AMPLE_BUDGET });
  assert.equal(outcome.kind, "SUCCESS");
  if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
  assert.deepEqual(Array.from(outcome.result.normals), [
    0.40824830532073975, 0.40824830532073975, 0.8164966106414795,
    -0.8164966106414795, 0.40824830532073975, -0.40824830532073975,
    0, 0, 1,
    0, 0, -1,
    0, -0.9486833214759827, -0.3162277638912201,
    0.7071067690849304, 0.7071067690849304, 0,
  ]);
  assert.equal(outcome.result.resultVersion, GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION);
  assert.equal(outcome.result.implementationCapability, GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY);
  assert.equal(outcome.result.implementationVersion, RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION);
  assert.equal(outcome.result.determinismClass, "LOGICALLY_DETERMINISTIC");
  assert.ok(outcome.result.normals instanceof Float32Array);
  assert.notEqual(outcome.result.normals.buffer, SIX_NORMALS.buffer, "always a newly allocated, owned buffer");
});

void test("AN2 (fixed points): the six axis directions are exact fixed points for every levels value -- zero deviation, nothing counted changed", () => {
  const axes = new Float32Array([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1]);
  for (const levels of [1, 2, 3, 4, 7, 127, 255, NORMAL_QUANTIZATION_MAX_LEVELS]) {
    const outcome = quantizeNormals({ normals: axes, policy: normalPolicy(levels), resourceBudget: AMPLE_BUDGET });
    assert.equal(outcome.kind, "SUCCESS", `levels=${String(levels)}`);
    if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
    assert.deepEqual(Array.from(outcome.result.normals), Array.from(axes), `levels=${String(levels)} axis directions must be fixed points`);
    assert.equal(outcome.result.metrics.changedVertexCount, 0);
    assert.equal(outcome.result.metrics.maxAngularDeviationRadians, 0);
    assert.equal(outcome.result.metrics.unchangedVertexCount, 6);
  }
});

void test("AN3 (bounded error + unit length): over 20k deterministic pseudo-random unit normals the max angular deviation stays within 2.5/levels radians and every output is unit length", () => {
  let state = 12345;
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const count = 20_000;
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const z = 2 * random() - 1;
    const t = 2 * Math.PI * random();
    const r = Math.sqrt(1 - z * z);
    normals[i * 3] = r * Math.cos(t);
    normals[i * 3 + 1] = r * Math.sin(t);
    normals[i * 3 + 2] = z;
  }
  for (const levels of [2, 4, 8, 16, 127]) {
    const outcome = quantizeNormals({ normals, policy: normalPolicy(levels), resourceBudget: AMPLE_BUDGET });
    assert.equal(outcome.kind, "SUCCESS");
    if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
    assert.ok(outcome.result.metrics.maxAngularDeviationRadians <= 2.5 / levels, `levels=${String(levels)} max deviation ${String(outcome.result.metrics.maxAngularDeviationRadians)}`);
    assert.ok(outcome.result.metrics.meanAngularDeviationRadians <= outcome.result.metrics.maxAngularDeviationRadians);
    for (let i = 0; i < count; i++) {
      const length = Math.hypot(outcome.result.normals[i * 3] as number, outcome.result.normals[i * 3 + 1] as number, outcome.result.normals[i * 3 + 2] as number);
      assert.ok(Math.abs(length - 1) < 1e-6, `vertex ${String(i)} length ${String(length)}`);
    }
  }
});

void test("AN4 (determinism + source immutability): identical input + parameters always produce byte-identical output, and the source buffer is never written", () => {
  const source = new Float32Array(SIX_NORMALS);
  const before = sha256(source);
  const first = quantizeNormals({ normals: source, policy: normalPolicy(16), resourceBudget: AMPLE_BUDGET });
  const second = quantizeNormals({ normals: source, policy: normalPolicy(16), resourceBudget: AMPLE_BUDGET });
  assert.equal(first.kind, "SUCCESS");
  assert.equal(second.kind, "SUCCESS");
  if (first.kind !== "SUCCESS" || second.kind !== "SUCCESS") throw new Error("unreachable");
  assert.equal(sha256(first.result.normals), sha256(second.result.normals));
  assert.deepEqual(first.result.metrics, second.result.metrics);
  assert.equal(sha256(source), before, "the source buffer is byte-identical after quantization");
});

void test("AN5 (symmetry + tie-break): an exact half-step tie rounds AWAY from zero on both signs, and negating a hemisphere-safe input negates the output", () => {
  // levels=2, u = +/-0.25 -> u*levels = +/-0.5 exactly -> away from zero -> +/-1 -> +/-0.5.
  const positive = quantizeNormals({ normals: new Float32Array([0.25, 0, 0.75]), policy: normalPolicy(2), resourceBudget: AMPLE_BUDGET });
  const negative = quantizeNormals({ normals: new Float32Array([-0.25, 0, 0.75]), policy: normalPolicy(2), resourceBudget: AMPLE_BUDGET });
  assert.equal(positive.kind, "SUCCESS");
  assert.equal(negative.kind, "SUCCESS");
  if (positive.kind !== "SUCCESS" || negative.kind !== "SUCCESS") throw new Error("unreachable");
  const expectedX = Math.fround(0.5 / Math.sqrt(0.5 * 0.5 + 0.5 * 0.5));
  assert.equal(positive.result.normals[0], expectedX, "+0.5 tie rounds away from zero to the +0.5 grid point (not down to 0)");
  assert.equal(negative.result.normals[0], -expectedX, "-0.5 tie rounds away from zero to the -0.5 grid point (not up to 0)");
  assert.equal(positive.result.normals[2], negative.result.normals[2]);
});

void test("AN6 (no negative zero): no emitted component is ever -0", () => {
  const input = new Float32Array([-0, 0, 1, 0, -0, -1, -0.0001, 0.0001, 1, 1, -0, -0]);
  const outcome = quantizeNormals({ normals: input, policy: normalPolicy(4), resourceBudget: AMPLE_BUDGET });
  assert.equal(outcome.kind, "SUCCESS");
  if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
  for (const value of outcome.result.normals) {
    assert.ok(!Object.is(value, -0), "no -0 in output");
  }
});

void test("AN7 (fail closed on unusable values): zero and non-finite normals fail the WHOLE request with complete counts and no partial output", () => {
  const input = new Float32Array([0, 0, 1, 0, 0, 0, NaN, 0, 1, 0, 0, 0, Infinity, 0, 0, 1, 0, 0]);
  const outcome = quantizeNormals({ normals: input, policy: normalPolicy(4), resourceBudget: AMPLE_BUDGET });
  assert.equal(outcome.kind, "INVALID_VALUES");
  if (outcome.kind !== "INVALID_VALUES") throw new Error("unreachable");
  assert.equal(outcome.zeroNormalCount, 2);
  assert.equal(outcome.nonFiniteVertexCount, 2);
  assert.ok(!("result" in outcome), "no partial result is ever returned");
});

void test("AN8 (configuration + budget ordering): invalid levels/policy/budget are INVALID_REQUEST; over-budget is RESOURCE_LIMIT decided BEFORE the value scan", () => {
  for (const levels of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, NORMAL_QUANTIZATION_MAX_LEVELS + 1]) {
    const outcome = quantizeNormals({ normals: SIX_NORMALS, policy: { kind: "QUANTIZE", levels }, resourceBudget: AMPLE_BUDGET });
    assert.equal(outcome.kind, "INVALID_REQUEST", `levels=${String(levels)}`);
  }
  assert.equal(quantizeNormals({ normals: SIX_NORMALS, policy: { kind: "NONE" }, resourceBudget: AMPLE_BUDGET }).kind, "INVALID_REQUEST", 'a "NONE" policy never invokes the quantizer');
  assert.equal(quantizeNormals({ normals: SIX_NORMALS, policy: { kind: "QUANTIZE", levels: 4, extra: 1 } as never, resourceBudget: AMPLE_BUDGET }).kind, "INVALID_REQUEST");
  assert.equal(quantizeNormals({ normals: SIX_NORMALS, policy: normalPolicy(4), resourceBudget: { ...AMPLE_BUDGET, maxVertexCount: 0 } }).kind, "INVALID_REQUEST");
  assert.equal(quantizeNormals({ normals: new Float32Array(7), policy: normalPolicy(4), resourceBudget: AMPLE_BUDGET }).kind, "INVALID_REQUEST", "length must be a multiple of 3");
  // A buffer that BOTH exceeds the budget AND holds a NaN reports the cheaper RESOURCE_LIMIT -- the value scan never ran.
  const poisoned = new Float32Array([NaN, 0, 1, 0, 0, 1, 0, 0, 1]);
  assert.equal(quantizeNormals({ normals: poisoned, policy: normalPolicy(4), resourceBudget: { ...AMPLE_BUDGET, maxVertexCount: 2 } }).kind, "RESOURCE_LIMIT");
  assert.equal(quantizeNormals({ normals: poisoned, policy: normalPolicy(4), resourceBudget: { ...AMPLE_BUDGET, maxScalarCount: 8 } }).kind, "RESOURCE_LIMIT");
  assert.equal(quantizeNormals({ normals: poisoned, policy: normalPolicy(4), resourceBudget: { ...AMPLE_BUDGET, maxOutputBufferBytes: 35 } }).kind, "RESOURCE_LIMIT");
});

void test("AN9 (zero vertices): an empty normal buffer succeeds with zero-valued metrics, never NaN", () => {
  const outcome = quantizeNormals({ normals: new Float32Array(0), policy: normalPolicy(4), resourceBudget: AMPLE_BUDGET });
  assert.equal(outcome.kind, "SUCCESS");
  if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
  assert.equal(outcome.result.metrics.inputVertexCount, 0);
  assert.equal(outcome.result.metrics.maxAngularDeviationRadians, 0);
  assert.equal(outcome.result.metrics.meanAngularDeviationRadians, 0);
});

// ---------------------------------------------------------------------------
// TEXCOORD
// ---------------------------------------------------------------------------

void test("AU1 (golden grid snap): step 0.25, origin 0 -- ties round away from zero, negatives and out-of-[0,1] values snap like any other, -0 is canonicalized", () => {
  const texcoords = new Float32Array([0.1, 0.9, 0.125, -0.125, -0.1, 0.375, 1.3, -2.6, 0.03, -0.03]);
  const indices = new Uint32Array([0, 1, 2]);
  const outcome = quantizeTexcoords({ set: 0, texcoords, indices, step: 0.25, resourceBudget: AMPLE_BUDGET });
  assert.equal(outcome.kind, "SUCCESS");
  if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
  assert.deepEqual(Array.from(outcome.result.texcoords), [0, 1, 0.25, -0.25, 0, 0.5, 1.25, -2.5, 0, 0]);
  for (const value of outcome.result.texcoords) {
    assert.ok(!Object.is(value, -0), "no -0 in output");
  }
  assert.equal(outcome.result.implementationCapability, GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY);
  assert.equal(outcome.result.implementationVersion, RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION);
});

void test("AU2 (identical arithmetic to quantizeComponent): every emitted coordinate equals quantizeComponent(value, {origin: 0, step})", () => {
  let state = 987;
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const count = 2_000;
  const texcoords = new Float32Array(count * 2);
  for (let i = 0; i < texcoords.length; i++) {
    texcoords[i] = (random() - 0.25) * 4;
  }
  for (const step of [1 / 64, 0.01, 0.3]) {
    const outcome = quantizeTexcoords({ set: 1, texcoords, indices: new Uint32Array(0), step, resourceBudget: AMPLE_BUDGET });
    assert.equal(outcome.kind, "SUCCESS");
    if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
    for (let i = 0; i < texcoords.length; i++) {
      assert.equal(outcome.result.texcoords[i], Math.fround(quantizeComponent(texcoords[i] as number, { origin: 0, step })), `coordinate ${String(i)} step ${String(step)}`);
    }
  }
});

void test("AU3 (metrics): changed vertex/coordinate counts and Euclidean displacement are exact for a hand-checkable case", () => {
  // step 0.5: (0.2,0.2)->(0,0) d=sqrt(.08); (0.5,0.5)->unchanged; (0.6,0.5)->(0.5,0.5) d=0.1 (u only)
  const texcoords = new Float32Array([0.2, 0.2, 0.5, 0.5, 0.6, 0.5]);
  const outcome = quantizeTexcoords({ set: 2, texcoords, indices: new Uint32Array([0, 1, 2]), step: 0.5, resourceBudget: AMPLE_BUDGET });
  assert.equal(outcome.kind, "SUCCESS");
  if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
  const metrics = outcome.result.metrics;
  assert.equal(metrics.set, 2);
  assert.equal(metrics.inputVertexCount, 3);
  assert.equal(metrics.changedVertexCount, 2);
  assert.equal(metrics.changedCoordinateCount, 3);
  assert.equal(metrics.step, 0.5);
  assert.equal(metrics.triangleCount, 1);
  const d0 = Math.sqrt(2) * Math.fround(0.2);
  const d2 = Math.abs(Math.fround(0.6) - 0.5);
  assert.ok(Math.abs(metrics.maxUvDisplacement - Math.max(d0, d2)) < 1e-12);
  assert.ok(Math.abs(metrics.meanUvDisplacement - (d0 + d2) / 3) < 1e-12);
});

void test("AU4 (introduced degenerate triangles): coincident-after-snap AND lattice-collinear-after-snap triangles are counted; an already-degenerate source triangle is not 'introduced'", () => {
  // step 0.5. Triangle A: three distinct sub-step points all snapping to (0,0) -> coincident. Introduced.
  // Triangle B: non-degenerate source that snaps onto a lattice line -> collinear. Introduced.
  // Triangle C: exactly degenerate in the source (all equal) -> source-degenerate, NOT introduced.
  // Triangle D: stays a genuine triangle after snapping -> neither.
  const texcoords = new Float32Array([
    0.1, 0.1, 0.2, 0.1, 0.1, 0.2, // A: vertices 0,1,2
    0.0, 0.0, 0.6, 0.55, 1.0, 1.0, // B: vertices 3,4,5
    0.7, 0.7, 0.7, 0.7, 0.7, 0.7, // C: vertices 6,7,8
    0.0, 0.0, 1.0, 0.0, 0.0, 1.0, // D: vertices 9,10,11
  ]);
  const indices = new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const outcome = quantizeTexcoords({ set: 0, texcoords, indices, step: 0.5, resourceBudget: AMPLE_BUDGET });
  assert.equal(outcome.kind, "SUCCESS");
  if (outcome.kind !== "SUCCESS") throw new Error("unreachable");
  assert.equal(outcome.result.metrics.triangleCount, 4);
  assert.equal(outcome.result.metrics.sourceUvDegenerateTriangleCount, 1, "only C is degenerate in the source");
  assert.equal(outcome.result.metrics.introducedUvDegenerateTriangleCount, 2, "A (coincident) and B (collinear on the lattice) were introduced; C was not");
});

void test("AU5 (fail closed): invalid step/set/shape/indices, non-finite values and an over-fine grid are rejected without partial output", () => {
  const base = { set: 0, texcoords: new Float32Array([0.1, 0.2, 0.3, 0.4]), indices: new Uint32Array(0), step: 0.25, resourceBudget: AMPLE_BUDGET };
  for (const step of [0, -0.25, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(quantizeTexcoords({ ...base, step }).kind, "INVALID_REQUEST", `step=${String(step)}`);
  }
  for (const set of [-1, 1.5, TEXCOORD_QUANTIZATION_MAX_SET_INDEX + 1, Number.NaN]) {
    assert.equal(quantizeTexcoords({ ...base, set }).kind, "INVALID_REQUEST", `set=${String(set)}`);
  }
  assert.equal(quantizeTexcoords({ ...base, texcoords: new Float32Array(3) }).kind, "INVALID_REQUEST", "length must be a multiple of 2");
  assert.equal(quantizeTexcoords({ ...base, indices: new Uint32Array([0, 1]) }).kind, "INVALID_REQUEST", "indices length must be a multiple of 3");
  assert.equal(quantizeTexcoords({ ...base, indices: new Uint32Array([0, 1, 2]) }).kind, "INVALID_REQUEST", "index out of range");
  const nonFinite = quantizeTexcoords({ ...base, texcoords: new Float32Array([0.1, Number.NaN, 0.3, Number.POSITIVE_INFINITY]) });
  assert.equal(nonFinite.kind, "INVALID_VALUES");
  if (nonFinite.kind !== "INVALID_VALUES") throw new Error("unreachable");
  assert.equal(nonFinite.nonFiniteVertexCount, 2);
  const tooFine = quantizeTexcoords({ ...base, texcoords: new Float32Array([1_000, 0, 0, 0]), step: 1_000 / (TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO + 1) });
  assert.equal(tooFine.kind, "INVALID_REQUEST");
});

void test("AU6 (budget ordering): over-budget is RESOURCE_LIMIT decided before any value scan; determinism and source immutability hold", () => {
  const texcoords = new Float32Array([0.1, 0.2, Number.NaN, 0.4, 0.5, 0.6]);
  const indices = new Uint32Array([0, 1, 2]);
  assert.equal(quantizeTexcoords({ set: 0, texcoords, indices, step: 0.25, resourceBudget: { ...AMPLE_BUDGET, maxVertexCount: 2 } }).kind, "RESOURCE_LIMIT");
  assert.equal(quantizeTexcoords({ set: 0, texcoords, indices, step: 0.25, resourceBudget: { ...AMPLE_BUDGET, maxIndexCount: 2 } }).kind, "RESOURCE_LIMIT");
  assert.equal(quantizeTexcoords({ set: 0, texcoords, indices, step: 0.25, resourceBudget: { ...AMPLE_BUDGET, maxScalarCount: 5 } }).kind, "RESOURCE_LIMIT");
  assert.equal(quantizeTexcoords({ set: 0, texcoords, indices, step: 0.25, resourceBudget: { ...AMPLE_BUDGET, maxOutputBufferBytes: 23 } }).kind, "RESOURCE_LIMIT");

  const clean = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
  const before = sha256(clean);
  const first = quantizeTexcoords({ set: 0, texcoords: clean, indices, step: 0.125, resourceBudget: AMPLE_BUDGET });
  const second = quantizeTexcoords({ set: 0, texcoords: clean, indices, step: 0.125, resourceBudget: AMPLE_BUDGET });
  assert.equal(first.kind, "SUCCESS");
  assert.equal(second.kind, "SUCCESS");
  if (first.kind !== "SUCCESS" || second.kind !== "SUCCESS") throw new Error("unreachable");
  assert.equal(sha256(first.result.texcoords), sha256(second.result.texcoords));
  assert.deepEqual(first.result.metrics, second.result.metrics);
  assert.equal(sha256(clean), before, "the source buffer is byte-identical after quantization");
});

// ---------------------------------------------------------------------------
// Domain classification
// ---------------------------------------------------------------------------

void test("AD1 (domain classifier): NORMAL and TEXCOORD_n are admitted; POSITION/TANGENT/COLOR_n/JOINTS_n/WEIGHTS_n/custom/unknown/out-of-bound are NOT admitted with a stable category", () => {
  assert.deepEqual(classifyGeometryAttributeDomain("NORMAL"), { kind: "ADMITTED_NORMAL" });
  assert.deepEqual(classifyGeometryAttributeDomain("TEXCOORD_0"), { kind: "ADMITTED_TEXCOORD", set: 0 });
  assert.deepEqual(classifyGeometryAttributeDomain("TEXCOORD_12"), { kind: "ADMITTED_TEXCOORD", set: 12 });
  const expectations: readonly (readonly [string, string])[] = [
    ["POSITION", "POSITION_OWNED_BY_POSITION_QUANTIZER"],
    ["TANGENT", "TANGENT_NEVER_QUANTIZED"],
    ["COLOR_0", "COLOR_PRESERVED"],
    ["COLOR_3", "COLOR_PRESERVED"],
    ["JOINTS_0", "SKIN_JOINTS_WEIGHTS"],
    ["WEIGHTS_1", "SKIN_JOINTS_WEIGHTS"],
    ["_BATCHID", "CUSTOM_OR_UNKNOWN"],
    ["SOMETHING_ELSE", "CUSTOM_OR_UNKNOWN"],
    ["TEXCOORD_01", "CUSTOM_OR_UNKNOWN"],
    ["TEXCOORD_", "CUSTOM_OR_UNKNOWN"],
    [`TEXCOORD_${String(TEXCOORD_QUANTIZATION_MAX_SET_INDEX + 1)}`, "CUSTOM_OR_UNKNOWN"],
    ["normal", "CUSTOM_OR_UNKNOWN"],
  ];
  for (const [semantic, category] of expectations) {
    const classification = classifyGeometryAttributeDomain(semantic);
    assert.equal(classification.kind, "NOT_ADMITTED", semantic);
    if (classification.kind !== "NOT_ADMITTED") throw new Error("unreachable");
    assert.equal(classification.category, category, semantic);
    assert.ok(classification.reason.length > 0);
  }
});

// ---------------------------------------------------------------------------
// Configuration validation
// ---------------------------------------------------------------------------

void test("AV1 (policy validation): closed keys, explicit sets in canonical strictly-ascending form, no coercion", () => {
  assert.equal(findNormalQuantizationPolicyInvalidity({ kind: "NONE" }), undefined);
  assert.equal(findNormalQuantizationPolicyInvalidity({ kind: "QUANTIZE", levels: 8 }), undefined);
  assert.notEqual(findNormalQuantizationPolicyInvalidity({ kind: "NONE", levels: 8 } as never), undefined);
  assert.notEqual(findNormalQuantizationPolicyInvalidity({ kind: "QUANTIZE", levels: "8" } as never), undefined);
  assert.notEqual(findNormalQuantizationPolicyInvalidity({ kind: "OTHER" } as never), undefined);
  assert.notEqual(findNormalQuantizationPolicyInvalidity(null as never), undefined);

  assert.equal(findTexcoordQuantizationPolicyInvalidity({ kind: "NONE" }), undefined);
  assert.equal(findTexcoordQuantizationPolicyInvalidity({ kind: "QUANTIZE", step: 0.25, sets: [0, 2] }), undefined);
  assert.notEqual(findTexcoordQuantizationPolicyInvalidity({ kind: "NONE", step: 0.25 } as never), undefined);
  assert.notEqual(findTexcoordQuantizationPolicyInvalidity({ kind: "QUANTIZE", step: 0.25, sets: [], } as never), undefined, "an empty selection is invalid (use NONE)");
  assert.notEqual(findTexcoordQuantizationPolicyInvalidity({ kind: "QUANTIZE", step: 0, sets: [0] }), undefined);
  assert.notEqual(findTexcoordQuantizationPolicyInvalidity({ kind: "QUANTIZE", step: 0.25, sets: [0], extra: true } as never), undefined);
  for (const sets of [[1, 0], [0, 0], [-1], [0.5], ["0"], [TEXCOORD_QUANTIZATION_MAX_SET_INDEX + 1], "0", null, undefined]) {
    assert.notEqual(findTexcoordSetsInvalidity(sets), undefined, `sets=${JSON.stringify(sets)}`);
  }
});

void test("AV2 (parameters + budget validation)", () => {
  assert.equal(findResolvedGeometryAttributeParametersInvalidity(parameters()), undefined);
  assert.notEqual(findResolvedGeometryAttributeParametersInvalidity(parameters({ intent: "PRECISION_SUPER" as never })), undefined);
  assert.notEqual(findResolvedGeometryAttributeParametersInvalidity(parameters({ parametersVersion: "rsp6g.other" as never })), undefined);
  assert.equal(findGeometryAttributeResourceBudgetInvalidity(AMPLE_BUDGET), undefined);
  for (const field of ["maxVertexCount", "maxIndexCount", "maxTexcoordSetCount", "maxScalarCount", "maxOutputBufferBytes"] as const) {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "4" as never]) {
      assert.notEqual(findGeometryAttributeResourceBudgetInvalidity({ ...AMPLE_BUDGET, [field]: bad }), undefined, `${field}=${String(bad)}`);
    }
  }
});

// ---------------------------------------------------------------------------
// Candidate assembly
// ---------------------------------------------------------------------------

const CANDIDATE_NORMALS = SIX_NORMALS;
const CANDIDATE_UV0 = new Float32Array([0.1, 0.1, 0.9, 0.1, 0.1, 0.9, 0.4, 0.4, 0.6, 0.6, 0.11, 0.87]);
const CANDIDATE_UV1 = new Float32Array([0.02, 0.02, 0.98, 0.02, 0.02, 0.98, 0.5, 0.5, 0.51, 0.51, 0.3, 0.3]);
const CANDIDATE_INDICES = new Uint32Array([0, 1, 2, 3, 4, 5]);

function candidateRequest(params: ResolvedGeometryAttributeParameters, overrides: Record<string, unknown> = {}) {
  return {
    identity: IDENTITY,
    logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
    vertexCount: 6,
    indices: CANDIDATE_INDICES,
    normals: CANDIDATE_NORMALS,
    texcoordSets: [
      { set: 0, values: CANDIDATE_UV0 },
      { set: 1, values: CANDIDATE_UV1 },
    ],
    parameters: params,
    resourceBudget: AMPLE_BUDGET,
    ...overrides,
  };
}

void test("AC1 (NONE/NONE): an explicit no-op yields a GENERATED candidate with no normal and no sets, identity passed through unchanged", () => {
  const outcome = createGeometryAttributeCandidate(candidateRequest(parameters()));
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.candidateVersion, GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION);
  assert.equal(outcome.candidate.logicalOutputIdentity, LOGICAL_OUTPUT_IDENTITY);
  assert.deepEqual(outcome.candidate.identity, IDENTITY);
  assert.equal(outcome.candidate.normal, undefined);
  assert.deepEqual(outcome.candidate.texcoordSets, []);
  assert.equal(outcome.candidate.quantizer.implementationCapability, GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY);
  assert.equal(outcome.candidate.quantizer.implementationVersion, RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION);
});

void test("AC2 (pure NORMAL): only NORMAL is quantized; the UV sets are neither read into the result nor changed", () => {
  const before0 = sha256(CANDIDATE_UV0);
  const outcome = createGeometryAttributeCandidate(candidateRequest(parameters({ normal: normalPolicy(4) })));
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.ok(outcome.candidate.normal !== undefined);
  assert.equal(outcome.candidate.normal?.metrics.levels, 4);
  assert.deepEqual(outcome.candidate.texcoordSets, []);
  assert.equal(sha256(CANDIDATE_UV0), before0);
});

void test("AC3 (pure UV, explicit selection): only the selected sets are quantized, in strictly ascending order; an unselected set is untouched", () => {
  const before1 = sha256(CANDIDATE_UV1);
  const outcome = createGeometryAttributeCandidate(candidateRequest(parameters({ texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0] } })));
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(outcome.candidate.normal, undefined);
  assert.deepEqual(outcome.candidate.texcoordSets.map((entry) => entry.set), [0]);
  assert.equal(outcome.candidate.texcoordSets[0]?.metrics.step, 0.25);
  assert.equal(sha256(CANDIDATE_UV1), before1, "TEXCOORD_1 was never selected, so it is byte-unchanged");

  const both = createGeometryAttributeCandidate(candidateRequest(parameters({ texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0, 1] } })));
  assert.equal(both.kind, "GENERATED");
  if (both.kind !== "GENERATED") throw new Error("unreachable");
  assert.deepEqual(both.candidate.texcoordSets.map((entry) => entry.set), [0, 1]);
});

void test("AC4 (NORMAL + UV together, deterministic)", () => {
  const params = parameters({ normal: normalPolicy(8), texcoord: { kind: "QUANTIZE", step: 0.125, sets: [0, 1] } });
  const first = createGeometryAttributeCandidate(candidateRequest(params));
  const second = createGeometryAttributeCandidate(candidateRequest(params));
  assert.equal(first.kind, "GENERATED");
  assert.equal(second.kind, "GENERATED");
  if (first.kind !== "GENERATED" || second.kind !== "GENERATED") throw new Error("unreachable");
  assert.equal(sha256(first.candidate.normal?.values as Float32Array), sha256(second.candidate.normal?.values as Float32Array));
  for (let i = 0; i < 2; i++) {
    assert.equal(sha256(first.candidate.texcoordSets[i]?.values as Float32Array), sha256(second.candidate.texcoordSets[i]?.values as Float32Array));
  }
});

void test("AC5 (unavailable inputs): a requested NORMAL/TEXCOORD_n the caller could not supply is ATTRIBUTE_UNAVAILABLE, never silently skipped", () => {
  const missingNormal = createGeometryAttributeCandidate(candidateRequest(parameters({ normal: normalPolicy(4) }), { normals: undefined }));
  assert.equal(missingNormal.kind, "ATTRIBUTE_UNAVAILABLE");
  if (missingNormal.kind !== "ATTRIBUTE_UNAVAILABLE") throw new Error("unreachable");
  assert.equal(missingNormal.semantic, "NORMAL");
  const missingSet = createGeometryAttributeCandidate(candidateRequest(parameters({ texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0, 3] } })));
  assert.equal(missingSet.kind, "ATTRIBUTE_UNAVAILABLE");
  if (missingSet.kind !== "ATTRIBUTE_UNAVAILABLE") throw new Error("unreachable");
  assert.equal(missingSet.semantic, "TEXCOORD_3");
});

void test("AC6 (fail closed): count mismatches, duplicate sets, unusable NORMAL values and budget overruns never yield a candidate", () => {
  assert.equal(createGeometryAttributeCandidate(candidateRequest(parameters({ normal: normalPolicy(4) }), { normals: new Float32Array(15) })).kind, "INVALID_REQUEST");
  assert.equal(createGeometryAttributeCandidate(candidateRequest(parameters({ texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0] } }), { texcoordSets: [{ set: 0, values: new Float32Array(10) }] })).kind, "INVALID_REQUEST");
  assert.equal(
    createGeometryAttributeCandidate(candidateRequest(parameters({ texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0] } }), { texcoordSets: [{ set: 0, values: CANDIDATE_UV0 }, { set: 0, values: CANDIDATE_UV0 }] })).kind,
    "INVALID_REQUEST",
  );
  const zeroNormal = createGeometryAttributeCandidate(candidateRequest(parameters({ normal: normalPolicy(4) }), { normals: new Float32Array(18) }));
  assert.equal(zeroNormal.kind, "INVALID_VALUES");
  if (zeroNormal.kind !== "INVALID_VALUES") throw new Error("unreachable");
  assert.equal(zeroNormal.semantic, "NORMAL");
  assert.equal(zeroNormal.zeroNormalCount, 6);
  const params = parameters({ normal: normalPolicy(4), texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0, 1] } });
  assert.equal(createGeometryAttributeCandidate(candidateRequest(params, { resourceBudget: { ...AMPLE_BUDGET, maxTexcoordSetCount: 1 } })).kind, "RESOURCE_LIMIT");
  // 6 * (3 + 2 + 2) = 42 scalars in total: the COMBINED scalar budget is what matters, not any single buffer.
  assert.equal(createGeometryAttributeCandidate(candidateRequest(params, { resourceBudget: { ...AMPLE_BUDGET, maxScalarCount: 41 } })).kind, "RESOURCE_LIMIT");
  assert.equal(createGeometryAttributeCandidate(candidateRequest(params, { resourceBudget: { ...AMPLE_BUDGET, maxOutputBufferBytes: 167 } })).kind, "RESOURCE_LIMIT");
  assert.equal(createGeometryAttributeCandidate(candidateRequest(params, { vertexCount: 1.5 })).kind, "INVALID_REQUEST");
  assert.equal(createGeometryAttributeCandidate(candidateRequest(parameters({ intent: "PRECISION_X" as never }))).kind, "INVALID_REQUEST");
});
