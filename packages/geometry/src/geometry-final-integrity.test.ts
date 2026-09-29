/**
 * RSP-6F-C §29 DGN1-8: the pure-core test matrix for
 * `computeFinalGeometryDegeneracy` (`geometry-final-integrity.ts`).
 *
 * Every fixture below constructs its `candidateIndices`/`preStage40Positions`/
 * `finalPositions` buffers directly (no worker, no adapter, no real
 * meshoptimizer call) -- this file proves the pure comparison algorithm
 * itself: exact zero-area/collapsed-edge detection, introduced-vs-
 * pre-existing distinction, resource bounding, source immutability, and
 * determinism. Real-worker/end-to-end proof that a real Stage-40
 * candidate's positions actually reach this analysis lives in
 * `packages/intake/src/geometry-candidate-job.test.ts` (FP-series) and the
 * UL-series ultra-low real-worker matrix, not here.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { computeFinalGeometryDegeneracy } from "./geometry-final-integrity.ts";

// ===========================================================================
// DGN1: healthy candidate -- ordinary non-degenerate triangle mesh, unchanged.
// ===========================================================================

void test("DGN1: healthy candidate -- ordinary non-degenerate triangles, positions unchanged -- pre=0, final=0, introduced=0 for both triangle and edge degeneracy", () => {
  // A single well-formed, non-degenerate triangle.
  const preStage40Positions = Float32Array.from([0, 0, 0, /*v0*/ 1, 0, 0, /*v1*/ 0, 1, 0 /*v2*/]);
  const finalPositions = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const candidateIndices = Uint32Array.from([0, 1, 2]);

  const result = computeFinalGeometryDegeneracy(candidateIndices, preStage40Positions, finalPositions, 1000, 100);
  assert.equal(result.completeness, "MEASURED");
  if (result.completeness !== "MEASURED") return;
  assert.equal(result.value.candidateTriangleCount, 1);
  assert.equal(result.value.preStage40ZeroAreaTriangleCount, 0);
  assert.equal(result.value.finalZeroAreaTriangleCount, 0);
  assert.equal(result.value.introducedZeroAreaTriangleCount, 0);
  assert.deepEqual(result.value.introducedZeroAreaTriangleLocations, []);
  assert.equal(result.value.preStage40CollapsedEdgeCount, 0);
  assert.equal(result.value.finalCollapsedEdgeCount, 0);
  assert.equal(result.value.introducedCollapsedEdgeCount, 0);
  assert.deepEqual(result.value.introducedCollapsedEdgeLocations, []);
});

// ===========================================================================
// DGN2: quantization introduces an exact edge collapse.
// ===========================================================================

void test("DGN2: quantization introduces an exact edge collapse -- distinct endpoints pre-Stage40, exactly coincident final endpoints -- introducedCollapsedEdgeCount > 0", () => {
  // v0/v1 are distinct pre-Stage40 (edge 0-1 healthy); final positions
  // collapse v1 onto v0 exactly, simulating a coarse quantization step.
  const preStage40Positions = Float32Array.from([0, 0, 0, /*v0*/ 0.1, 0, 0, /*v1*/ 0, 1, 0 /*v2*/]);
  const finalPositions = Float32Array.from([0, 0, 0, /*v0*/ 0, 0, 0, /*v1 -- collapsed onto v0*/ 0, 1, 0 /*v2*/]);
  const candidateIndices = Uint32Array.from([0, 1, 2]);

  const result = computeFinalGeometryDegeneracy(candidateIndices, preStage40Positions, finalPositions, 1000, 100);
  assert.equal(result.completeness, "MEASURED");
  if (result.completeness !== "MEASURED") return;
  assert.equal(result.value.preStage40CollapsedEdgeCount, 0);
  assert.ok(result.value.introducedCollapsedEdgeCount > 0);
  assert.deepEqual(result.value.introducedCollapsedEdgeLocations, [{ vertexIndexA: 0, vertexIndexB: 1 }]);
});

// ===========================================================================
// DGN3: quantization introduces a zero-area triangle WITHOUT a repeated
// index -- three genuinely distinct indices whose final positions become
// exactly collinear. Proves zero-area analysis is not merely an alias for
// collapsed-edge detection.
// ===========================================================================

void test("DGN3: quantization introduces a zero-area triangle via exact collinearity, with three distinct indices and no collapsed edge -- introducedZeroAreaTriangleCount > 0, introducedCollapsedEdgeCount stays 0", () => {
  // Pre-Stage40: a real, non-degenerate triangle.
  const preStage40Positions = Float32Array.from([0, 0, 0, /*v0*/ 1, 0, 0, /*v1*/ 0, 1, 0 /*v2*/]);
  // Final: all three positions collinear on the x-axis, but pairwise
  // distinct -- no two vertices coincide, so no edge collapses.
  const finalPositions = Float32Array.from([0, 0, 0, /*v0*/ 1, 0, 0, /*v1*/ 2, 0, 0 /*v2 -- moved onto the v0-v1 line*/]);
  const candidateIndices = Uint32Array.from([0, 1, 2]);

  const result = computeFinalGeometryDegeneracy(candidateIndices, preStage40Positions, finalPositions, 1000, 100);
  assert.equal(result.completeness, "MEASURED");
  if (result.completeness !== "MEASURED") return;
  assert.equal(result.value.preStage40ZeroAreaTriangleCount, 0);
  assert.ok(result.value.introducedZeroAreaTriangleCount > 0);
  assert.deepEqual(result.value.introducedZeroAreaTriangleLocations, [{ triangleOrdinal: 0 }]);
  // No two distinct final positions coincide -- the collapse is purely
  // collinearity, never a collapsed edge.
  assert.equal(result.value.introducedCollapsedEdgeCount, 0);
});

// ===========================================================================
// DGN4: pre-existing degeneration -- degenerate before AND after --
// Geometry Precision must never take responsibility for damage Stage-30
// already had.
// ===========================================================================

void test("DGN4: pre-existing degeneration -- a triangle already zero-area pre-Stage40 remains zero-area in the final candidate -- introduced stays 0 for both categories", () => {
  // Three exactly-collinear points, identical in both buffers -- degenerate
  // before Stage 40 even runs, and Stage 40 changes nothing about it.
  const positions = Float32Array.from([0, 0, 0, /*v0*/ 1, 0, 0, /*v1*/ 2, 0, 0 /*v2 -- collinear with v0/v1*/]);
  const preStage40Positions = positions;
  const finalPositions = Float32Array.from(positions); // independent copy, same values
  const candidateIndices = Uint32Array.from([0, 1, 2]);

  const result = computeFinalGeometryDegeneracy(candidateIndices, preStage40Positions, finalPositions, 1000, 100);
  assert.equal(result.completeness, "MEASURED");
  if (result.completeness !== "MEASURED") return;
  assert.equal(result.value.preStage40ZeroAreaTriangleCount, 1);
  assert.equal(result.value.finalZeroAreaTriangleCount, 1);
  assert.equal(result.value.introducedZeroAreaTriangleCount, 0);
  assert.deepEqual(result.value.introducedZeroAreaTriangleLocations, []);
  assert.equal(result.value.introducedCollapsedEdgeCount, 0);
});

// ===========================================================================
// DGN5: NONE policy / geometrically-unchanged final candidate -- a control
// path proving the diagnostic compares actual geometry rather than merely
// assuming every Stage-40 operation caused loss.
// ===========================================================================

void test("DGN5: NONE policy (geometrically unchanged final positions) never fabricates damage -- a healthy candidate stays introduced=0 for both categories", () => {
  // A different, independently-constructed healthy triangle from DGN1's,
  // with pre/final buffers holding the SAME values via separate typed-array
  // allocations (mirrors a real NONE-policy candidate: quantizePositions
  // still runs, but leaves the geometry unchanged).
  const preStage40Positions = Float32Array.from([2, 2, 2, /*v0*/ 3, 2, 2, /*v1*/ 2, 3, 2 /*v2*/]);
  const finalPositions = Float32Array.from([2, 2, 2, 3, 2, 2, 2, 3, 2]);
  const candidateIndices = Uint32Array.from([0, 1, 2]);

  const result = computeFinalGeometryDegeneracy(candidateIndices, preStage40Positions, finalPositions, 1000, 100);
  assert.equal(result.completeness, "MEASURED");
  if (result.completeness !== "MEASURED") return;
  assert.equal(result.value.introducedZeroAreaTriangleCount, 0);
  assert.equal(result.value.introducedCollapsedEdgeCount, 0);
});

// ===========================================================================
// DGN6: resource limit -- exceeding maxInputTriangleCount is
// SKIPPED_RESOURCE_LIMIT, with no partial success evidence.
// ===========================================================================

void test("DGN6: an analysis request exceeding resourceBudget.maxInputTriangleCount is SKIPPED_RESOURCE_LIMIT, with no partial/fabricated value", () => {
  // 2 triangles (6 indices), but the budget only allows 1.
  const preStage40Positions = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
  const finalPositions = Float32Array.from(preStage40Positions);
  const candidateIndices = Uint32Array.from([0, 1, 2, 1, 3, 2]);

  const result = computeFinalGeometryDegeneracy(candidateIndices, preStage40Positions, finalPositions, /* maxInputTriangleCount */ 1, 100);
  assert.equal(result.completeness, "SKIPPED_RESOURCE_LIMIT");
  // The AnalyzedEvidence union carries no `value` at all for this
  // completeness state -- structurally, not just by convention.
  assert.ok(!("value" in result));
});

// ===========================================================================
// DGN7: source immutability -- inputs are never mutated.
// ===========================================================================

void test("DGN7: preparedPositions/candidatePositions/candidateIndices are byte-for-byte unchanged after evaluation", () => {
  const preStage40Positions = Float32Array.from([0, 0, 0, 0.1, 0, 0, 0, 1, 0]);
  const finalPositions = Float32Array.from([0, 0, 0, 0, 0, 0, 0, 1, 0]);
  const candidateIndices = Uint32Array.from([0, 1, 2]);

  const preSnapshot = Float32Array.from(preStage40Positions);
  const finalSnapshot = Float32Array.from(finalPositions);
  const indicesSnapshot = Uint32Array.from(candidateIndices);

  computeFinalGeometryDegeneracy(candidateIndices, preStage40Positions, finalPositions, 1000, 100);

  assert.deepEqual(preStage40Positions, preSnapshot);
  assert.deepEqual(finalPositions, finalSnapshot);
  assert.deepEqual(candidateIndices, indicesSnapshot);
});

// ===========================================================================
// DGN8: determinism -- identical inputs produce deep-equal evidence.
// ===========================================================================

void test("DGN8: identical inputs (independently constructed) produce deep-equal evidence across repeated calls", () => {
  function buildInputs() {
    return {
      candidateIndices: Uint32Array.from([0, 1, 2, 1, 3, 2]),
      preStage40Positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]),
      finalPositions: Float32Array.from([0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0]), // v1 collapsed onto v0
    };
  }

  const a = buildInputs();
  const resultA = computeFinalGeometryDegeneracy(a.candidateIndices, a.preStage40Positions, a.finalPositions, 1000, 100);

  const b = buildInputs();
  const resultB = computeFinalGeometryDegeneracy(b.candidateIndices, b.preStage40Positions, b.finalPositions, 1000, 100);

  assert.deepEqual(resultA, resultB);
});
