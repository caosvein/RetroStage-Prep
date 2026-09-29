/**
 * RSP-6F-D test group IDX1-IDX5 (the governing task's own flagged
 * "one of the most important RSP-6F-D tests" pair is IDX1/IDX2 below),
 * plus malformed-corner-output validation coverage -- all against
 * `collapseCornerTangentsToVertexDomain` directly, with HAND-CRAFTED
 * corner-tangent buffers. No third-party call, no WASM, no I/O anywhere
 * in this file (RSP-6F-D §50's "test malformed implementation output
 * without corrupting the real dependency", satisfied by function
 * decomposition rather than dependency injection -- see
 * `tangent-corner-domain.ts`'s own doc comment).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { collapseCornerTangentsToVertexDomain } from "./index.ts";

/** A valid unit tangent, w = +1 -- reused across fixtures that just need "some valid value". */
const T_A: readonly [number, number, number, number] = [1, 0, 0, 1];
/** A second, DIFFERENT valid unit tangent, w = +1 -- used to construct genuine disagreement. */
const T_B: readonly [number, number, number, number] = [0, 1, 0, 1];

function buildCornerBuffer(perCorner: readonly (readonly [number, number, number, number])[]): Float32Array {
  const out = new Float32Array(perCorner.length * 4);
  perCorner.forEach((t, i) => {
    out[i * 4] = t[0];
    out[i * 4 + 1] = t[1];
    out[i * 4 + 2] = t[2];
    out[i * 4 + 3] = t[3];
  });
  return out;
}

void test("IDX1 (governing task: one of the most important RSP-6F-D tests -- indexed-agreement fixture): every corner referencing a vertex agrees exactly -> lossless COLLAPSED, same index buffer/vertex domain, one tangent per vertex", () => {
  // Two triangles sharing an edge (vertices 1,2): [0,1,2] and [1,3,2].
  // Every corner referencing vertex 1 and vertex 2 is given the EXACT
  // same tangent value across both triangles -- a real, well-formed
  // "shared smooth vertex" fixture.
  const indices = new Uint32Array([0, 1, 2, 1, 3, 2]);
  const cornerTangents = buildCornerBuffer([T_A, T_B, T_A, T_B, T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 4 });
  assert.equal(outcome.kind, "COLLAPSED");
  if (outcome.kind !== "COLLAPSED") {
    return;
  }
  assert.equal(outcome.tangents.length, 16);
  // vertex0 (corner 0) = T_A; vertex1 (corners 1,3) = T_B (agree); vertex2
  // (corners 2,5) = T_A (agree); vertex3 (corner 4 only) = T_A.
  assert.deepEqual(Array.from(outcome.tangents.slice(0, 4)), T_A);
  assert.deepEqual(Array.from(outcome.tangents.slice(4, 8)), T_B);
  assert.deepEqual(Array.from(outcome.tangents.slice(8, 12)), T_A);
  assert.deepEqual(Array.from(outcome.tangents.slice(12, 16)), T_A);
});

void test("IDX2 (governing task: one of the most important RSP-6F-D tests -- discontinuity fixture): corners referencing the same vertex disagree -> explicit VERTEX_DOMAIN_SPLIT_REQUIRED, no tangent accessor data written, no averaging/picking/discarding", () => {
  const indices = new Uint32Array([0, 1, 2, 1, 3, 2]);
  // Vertex 1 (corners 1 and 3) gets T_A the first time and T_B the
  // second time -- a genuine, irreconcilable disagreement (e.g. a real
  // UV seam at this vertex).
  const cornerTangents = buildCornerBuffer([T_A, T_A, T_A, T_B, T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 4 });
  assert.equal(outcome.kind, "VERTEX_DOMAIN_SPLIT_REQUIRED");
  if (outcome.kind !== "VERTEX_DOMAIN_SPLIT_REQUIRED") {
    return;
  }
  assert.equal(outcome.metrics.disagreeingVertexCount, 1);
  assert.equal(outcome.metrics.firstDisagreeingVertexIndex, 1);
});

void test("IDX3: a vertex with zero referencing corners (retained-but-unused) gets the documented, explicit, valid placeholder -- never an all-zero/invalid slot", () => {
  // vertexCount 5, but only vertices 0,1,2 are ever referenced by the
  // single triangle -- vertices 3 and 4 are retained-but-unused.
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([T_A, T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 5 });
  assert.equal(outcome.kind, "COLLAPSED");
  if (outcome.kind !== "COLLAPSED") {
    return;
  }
  const placeholder = Array.from(outcome.tangents.slice(12, 16));
  assert.deepEqual(placeholder, [1, 0, 0, 1]);
  const placeholder2 = Array.from(outcome.tangents.slice(16, 20));
  assert.deepEqual(placeholder2, [1, 0, 0, 1]);
  // The placeholder is itself a VALID VEC4 (unit xyz, w exactly +-1) --
  // never zero/degenerate.
  assert.equal(placeholder[3], 1);
});

void test("IDX4: wrong corner-tangent scalar count -> INVALID_IMPLEMENTATION_OUTPUT, checked before any per-corner scan", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = new Float32Array(8); // should be 12 (3 corners * 4)
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("IDX5: multiple distinct disagreeing vertices are all counted, and the FIRST (lowest-indexed) one is reported deterministically", () => {
  // Two independent triangles, no shared vertices between them, but each
  // one individually is fine -- so instead construct disagreement across
  // TWO separate shared vertices via a small fan: triangles [0,1,2] and
  // [0,2,3] and [0,3,4] share vertex 0 across all three, and vertex 2 is
  // shared between the first two.
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 4]);
  // Vertex 0 corners: index 0 (tri0), index 3 (tri1), index 6 (tri2) --
  // make index 3 disagree with index 0. Vertex 2 corners: index 2 (tri0),
  // index 4 (tri1) -- make index 4 disagree with index 2.
  const cornerTangents = buildCornerBuffer([
    T_A, // corner 0 = vertex 0
    T_A, // corner 1 = vertex 1
    T_A, // corner 2 = vertex 2
    T_B, // corner 3 = vertex 0 (DISAGREES with corner 0)
    T_B, // corner 4 = vertex 2 (DISAGREES with corner 2)
    T_A, // corner 5 = vertex 3
    T_A, // corner 6 = vertex 0 (agrees with corner 0's T_A -- already flagged disagreeing via corner 3, count must not double)
    T_A, // corner 7 = vertex 3
    T_A, // corner 8 = vertex 4
  ]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 5 });
  assert.equal(outcome.kind, "VERTEX_DOMAIN_SPLIT_REQUIRED");
  if (outcome.kind !== "VERTEX_DOMAIN_SPLIT_REQUIRED") {
    return;
  }
  assert.equal(outcome.metrics.disagreeingVertexCount, 2);
  assert.equal(outcome.metrics.firstDisagreeingVertexIndex, 0);
});

// --- Malformed corner-output validation (governing task §49/§50: wrong
// scalar count, NaN/Infinity, w not exactly +-1, non-unit xyz) ---

void test("malformed output: NaN in a corner's xyz -> INVALID_IMPLEMENTATION_OUTPUT", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([[Number.NaN, 0, 0, 1], T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("malformed output: Infinity in a corner's xyz -> INVALID_IMPLEMENTATION_OUTPUT", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([[Number.POSITIVE_INFINITY, 0, 0, 1], T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("malformed output: w = 0 -> INVALID_IMPLEMENTATION_OUTPUT (never a valid handedness)", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([[1, 0, 0, 0], T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("malformed output: w = -0 -> INVALID_IMPLEMENTATION_OUTPUT (never a valid handedness, even though -0 === 0 numerically)", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([[1, 0, 0, -0], T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("malformed output: w = 0.3 -> INVALID_IMPLEMENTATION_OUTPUT (never a fractional handedness)", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([[1, 0, 0, 0.3], T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("malformed output: w = 0.5 -> INVALID_IMPLEMENTATION_OUTPUT (never a fractional handedness -- RSP-6F-D FG6/Sec 21's own literal minimum case)", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([[1, 0, 0, 0.5], T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("malformed output: non-unit-length xyz -> INVALID_IMPLEMENTATION_OUTPUT (correctness is not merely 'w is +-1')", () => {
  const indices = new Uint32Array([0, 1, 2]);
  const cornerTangents = buildCornerBuffer([[2, 0, 0, 1], T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});

void test("malformed output: an out-of-range index in the SAME indices buffer used for generation -> INVALID_IMPLEMENTATION_OUTPUT (internal invariant, since these indices should already have been validated upstream)", () => {
  const indices = new Uint32Array([0, 1, 9]);
  const cornerTangents = buildCornerBuffer([T_A, T_A, T_A]);
  const outcome = collapseCornerTangentsToVertexDomain({ cornerTangents, indices, vertexCount: 3 });
  assert.equal(outcome.kind, "INVALID_IMPLEMENTATION_OUTPUT");
});
