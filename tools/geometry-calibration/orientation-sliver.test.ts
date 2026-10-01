/**
 * Test category: RSP-6G-C (C6) evidence-only orientation-flip and sliver
 * diagnostics. Every mesh is a tiny hand-built fixture; every threshold is a
 * TEST-ONLY diagnostic value. Nothing here exercises a gate.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { geometry } from "./built-packages.ts";
import { canonicalJsonStringify } from "./canonical-json.ts";
import {
  HARNESS_ZERO_AREA_EPSILON,
  ORIENTATION_SLIVER_EVIDENCE_STATEMENT,
  ORIENTATION_SLIVER_EVIDENCE_VERSION,
  TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD,
  classifyTriangle,
  compareSliverTransitionsByIndex,
  detectOrientationFlipsAgainstSourceVertexNormals,
  detectOrientationFlipsBySharedIndexStream,
  summarizeTriangleQuality,
} from "./orientation-sliver.ts";

/** An octahedron: 6 vertices, 8 outward-wound triangles of equal area. */
const OCTA_POSITIONS = new Float32Array([1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 1, 0, 0, -1]);
const OCTA_INDICES = new Uint32Array([0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]);

const rewound = (indices: Uint32Array, triangle: number): Uint32Array => {
  const copy = new Uint32Array(indices);
  const a = copy[triangle * 3 + 1] ?? 0;
  copy[triangle * 3 + 1] = copy[triangle * 3 + 2] ?? 0;
  copy[triangle * 3 + 2] = a;
  return copy;
};

void test("OS1 a healthy triangle is HEALTHY with a high quality", () => {
  const result = classifyTriangle([0, 0, 0, 1, 0, 0, 0, 1, 0], 0, 1, 2);
  assert.equal(result.triangleClass, "HEALTHY");
  assert.equal(result.reason, "HEALTHY");
  assert.ok(result.quality > 0.5 && result.quality <= 1, `quality ${String(result.quality)}`);
  assert.ok(result.area > HARNESS_ZERO_AREA_EPSILON);
});

void test("OS2 a near-degenerate needle is a NEAR_SLIVER (non-zero area above the production epsilon)", () => {
  const result = classifyTriangle([0, 0, 0, 1, 0, 0, 0.5, 0.001, 0], 0, 1, 2);
  assert.equal(result.triangleClass, "NEAR_SLIVER");
  assert.equal(result.reason, "QUALITY_BELOW_THRESHOLD");
  assert.ok(result.area > HARNESS_ZERO_AREA_EPSILON);
  assert.ok(result.quality > 0 && result.quality < TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD);
});

void test("OS3 exact degenerate triangles are EXACT_DEGENERATE with three distinct reasons, never NEAR_SLIVER", () => {
  const repeated = classifyTriangle([0, 0, 0, 1, 0, 0, 0, 1, 0], 0, 1, 1);
  const collinear = classifyTriangle([0, 0, 0, 1, 0, 0, 2, 0, 0], 0, 1, 2);
  const nonFinite = classifyTriangle([0, 0, 0, 1, 0, 0, Number.NaN, 1, 0], 0, 1, 2);
  assert.deepEqual([repeated.triangleClass, repeated.reason], ["EXACT_DEGENERATE", "REPEATED_VERTEX_INDEX"]);
  assert.deepEqual([collinear.triangleClass, collinear.reason], ["EXACT_DEGENERATE", "EXACT_ZERO_AREA"]);
  assert.deepEqual([nonFinite.triangleClass, nonFinite.reason], ["EXACT_DEGENERATE", "NON_FINITE_POSITION"]);
  for (const result of [repeated, collinear, nonFinite]) assert.equal(result.area, 0);
});

void test("OS4 a non-zero area below the production epsilon is its own class: neither exact degenerate nor near-sliver", () => {
  const tiny = classifyTriangle([0, 0, 0, 1e-7, 0, 0, 0, 1e-7, 0], 0, 1, 2);
  assert.equal(tiny.triangleClass, "BELOW_PRODUCTION_ZERO_AREA_EPSILON");
  assert.equal(tiny.reason, "AREA_BELOW_PRODUCTION_EPSILON");
  assert.ok(tiny.area > 0 && tiny.area < HARNESS_ZERO_AREA_EPSILON);
  const exact = classifyTriangle([0, 0, 0, 1e-7, 0, 0, 2e-7, 0, 0], 0, 1, 2);
  assert.notEqual(exact.triangleClass, tiny.triangleClass);
  assert.equal(exact.triangleClass, "EXACT_DEGENERATE");
});

void test("OS5 the summary counts every class and reason of a mixed mesh and reports the production-comparable zero-area count", () => {
  // t0 healthy, t1 near-sliver, t2 repeated index, t3 collinear (exact zero area), t4 sub-epsilon.
  const positions = [
    0, 0, 0, 1, 0, 0, 0, 1, 0, //            v0..v2   healthy
    0, 0, 0, 1, 0, 0, 0.5, 0.001, 0, //      v3..v5   near-sliver
    0, 0, 0, 1, 0, 0, 2, 0, 0, //            v6..v8   collinear
    0, 0, 0, 1e-7, 0, 0, 0, 1e-7, 0, //      v9..v11  sub-epsilon
  ];
  const indices = [0, 1, 2, 3, 4, 5, 0, 1, 1, 6, 7, 8, 9, 10, 11];
  const summary = summarizeTriangleQuality(positions, indices);
  assert.equal(summary.evidenceVersion, ORIENTATION_SLIVER_EVIDENCE_VERSION);
  assert.equal(summary.triangleCount, 5);
  assert.equal(summary.healthyCount, 1);
  assert.equal(summary.nearSliverCount, 1);
  assert.equal(summary.exactDegenerateCount, 2);
  assert.equal(summary.belowProductionEpsilonCount, 1);
  assert.equal(summary.productionComparableZeroAreaCount, 2);
  assert.deepEqual(Object.keys(summary.reasonCounts), ["REPEATED_VERTEX_INDEX", "EXACT_ZERO_AREA", "AREA_BELOW_PRODUCTION_EPSILON", "QUALITY_BELOW_THRESHOLD", "HEALTHY"]);
  assert.equal(summary.nearSliverQualityThreshold, TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD);
  assert.ok(summary.minimumQuality !== null && summary.minimumQuality > 0);
});

void test("OS6 the diagnostics are deterministic: equal inputs give byte-identical canonical evidence", () => {
  const run = (): string =>
    canonicalJsonStringify({
      summary: summarizeTriangleQuality(OCTA_POSITIONS, OCTA_INDICES),
      sharedIndex: detectOrientationFlipsBySharedIndexStream(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, rewound(OCTA_INDICES, 3)),
      vertexNormals: detectOrientationFlipsAgainstSourceVertexNormals(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, rewound(OCTA_INDICES, 3)),
      transitions: compareSliverTransitionsByIndex(OCTA_POSITIONS, OCTA_POSITIONS, OCTA_INDICES),
    });
  assert.equal(run(), run());
});

void test("OS7 an unchanged mesh has no orientation flip in either correspondence", () => {
  const byIndex = detectOrientationFlipsBySharedIndexStream(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, OCTA_INDICES);
  assert.equal(byIndex.correspondence, "SAME_TRIANGLE_INDEX");
  assert.equal(byIndex.comparedTriangleCount, 8);
  assert.equal(byIndex.flippedTriangleCount, 0);
  assert.equal(byIndex.indeterminateTriangleCount, 0);
  assert.equal(byIndex.flippedAreaFraction, 0);
  assert.deepEqual(byIndex.reasonCounts, { CONSISTENT: 8 });
  const byVertexNormals = detectOrientationFlipsAgainstSourceVertexNormals(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, OCTA_INDICES);
  assert.equal(byVertexNormals.correspondence, "SOURCE_AREA_WEIGHTED_VERTEX_NORMALS");
  assert.equal(byVertexNormals.flippedTriangleCount, 0);
  assert.deepEqual(byVertexNormals.reasonCounts, { CONSISTENT: 8 });
});

void test("OS8 one explicitly flipped triangle is detected, counted and area-weighted", () => {
  const candidate = rewound(OCTA_INDICES, 3);
  const byIndex = detectOrientationFlipsBySharedIndexStream(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, candidate);
  assert.equal(byIndex.flippedTriangleCount, 1);
  assert.deepEqual(byIndex.reasonCounts, { NORMAL_REVERSED: 1, CONSISTENT: 7 });
  assert.ok(Math.abs(byIndex.flippedAreaFraction - 1 / 8) < 1e-12, `flipped area fraction ${String(byIndex.flippedAreaFraction)}`);
  const byVertexNormals = detectOrientationFlipsAgainstSourceVertexNormals(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, candidate);
  assert.equal(byVertexNormals.flippedTriangleCount, 1);
});

void test("OS9 a fully reversed winding flips every triangle; a dropped-triangle candidate on the shared vertex domain does not", () => {
  const reversed = new Uint32Array(OCTA_INDICES.length);
  for (let t = 0; t < 8; t += 1) {
    reversed[t * 3] = OCTA_INDICES[t * 3] ?? 0;
    reversed[t * 3 + 1] = OCTA_INDICES[t * 3 + 2] ?? 0;
    reversed[t * 3 + 2] = OCTA_INDICES[t * 3 + 1] ?? 0;
  }
  assert.equal(detectOrientationFlipsBySharedIndexStream(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, reversed).flippedTriangleCount, 8);
  assert.equal(detectOrientationFlipsAgainstSourceVertexNormals(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, reversed).flippedTriangleCount, 8);
  const subset = OCTA_INDICES.slice(0, 18);
  const evidence = detectOrientationFlipsAgainstSourceVertexNormals(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, subset);
  assert.equal(evidence.comparedTriangleCount, 6);
  assert.equal(evidence.flippedTriangleCount, 0);
});

void test("OS10 a degenerate candidate or reference triangle is INDETERMINATE, never a flip", () => {
  const degenerateCandidate = new Uint32Array(OCTA_INDICES);
  degenerateCandidate[1] = degenerateCandidate[0] ?? 0;
  const candidateSide = detectOrientationFlipsBySharedIndexStream(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, degenerateCandidate);
  assert.equal(candidateSide.flippedTriangleCount, 0);
  assert.equal(candidateSide.indeterminateTriangleCount, 1);
  assert.deepEqual(candidateSide.reasonCounts, { CONSISTENT: 7, INDETERMINATE_DEGENERATE_CANDIDATE: 1 });
  const referenceSide = detectOrientationFlipsBySharedIndexStream(OCTA_POSITIONS, degenerateCandidate, OCTA_POSITIONS, OCTA_INDICES);
  assert.equal(referenceSide.flippedTriangleCount, 0);
  assert.deepEqual(referenceSide.reasonCounts, { CONSISTENT: 7, INDETERMINATE_DEGENERATE_REFERENCE: 1 });
});

void test("OS11 a position change that turns a healthy triangle into a sliver or into an exact degenerate is recorded as a class transition", () => {
  const source = new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 0.5, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const sliver = new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 0.001, 0]);
  const collapsed = new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 0, 0]);
  const toSliver = compareSliverTransitionsByIndex(source, sliver, indices);
  assert.deepEqual(toSliver.transitionCounts, { "HEALTHY->NEAR_SLIVER": 1 });
  assert.equal(toSliver.healthyBecameNearSliver, 1);
  assert.equal(toSliver.healthyBecameExactOrSubEpsilonDegenerate, 0);
  const toDegenerate = compareSliverTransitionsByIndex(source, collapsed, indices);
  assert.deepEqual(toDegenerate.transitionCounts, { "HEALTHY->EXACT_DEGENERATE": 1 });
  assert.equal(toDegenerate.healthyBecameExactOrSubEpsilonDegenerate, 1);
  const unchanged = compareSliverTransitionsByIndex(source, source, indices);
  assert.deepEqual(unchanged.transitionCounts, { "HEALTHY->HEALTHY": 1 });
});

void test("OS12 malformed input throws instead of producing evidence", () => {
  assert.throws(() => summarizeTriangleQuality(OCTA_POSITIONS, [0, 1]), RangeError);
  assert.throws(() => summarizeTriangleQuality(OCTA_POSITIONS, [0, 1, 99]), RangeError);
  assert.throws(() => summarizeTriangleQuality(OCTA_POSITIONS, OCTA_INDICES, 0), RangeError);
  assert.throws(() => summarizeTriangleQuality(OCTA_POSITIONS, OCTA_INDICES, 1), RangeError);
  assert.throws(() => detectOrientationFlipsBySharedIndexStream(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, OCTA_INDICES.slice(0, 18)), RangeError);
  assert.throws(() => detectOrientationFlipsAgainstSourceVertexNormals(OCTA_POSITIONS, OCTA_INDICES, OCTA_POSITIONS, [0, 1, 99]), RangeError);
});

void test("OS13 the harness epsilon mirrors the production zero-area epsilon, and the statement disclaims gate status", () => {
  assert.equal(HARNESS_ZERO_AREA_EPSILON, geometry.ZERO_AREA_TRIANGLE_EPSILON);
  assert.ok(ORIENTATION_SLIVER_EVIDENCE_STATEMENT.includes("NOT gate keys"));
  assert.ok(ORIENTATION_SLIVER_EVIDENCE_STATEMENT.includes("TEST-ONLY"));
});
