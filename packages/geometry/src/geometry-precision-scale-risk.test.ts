/**
 * RSP-6G-D CORR1 test group S: the mesh-local position-precision SCALE-RISK
 * evidence (`geometry-precision-scale-risk.ts`).
 *
 * Every scale below is a clearly labelled `TEST_ONLY_` value that exists only to
 * exercise the mechanics: no calibrated number is involved and nothing here
 * decides whether a scaled asset looks right.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { IDENTITY_MATRIX, trsToMat4, type Vec3 } from "./matrix-utils.ts";
import {
  GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
  MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE,
  MESH_LOCAL_PRECISION_SCALE_EVIDENCE_AVAILABILITIES,
  MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS,
  MESH_LOCAL_PRECISION_SCALE_STATUSES,
  MESH_LOCAL_SCALE_CONTEXT_KINDS,
  buildMeshLocalPrecisionScaleEvidence,
  type GeometryMeshLocalPrecisionScaleEvidence,
  type GeometryOccurrenceTransform,
  type GeometryResolvedPositionPolicy,
} from "./index.ts";

const TEST_ONLY_STEP = 0.02;
const QUANTIZE: GeometryResolvedPositionPolicy = { policy: "QUANTIZE", step: TEST_ONLY_STEP };
const NONE: GeometryResolvedPositionPolicy = { policy: "NONE" };

/** An occurrence whose WORLD matrix has the given axis scales (plus an optional rotation about Z and translation, which must never matter). */
function occurrence(id: string, scale: readonly [number, number, number], rotationDegrees = 0, translation: Vec3 = [0, 0, 0]): GeometryOccurrenceTransform {
  const half = (rotationDegrees * Math.PI) / 360;
  return { occurrenceId: id, localMatrix: IDENTITY_MATRIX, worldMatrix: trsToMat4(translation, [0, 0, Math.sin(half), Math.cos(half)], scale) };
}

function evidenceOf(occurrences: readonly GeometryOccurrenceTransform[] | undefined, position: GeometryResolvedPositionPolicy = QUANTIZE): GeometryMeshLocalPrecisionScaleEvidence {
  return buildMeshLocalPrecisionScaleEvidence({ position, occurrences });
}

function reviewReasons(evidence: GeometryMeshLocalPrecisionScaleEvidence): readonly string[] {
  return evidence.diagnostics.flatMap((diagnostic) => diagnostic.reasons);
}

void test("S1: the vocabulary is closed and versioned, and the review diagnostic has its required name", () => {
  assert.equal(GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION, "rsp6g.meshLocalPrecisionScaleEvidence.v1");
  assert.deepEqual([...MESH_LOCAL_PRECISION_SCALE_STATUSES], [
    "NO_POSITION_QUANTIZATION_REQUESTED",
    "SCALE_MEASURED_UNIT",
    "NON_UNIT_SCALE_MEASURED",
    "MULTIPLE_SCALE_CONTEXTS_MEASURED",
    "SCALE_NOT_MEASURED",
    "REVIEW_REQUIRED",
  ]);
  assert.deepEqual([...MESH_LOCAL_PRECISION_SCALE_EVIDENCE_AVAILABILITIES], ["MEASURED", "PARTIAL", "NOT_MEASURED", "NOT_APPLICABLE"]);
  assert.deepEqual([...MESH_LOCAL_SCALE_CONTEXT_KINDS], ["UNIT", "UNIFORM_ENLARGED", "UNIFORM_REDUCED", "NON_UNIFORM"]);
  assert.equal(MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE, "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED");
  assert.equal(new Set(MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS).size, MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS.length);
});

void test("S2: no position quantization requested -> no risk, whatever the scales are (and nothing is classified)", () => {
  for (const occurrences of [undefined, [], [occurrence("a", [1, 1, 1])], [occurrence("a", [8, 8, 8]), occurrence("b", [1, 4, 0.25])]]) {
    const evidence = evidenceOf(occurrences, NONE);
    assert.equal(evidence.status, "NO_POSITION_QUANTIZATION_REQUESTED");
    assert.equal(evidence.positionPrecisionRequested, false);
    assert.equal(evidence.localPositionStep, null);
    assert.equal(evidence.scaleEvidence, "NOT_APPLICABLE");
    assert.deepEqual(evidence.contexts, []);
    assert.equal(evidence.worldStep, null);
    assert.deepEqual(evidence.diagnostics, []);
    assert.equal(evidence.identityScaleOnly, null);
    assert.equal(evidence.uniformScaleOnly, null);
    assert.equal(evidence.distinctScaleContextCount, null);
    assert.equal(evidence.multipleScaleContextsOnSameGeometry, null);
    assert.equal(evidence.occurrenceCount, occurrences === undefined ? null : occurrences.length);
  }
});

void test("S3: identity scale -> measured, unit, benign (rotation and translation are not scale)", () => {
  const evidence = evidenceOf([occurrence("only", [1, 1, 1])]);
  assert.equal(evidence.status, "SCALE_MEASURED_UNIT");
  assert.equal(evidence.positionPrecisionRequested, true);
  assert.equal(evidence.localPositionStep, TEST_ONLY_STEP);
  assert.equal(evidence.scaleEvidence, "MEASURED");
  assert.equal(evidence.occurrenceCount, 1);
  assert.equal(evidence.measuredOccurrenceCount, 1);
  assert.equal(evidence.unmeasuredOccurrenceCount, 0);
  assert.equal(evidence.degenerateOccurrenceCount, 0);
  assert.equal(evidence.identityScaleOnly, true);
  assert.equal(evidence.uniformScaleOnly, true);
  assert.equal(evidence.distinctScaleContextCount, 1);
  assert.equal(evidence.multipleScaleContextsOnSameGeometry, false);
  assert.deepEqual(evidence.diagnostics, []);
  assert.equal(evidence.contexts.length, 1);
  assert.equal(evidence.contexts[0]?.kind, "UNIT");
  assert.deepEqual(evidence.worldStep, { minAmplification: 1, maxAmplification: 1, minWorldStep: TEST_ONLY_STEP, maxWorldStep: TEST_ONLY_STEP, maxAnisotropyRatio: 1 });
  // Several identity-scale occurrences that differ only by rotation / translation are ONE unit context.
  const rotated = evidenceOf([occurrence("a", [1, 1, 1]), occurrence("b", [1, 1, 1], 37, [5, -3, 2]), occurrence("c", [1, 1, 1], 90, [0, 100, 0])]);
  assert.equal(rotated.status, "SCALE_MEASURED_UNIT");
  assert.equal(rotated.contexts.length, 1);
  assert.equal(rotated.contexts[0]?.occurrenceCount, 3);
  assert.deepEqual(rotated.diagnostics, []);
});

void test("S4: uniform enlargement -> non-unit scale measured, the world-space step increases, review diagnostic", () => {
  const identity = evidenceOf([occurrence("i", [1, 1, 1])]);
  const enlarged = evidenceOf([occurrence("e", [8, 8, 8], 20, [1, 2, 3])]);
  assert.equal(enlarged.status, "NON_UNIT_SCALE_MEASURED");
  assert.equal(enlarged.identityScaleOnly, false);
  assert.equal(enlarged.uniformScaleOnly, true);
  assert.equal(enlarged.contexts[0]?.kind, "UNIFORM_ENLARGED");
  assert.deepEqual(enlarged.contexts[0]?.axisScales, [8, 8, 8]);
  assert.deepEqual(enlarged.contexts[0]?.worldStepPerAxis, [0.16, 0.16, 0.16]);
  assert.equal(enlarged.worldStep?.maxAmplification, 8);
  assert.equal(enlarged.worldStep?.minAmplification, 8);
  assert.ok((enlarged.worldStep?.maxWorldStep ?? 0) > (identity.worldStep?.maxWorldStep ?? Infinity), "the effective world-space step increases");
  assert.deepEqual(reviewReasons(enlarged), ["NON_UNIT_SCALE_CONTEXT"]);
  assert.equal(enlarged.diagnostics.length, 1);
  assert.equal(enlarged.diagnostics[0]?.code, "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED");
});

void test("S5: uniform reduction -> non-unit scale measured, the world-space step decreases (still not the calibrated identity context)", () => {
  const identity = evidenceOf([occurrence("i", [1, 1, 1])]);
  const reduced = evidenceOf([occurrence("r", [0.125, 0.125, 0.125])]);
  assert.equal(reduced.status, "NON_UNIT_SCALE_MEASURED");
  assert.equal(reduced.contexts[0]?.kind, "UNIFORM_REDUCED");
  assert.equal(reduced.worldStep?.maxAmplification, 0.125);
  assert.ok((reduced.worldStep?.maxWorldStep ?? Infinity) < (identity.worldStep?.maxWorldStep ?? 0), "the effective world-space step decreases");
  assert.deepEqual(reviewReasons(reduced), ["NON_UNIT_SCALE_CONTEXT"]);
});

void test("S6: non-uniform scale -> anisotropic risk is represented", () => {
  const evidence = evidenceOf([occurrence("n", [1, 4, 0.25], 45)]);
  assert.equal(evidence.status, "NON_UNIT_SCALE_MEASURED");
  assert.equal(evidence.uniformScaleOnly, false);
  assert.equal(evidence.identityScaleOnly, false);
  const context = evidence.contexts[0];
  assert.equal(context?.kind, "NON_UNIFORM");
  assert.deepEqual(context?.axisScales, [1, 4, 0.25]);
  assert.deepEqual(context?.worldStepPerAxis, [0.02, 0.08, 0.005]);
  assert.equal(context?.anisotropyRatio, 16);
  assert.equal(context?.minAmplification, 0.25);
  assert.equal(context?.maxAmplification, 4);
  assert.deepEqual(evidence.worldStep, { minAmplification: 0.25, maxAmplification: 4, minWorldStep: 0.005, maxWorldStep: 0.08, maxAnisotropyRatio: 16 });
  assert.deepEqual(reviewReasons(evidence), ["NON_UNIT_SCALE_CONTEXT", "NON_UNIFORM_SCALE_CONTEXT"]);
});

void test("S7: the same geometry under different instance scales -> varying-scale evidence, independent of the occurrence order", () => {
  const a = occurrence("identity", [1, 1, 1]);
  const b = occurrence("enlarged", [8, 8, 8], 15);
  const c = occurrence("anisotropic", [1, 4, 0.25], 60);
  const d = occurrence("enlarged-again", [8, 8, 8], 75, [9, 9, 9]);
  const evidence = evidenceOf([b, a, d, c]);
  assert.equal(evidence.status, "MULTIPLE_SCALE_CONTEXTS_MEASURED");
  assert.equal(evidence.multipleScaleContextsOnSameGeometry, true);
  assert.equal(evidence.distinctScaleContextCount, 3);
  assert.equal(evidence.occurrenceCount, 4);
  assert.deepEqual(evidence.contexts.map((context) => [context.kind, context.occurrenceCount]), [["UNIT", 1], ["NON_UNIFORM", 1], ["UNIFORM_ENLARGED", 2]], "axis-scale lexicographic order");
  assert.deepEqual(evidence.worldStep, { minAmplification: 0.25, maxAmplification: 8, minWorldStep: 0.005, maxWorldStep: 0.16, maxAnisotropyRatio: 16 });
  assert.deepEqual(reviewReasons(evidence), ["NON_UNIT_SCALE_CONTEXT", "NON_UNIFORM_SCALE_CONTEXT", "MULTIPLE_SCALE_CONTEXTS"]);
  // Any permutation of the same occurrences gives exactly the same evidence.
  const permutations: readonly (readonly GeometryOccurrenceTransform[])[] = [[a, b, c, d], [d, c, b, a], [c, a, d, b], [b, d, a, c]];
  for (const permutation of permutations) assert.deepEqual(evidenceOf(permutation), evidence);
  // Occurrences within the shared relative tolerance are ONE context; clearly different scales are not.
  assert.equal(evidenceOf([occurrence("p", [8, 8, 8]), occurrence("q", [8.004, 8.004, 8.004])]).distinctScaleContextCount, 1);
  assert.equal(evidenceOf([occurrence("p", [8, 8, 8]), occurrence("q", [8.5, 8.5, 8.5])]).distinctScaleContextCount, 2);
  // Two unit-scale occurrences that differ only by rotation never become "multiple scales".
  assert.equal(evidenceOf([occurrence("p", [1, 1, 1], 0), occurrence("q", [1, 1, 1], 120)]).status, "SCALE_MEASURED_UNIT");
});

void test("S8: scale unavailable -> NOT_MEASURED review evidence, never guessed as unit, never zero", () => {
  const absent = evidenceOf(undefined);
  assert.equal(absent.status, "SCALE_NOT_MEASURED");
  assert.equal(absent.scaleEvidence, "NOT_MEASURED");
  assert.equal(absent.occurrenceCount, null);
  assert.equal(absent.measuredOccurrenceCount, null);
  assert.equal(absent.identityScaleOnly, null);
  assert.equal(absent.uniformScaleOnly, null);
  assert.equal(absent.distinctScaleContextCount, null);
  assert.equal(absent.multipleScaleContextsOnSameGeometry, null);
  assert.equal(absent.worldStep, null);
  assert.deepEqual(absent.contexts, []);
  assert.deepEqual(reviewReasons(absent), ["SCALE_EVIDENCE_NOT_MEASURED"]);
  assert.equal(absent.diagnostics[0]?.maxWorldStep, null);

  const empty = evidenceOf([]);
  assert.equal(empty.status, "SCALE_NOT_MEASURED");
  assert.equal(empty.occurrenceCount, 0);
  assert.deepEqual(reviewReasons(empty), ["SCALE_EVIDENCE_NOT_MEASURED"]);

  // The LOCAL matrix is never a substitute: a scaled local matrix without a world matrix is unmeasured; a local-identity node under a scaled parent is measured BY ITS WORLD matrix.
  const localOnly: GeometryOccurrenceTransform = { occurrenceId: "local-only", localMatrix: trsToMat4([0, 0, 0], [0, 0, 0, 1], [5, 5, 5]) };
  const localOnlyEvidence = evidenceOf([localOnly]);
  assert.equal(localOnlyEvidence.status, "SCALE_NOT_MEASURED");
  assert.equal(localOnlyEvidence.unmeasuredOccurrenceCount, 1);
  const identityUnderScaledParent: GeometryOccurrenceTransform = { occurrenceId: "child", localMatrix: IDENTITY_MATRIX, worldMatrix: trsToMat4([0, 0, 0], [0, 0, 0, 1], [5, 5, 5]) };
  const underParent = evidenceOf([identityUnderScaledParent]);
  assert.equal(underParent.status, "NON_UNIT_SCALE_MEASURED");
  assert.equal(underParent.worldStep?.maxAmplification, 5);

  // An invalid world matrix (wrong length, non-finite) is unmeasured, not identity.
  for (const bad of [[1, 0, 0], new Array<number>(16).fill(Number.NaN), [...IDENTITY_MATRIX.slice(0, 15), Number.POSITIVE_INFINITY]]) {
    const evidence = evidenceOf([{ occurrenceId: "bad", localMatrix: IDENTITY_MATRIX, worldMatrix: bad }]);
    assert.equal(evidence.status, "SCALE_NOT_MEASURED");
    assert.equal(evidence.measuredOccurrenceCount, 0);
    assert.equal(evidence.unmeasuredOccurrenceCount, 1);
  }
});

void test("S9: partially measured and degenerate evidence is REVIEW_REQUIRED, and what is not determined stays null", () => {
  const unit = occurrence("unit", [1, 1, 1]);
  const missing: GeometryOccurrenceTransform = { occurrenceId: "missing", localMatrix: IDENTITY_MATRIX };
  const partial = evidenceOf([unit, missing]);
  assert.equal(partial.status, "REVIEW_REQUIRED");
  assert.equal(partial.scaleEvidence, "PARTIAL");
  assert.equal(partial.measuredOccurrenceCount, 1);
  assert.equal(partial.unmeasuredOccurrenceCount, 1);
  assert.equal(partial.identityScaleOnly, null, "one measured unit occurrence does not prove identity scale when another is unmeasured");
  assert.equal(partial.uniformScaleOnly, null);
  assert.equal(partial.multipleScaleContextsOnSameGeometry, null);
  assert.equal(partial.distinctScaleContextCount, 1);
  assert.deepEqual(reviewReasons(partial), ["SCALE_EVIDENCE_PARTIAL"]);

  const partialNonUnit = evidenceOf([occurrence("big", [8, 8, 8]), missing]);
  assert.equal(partialNonUnit.status, "REVIEW_REQUIRED");
  assert.equal(partialNonUnit.identityScaleOnly, false, "a measured non-unit occurrence is decisive even when another is unmeasured");
  assert.deepEqual(reviewReasons(partialNonUnit), ["SCALE_EVIDENCE_PARTIAL", "NON_UNIT_SCALE_CONTEXT"]);

  const collapsed: GeometryOccurrenceTransform = { occurrenceId: "flat", localMatrix: IDENTITY_MATRIX, worldMatrix: trsToMat4([0, 0, 0], [0, 0, 0, 1], [1, 0, 1]) };
  const degenerate = evidenceOf([unit, collapsed]);
  assert.equal(degenerate.status, "REVIEW_REQUIRED");
  assert.equal(degenerate.degenerateOccurrenceCount, 1);
  assert.equal(degenerate.measuredOccurrenceCount, 1);
  assert.deepEqual(reviewReasons(degenerate), ["DEGENERATE_SCALE_CONTEXT"]);
  assert.equal(evidenceOf([collapsed]).status, "REVIEW_REQUIRED");
});

void test("S10: the structured diagnostic exists exactly when unit-scale evidence does not prove the request safe", () => {
  const cases: readonly [string, readonly GeometryOccurrenceTransform[] | undefined, GeometryResolvedPositionPolicy, number][] = [
    ["no quantization", [occurrence("a", [9, 9, 9])], NONE, 0],
    ["unit", [occurrence("a", [1, 1, 1])], QUANTIZE, 0],
    ["enlarged", [occurrence("a", [2, 2, 2])], QUANTIZE, 1],
    ["reduced", [occurrence("a", [0.5, 0.5, 0.5])], QUANTIZE, 1],
    ["non-uniform", [occurrence("a", [1, 2, 3])], QUANTIZE, 1],
    ["multiple", [occurrence("a", [1, 1, 1]), occurrence("b", [3, 3, 3])], QUANTIZE, 1],
    ["unavailable", undefined, QUANTIZE, 1],
    ["empty", [], QUANTIZE, 1],
  ];
  for (const [name, occurrences, position, expectedCount] of cases) {
    const evidence = evidenceOf(occurrences, position);
    assert.equal(evidence.diagnostics.length, expectedCount, name);
    for (const diagnostic of evidence.diagnostics) {
      assert.equal(diagnostic.code, "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED");
      assert.equal(diagnostic.localPositionStep, TEST_ONLY_STEP);
      assert.ok(diagnostic.reasons.length > 0);
      assert.ok(diagnostic.detail.length > 0);
      const order = diagnostic.reasons.map((reason) => MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS.indexOf(reason));
      assert.deepEqual(order, [...order].sort((x, y) => x - y), "reasons are in the closed vocabulary order");
    }
  }
  const enlarged = evidenceOf([occurrence("a", [2, 2, 2])]);
  assert.equal(enlarged.diagnostics[0]?.maxWorldStep, 0.04);
});

void test("S11: repeat runs are byte-identical, inputs are not mutated, and the evidence is JSON-equivalent plain data", () => {
  const occurrences: readonly GeometryOccurrenceTransform[] = Object.freeze([occurrence("a", [1, 1, 1]), occurrence("b", [8, 8, 8], 33), occurrence("c", [1, 4, 0.25], 71)].map((entry) => Object.freeze({ ...entry })));
  const before = JSON.stringify(occurrences);
  const first = evidenceOf(occurrences);
  const second = evidenceOf(occurrences);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.deepEqual(JSON.parse(JSON.stringify(first)), first);
  assert.equal(JSON.stringify(occurrences), before, "the occurrences are untouched");
  assert.equal(first.evidenceVersion, GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION);
});

void test("S12: the world-space step grows monotonically with the scale (amplification versus identity is the axis scale)", () => {
  let previous = 0;
  for (const scale of [0.25, 0.5, 1, 2, 4, 8]) {
    const evidence = evidenceOf([occurrence("s", [scale, scale, scale])]);
    const amplification = evidence.worldStep?.maxAmplification ?? Number.NaN;
    assert.equal(amplification, scale);
    const worldStep = evidence.worldStep?.maxWorldStep ?? Number.NaN;
    assert.ok(worldStep > previous, `${String(scale)}: ${String(worldStep)} > ${String(previous)}`);
    assert.equal(worldStep, Number((TEST_ONLY_STEP * scale).toPrecision(9)));
    previous = worldStep;
  }
});

void test("S13: the module is pure and carries no recipe, identity, catalog, ranking or recommendation surface", () => {
  const source = readFileSync(new URL("./geometry-precision-scale-risk.ts", import.meta.url), "utf8");
  const code = source
    .split("\n")
    .filter((line) => !/^\s*(\*|\/\*|\/\/)/.test(line))
    .join("\n");
  assert.equal(/\b(node:|process\.|Date\.now|performance\.now|setTimeout|Math\.random|require\()/.test(code), false, "no I/O, clock or randomness");
  assert.equal(/\b(RecipeHash|ToolchainIdentity|LogicalOutputIdentity|geometryPolicyParameterId|GEOMETRY_POLICY_CATALOG)/.test(code), false, "no recipe, identity or catalog material");
  assert.equal(/\b(recommend|rank|score|bestTier|candidateDisposition|autoStrengthen|autoReject)/i.test(code), false);
  const evidence = evidenceOf([occurrence("a", [8, 8, 8])]);
  assert.equal(/rsp6g\.geometry\./.test(JSON.stringify(evidence)), false, "no catalog parameter id");
  assert.equal(/recommend|rank|score|winner/i.test(JSON.stringify(evidence)), false);
});
