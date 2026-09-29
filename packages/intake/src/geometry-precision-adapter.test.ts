/**
 * RSP-6F-B §60-63: real `@gltf-transform/core` fixture tests for
 * `geometry-precision-adapter.ts` -- mesh-shared basis resolution
 * (separate-accessor and shared-accessor siblings, different meshes never
 * sharing a basis, resource budgets checked before any O(N) scan) and the
 * safe POSITION accessor clone/rebind (unrelated-primitive isolation,
 * shared-accessor non-disposal, sole-consumer disposal, defensive-copy
 * ownership).
 *
 * The full cross-JOB determinism proof required by §60 ("independent
 * per-primitive jobs resolve the same basis" across two SEPARATE worker
 * invocations, one of which goes on to actually run real RSP-6B
 * preparation on its own primitive) is a worker-level integration
 * concern -- see `geometry-candidate-worker.test.ts`'s own Stage-40
 * fixtures. This suite instead proves the piece that belongs at this
 * layer: `resolveMeshSharedPositionQuantizationOrigin` is a pure,
 * call-time snapshot with no hidden/cached state (same live inputs always
 * produce the same output; two independently-constructed-but-identical
 * fixtures produce identical results; a LATE call -- after a sibling
 * accessor was externally mutated -- observably differs from an EARLY
 * call, which is exactly why the worker's call-BEFORE-RSP-6B-mutation
 * ordering rule matters).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { Document, type Primitive } from "@gltf-transform/core";
import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import type { GeometryPrecisionCandidate } from "@retrostage-prep/geometry";
import { GEOMETRY_PRECISION_CANDIDATE_VERSION, GEOMETRY_PRECISION_PARAMETERS_VERSION, GEOMETRY_POSITION_QUANTIZATION_CAPABILITY } from "@retrostage-prep/geometry";

import {
  applyGeometryPrecisionCandidateToPrimitive,
  resolveMeshSharedPositionQuantizationOrigin,
  type GeometryPrecisionBasisResourceBudget,
} from "./geometry-precision-adapter.ts";

const GENEROUS_BUDGET: GeometryPrecisionBasisResourceBudget = {
  maxMeshPrimitiveCount: 64,
  maxAggregatePositionVertexCount: 100_000,
  maxAggregatePositionScalarCount: 300_000,
};

function buildTwoPrimitiveMesh(
  posA: Float32Array<ArrayBuffer>,
  posB: Float32Array<ArrayBuffer>,
  options?: { readonly sharedAccessor?: boolean },
): { readonly doc: Document; readonly primitiveA: Primitive; readonly primitiveB: Primitive } {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const idx = new Uint32Array([0, 1, 2]);

  const positionAccessorA = doc.createAccessor("POSITION_A").setType("VEC3").setArray(posA).setBuffer(buffer);
  const indexAccessorA = doc.createAccessor("indices_A").setType("SCALAR").setArray(idx).setBuffer(buffer);
  const primitiveA = doc.createPrimitive().setAttribute("POSITION", positionAccessorA).setIndices(indexAccessorA).setMode(4);

  const positionAccessorB = options?.sharedAccessor === true ? positionAccessorA : doc.createAccessor("POSITION_B").setType("VEC3").setArray(posB).setBuffer(buffer);
  const indexAccessorB = doc.createAccessor("indices_B").setType("SCALAR").setArray(idx.slice()).setBuffer(buffer);
  const primitiveB = doc.createPrimitive().setAttribute("POSITION", positionAccessorB).setIndices(indexAccessorB).setMode(4);

  const mesh = doc.createMesh("two-prim-mesh");
  mesh.addPrimitive(primitiveA);
  mesh.addPrimitive(primitiveB);
  const node = doc.createNode("two-prim-node").setMesh(mesh);
  doc.createScene("two-prim-scene").addChild(node);
  return { doc, primitiveA, primitiveB };
}

function buildNoPositionPrimitiveMesh(): { readonly doc: Document; readonly primitiveNoPosition: Primitive } {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const idx = new Uint32Array([0, 1, 2]);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(idx).setBuffer(buffer);
  // A structurally unusual, but not impossible, primitive with no
  // POSITION attribute at all (mirrors how `geometry-candidate-adapter.ts`
  // itself treats "no POSITION" as a real, handled case, never assumed
  // impossible).
  const primitiveNoPosition = doc.createPrimitive().setIndices(indexAccessor).setMode(4);
  const mesh = doc.createMesh("no-position-mesh");
  mesh.addPrimitive(primitiveNoPosition);
  const node = doc.createNode("no-position-node").setMesh(mesh);
  doc.createScene("no-position-scene").addChild(node);
  return { doc, primitiveNoPosition };
}

function makeCandidate(positions: Float32Array): GeometryPrecisionCandidate {
  return {
    candidateVersion: GEOMETRY_PRECISION_CANDIDATE_VERSION,
    identity: { sourceGraphHash: "sgh-test", primitiveLocatorValue: "prim-0", meshLocatorValue: "mesh-0" },
    logicalOutputIdentity: createLogicalOutputIdentity("loi-test"),
    topologyBasisKind: "NO_TOPOLOGY_REDUCTION",
    indices: new Uint32Array([0, 1, 2]),
    positions,
    parameters: { parametersVersion: GEOMETRY_PRECISION_PARAMETERS_VERSION, intent: "PRECISION_NONE", position: { kind: "NONE" } },
    basis: undefined,
    quantizationMetrics: {
      inputVertexCount: positions.length / 3,
      changedVertexCount: 0,
      unchangedVertexCount: positions.length / 3,
      maxPositionDisplacement: 0,
      meanPositionDisplacement: 0,
      rmsPositionDisplacement: 0,
      sourceBounds: undefined,
      candidateBounds: undefined,
      maxDisplacementRelativeToSourceBounds: undefined,
    },
    quantizer: { implementationCapability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: "test", determinismClass: "LOGICALLY_DETERMINISTIC" },
  };
}

// ---------------------------------------------------------------------------
// Mesh-shared basis resolution (§60-63).
// ---------------------------------------------------------------------------

void test("BA1: combined origin is the true component-wise minimum across two separate POSITION accessors, not just one primitive's own", () => {
  const posA = new Float32Array([5, 5, 5, 6, 5, 5, 5, 6, 5]);
  const posB = new Float32Array([1, 2, 3, 4, 2, 3, 1, 9, 3]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], GENEROUS_BUDGET);
  assert.equal(result.kind, "READY");
  if (result.kind !== "READY") return;
  assert.deepEqual(result.origin, [1, 2, 3], "origin must be the component-wise min across BOTH accessors, not primitive A's own min ([5,5,5])");
  assert.deepEqual(result.bounds.max, [6, 9, 5], "bounds.max must be the component-wise max across both accessors");
});

void test("BA2: a shared border coordinate exactly at the boundary between siblings still resolves the correct combined minimum", () => {
  const posA = new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0]);
  const posB = new Float32Array([0, 0, 0, -3, 0, 0, 0, -3, 0]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], GENEROUS_BUDGET);
  assert.equal(result.kind, "READY");
  if (result.kind !== "READY") return;
  assert.deepEqual(result.origin, [-3, -3, 0]);
});

void test("BA3: a single POSITION accessor shared by two primitives resolves correctly from that one accessor's own data", () => {
  const posA = new Float32Array([-1, -2, -3, 4, 5, 6, 0, 0, 0]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posA, { sharedAccessor: true });
  assert.equal(primitiveA.getAttribute("POSITION"), primitiveB.getAttribute("POSITION"), "fixture precondition: both primitives share the exact same Accessor object");
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], GENEROUS_BUDGET);
  assert.equal(result.kind, "READY");
  if (result.kind !== "READY") return;
  assert.deepEqual(result.origin, [-1, -2, -3]);
});

void test("BA4: two structurally separate meshes never accidentally share a basis", () => {
  const meshOne = buildTwoPrimitiveMesh(new Float32Array([10, 10, 10, 11, 10, 10, 10, 11, 10]), new Float32Array([10, 10, 10, 11, 10, 10, 10, 11, 10]));
  const meshTwo = buildTwoPrimitiveMesh(new Float32Array([-5, -5, -5, -4, -5, -5, -5, -4, -5]), new Float32Array([-5, -5, -5, -4, -5, -5, -5, -4, -5]));
  const resultOne = resolveMeshSharedPositionQuantizationOrigin([meshOne.primitiveA, meshOne.primitiveB], GENEROUS_BUDGET);
  const resultTwo = resolveMeshSharedPositionQuantizationOrigin([meshTwo.primitiveA, meshTwo.primitiveB], GENEROUS_BUDGET);
  assert.equal(resultOne.kind, "READY");
  assert.equal(resultTwo.kind, "READY");
  if (resultOne.kind !== "READY" || resultTwo.kind !== "READY") return;
  assert.deepEqual(resultOne.origin, [10, 10, 10]);
  assert.deepEqual(resultTwo.origin, [-5, -5, -5]);
  assert.notDeepEqual(resultOne.origin, resultTwo.origin, "each mesh's own basis must reflect only its own primitives");
});

void test("BA5: primitive-count budget exceeded rejects before any accessor is read, even with non-finite position data present", () => {
  const posA = new Float32Array([Infinity, Infinity, Infinity, 1, 1, 1, 2, 2, 2]);
  const posB = new Float32Array([Infinity, Infinity, Infinity, 1, 1, 1, 2, 2, 2]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
  const tightBudget: GeometryPrecisionBasisResourceBudget = { ...GENEROUS_BUDGET, maxMeshPrimitiveCount: 1 };
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], tightBudget);
  assert.equal(result.kind, "RESOURCE_LIMIT");
  if (result.kind !== "RESOURCE_LIMIT") return;
  assert.match(result.reason, /maxMeshPrimitiveCount/);
  // If a scan HAD occurred despite the budget rejection, the all-Infinity
  // first vertex would either poison a READY origin or trip the
  // finite-value check into BASIS_UNAVAILABLE -- neither of which
  // happened; RESOURCE_LIMIT is the ONLY outcome, proving the rejection
  // happened before either accessor's array was ever read.
});

void test("BA6: aggregate vertex-count budget exceeded rejects before any accessor array is read", () => {
  const posA = new Float32Array([1, 1, 1, 2, 2, 2, 3, 3, 3]);
  const posB = new Float32Array([4, 4, 4, 5, 5, 5, 6, 6, 6]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
  const tightBudget: GeometryPrecisionBasisResourceBudget = { ...GENEROUS_BUDGET, maxAggregatePositionVertexCount: 5 };
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], tightBudget);
  assert.equal(result.kind, "RESOURCE_LIMIT");
  if (result.kind !== "RESOURCE_LIMIT") return;
  assert.match(result.reason, /maxAggregatePositionVertexCount/);
});

void test("BA7: aggregate scalar-count budget exceeded (independently of the vertex-count budget) rejects cleanly", () => {
  const posA = new Float32Array([1, 1, 1, 2, 2, 2, 3, 3, 3]);
  const posB = new Float32Array([4, 4, 4, 5, 5, 5, 6, 6, 6]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
  const tightBudget: GeometryPrecisionBasisResourceBudget = { ...GENEROUS_BUDGET, maxAggregatePositionVertexCount: 100, maxAggregatePositionScalarCount: 10 };
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], tightBudget);
  assert.equal(result.kind, "RESOURCE_LIMIT");
  if (result.kind !== "RESOURCE_LIMIT") return;
  assert.match(result.reason, /maxAggregatePositionScalarCount/);
});

void test("BA8: a mesh exactly AT budget (not exceeding) succeeds -- the check is strict '>' only", () => {
  const posA = new Float32Array([1, 1, 1, 2, 2, 2, 3, 3, 3]);
  const posB = new Float32Array([4, 4, 4, 5, 5, 5, 6, 6, 6]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
  const exactBudget: GeometryPrecisionBasisResourceBudget = { maxMeshPrimitiveCount: 2, maxAggregatePositionVertexCount: 6, maxAggregatePositionScalarCount: 18 };
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], exactBudget);
  assert.equal(result.kind, "READY");
});

void test("BA9: a mesh where no primitive has a POSITION accessor at all resolves BASIS_UNAVAILABLE, never a synthetic origin", () => {
  const { primitiveNoPosition } = buildNoPositionPrimitiveMesh();
  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveNoPosition], GENEROUS_BUDGET);
  assert.equal(result.kind, "BASIS_UNAVAILABLE");
});

void test("BA10: a mesh with one POSITION-bearing primitive and one primitive lacking POSITION resolves using only the POSITION-bearing one", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const idx = new Uint32Array([0, 1, 2]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(new Float32Array([7, 8, 9, 10, 11, 12, 7, 8, 9])).setBuffer(buffer);
  const indexAccessorA = doc.createAccessor("indices_A").setType("SCALAR").setArray(idx).setBuffer(buffer);
  const primitiveWithPosition = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessorA).setMode(4);
  const indexAccessorB = doc.createAccessor("indices_B").setType("SCALAR").setArray(idx.slice()).setBuffer(buffer);
  const primitiveWithoutPosition = doc.createPrimitive().setIndices(indexAccessorB).setMode(4);
  const mesh = doc.createMesh("mixed-mesh");
  mesh.addPrimitive(primitiveWithPosition);
  mesh.addPrimitive(primitiveWithoutPosition);

  const result = resolveMeshSharedPositionQuantizationOrigin([primitiveWithPosition, primitiveWithoutPosition], GENEROUS_BUDGET);
  assert.equal(result.kind, "READY");
  if (result.kind !== "READY") return;
  assert.deepEqual(result.origin, [7, 8, 9]);
});

void test("BA11: resolution is a live call-time snapshot -- a call AFTER an external mutation of a sibling accessor observably differs from a call BEFORE it", () => {
  const posA = new Float32Array([0, 0, 0, 1, 1, 1, 2, 2, 2]);
  const posB = new Float32Array([5, 5, 5, 6, 6, 6, 7, 7, 7]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);

  const earlyResult = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], GENEROUS_BUDGET);
  assert.equal(earlyResult.kind, "READY");
  if (earlyResult.kind !== "READY") return;
  assert.deepEqual(earlyResult.origin, [0, 0, 0]);

  // Simulate an out-of-order call: mutate primitive B's own POSITION
  // accessor in place (something RSP-6B preparation might do to a
  // SELECTED primitive) AFTER basis resolution already ran once.
  const positionAccessorB = primitiveB.getAttribute("POSITION");
  assert.ok(positionAccessorB !== null);
  positionAccessorB.setArray(new Float32Array([-9, -9, -9, 1, 1, 1, 2, 2, 2]));

  const lateResult = resolveMeshSharedPositionQuantizationOrigin([primitiveA, primitiveB], GENEROUS_BUDGET);
  assert.equal(lateResult.kind, "READY");
  if (lateResult.kind !== "READY") return;
  assert.deepEqual(lateResult.origin, [-9, -9, -9], "a LATE call reflects the mutated data -- this is exactly why the worker must call resolution BEFORE any RSP-6B mutation, never after");
  assert.notDeepEqual(earlyResult.origin, lateResult.origin);
});

void test("BA12: two independently-constructed-but-content-identical fixtures resolve identical origins (pure, deterministic, no hidden state)", () => {
  const buildFixture = (): { readonly primitiveA: Primitive; readonly primitiveB: Primitive } => {
    const posA = new Float32Array([1.5, -2.25, 3.125, 2, -1, 4, 1.5, -2.25, 3.125]);
    const posB = new Float32Array([0, 0, 0, 10, 10, 10, 0, 0, 0]);
    const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
    return { primitiveA, primitiveB };
  };
  const fixtureOne = buildFixture();
  const fixtureTwo = buildFixture();
  const resultOne = resolveMeshSharedPositionQuantizationOrigin([fixtureOne.primitiveA, fixtureOne.primitiveB], GENEROUS_BUDGET);
  const resultTwo = resolveMeshSharedPositionQuantizationOrigin([fixtureTwo.primitiveA, fixtureTwo.primitiveB], GENEROUS_BUDGET);
  assert.deepEqual(resultOne, resultTwo);
});

// ---------------------------------------------------------------------------
// Safe POSITION accessor clone/rebind (§27-29/§60-63).
// ---------------------------------------------------------------------------

void test("BC1: applying a candidate to primitive A leaves an unrelated sibling primitive B's own POSITION completely untouched", () => {
  const posA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const posB = new Float32Array([9, 9, 9, 8, 8, 8, 7, 7, 7]);
  const { primitiveA, primitiveB } = buildTwoPrimitiveMesh(posA, posB);
  const originalPositionAccessorB = primitiveB.getAttribute("POSITION");
  const candidate = makeCandidate(new Float32Array([100, 100, 100, 200, 200, 200, 300, 300, 300]));

  applyGeometryPrecisionCandidateToPrimitive(primitiveA, candidate);

  assert.equal(primitiveB.getAttribute("POSITION"), originalPositionAccessorB, "primitive B must still reference its OWN original Accessor object, unchanged");
  assert.deepEqual(Array.from(originalPositionAccessorB?.getArray() ?? []), Array.from(posB), "primitive B's own position values must be byte/value-for-value unchanged");
});

void test("BC2: the original POSITION accessor is disposed once it was the sole (non-Root) consumer", () => {
  const posA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(posA).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);
  const mesh = doc.createMesh("solo-mesh");
  mesh.addPrimitive(primitive);
  doc.createNode("solo-node").setMesh(mesh);

  const candidate = makeCandidate(new Float32Array([1, 1, 1, 2, 2, 2, 3, 3, 3]));
  applyGeometryPrecisionCandidateToPrimitive(primitive, candidate);

  assert.ok(!doc.getRoot().listAccessors().includes(positionAccessor), "the original sole-consumer Accessor must have been disposed once rebound away from");
  const rebound = primitive.getAttribute("POSITION");
  assert.notEqual(rebound, positionAccessor, "primitive must be rebound to a NEW, independent Accessor object");
});

void test("BC3: a shared POSITION accessor is NOT disposed when only one of its two consumer primitives is rebound", () => {
  const posShared = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const { doc, primitiveA, primitiveB } = buildTwoPrimitiveMesh(posShared, posShared, { sharedAccessor: true });
  const originalSharedAccessor = primitiveA.getAttribute("POSITION");
  assert.ok(originalSharedAccessor, "fixture precondition: primitive A must have a POSITION accessor");
  assert.equal(primitiveB.getAttribute("POSITION"), originalSharedAccessor, "fixture precondition: shared accessor");

  const candidate = makeCandidate(new Float32Array([9, 9, 9, 8, 8, 8, 7, 7, 7]));
  applyGeometryPrecisionCandidateToPrimitive(primitiveA, candidate);

  assert.ok(doc.getRoot().listAccessors().includes(originalSharedAccessor), "the shared Accessor must remain live -- primitive B is still a real consumer");
  assert.equal(primitiveB.getAttribute("POSITION"), originalSharedAccessor, "primitive B must still reference the ORIGINAL, unmodified shared Accessor object");
  assert.deepEqual(Array.from(originalSharedAccessor?.getArray() ?? []), Array.from(posShared), "the original shared Accessor's own array must be completely unchanged");
});

void test("BC4/BC5: the rebound primitive's new POSITION values exactly equal the candidate's positions, via an independent defensive copy", () => {
  const posA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const posB = new Float32Array([5, 5, 5, 6, 6, 6, 7, 7, 7]);
  const { primitiveA } = buildTwoPrimitiveMesh(posA, posB);
  const candidatePositions = new Float32Array([11, 12, 13, 14, 15, 16, 17, 18, 19]);
  const candidate = makeCandidate(candidatePositions);

  applyGeometryPrecisionCandidateToPrimitive(primitiveA, candidate);

  const newAccessor = primitiveA.getAttribute("POSITION");
  assert.ok(newAccessor !== null);
  const newArray = newAccessor?.getArray();
  assert.deepEqual(Array.from(newArray ?? []), Array.from(candidatePositions));
  assert.notEqual(newArray, candidatePositions, "the accessor's backing array must be an independent defensive copy, never the candidate's own owned buffer reference");
});

void test("BC6: throws a clear error when applied to a primitive with no POSITION accessor at all", () => {
  const { primitiveNoPosition } = buildNoPositionPrimitiveMesh();
  const candidate = makeCandidate(new Float32Array([1, 1, 1]));
  assert.throws(() => applyGeometryPrecisionCandidateToPrimitive(primitiveNoPosition, candidate), /no POSITION accessor/);
});
