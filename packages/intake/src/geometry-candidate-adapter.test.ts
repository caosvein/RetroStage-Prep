/**
 * RSP-6C §39 test matrix, items N-S ("real glTF adapter"): a real,
 * on-disk GLB, read back through the real production `NodeIO`, run
 * through the REAL RSP-6B `prepareGeometryForPrimitive` and then the REAL
 * RSP-6C `createStaticGeometryCandidateForPrimitive` -- never a synthetic
 * pure-function stand-in for either.
 *
 * Fixture (RSP-6C §44): a deterministic, independently-verified closed-
 * manifold UV-sphere (130 vertices, 256 triangles -- verified at
 * fixture-authoring time via an edge-manifold check, a divergence-theorem
 * signed-volume check confirming outward winding, and a degenerate-
 * triangle check, exactly mirroring `gltf-transform-job.test.ts`'s own
 * `buildCubePayload()` precedent, scaled up to have "enough triangles to
 * simplify meaningfully" per RSP-6C §44), plus ONE deliberately
 * unreferenced extra vertex appended after the sphere's own 130 -- so
 * this fixture also demonstrates real RSP-6B technical-cleanup evidence
 * (an unreferenced-vertex prune) distinct from and preceding RSP-6C's own
 * aesthetic simplification evidence (matrix item Q).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Document, NodeIO } from "@gltf-transform/core";
import { createLogicalOutputIdentity, type LogicalOutputIdentity } from "@retrostage-prep/contracts";

import { prepareGeometryForPrimitive } from "./geometry-preparation-adapter.ts";
import { createStaticGeometryCandidateForPrimitive } from "./geometry-candidate-adapter.ts";

const IDENTITY = { sourceGraphHash: "sha256:test-candidate-adapter", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
/** CORR1: opaque to this adapter, threaded through as pure passthrough only. */
const LOGICAL_OUTPUT_IDENTITY: LogicalOutputIdentity = createLogicalOutputIdentity("logical-output:rsp6c-adapter-test-fixture");
const PREP_BUDGET = { maxTriangleCountForDeepAnalysis: 500_000 };
const ELIGIBLE = { identity: IDENTITY, eligibility: { status: "ELIGIBLE" as const, reasons: [] } };
const GENEROUS_CANDIDATE_BUDGET = { maxInputVertexCount: 10_000, maxInputTriangleCount: 10_000 };

function sha256(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

interface SphereGeometry {
  // Explicitly parameterized by ArrayBuffer (not the wider, default
  // ArrayBufferLike) -- glTF-Transform's own `Accessor#setArray` requires
  // an ArrayBuffer-backed TypedArray specifically; `new Float32Array([...])`
  // (used to build every field below) already returns exactly that, this
  // annotation just keeps the static type from widening across the
  // object-literal boundary.
  readonly positions: Float32Array<ArrayBuffer>;
  readonly normals: Float32Array<ArrayBuffer>;
  readonly uvs: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
  readonly closedManifoldVertexCount: number;
}

/**
 * A deterministic UV-sphere -- independently verified (edge-manifold
 * closure, outward winding via divergence-theorem signed volume, no
 * degenerate triangles) before being adopted as this test file's fixture
 * -- with one extra, deliberately unreferenced vertex appended.
 */
function buildSphereWithOneUnreferencedVertex(): SphereGeometry {
  const RINGS = 8;
  const SEGMENTS = 16;
  const RADIUS = 2;

  const positions: number[] = [0, RADIUS, 0]; // north pole = vertex 0
  for (let r = 1; r <= RINGS; r += 1) {
    const theta = (Math.PI * r) / (RINGS + 1);
    const y = RADIUS * Math.cos(theta);
    const ringRadius = RADIUS * Math.sin(theta);
    for (let s = 0; s < SEGMENTS; s += 1) {
      const phi = (2 * Math.PI * s) / SEGMENTS;
      positions.push(ringRadius * Math.cos(phi), y, ringRadius * Math.sin(phi));
    }
  }
  const southPoleIndex = 1 + RINGS * SEGMENTS;
  positions.push(0, -RADIUS, 0);
  const closedManifoldVertexCount = southPoleIndex + 1; // 130

  const ringVertex = (ring: number, seg: number): number => 1 + (ring - 1) * SEGMENTS + (seg % SEGMENTS);

  const indices: number[] = [];
  for (let s = 0; s < SEGMENTS; s += 1) {
    indices.push(0, ringVertex(1, s + 1), ringVertex(1, s));
  }
  for (let r = 1; r < RINGS; r += 1) {
    for (let s = 0; s < SEGMENTS; s += 1) {
      const a = ringVertex(r, s);
      const b = ringVertex(r, s + 1);
      const c = ringVertex(r + 1, s);
      const d = ringVertex(r + 1, s + 1);
      indices.push(a, b, c, b, d, c);
    }
  }
  for (let s = 0; s < SEGMENTS; s += 1) {
    indices.push(southPoleIndex, ringVertex(RINGS, s), ringVertex(RINGS, s + 1));
  }

  // One extra vertex, never referenced by any index above -- a real,
  // deliberate technical-cleanup case for RSP-6B's unreferenced-vertex
  // prune, distinct from RSP-6C's own later aesthetic simplification.
  positions.push(0, 0, 0);
  const vertexCount = closedManifoldVertexCount + 1;

  const normals: number[] = [];
  for (let i = 0; i < vertexCount; i += 1) {
    const x = positions[i * 3] as number;
    const y = positions[i * 3 + 1] as number;
    const z = positions[i * 3 + 2] as number;
    const len = Math.hypot(x, y, z) || 1;
    normals.push(x / len, y / len, z / len);
  }
  const uvs: number[] = [];
  for (let i = 0; i < vertexCount; i += 1) {
    uvs.push((i % SEGMENTS) / SEGMENTS, Math.floor(i / SEGMENTS) / RINGS);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices),
    closedManifoldVertexCount,
  };
}

function buildSphereDocument(sphere: SphereGeometry): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(sphere.positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(sphere.normals).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(sphere.uvs).setBuffer(buffer);
  const indexAccessor = doc.createAccessor("indices").setType("SCALAR").setArray(sphere.indices).setBuffer(buffer);
  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor)
    .setAttribute("NORMAL", normalAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(indexAccessor)
    .setMode(4); // TRIANGLES
  const mesh = doc.createMesh("sphere-fixture-mesh");
  mesh.addPrimitive(primitive);
  const node = doc.createNode("sphere-fixture-node").setMesh(mesh);
  doc.createScene("sphere-fixture-scene").addChild(node);
  return doc;
}

/**
 * CORR3 item 2: a variant fixture with TWO distinct Primitives that both
 * reference the exact SAME original index Accessor OBJECT (not merely
 * equal data) -- the real shared-Accessor object graph this correction's
 * regression test needs to prove `createStaticGeometryCandidateForPrimitive`
 * never mutates an unrelated primitive (RSP-6C §24) when applying a
 * candidate to only one of them.
 */
function buildSphereDocumentWithTwoPrimitivesSharingIndices(sphere: SphereGeometry): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(sphere.positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(sphere.normals).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(sphere.uvs).setBuffer(buffer);
  // The ONE shared index Accessor both primitives below will reference.
  const sharedIndexAccessor = doc.createAccessor("shared-indices").setType("SCALAR").setArray(sphere.indices).setBuffer(buffer);

  const primitiveA = doc
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor)
    .setAttribute("NORMAL", normalAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(sharedIndexAccessor)
    .setMode(4); // TRIANGLES
  const primitiveB = doc
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor)
    .setAttribute("NORMAL", normalAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(sharedIndexAccessor)
    .setMode(4); // TRIANGLES

  const mesh = doc.createMesh("two-primitive-shared-index-mesh");
  mesh.addPrimitive(primitiveA);
  mesh.addPrimitive(primitiveB);
  const node = doc.createNode("two-primitive-shared-index-node").setMesh(mesh);
  doc.createScene("two-primitive-shared-index-scene").addChild(node);
  return doc;
}

void test("N/O/P/Q/S: real RSP-6B -> RSP-6C pipeline over a real, on-disk GLB sphere -- fewer triangles, unchanged attribute streams, unchanged source bytes, distinct layered metrics, real NodeIO round-trip", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "rsp6c-adapter-test-"));
  try {
    const sphere = buildSphereWithOneUnreferencedVertex();
    const fixturePath = path.join(tmpDir, "sphere.glb");
    const io = new NodeIO();
    await io.write(fixturePath, buildSphereDocument(sphere));
    const hashBefore = sha256(fixturePath);

    const doc = await io.read(fixturePath);
    const primitive = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
    assert.ok(primitive !== undefined);

    // --- RSP-6B: real technical cleanup (removes the one unreferenced vertex). ---
    const prepResult = prepareGeometryForPrimitive(primitive, {
      identity: IDENTITY,
      maxTriangleCountForDeepAnalysis: PREP_BUDGET.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: true,
      translationEligibility: ELIGIBLE,
    });
    assert.equal(prepResult.preparationResult.readyForDownstreamSimplification, true);
    assert.equal(prepResult.preparationResult.metrics.vertexCountBefore, sphere.closedManifoldVertexCount + 1);
    assert.equal(prepResult.preparationResult.metrics.vertexCountAfter, sphere.closedManifoldVertexCount);
    assert.equal(prepResult.preparationResult.metrics.triangleCountBefore, 256);
    assert.equal(prepResult.preparationResult.metrics.triangleCountAfter, 256, "the unreferenced vertex touches no triangle -- triangle count is untouched by RSP-6B's own cleanup");
    assert.equal(prepResult.preparationResult.metrics.countsChangedOnlyDueToTechnicalCleanup, true);

    const positionsAfterPrep = Array.from(primitive.getAttribute("POSITION")?.getArray() ?? []);
    const normalsAfterPrep = Array.from(primitive.getAttribute("NORMAL")?.getArray() ?? []);
    const uvsAfterPrep = Array.from(primitive.getAttribute("TEXCOORD_0")?.getArray() ?? []);

    // --- RSP-6C: real aesthetic simplification, layered strictly on top. ---
    const candidateResult = await createStaticGeometryCandidateForPrimitive(primitive, {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      geometryPreparationResult: prepResult.preparationResult,
      simplification: { targetTriangleCount: 100, targetError: 0.05 },
      domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
      applyCandidateToDocument: true,
    });
    assert.equal(candidateResult.outcome.kind, "GENERATED");
    assert.equal(candidateResult.appliedToDocument, true);
    if (candidateResult.outcome.kind !== "GENERATED") return;
    const { candidate } = candidateResult.outcome;
    // CORR1 item 2: the adapter threads logicalOutputIdentity through unchanged.
    assert.equal(candidate.logicalOutputIdentity, LOGICAL_OUTPUT_IDENTITY);

    // Q: RSP-6B's own "after" feeds RSP-6C's own "before" -- the two
    // layers' metrics are chained, never conflated into one number.
    assert.equal(candidate.metrics.preparedVertexCountBeforeSimplification, prepResult.preparationResult.metrics.vertexCountAfter);
    assert.equal(candidate.metrics.preparedTriangleCountBeforeSimplification, prepResult.preparationResult.metrics.triangleCountAfter);
    assert.equal(candidate.metrics.candidateTriangleCount, 100);
    assert.ok(candidate.metrics.candidateTriangleCount < candidate.metrics.preparedTriangleCountBeforeSimplification, "N: real reduction, fewer triangles in the derived index accessor");

    // N: the real, in-memory Document's own index accessor now reflects the candidate.
    assert.equal(primitive.getIndices()?.getCount(), candidate.indices.length);
    assert.equal(candidate.indices.length, 300);

    // P: every OTHER vertex stream is byte-for-byte identical to its
    // post-RSP-6B (pre-RSP-6C) state -- RSP-6C never remaps/compacts the
    // vertex domain (RSP-6C §4/§21/§35).
    assert.deepEqual(Array.from(primitive.getAttribute("POSITION")?.getArray() ?? []), positionsAfterPrep);
    assert.deepEqual(Array.from(primitive.getAttribute("NORMAL")?.getArray() ?? []), normalsAfterPrep);
    assert.deepEqual(Array.from(primitive.getAttribute("TEXCOORD_0")?.getArray() ?? []), uvsAfterPrep);
    assert.equal(primitive.getAttribute("POSITION")?.getCount(), sphere.closedManifoldVertexCount);

    // S: the mutated, in-memory TRANSIENT Document can still be
    // serialized and reparsed with the simplified index buffer -- this is
    // candidate-VALIDITY evidence only, never a persisted/exported
    // product output (RSP-6C §24 -- this file writes only to a
    // discarded, per-test tmp directory, never the repository).
    const derivedPath = path.join(tmpDir, "sphere-candidate.glb");
    await io.write(derivedPath, doc);
    const reread = await io.read(derivedPath);
    const rereadPrimitive = reread.getRoot().listMeshes()[0]?.listPrimitives()[0];
    assert.equal(rereadPrimitive?.getIndices()?.getCount(), 300);
    assert.equal(rereadPrimitive?.getAttribute("POSITION")?.getCount(), sphere.closedManifoldVertexCount);

    // O: the ORIGINAL on-disk fixture (a separate Document/file from the
    // one just mutated in memory and re-written above) remains completely
    // untouched.
    assert.equal(sha256(fixturePath), hashBefore);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

void test("R: an RSP-6B not-ready pipeline never reaches candidate generation", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "rsp6c-adapter-test-notready-"));
  try {
    const sphere = buildSphereWithOneUnreferencedVertex();
    const fixturePath = path.join(tmpDir, "sphere.glb");
    const io = new NodeIO();
    await io.write(fixturePath, buildSphereDocument(sphere));
    const doc = await io.read(fixturePath);
    const primitive = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
    assert.ok(primitive !== undefined);

    // No `translationEligibility` supplied -> RSP-6B CORR2 fails closed:
    // readyForDownstreamSimplification is never true without it.
    const prepResult = prepareGeometryForPrimitive(primitive, {
      identity: IDENTITY,
      maxTriangleCountForDeepAnalysis: PREP_BUDGET.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: true,
    });
    assert.equal(prepResult.preparationResult.readyForDownstreamSimplification, false);

    const candidateResult = await createStaticGeometryCandidateForPrimitive(primitive, {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      geometryPreparationResult: prepResult.preparationResult,
      simplification: { targetTriangleCount: 100, targetError: 0.05 },
      domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
      applyCandidateToDocument: true,
    });
    assert.equal(candidateResult.outcome.kind, "NOT_READY_FOR_SIMPLIFICATION");
    assert.equal(candidateResult.appliedToDocument, false);
    assert.equal(primitive.getIndices()?.getCount(), sphere.indices.length, "no candidate was ever applied to the Document");
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// --- CORR1 item 3: budget checked via cheap accessor metadata, before any copy ---

void test("CORR1 item 3: an over-budget primitive rejects as RESOURCE_LIMIT via cheap getCount() accessor metadata, and the source proves the budget gate runs before either accessor array is read", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "rsp6c-adapter-test-budget-"));
  try {
    const sphere = buildSphereWithOneUnreferencedVertex();
    const fixturePath = path.join(tmpDir, "sphere.glb");
    const io = new NodeIO();
    await io.write(fixturePath, buildSphereDocument(sphere));
    const doc = await io.read(fixturePath);
    const primitive = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
    assert.ok(primitive !== undefined);

    const prepResult = prepareGeometryForPrimitive(primitive, {
      identity: IDENTITY,
      maxTriangleCountForDeepAnalysis: PREP_BUDGET.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: true,
      translationEligibility: ELIGIBLE,
    });
    assert.equal(prepResult.preparationResult.readyForDownstreamSimplification, true);

    // A budget far below the real (130-vertex, 256-triangle) sphere --
    // real, valid geometry, rejected purely on cheap accessor-metadata
    // budget grounds (RSP-6C §14), never on shape/content validity.
    const tinyBudget = { maxInputVertexCount: 1, maxInputTriangleCount: 1 };
    const candidateResult = await createStaticGeometryCandidateForPrimitive(primitive, {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      geometryPreparationResult: prepResult.preparationResult,
      simplification: { targetTriangleCount: 1, targetError: 0.05 },
      domainResourceBudget: tinyBudget,
      applyCandidateToDocument: true,
    });
    assert.equal(candidateResult.outcome.kind, "RESOURCE_LIMIT");
    assert.equal(candidateResult.appliedToDocument, false, "an over-budget rejection must never touch the Document");
    // The real index accessor is untouched -- confirms no candidate data
    // was produced or applied.
    assert.equal(primitive.getIndices()?.getCount(), sphere.indices.length);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

void test("CORR1 item 3: the adapter's own source proves the cheap getCount() budget check textually precedes both accessors' getArray() calls", () => {
  const adapterPath = fileURLToPath(new URL("./geometry-candidate-adapter.ts", import.meta.url));
  const source = readFileSync(adapterPath, "utf8");

  const budgetCheckIndex = source.indexOf("options.domainResourceBudget.maxInputVertexCount");
  const positionsGetArrayIndex = source.indexOf("positionAccessor.getArray()");
  const indicesGetArrayIndex = source.indexOf("indexAccessor.getArray()");

  assert.ok(budgetCheckIndex >= 0, "expected to find the budget comparison in the adapter's source");
  assert.ok(positionsGetArrayIndex >= 0, "expected to find positionAccessor.getArray() in the adapter's source");
  assert.ok(indicesGetArrayIndex >= 0, "expected to find indexAccessor.getArray() in the adapter's source");
  assert.ok(budgetCheckIndex < positionsGetArrayIndex, "the budget check must appear before positionAccessor.getArray() in source order");
  assert.ok(budgetCheckIndex < indicesGetArrayIndex, "the budget check must appear before indexAccessor.getArray() in source order");

  // CORR1 item 3: no redundant adapter-level copy -- the live accessor
  // arrays are passed straight into the pure core (which makes the one
  // defensive copy itself).
  assert.ok(!source.includes("Float32Array.from(positionsArray"), "the adapter must not make its own redundant positions copy");
  assert.ok(!source.includes("Uint32Array.from(indicesArray"), "the adapter must not make its own redundant indices copy");
});

// --- CORR3 item 2: load-bearing shared-Accessor safety proof ---

void test("CORR3 item 2 (BLOCKER regression): applying a GENERATED candidate to primitive A never mutates primitive B, which shares the SAME original index Accessor object", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "rsp6c-adapter-test-shared-accessor-"));
  try {
    const sphere = buildSphereWithOneUnreferencedVertex();
    const fixturePath = path.join(tmpDir, "sphere-shared.glb");
    const io = new NodeIO();
    await io.write(fixturePath, buildSphereDocumentWithTwoPrimitivesSharingIndices(sphere));

    const doc = await io.read(fixturePath);
    const mesh = doc.getRoot().listMeshes()[0];
    assert.ok(mesh !== undefined);
    const primitiveA = mesh.listPrimitives()[0];
    const primitiveB = mesh.listPrimitives()[1];
    assert.ok(primitiveA !== undefined);
    assert.ok(primitiveB !== undefined);

    const originalIndexAccessor = primitiveA.getIndices();
    assert.ok(originalIndexAccessor !== null);
    // Fixture precondition this whole test depends on: both primitives
    // really do share the exact same Accessor OBJECT (not merely equal
    // data) before any candidate is ever applied. A real NodeIO
    // read-back is what proves this -- glTF-Transform's reader resolves
    // repeated accessor indices in the source file to ONE shared
    // Property instance, exactly like a real multi-primitive mesh would.
    assert.equal(primitiveB.getIndices(), originalIndexAccessor, "fixture precondition: primitive B must share the SAME index Accessor object as primitive A before the operation");

    const prepResult = prepareGeometryForPrimitive(primitiveA, {
      identity: IDENTITY,
      maxTriangleCountForDeepAnalysis: PREP_BUDGET.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: true,
      translationEligibility: ELIGIBLE,
    });
    assert.equal(prepResult.preparationResult.readyForDownstreamSimplification, true);

    // Snapshots are taken HERE -- after RSP-6B's own preparation step
    // (which, exactly like the file's first test's `positionsAfterPrep`/
    // etc., may legitimately prune a truly unreferenced trailing vertex
    // from the shared attribute accessors; that is RSP-6B's own accepted
    // behavior, out of CORR3's scope, and this test does not reopen it)
    // and immediately before the RSP-6C candidate-application step this
    // test actually targets -- isolating exactly what CORR3 item 1 fixes:
    // whether THAT step leaves an unrelated primitive's own accessors
    // untouched.
    const originalIndicesSnapshot = Array.from(originalIndexAccessor.getArray() ?? []);
    const positionsSnapshotB = Array.from(primitiveB.getAttribute("POSITION")?.getArray() ?? []);
    const normalsSnapshotB = Array.from(primitiveB.getAttribute("NORMAL")?.getArray() ?? []);
    const uvsSnapshotB = Array.from(primitiveB.getAttribute("TEXCOORD_0")?.getArray() ?? []);

    // Candidate application requested ONLY for primitive A.
    const candidateResult = await createStaticGeometryCandidateForPrimitive(primitiveA, {
      identity: IDENTITY,
      logicalOutputIdentity: LOGICAL_OUTPUT_IDENTITY,
      geometryPreparationResult: prepResult.preparationResult,
      simplification: { targetTriangleCount: 100, targetError: 0.05 },
      domainResourceBudget: GENEROUS_CANDIDATE_BUDGET,
      applyCandidateToDocument: true,
    });
    assert.equal(candidateResult.outcome.kind, "GENERATED");
    assert.equal(candidateResult.appliedToDocument, true);
    if (candidateResult.outcome.kind !== "GENERATED") return;
    const { candidate } = candidateResult.outcome;

    const primitiveAIndexAccessorAfter = primitiveA.getIndices();
    assert.ok(primitiveAIndexAccessorAfter !== null);

    // A: primitive A now references a DIFFERENT candidate index Accessor
    // -- a distinct object, never the original shared one.
    assert.notEqual(primitiveAIndexAccessorAfter, originalIndexAccessor, "A: primitive A must be rebound to a NEW, independent Accessor object, never the original shared one");

    // B: primitive A's triangle count is reduced.
    assert.equal(primitiveAIndexAccessorAfter.getCount(), candidate.indices.length);
    assert.ok(primitiveAIndexAccessorAfter.getCount() < originalIndicesSnapshot.length, "B: primitive A's own index count must be strictly reduced");

    // C: primitive B still references the original Accessor object --
    // same identity, not merely equal data.
    assert.equal(primitiveB.getIndices(), originalIndexAccessor, "C: primitive B must still reference the ORIGINAL, unmodified Accessor object");

    // D: primitive B's index array is byte/element identical to its
    // pre-operation snapshot.
    assert.deepEqual(Array.from(primitiveB.getIndices()?.getArray() ?? []), originalIndicesSnapshot, "D: primitive B's index data must be byte/element identical to before the operation");
    assert.equal(originalIndexAccessor.getCount(), originalIndicesSnapshot.length, "the original Accessor object's own element count must be completely unchanged");

    // E: POSITION/other vertex streams remain untouched for primitive B.
    assert.deepEqual(Array.from(primitiveB.getAttribute("POSITION")?.getArray() ?? []), positionsSnapshotB, "E: primitive B's POSITION stream must be untouched");
    assert.deepEqual(Array.from(primitiveB.getAttribute("NORMAL")?.getArray() ?? []), normalsSnapshotB, "E: primitive B's NORMAL stream must be untouched");
    assert.deepEqual(Array.from(primitiveB.getAttribute("TEXCOORD_0")?.getArray() ?? []), uvsSnapshotB, "E: primitive B's TEXCOORD_0 stream must be untouched");

    // The original Accessor remains a live, non-orphaned member of the
    // Document -- primitive B is a real remaining consumer, so CORR3
    // item 1's parent-count discipline must NOT have disposed it.
    assert.ok(doc.getRoot().listAccessors().includes(originalIndexAccessor), "the original Accessor must remain a live member of the Document -- primitive B is still a real consumer, so it must not have been disposed");

    // F: a NodeIO serialize/reparse round trip still succeeds.
    const derivedPath = path.join(tmpDir, "sphere-shared-candidate.glb");
    await io.write(derivedPath, doc);
    const reread = await io.read(derivedPath);
    const rereadMesh = reread.getRoot().listMeshes()[0];
    const rereadPrimitiveA = rereadMesh?.listPrimitives()[0];
    const rereadPrimitiveB = rereadMesh?.listPrimitives()[1];
    assert.equal(rereadPrimitiveA?.getIndices()?.getCount(), primitiveAIndexAccessorAfter.getCount());
    assert.equal(rereadPrimitiveB?.getIndices()?.getCount(), originalIndicesSnapshot.length);
    assert.deepEqual(Array.from(rereadPrimitiveB?.getAttribute("POSITION")?.getArray() ?? []), positionsSnapshotB);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
