/**
 * RSP-6E §12/§13/§14/§40 test matrix (CORR1 Blocker B): real glTF
 * attribute extraction (including real normalized-integer
 * denormalization), the single-source-of-truth UV-seam lock/evidence
 * relationship, real sibling-primitive material-boundary proof, and the
 * full end-to-end `evaluateGeneratedCandidatePreservation` assembly --
 * every fixture below is a real, hand-verified `@gltf-transform/core`
 * `Document`, never a synthetic pure-function stand-in.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { Document, type Primitive } from "@gltf-transform/core";
import { createLogicalOutputIdentity, type LogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  detectUvSeamProtectedEdges,
  type GeometryPreservationAttributeChannel,
  type GeometryPreservationResourceBudget,
  type GeometrySimplificationPreservationIntent,
} from "@retrostage-prep/geometry";

import {
  computeGeometryPreservationMaterialBoundaryInput,
  evaluateGeneratedCandidatePreservation,
  extractGeometryPreservationAttributeChannel,
  resolveGeometryPreservationAttributeChannels,
  resolveGeometryPreservationUvSeamInputs,
  type GeometryCandidateUvSeamProtectionResolution,
} from "./geometry-candidate-preservation-adapter.ts";

const IDENTITY = { sourceGraphHash: "sha256:test-preservation-adapter", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
const LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6e-preservation-adapter-test-fixture");

const RESOURCE_BUDGET: GeometryPreservationResourceBudget = {
  maxInputTriangleCount: 1000,
  maxProtectedEdgeCount: 1000,
  maxReferenceViewCount: 4,
  maxRasterWidth: 64,
  maxRasterHeight: 64,
  maxTotalRasterPixels: 100_000,
  maxAttributeScalarCount: 32,
  maxEdgeRecordsForPreservationAnalysis: 10_000,
  maxReportedMissingEdgeLocations: 100,
  maxReportedThinRegionLocations: 100,
};

const BASELINE_INTENT: GeometrySimplificationPreservationIntent = {
  mode: "BASELINE",
  protectPrimitiveBorders: false,
  protectUvSeams: false,
  attributeWeights: [],
  fallback: "NONE",
};

/**
 * Two triangles, six DISTINCT vertices (no shared index between the two
 * triangles despite two of them sharing a real geometric edge) --
 * triangle 1: (0,0,0)[0]-(1,0,0)[1]-(0,1,0)[2], triangle 2:
 * (1,0,0)[3]-(0,0,0)[4]-(1,1,0)[5]. Edge {0,1} and edge {3,4} share the
 * exact same position-pair ((0,0,0)-(1,0,0)) but carry DIFFERENT UV
 * values at both position-matched endpoints -- a real, deliberately-
 * authored glTF UV seam (RSP-6E §13), the standard "duplicated vertices
 * along a UV cut" representation.
 */
function buildUvSeamQuadDocument(): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0]);
  const uvs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 0.5, 0, 0.5, 1, 1]);
  const indices = new Uint32Array([0, 1, 2, 3, 4, 5]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(uvs).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(indexAccessor)
    .setMode(4); // TRIANGLES
  const mesh = doc.createMesh("uv-seam-quad-mesh");
  mesh.addPrimitive(primitive);
  const node = doc.createNode("uv-seam-quad-node").setMesh(mesh);
  doc.createScene("uv-seam-quad-scene").addChild(node);
  return doc;
}

function firstPrimitive(doc: Document): Primitive {
  const primitive = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
  assert.ok(primitive !== undefined);
  return primitive;
}

/**
 * Two SEPARATE, single-triangle primitives sharing one parent mesh.
 * Primitive A: (0,0,0)[0]-(1,0,0)[1]-(0,1,0)[2]. Primitive B: its own,
 * separate vertex copies at (1,0,0)[0]-(0,0,0)[1]-(1,-1,0)[2] -- B's own
 * edge {0,1} (positions (1,0,0)-(0,0,0)) is the SAME position-pair as A's
 * own edge {0,1} (positions (0,0,0)-(1,0,0)), a real, geometrically-
 * matching shared boundary (RSP-6E §14).
 */
function buildTwoPrimitiveBoundaryMesh(sameMaterial: boolean): { readonly doc: Document; readonly primitiveA: Primitive; readonly primitiveB: Primitive } {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const materialA = doc.createMaterial("materialA");
  const materialB = sameMaterial ? materialA : doc.createMaterial("materialB");

  const posA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const idxA = new Uint32Array([0, 1, 2]);
  const positionAccessorA = doc.createAccessor("POSITION_A").setType("VEC3").setArray(posA).setBuffer(buffer);
  const indexAccessorA = doc.createAccessor("indices_A").setType("SCALAR").setArray(idxA).setBuffer(buffer);
  const primitiveA = doc.createPrimitive().setAttribute("POSITION", positionAccessorA).setIndices(indexAccessorA).setMode(4).setMaterial(materialA);

  const posB = new Float32Array([1, 0, 0, 0, 0, 0, 1, -1, 0]);
  const idxB = new Uint32Array([0, 1, 2]);
  const positionAccessorB = doc.createAccessor("POSITION_B").setType("VEC3").setArray(posB).setBuffer(buffer);
  const indexAccessorB = doc.createAccessor("indices_B").setType("SCALAR").setArray(idxB).setBuffer(buffer);
  const primitiveB = doc.createPrimitive().setAttribute("POSITION", positionAccessorB).setIndices(indexAccessorB).setMode(4).setMaterial(materialB);

  const mesh = doc.createMesh("two-prim-boundary-mesh");
  mesh.addPrimitive(primitiveA);
  mesh.addPrimitive(primitiveB);
  const node = doc.createNode("two-prim-boundary-node").setMesh(mesh);
  doc.createScene("two-prim-boundary-scene").addChild(node);
  return { doc, primitiveA, primitiveB };
}

// ---------------------------------------------------------------------------
// Real attribute extraction (RSP-6E §9).
// ---------------------------------------------------------------------------

void test("extractGeometryPreservationAttributeChannel: real per-vertex NORMAL extraction, exact values", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const indices = new Uint32Array([0, 1, 2]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("NORMAL", normalAccessor).setIndices(indexAccessor).setMode(4);

  const channel = extractGeometryPreservationAttributeChannel(primitive, "NORMAL");
  assert.ok(channel !== undefined);
  assert.equal(channel.semantic, "NORMAL");
  assert.equal(channel.componentCount, 3);
  assert.deepEqual(Array.from(channel.values), [0, 0, 1, 0, 0, 1, 0, 0, 1]);
});

void test("extractGeometryPreservationAttributeChannel: real normalized UNSIGNED_BYTE COLOR_0 denormalization (CORR1 Blocker B -- correct normalized-integer conversion)", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const colorBytes = new Uint8Array([255, 128, 0, 255, 0, 0, 255, 255, 64, 64, 64, 255]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const colorAccessor = doc.createAccessor("COLOR_0").setType("VEC4").setArray(colorBytes).setNormalized(true).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("COLOR_0", colorAccessor).setIndices(indexAccessor).setMode(4);

  // Sanity: the RAW backing accessor array is untouched (still the raw bytes).
  assert.equal(colorAccessor.getArray()?.[0], 255);
  assert.equal(colorAccessor.getArray()?.[1], 128);

  const channel = extractGeometryPreservationAttributeChannel(primitive, "COLOR_0");
  assert.ok(channel !== undefined);
  assert.equal(channel.componentCount, 4);
  // getElement()-based real denormalization: 255/255=1, 128/255~=0.50196, 0/255=0.
  assert.ok(Math.abs((channel.values[0] ?? -1) - 1.0) < 1e-6, "255 normalized UBYTE must denormalize to 1.0, not remain the raw byte 255");
  assert.ok(Math.abs((channel.values[1] ?? -1) - 128 / 255) < 1e-6);
  assert.ok(Math.abs((channel.values[2] ?? -1) - 0) < 1e-6);
  assert.ok(Math.abs((channel.values[4] ?? -1) - 0) < 1e-6);
  assert.ok(Math.abs((channel.values[6] ?? -1) - 1.0) < 1e-6);
  assert.ok(Math.abs((channel.values[8] ?? -1) - 64 / 255) < 1e-6);
});

void test("extractGeometryPreservationAttributeChannel: missing accessor -> undefined, never a fabricated zero-filled channel", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);
  assert.equal(extractGeometryPreservationAttributeChannel(primitive, "COLOR_0"), undefined);
});

void test("resolveGeometryPreservationAttributeChannels: BASELINE mode -> NOT_REQUESTED, even when attributeWeights names a present semantic", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("NORMAL", normalAccessor).setIndices(indexAccessor).setMode(4);

  const result = resolveGeometryPreservationAttributeChannels(
    primitive,
    { ...BASELINE_INTENT, attributeWeights: [{ semantic: "NORMAL", weight: 1 }] },
    RESOURCE_BUDGET,
  );
  // CORR4 Blocker 2 (§4.1): NOT_REQUESTED always carries allocatedScalarCount: 0 -- nothing was ever allocated.
  assert.deepEqual(result, { kind: "NOT_REQUESTED", allocatedScalarCount: 0 });
});

void test("resolveGeometryPreservationAttributeChannels: ATTRIBUTE_AWARE mode extracts every named, present semantic when all are present -> READY", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("NORMAL", normalAccessor).setIndices(indexAccessor).setMode(4);

  const result = resolveGeometryPreservationAttributeChannels(
    primitive,
    { ...BASELINE_INTENT, mode: "ATTRIBUTE_AWARE", attributeWeights: [{ semantic: "NORMAL", weight: 1 }] },
    RESOURCE_BUDGET,
  );
  assert.equal(result.kind, "READY");
  if (result.kind !== "READY") {
    return;
  }
  assert.equal(result.channels.length, 1);
  assert.equal(result.channels[0]?.semantic, "NORMAL");
  // CORR4 Blocker 2 (§4.1): allocatedScalarCount is the REAL allocated total -- 3 vertices * 3 (VEC3) = 9 scalars.
  assert.equal(result.allocatedScalarCount, 9);
});

void test("resolveGeometryPreservationAttributeChannels (CORR2 Blocker 5/\u00a713): a named semantic with no matching accessor fails closed with INPUT_UNAVAILABLE -- never silently omitted from a shorter, still-\"successful\" channel list", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("NORMAL", normalAccessor).setIndices(indexAccessor).setMode(4);

  const result = resolveGeometryPreservationAttributeChannels(
    primitive,
    {
      ...BASELINE_INTENT,
      mode: "ATTRIBUTE_AWARE",
      attributeWeights: [
        { semantic: "NORMAL", weight: 1 },
        { semantic: "COLOR_0", weight: 1 },
      ],
    },
    RESOURCE_BUDGET,
  );
  assert.equal(result.kind, "INPUT_UNAVAILABLE");
});

void test("resolveGeometryPreservationAttributeChannels (CORR2 Blocker 5): projected total scalar cost is computed from cheap accessor metadata BEFORE allocation, and RESOURCE_LIMIT is returned when it exceeds maxAttributeScalarCount -- never allocate-first-reject-later", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("NORMAL", normalAccessor).setIndices(indexAccessor).setMode(4);

  // 3 vertices * 3 components (NORMAL) = 9 total scalars -- exceeds a
  // deliberately tiny budget of 5.
  const result = resolveGeometryPreservationAttributeChannels(
    primitive,
    { ...BASELINE_INTENT, mode: "ATTRIBUTE_AWARE", attributeWeights: [{ semantic: "NORMAL", weight: 1 }] },
    { ...RESOURCE_BUDGET, maxAttributeScalarCount: 5 },
  );
  assert.equal(result.kind, "RESOURCE_LIMIT");
});

void test("resolveGeometryPreservationAttributeChannels: a present accessor whose element count disagrees with the primitive's own POSITION vertex count -> INVALID_CHANNEL", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  // Deliberately mismatched length -- 2 NORMAL entries for 3 vertices.
  const normals = new Float32Array([0, 0, 1, 0, 0, 1]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("NORMAL", normalAccessor).setIndices(indexAccessor).setMode(4);

  const result = resolveGeometryPreservationAttributeChannels(
    primitive,
    { ...BASELINE_INTENT, mode: "ATTRIBUTE_AWARE", attributeWeights: [{ semantic: "NORMAL", weight: 1 }] },
    RESOURCE_BUDGET,
  );
  assert.equal(result.kind, "INVALID_CHANNEL");
});

// ---------------------------------------------------------------------------
// UV-seam lock / single source of truth (RSP-6E §13, CORR1 item 6/Blocker B).
// ---------------------------------------------------------------------------

void test("resolveGeometryPreservationUvSeamInputs: protectUvSeams=false -> NOT_REQUESTED", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);
  const result = resolveGeometryPreservationUvSeamInputs(primitive, BASELINE_INTENT, positions, indices, RESOURCE_BUDGET);
  assert.deepEqual(result, { kind: "NOT_REQUESTED" });
});

void test("resolveGeometryPreservationUvSeamInputs: real seam detected -> READY, and the locked vertex indices are exactly the union of the SAME edges detectUvSeamProtectedEdges itself reports (single source of truth)", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, RESOURCE_BUDGET);
  assert.equal(result.kind, "READY");
  if (result.kind !== "READY") {
    return;
  }

  const directDetection = detectUvSeamProtectedEdges(
    positions,
    indices,
    result.uvChannel,
    RESOURCE_BUDGET.maxProtectedEdgeCount,
    RESOURCE_BUDGET.maxEdgeRecordsForPreservationAnalysis,
  );
  assert.equal(directDetection.kind, "DETECTED");
  if (directDetection.kind !== "DETECTED") {
    return;
  }
  const expected = new Set<number>();
  for (const edge of directDetection.edges) {
    expected.add(edge.vertexIndexA);
    expected.add(edge.vertexIndexB);
  }
  assert.deepEqual(result.lockedVertexIndices, [...expected].sort((a, b) => a - b));
  assert.deepEqual(result.protectedEdges, directDetection.edges);
  assert.ok(result.lockedVertexIndices.length > 0, "the fixture's own deliberately-authored seam must actually be detected");
  // Exact expectation given this fixture's own construction (see
  // buildUvSeamQuadDocument's own doc comment): the seam spans vertices 0, 1, 3, 4.
  assert.deepEqual(result.lockedVertexIndices, [0, 1, 3, 4]);
});

void test("resolveGeometryPreservationUvSeamInputs (CORR2 Blocker 1): protectUvSeams=true but no TEXCOORD_0 -> INPUT_UNAVAILABLE, never a silently-empty lock that lets simplification proceed anyway", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, new Uint32Array([0, 1, 2]), RESOURCE_BUDGET);
  assert.equal(result.kind, "INPUT_UNAVAILABLE");
});

void test("resolveGeometryPreservationUvSeamInputs (CORR2 Blocker 1): a resource-limited seam scan -> RESOURCE_LIMIT, distinct from INPUT_UNAVAILABLE", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  // 2 triangles * 3 directed edge-records = 6, exceeding a deliberately
  // tiny maxEdgeRecordsForPreservationAnalysis of 1.
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, { ...RESOURCE_BUDGET, maxEdgeRecordsForPreservationAnalysis: 1 });
  assert.equal(result.kind, "RESOURCE_LIMIT");
});

// ---------------------------------------------------------------------------
// CORR3 Blocker 2: UV TEXCOORD extraction bounded BEFORE allocation, and
// avoiding double-counting the attribute budget by reusing an
// already-extracted TEXCOORD_0 channel.
// ---------------------------------------------------------------------------

void test("resolveGeometryPreservationUvSeamInputs (CORR3 Blocker 2): a TEXCOORD_0 accessor whose required scalar count exceeds resourceBudget.maxAttributeScalarCount -> RESOURCE_LIMIT, rejected from cheap accessor metadata alone, never allocation-first-reject-later", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  // The fixture's TEXCOORD_0 accessor has 6 vertices * 2 components = 12
  // required scalars; a budget of 5 is deliberately far too small.
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, { ...RESOURCE_BUDGET, maxAttributeScalarCount: 5 });
  assert.equal(result.kind, "RESOURCE_LIMIT");
});

void test("resolveGeometryPreservationUvSeamInputs (CORR3 Blocker 2): a TEXCOORD_0 accessor with the wrong componentCount (not VEC2) -> INPUT_UNAVAILABLE, detected from cheap accessor metadata before any allocation", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const wrongShapedUv = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]); // VEC3, not VEC2
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC3").setArray(wrongShapedUv).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("TEXCOORD_0", uvAccessor).setIndices(indexAccessor).setMode(4);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, new Uint32Array([0, 1, 2]), RESOURCE_BUDGET);
  assert.equal(result.kind, "INPUT_UNAVAILABLE");
  if (result.kind === "INPUT_UNAVAILABLE") {
    assert.match(result.reason, /componentCount/);
  }
});

void test("resolveGeometryPreservationUvSeamInputs (CORR3 Blocker 2): a TEXCOORD_0 accessor whose element count does not match the prepared POSITION vertex domain -> INPUT_UNAVAILABLE, detected from cheap accessor metadata before any allocation", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]); // 3 vertices
  const mismatchedUv = new Float32Array([0, 0, 1, 0]); // only 2 UV pairs, not 3
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(mismatchedUv).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(new Uint32Array([0, 1, 2])).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setAttribute("TEXCOORD_0", uvAccessor).setIndices(indexAccessor).setMode(4);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, new Uint32Array([0, 1, 2]), RESOURCE_BUDGET);
  assert.equal(result.kind, "INPUT_UNAVAILABLE");
  if (result.kind === "INPUT_UNAVAILABLE") {
    assert.match(result.reason, /prepared POSITION vertex domain/);
  }
});

void test("resolveGeometryPreservationUvSeamInputs (CORR3 Blocker 2/§4): when alreadyExtractedTexcoord0Channel is supplied, it is REUSED directly (no re-extraction from the primitive's own accessor, no second budget check) -- proven by supplying deliberately WRONG UV data that reports zero seams, even though the primitive's real TEXCOORD_0 accessor has a genuine seam", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  // A fabricated "already extracted" channel with IDENTICAL UVs at every
  // vertex -- if this were re-derived from the primitive's own real
  // TEXCOORD_0 accessor (which has a genuine seam, per
  // buildUvSeamQuadDocument's own doc comment), READY would report two
  // protected edges. Reporting zero instead proves the supplied channel,
  // not the accessor, was actually used.
  const noSeamChannel: GeometryPreservationAttributeChannel = {
    semantic: "TEXCOORD_0",
    componentCount: 2,
    values: new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  };

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, RESOURCE_BUDGET, noSeamChannel);
  assert.equal(result.kind, "READY");
  if (result.kind === "READY") {
    assert.equal(result.uvChannel, noSeamChannel, "the supplied channel object itself must be reused, not replaced by a freshly-extracted one");
    assert.deepEqual(result.protectedEdges, [], "with identical UVs at every vertex, no seam can be detected -- proves the supplied (not the real) channel was actually used");
  }
});

void test("resolveGeometryPreservationUvSeamInputs (CORR3 Blocker 2/§4): alreadyExtractedTexcoord0Channel bypasses the maxAttributeScalarCount check entirely -- an intentionally-too-small budget does not reject a reused channel (the caller already budget-checked it once)", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const realChannel = extractGeometryPreservationAttributeChannel(primitive, "TEXCOORD_0");
  assert.ok(realChannel !== undefined);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  // maxAttributeScalarCount: 1 would reject a FRESH extraction outright
  // (see the RESOURCE_LIMIT test above, which uses a budget of 5 for the
  // same 12-scalar accessor) -- reusing an already-extracted channel must
  // never re-run that check.
  const result = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, { ...RESOURCE_BUDGET, maxAttributeScalarCount: 1 }, realChannel);
  assert.equal(result.kind, "READY");
});

// ---------------------------------------------------------------------------
// CORR4 Blocker 2 (§4): resolveGeometryPreservationAttributeChannels and
// resolveGeometryPreservationUvSeamInputs each independently bound their
// OWN allocation against the resourceBudget -- but when TEXCOORD_0 is NOT
// itself one of the weighted attribute channels, both resolvers could
// previously each independently consume up to the FULL
// resourceBudget.maxAttributeScalarCount, letting their REAL combined
// allocation exceed the budget even though each individually appeared to
// fit (CORR4 §4: "weighted NORMAL=18 + seam TEXCOORD_0=12, budget=20 --
// both pass individually but total=30 must fail"). These two tests prove
// the fix: the combined-total rejection, and that a REUSED TEXCOORD_0
// channel (already owned by the weighted extraction) is never
// double-charged for the very same combined check.
// ---------------------------------------------------------------------------

void test("resolveGeometryPreservationUvSeamInputs (CORR4 Blocker 2/§4.4): weighted NORMAL (18 scalars) fits alone, a fresh TEXCOORD_0 (12 scalars) fits alone, but their COMBINED total (30) exceeds maxAttributeScalarCount (20) -- RESOURCE_LIMIT, never a second allocation on top of the first", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0]); // 6 vertices
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]); // 6 * VEC3 = 18 scalars
  const uvs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 0.5, 0, 0.5, 1, 1]); // 6 * VEC2 = 12 scalars
  const indices = new Uint32Array([0, 1, 2, 3, 4, 5]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(uvs).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor)
    .setAttribute("NORMAL", normalAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(indexAccessor)
    .setMode(4);

  const intent: GeometrySimplificationPreservationIntent = {
    mode: "ATTRIBUTE_AWARE",
    protectPrimitiveBorders: false,
    protectUvSeams: true,
    attributeWeights: [{ semantic: "NORMAL", weight: 1 }],
    fallback: "NONE",
  };
  const budget = { ...RESOURCE_BUDGET, maxAttributeScalarCount: 20 };

  const attributeResolution = resolveGeometryPreservationAttributeChannels(primitive, intent, budget);
  assert.equal(attributeResolution.kind, "READY", "fixture sanity: NORMAL alone (18 scalars) must fit within a budget of 20");
  if (attributeResolution.kind !== "READY") {
    return;
  }
  assert.equal(attributeResolution.allocatedScalarCount, 18);

  // TEXCOORD_0 was NOT one of the weighted channels -- no reuse is possible.
  const reusableTexcoord0Channel = attributeResolution.channels.find((channel) => channel.semantic === "TEXCOORD_0");
  assert.equal(reusableTexcoord0Channel, undefined, "fixture sanity: TEXCOORD_0 must not have been extracted as a weighted channel");

  const fixtureSanity = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, budget);
  assert.equal(fixtureSanity.kind, "READY", "fixture sanity: a fresh 12-scalar TEXCOORD_0 extraction fits alone against the full 20-scalar budget");

  const uvSeamResolution = resolveGeometryPreservationUvSeamInputs(
    primitive,
    intent,
    positions,
    indices,
    budget,
    reusableTexcoord0Channel,
    attributeResolution.allocatedScalarCount,
  );
  assert.equal(
    uvSeamResolution.kind,
    "RESOURCE_LIMIT",
    "18 (already allocated by the weighted NORMAL extraction) + 12 (this fresh TEXCOORD_0 extraction) = 30, exceeding the 20-scalar budget -- must fail before a second Float32Array is allocated, even though each allocation individually fits",
  );
});

void test("resolveGeometryPreservationUvSeamInputs (CORR4 Blocker 2/§4.3): when TEXCOORD_0 IS already one of the weighted attribute channels, reusing it never double-charges the combined budget check -- a budget that exactly fits the weighted total (with zero headroom) still succeeds", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0]); // 6 vertices
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]); // 6 * VEC3 = 18 scalars
  const uvs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 0.5, 0, 0.5, 1, 1]); // 6 * VEC2 = 12 scalars
  const indices = new Uint32Array([0, 1, 2, 3, 4, 5]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(uvs).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor)
    .setAttribute("NORMAL", normalAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(indexAccessor)
    .setMode(4);

  // TEXCOORD_0 is now ITSELF one of the weighted channels, alongside
  // NORMAL -- resolveGeometryPreservationAttributeChannels's own single
  // combined check (18 + 12 = 30) already bounds BOTH together, so the
  // budget below (exactly 30, zero headroom) is deliberately chosen so
  // that a double-charged reuse (30 already allocated + 12 charged AGAIN
  // for the "fresh" extraction = 42) would incorrectly fail, while the
  // correct zero-additional-cost reuse succeeds at exactly 30.
  const intent: GeometrySimplificationPreservationIntent = {
    mode: "ATTRIBUTE_AWARE",
    protectPrimitiveBorders: false,
    protectUvSeams: true,
    attributeWeights: [
      { semantic: "NORMAL", weight: 1 },
      { semantic: "TEXCOORD_0", weight: 1 },
    ],
    fallback: "NONE",
  };
  const budget = { ...RESOURCE_BUDGET, maxAttributeScalarCount: 30 };

  const attributeResolution = resolveGeometryPreservationAttributeChannels(primitive, intent, budget);
  assert.equal(attributeResolution.kind, "READY", "fixture sanity: NORMAL (18) + TEXCOORD_0 (12) = 30 exactly fits a budget of 30");
  if (attributeResolution.kind !== "READY") {
    return;
  }
  assert.equal(attributeResolution.allocatedScalarCount, 30);

  const reusableTexcoord0Channel = attributeResolution.channels.find((channel) => channel.semantic === "TEXCOORD_0");
  assert.ok(reusableTexcoord0Channel !== undefined, "fixture sanity: TEXCOORD_0 must have been extracted as one of the weighted channels");

  const uvSeamResolution = resolveGeometryPreservationUvSeamInputs(
    primitive,
    intent,
    positions,
    indices,
    budget,
    reusableTexcoord0Channel,
    attributeResolution.allocatedScalarCount,
  );
  assert.equal(
    uvSeamResolution.kind,
    "READY",
    "reusing the already-extracted TEXCOORD_0 channel must add ZERO new allocation -- double-charging it would incorrectly push the combined total to 42 against a budget of 30",
  );
});

// ---------------------------------------------------------------------------
// Real material-boundary proof (RSP-6E §14, CORR1 item A2/Blocker B).
// ---------------------------------------------------------------------------

void test("computeGeometryPreservationMaterialBoundaryInput: NOT_APPLICABLE when the primitive has no siblings", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);

  const result = computeGeometryPreservationMaterialBoundaryInput(primitive, [primitive], positions, indices, RESOURCE_BUDGET);
  assert.equal(result.kind, "NOT_APPLICABLE");
});

void test("computeGeometryPreservationMaterialBoundaryInput: NOT_APPLICABLE when every sibling shares the same material identity", () => {
  const { primitiveA, primitiveB } = buildTwoPrimitiveBoundaryMesh(true);
  const positions = primitiveA.getAttribute("POSITION")?.getArray();
  const indices = primitiveA.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);
  const result = computeGeometryPreservationMaterialBoundaryInput(primitiveA, [primitiveA, primitiveB], positions, indices, RESOURCE_BUDGET);
  assert.equal(result.kind, "NOT_APPLICABLE");
});

void test("computeGeometryPreservationMaterialBoundaryInput: PROVEN with the real, geometrically-matched border edge when a different-material sibling shares a boundary", () => {
  const { primitiveA, primitiveB } = buildTwoPrimitiveBoundaryMesh(false);
  const positions = primitiveA.getAttribute("POSITION")?.getArray();
  const indices = primitiveA.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);
  const result = computeGeometryPreservationMaterialBoundaryInput(primitiveA, [primitiveA, primitiveB], positions, indices, RESOURCE_BUDGET);
  assert.equal(result.kind, "PROVEN");
  if (result.kind !== "PROVEN") {
    return;
  }
  assert.deepEqual(result.edges, [{ vertexIndexA: 0, vertexIndexB: 1 }]);
});

void test("computeGeometryPreservationMaterialBoundaryInput: PROVEN empty when the target primitive has border edges but none geometrically match any different-material sibling's own border", () => {
  const { primitiveA, primitiveB } = buildTwoPrimitiveBoundaryMesh(false);
  // Move primitive B far away so none of its border-edge positions match A's.
  const buffer = primitiveB.getAttribute("POSITION")?.getArray();
  assert.ok(buffer !== undefined && buffer !== null);
  const farAwayBuffer = buffer as Float32Array;
  for (let i = 0; i < farAwayBuffer.length; i += 3) {
    const value = farAwayBuffer[i] ?? 0;
    farAwayBuffer[i] = value + 1000;
  }
  const positions = primitiveA.getAttribute("POSITION")?.getArray();
  const indices = primitiveA.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);
  const result = computeGeometryPreservationMaterialBoundaryInput(primitiveA, [primitiveA, primitiveB], positions, indices, RESOURCE_BUDGET);
  assert.equal(result.kind, "PROVEN");
  if (result.kind !== "PROVEN") {
    return;
  }
  assert.deepEqual(result.edges, []);
});

void test("computeGeometryPreservationMaterialBoundaryInput: UNAVAILABLE when a different-material sibling is not indexed", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const materialA = doc.createMaterial("materialA");
  const materialB = doc.createMaterial("materialB");
  const posA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const idxA = new Uint32Array([0, 1, 2]);
  const positionAccessorA = doc.createAccessor("POSITION_A").setType("VEC3").setArray(posA).setBuffer(buffer);
  const indexAccessorA = doc.createAccessor("indices_A").setType("SCALAR").setArray(idxA).setBuffer(buffer);
  const primitiveA = doc.createPrimitive().setAttribute("POSITION", positionAccessorA).setIndices(indexAccessorA).setMode(4).setMaterial(materialA);

  const posB = new Float32Array([1, 0, 0, 0, 0, 0, 1, -1, 0]);
  const positionAccessorB = doc.createAccessor("POSITION_B").setType("VEC3").setArray(posB).setBuffer(buffer);
  // Deliberately NOT indexed.
  const primitiveB = doc.createPrimitive().setAttribute("POSITION", positionAccessorB).setMode(4).setMaterial(materialB);

  const mesh = doc.createMesh("unavailable-mesh");
  mesh.addPrimitive(primitiveA);
  mesh.addPrimitive(primitiveB);

  const result = computeGeometryPreservationMaterialBoundaryInput(primitiveA, [primitiveA, primitiveB], posA, idxA, RESOURCE_BUDGET);
  assert.equal(result.kind, "UNAVAILABLE");
});

void test("computeGeometryPreservationMaterialBoundaryInput (CORR2 Blocker 6): exceeding maxEdgeRecordsForPreservationAnalysis -> SKIPPED_RESOURCE_LIMIT, distinct from UNAVAILABLE", () => {
  const { primitiveA, primitiveB } = buildTwoPrimitiveBoundaryMesh(false);
  const positions = primitiveA.getAttribute("POSITION")?.getArray();
  const indices = primitiveA.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);
  // Both primitives together contribute 2 triangles * 3 = 6 directed
  // edge-records; a budget of 1 is deliberately far too small.
  const result = computeGeometryPreservationMaterialBoundaryInput(primitiveA, [primitiveA, primitiveB], positions, indices, {
    ...RESOURCE_BUDGET,
    maxEdgeRecordsForPreservationAnalysis: 1,
  });
  assert.equal(result.kind, "SKIPPED_RESOURCE_LIMIT");
  assert.notEqual(result.kind, "UNAVAILABLE");
});

void test("computeGeometryPreservationMaterialBoundaryInput (CORR4 Blocker 3/§5, static-source ordering proof): the cheap, metadata-only projectedEdgeRecordCount budget gate appears in this module's own source BEFORE its first call to collectBorderEdges(preparedIndices) -- a structural regression, not merely a comment, proving the target primitive's own border-edge scan (which allocates a real per-triangle occurrence map) can never run before the bounded-work gate meant to reject it first. Runtime instrumentation would require invasively mocking collectBorderEdges itself (an unexported, module-private function) -- CORR4 §5 accepts this static-source proof as the practical alternative to that.", () => {
  const adapterSource = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "geometry-candidate-preservation-adapter.ts"), "utf8");
  const functionStart = adapterSource.indexOf("export function computeGeometryPreservationMaterialBoundaryInput");
  assert.ok(functionStart >= 0, "fixture sanity: computeGeometryPreservationMaterialBoundaryInput must still exist in this module's source");
  const nextSectionStart = adapterSource.indexOf("\n// ---", functionStart + 1);
  const functionBody = nextSectionStart >= 0 ? adapterSource.slice(functionStart, nextSectionStart) : adapterSource.slice(functionStart);

  // CORR6: a plain `.indexOf("collectBorderEdges(preparedIndices)")` finds
  // this module's own CORR4 Blocker 3 explanatory comment first ("...the
  // ordering here still called collectBorderEdges(preparedIndices)..."),
  // which appears, as prose, BEFORE the real budget gate in source order --
  // a false failure, not a real ordering regression. Targeting the EXACT
  // executable statement text (never present verbatim in the comment,
  // which never writes out the real `const targetBorderEdges = ...`
  // assignment) and the exact executable `if (...)` gate text removes the
  // ambiguity while still failing this test the moment the real topology
  // scan is ever moved before the real resource gate.
  const budgetGateIndex = functionBody.indexOf("if (projectedEdgeRecordCount > resourceBudget.maxEdgeRecordsForPreservationAnalysis) {");
  const targetScanIndex = functionBody.indexOf("const targetBorderEdges = collectBorderEdges(preparedIndices);");
  assert.ok(budgetGateIndex >= 0, "fixture sanity: the projectedEdgeRecordCount budget if-statement must still exist in this function's source");
  assert.ok(targetScanIndex >= 0, "fixture sanity: the target primitive's own `const targetBorderEdges = collectBorderEdges(preparedIndices);` statement must still exist in this function's source");
  assert.ok(
    budgetGateIndex < targetScanIndex,
    "the cheap, metadata-only resource-limit gate must appear (and therefore execute) BEFORE collectBorderEdges(preparedIndices) -- CORR4 §5: 'do not allocate the target occurrence map before this gate'",
  );
});

// ---------------------------------------------------------------------------
// Full end-to-end evaluation assembly (RSP-6E §40).
// ---------------------------------------------------------------------------

void test("evaluateGeneratedCandidatePreservation: real end-to-end call, identity passthrough, real UV-seam evidence, NOT_APPLICABLE material-boundary evidence for a single, sibling-less primitive", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const uvSeamResolution = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, RESOURCE_BUDGET);
  assert.equal(uvSeamResolution.kind, "READY", "fixture sanity: this document's real TEXCOORD_0 must resolve READY");
  const outcome = evaluateGeneratedCandidatePreservation(
    primitive,
    [primitive],
    {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      preservationIntent: intent,
      validationPolicy: { referenceViews: [], gatePolicy: {} },
      resourceBudget: RESOURCE_BUDGET,
    },
    positions,
    indices,
    indices, // candidateIndices === preparedIndices: nothing was simplified away.
    uvSeamResolution,
  );
  assert.equal(outcome.kind, "EVALUATED");
  if (outcome.kind !== "EVALUATED") {
    return;
  }
  assert.equal(outcome.evaluation.identity.sourceGraphHash, IDENTITY.sourceGraphHash);
  assert.equal(outcome.evaluation.logicalOutputIdentity, LOGICAL_OUTPUT_IDENTITY);
  assert.equal(outcome.evaluation.uvSeams.completeness, "MEASURED");
  if (outcome.evaluation.uvSeams.completeness === "MEASURED") {
    assert.equal(outcome.evaluation.uvSeams.value.sourceProtectedEdgeCount, 2);
    assert.equal(outcome.evaluation.uvSeams.value.candidateMissingProtectedEdgeCount, 0);
  }
  assert.equal(outcome.evaluation.materialBoundaries.completeness, "NOT_APPLICABLE");
  assert.equal(outcome.evaluation.overallStatus, "READY", "an empty gatePolicy can never report anything but READY");
  assert.equal(outcome.evaluation.evaluator.implementationCapability, "GEOMETRY_PRESERVATION_EVALUATION");
  assert.equal(outcome.evaluation.evaluator.determinismClass, "LOGICALLY_DETERMINISTIC");
});

void test("evaluateGeneratedCandidatePreservation: a gate policy constraining missing UV-seam edges reports a real BLOCKED status once a seam edge is actually lost from the candidate", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  // A "candidate" that dropped triangle 2 (indices 3,4,5) entirely -- of
  // the two seam edges ({0,1} and {3,4}), only {3,4} is now missing.
  const candidateIndices = new Uint32Array([0, 1, 2]);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const uvSeamResolution = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, RESOURCE_BUDGET);
  assert.equal(uvSeamResolution.kind, "READY", "fixture sanity: this document's real TEXCOORD_0 must resolve READY");
  const outcome = evaluateGeneratedCandidatePreservation(
    primitive,
    [primitive],
    {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      preservationIntent: intent,
      // CORR4 Blocker 1 (§3.4): a real maximumMissingUvSeamEdges
      // constraint now requires an explicit incompleteEvidenceAction
      // (CORR3 §11.4) -- protectUvSeams stays true and the constraint's
      // own limit stays 0, so this remains a genuine "1 lost protected
      // seam edge -> BLOCKED" proof, not an incomplete-evidence one.
      validationPolicy: { referenceViews: [], gatePolicy: { maximumMissingUvSeamEdges: { limit: 0, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" } },
      resourceBudget: RESOURCE_BUDGET,
    },
    positions,
    indices,
    candidateIndices,
    uvSeamResolution,
  );
  assert.equal(outcome.kind, "EVALUATED");
  if (outcome.kind !== "EVALUATED") {
    return;
  }
  assert.equal(outcome.evaluation.uvSeams.completeness, "MEASURED");
  if (outcome.evaluation.uvSeams.completeness === "MEASURED") {
    assert.equal(outcome.evaluation.uvSeams.value.candidateMissingProtectedEdgeCount, 1);
  }
  assert.equal(outcome.evaluation.overallStatus, "BLOCKED");
  assert.ok(outcome.evaluation.diagnostics.some((d) => d.disposition === "BLOCKED"));
});

// ---------------------------------------------------------------------------
// CORR3 Blocker 3/§3: `evaluateGeneratedCandidatePreservation` converts the
// caller's ONE real `GeometryCandidateUvSeamProtectionResolution` (the
// worker's own single pre-simplification seam-detection call) into the
// pure package's `GeometryPreservationUvSeamInput` -- proving, end to
// end, that every one of the four resolution kinds maps to the matching
// evidence completeness, and that `evaluateGeneratedCandidatePreservation`
// itself never re-derives seam evidence (it only ever forwards the
// caller-supplied resolution). See `geometry-preservation.test.ts`'s own
// "U5" test for the structural proof that the pure package's own
// `evaluateUvSeamEvidence` contains no second `detectUvSeamProtectedEdges`
// call at all.
// ---------------------------------------------------------------------------

void test("evaluateGeneratedCandidatePreservation (CORR3 Blocker 3): a NOT_REQUESTED uvSeamResolution (protectUvSeams=false) converts to NOT_APPLICABLE uvSeams evidence", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const uvSeamResolution = resolveGeometryPreservationUvSeamInputs(primitive, BASELINE_INTENT, positions, indices, RESOURCE_BUDGET);
  assert.equal(uvSeamResolution.kind, "NOT_REQUESTED", "fixture sanity: BASELINE_INTENT never requests protectUvSeams");
  const outcome = evaluateGeneratedCandidatePreservation(
    primitive,
    [primitive],
    {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      preservationIntent: BASELINE_INTENT,
      validationPolicy: { referenceViews: [], gatePolicy: {} },
      resourceBudget: RESOURCE_BUDGET,
    },
    positions,
    indices,
    indices,
    uvSeamResolution,
  );
  assert.equal(outcome.kind, "EVALUATED");
  if (outcome.kind === "EVALUATED") {
    assert.equal(outcome.evaluation.uvSeams.completeness, "NOT_APPLICABLE");
  }
});

void test("evaluateGeneratedCandidatePreservation (CORR3 Blocker 3): an INPUT_UNAVAILABLE uvSeamResolution converts to UNAVAILABLE uvSeams evidence, never silently dropped or upgraded", () => {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const indices = new Uint32Array([0, 1, 2]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const uvSeamResolution = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, RESOURCE_BUDGET);
  assert.equal(uvSeamResolution.kind, "INPUT_UNAVAILABLE", "fixture sanity: no TEXCOORD_0 accessor exists on this primitive");
  const outcome = evaluateGeneratedCandidatePreservation(
    primitive,
    [primitive],
    {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      preservationIntent: intent,
      validationPolicy: { referenceViews: [], gatePolicy: {} },
      resourceBudget: RESOURCE_BUDGET,
    },
    positions,
    indices,
    indices,
    uvSeamResolution,
  );
  assert.equal(outcome.kind, "EVALUATED");
  if (outcome.kind === "EVALUATED") {
    assert.equal(outcome.evaluation.uvSeams.completeness, "UNAVAILABLE");
  }
});

void test("evaluateGeneratedCandidatePreservation (CORR3 Blocker 3): a RESOURCE_LIMIT uvSeamResolution converts to SKIPPED_RESOURCE_LIMIT uvSeams evidence, distinct from UNAVAILABLE", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const uvSeamResolution = resolveGeometryPreservationUvSeamInputs(primitive, intent, positions, indices, { ...RESOURCE_BUDGET, maxAttributeScalarCount: 5 });
  assert.equal(uvSeamResolution.kind, "RESOURCE_LIMIT", "fixture sanity: the too-small maxAttributeScalarCount budget from the CORR3 Blocker 2 test above");
  const outcome = evaluateGeneratedCandidatePreservation(
    primitive,
    [primitive],
    {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      preservationIntent: intent,
      validationPolicy: { referenceViews: [], gatePolicy: {} },
      resourceBudget: RESOURCE_BUDGET,
    },
    positions,
    indices,
    indices,
    uvSeamResolution,
  );
  assert.equal(outcome.kind, "EVALUATED");
  if (outcome.kind === "EVALUATED") {
    assert.equal(outcome.evaluation.uvSeams.completeness, "SKIPPED_RESOURCE_LIMIT");
    assert.notEqual(outcome.evaluation.uvSeams.completeness, "UNAVAILABLE");
  }
});

void test("evaluateGeneratedCandidatePreservation (CORR3 Blocker 3): a READY uvSeamResolution's PROVEN edges are forwarded verbatim -- never re-detected -- proven by supplying a hand-fabricated resolution whose edges could not have come from real seam detection on this fixture", () => {
  const doc = buildUvSeamQuadDocument();
  const primitive = firstPrimitive(doc);
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  // A hand-fabricated READY resolution reporting only ONE protected edge
  // (real detection on this fixture reports TWO -- see the "real seam
  // detected" test above). If `evaluateGeneratedCandidatePreservation`
  // ever re-ran seam detection instead of forwarding this resolution
  // verbatim, sourceProtectedEdgeCount would come back as 2, not 1.
  const fabricatedResolution: GeometryCandidateUvSeamProtectionResolution = {
    kind: "READY",
    uvChannel: { semantic: "TEXCOORD_0", componentCount: 2, values: new Float32Array(12) },
    lockedVertexIndices: [0, 1],
    protectedEdges: [{ vertexIndexA: 0, vertexIndexB: 1 }],
  };

  const intent: GeometrySimplificationPreservationIntent = { ...BASELINE_INTENT, protectUvSeams: true };
  const outcome = evaluateGeneratedCandidatePreservation(
    primitive,
    [primitive],
    {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      preservationIntent: intent,
      validationPolicy: { referenceViews: [], gatePolicy: {} },
      resourceBudget: RESOURCE_BUDGET,
    },
    positions,
    indices,
    indices,
    fabricatedResolution,
  );
  assert.equal(outcome.kind, "EVALUATED");
  if (outcome.kind === "EVALUATED") {
    assert.equal(outcome.evaluation.uvSeams.completeness, "MEASURED");
    if (outcome.evaluation.uvSeams.completeness === "MEASURED") {
      assert.equal(outcome.evaluation.uvSeams.value.sourceProtectedEdgeCount, 1, "must reflect the SUPPLIED resolution's single edge, not the fixture's real two-edge seam -- proves no second detection occurred");
    }
  }
});

// ---------------------------------------------------------------------------
// RSP-6F-B §43: FINAL (Stage-40-quantized) candidate positions must reach
// RSP-6E preservation evaluation -- proving evaluateGeneratedCandidatePreservation's
// new, purely-additive candidatePositions parameter actually changes the
// MEASURED silhouette evidence (a test that would pass with it ignored,
// i.e. one that never actually varies the rasterized geometry, is
// insufficient -- RSP-6F-B §60).
// ---------------------------------------------------------------------------

function buildCenteredSquareDocument(): { readonly doc: Document; readonly primitive: Primitive } {
  const doc = new Document();
  const buffer = doc.createBuffer();
  // A square filling most of the [-1,1] view, split into 2 triangles --
  // mirrors @retrostage-prep/geometry's own geometry-preservation.test.ts
  // "quadFixture" exactly, so this is a KNOWN-GOOD rasterization fixture.
  const positions = new Float32Array([-0.8, -0.8, 0, 0.8, -0.8, 0, 0.8, 0.8, 0, -0.8, 0.8, 0]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(indices).setBuffer(buffer);
  const primitive = doc.createPrimitive().setAttribute("POSITION", positionAccessor).setIndices(indexAccessor).setMode(4);
  const mesh = doc.createMesh("square-mesh");
  mesh.addPrimitive(primitive);
  doc.createNode("square-node").setMesh(mesh);
  return { doc, primitive };
}

void test("RSP-6F-B §43: evaluateGeneratedCandidatePreservation's candidatePositions parameter is threaded through to the pure evaluator -- supplying quantized positions that moved the geometry produces a MEASURABLY different silhouette than omitting it", () => {
  const { primitive } = buildCenteredSquareDocument();
  const positions = primitive.getAttribute("POSITION")?.getArray();
  const indices = primitive.getIndices()?.getArray();
  assert.ok(positions !== undefined && positions !== null && indices !== undefined && indices !== null);

  const identityMatrix: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const view = { viewId: "front", clipFromPreparedPosition: identityMatrix, rasterWidth: 32, rasterHeight: 32 };

  // "Quantized" positions that shift the whole square far to the right,
  // well outside the original square's own screen footprint -- a
  // deliberately dramatic displacement so the resulting silhouette
  // difference cannot be mistaken for quantization rounding noise.
  const shiftedPositions = Float32Array.from(positions, (value, index) => (index % 3 === 0 ? value + 1.6 : value));

  const buildOutcome = (candidatePositions: Float32Array | undefined) =>
    evaluateGeneratedCandidatePreservation(
      primitive,
      [primitive],
      {
        identity: IDENTITY,
        logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
        preservationIntent: BASELINE_INTENT,
        validationPolicy: { referenceViews: [view], gatePolicy: {} },
        resourceBudget: RESOURCE_BUDGET,
      },
      positions,
      indices,
      indices, // candidateIndices === preparedIndices: topology unchanged, only positions moved.
      { kind: "NOT_REQUESTED" },
      candidatePositions,
    );

  const withoutCandidatePositions = buildOutcome(undefined);
  const withCandidatePositions = buildOutcome(shiftedPositions);

  assert.equal(withoutCandidatePositions.kind, "EVALUATED");
  assert.equal(withCandidatePositions.kind, "EVALUATED");
  if (withoutCandidatePositions.kind !== "EVALUATED" || withCandidatePositions.kind !== "EVALUATED") return;

  const unchangedMean = withoutCandidatePositions.evaluation.silhouette.meanXorOverUnionOfMeasuredViews;
  const shiftedMean = withCandidatePositions.evaluation.silhouette.meanXorOverUnionOfMeasuredViews;

  assert.ok(unchangedMean !== undefined && shiftedMean !== undefined, "fixture sanity: both views must produce a measured silhouette ratio");
  assert.ok((unchangedMean ?? 0) < 0.05, "omitting candidatePositions must fall back to preparedPositions for the candidate raster too -- source and candidate are identical, so overlap must be near-perfect");
  assert.ok((shiftedMean ?? 0) > 0.5, "supplying shifted candidatePositions must be reflected in the candidate raster -- the two squares barely overlap once shifted");
  assert.notEqual(unchangedMean, shiftedMean, "candidatePositions must be genuinely consumed by the pure evaluator, not silently ignored");
});
