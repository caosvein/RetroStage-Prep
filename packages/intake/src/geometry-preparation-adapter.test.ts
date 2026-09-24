/**
 * RSP-6B prompt §20 test matrix item T ("at least one real GLB/glTF
 * fixture must execute through the ACTUAL admitted job/adapter path")
 * and item P (source immutability) for the glTF-specific adapter.
 *
 * Two fixture sources, deliberately both real (never synthetic pure
 * helpers standing in for a real Document):
 *
 *  1. This repo's own existing `smoke-test-fixtures/*.glb` files, read
 *     through the real `@gltf-transform/core` `NodeIO` -- proves the
 *     realistic production case (an already-neutral, already-clean glTF
 *     source) end to end and proves original file bytes are never
 *     touched.
 *  2. A second GLB, built with real `@gltf-transform/core` APIs
 *     (`Document`/`Accessor`/`Primitive`) to contain a genuine
 *     repeated-index degenerate triangle and an unreferenced vertex, then
 *     written to a real temporary `.glb` file and read back with the same
 *     `NodeIO` -- because neither existing repo fixture happens to
 *     contain a degenerate triangle, this is the only way to exercise the
 *     actual mutation path (accessor gather/reindex) against real,
 *     on-disk glTF-Transform data rather than only the pure index
 *     arithmetic already covered by `packages/geometry`'s own
 *     `preparation.test.ts`. This is still a real file, read by the real
 *     production `NodeIO`/glTF-Transform machinery -- not a synthetic
 *     pure-function fixture.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Document, NodeIO } from "@gltf-transform/core";

import { prepareGeometryForPrimitive } from "./geometry-preparation-adapter.ts";

const REPO_ROOT = process.env.RSP6A_REPO_ROOT ?? path.resolve(import.meta.dirname, "../../..");
const IDENTITY = { sourceGraphHash: "sha256:test-adapter", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" };
const BUDGET = { maxTriangleCountForDeepAnalysis: 500_000 };
// RSP-6B CORR2 (2026-09-24): readiness now also requires a supplied,
// identity-matched, ELIGIBLE RSP-6A translation eligibility.
const ELIGIBLE = { identity: IDENTITY, eligibility: { status: "ELIGIBLE" as const, reasons: [] } };

function sha256(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

void test("T/A/P: a real repo GLB fixture (already-neutral, already-clean) round-trips through the adapter with NO_OP normalization, no mutation, and unchanged source bytes", async () => {
  const fixturePath = path.join(REPO_ROOT, "smoke-test-fixtures", "1-untextured.glb");
  const hashBefore = sha256(fixturePath);

  const io = new NodeIO();
  const doc = await io.read(fixturePath);
  const primitive = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
  assert.ok(primitive !== undefined, "fixture must contain at least one primitive");

  const result = prepareGeometryForPrimitive(primitive, {
    identity: IDENTITY,
    maxTriangleCountForDeepAnalysis: BUDGET.maxTriangleCountForDeepAnalysis,
    applyAutoSafeRepairs: true,
    translationEligibility: ELIGIBLE,
  });

  assert.equal(result.preparationResult.normalization.kind, "ALREADY_NEUTRAL_NO_OP");
  assert.equal(result.preparationResult.readyForDownstreamSimplification, true);
  assert.equal(result.mutationApplied, false, "an already-clean single-triangle fixture has nothing to safely remove");

  const hashAfter = sha256(fixturePath);
  assert.equal(hashAfter, hashBefore, "the adapter must never touch the original source file's bytes");
});

void test("T/P: a second real repo GLB fixture (multi-object) also proves NO_OP + source immutability end to end", async () => {
  const fixturePath = path.join(REPO_ROOT, "smoke-test-fixtures", "5-multi-object.glb");
  const hashBefore = sha256(fixturePath);
  const io = new NodeIO();
  const doc = await io.read(fixturePath);
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const result = prepareGeometryForPrimitive(primitive, {
        identity: IDENTITY,
        maxTriangleCountForDeepAnalysis: BUDGET.maxTriangleCountForDeepAnalysis,
        applyAutoSafeRepairs: true,
      });
      assert.equal(result.preparationResult.normalization.kind, "ALREADY_NEUTRAL_NO_OP");
    }
  }
  assert.equal(sha256(fixturePath), hashBefore);
});

function buildSyntheticDegenerateGlbDocument(): Document {
  // 6 vertices; triangle0 = (2,4,5) valid; triangle1 = (0,0,1) degenerate
  // (repeated index) -- the same fixture shape already hand-verified in
  // packages/geometry's preparation.test.ts case I/K, now built with REAL
  // glTF-Transform accessors instead of plain arrays.
  const doc = new Document();
  const buffer = doc.createBuffer();
  const positions = new Float32Array([
    0, 0, 0, // v0
    1, 0, 0, // v1
    2, 0, 0, // v2
    3, 0, 0, // v3
    4, 0, 0, // v4
    5, 1, 0, // v5
  ]);
  const normals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
  ]);
  const uvs = new Float32Array([0, 0, 0.2, 0, 0.4, 0, 0.6, 0, 0.8, 0, 1, 1]);

  const positionAccessor = doc.createAccessor("POSITION").setType("VEC3").setArray(positions).setBuffer(buffer);
  const normalAccessor = doc.createAccessor("NORMAL").setType("VEC3").setArray(normals).setBuffer(buffer);
  const uvAccessor = doc.createAccessor("TEXCOORD_0").setType("VEC2").setArray(uvs).setBuffer(buffer);
  const indexAccessor = doc
    .createAccessor("indices")
    .setType("SCALAR")
    .setArray(new Uint32Array([2, 4, 5, 0, 0, 1]))
    .setBuffer(buffer);

  const primitive = doc
    .createPrimitive()
    .setAttribute("POSITION", positionAccessor)
    .setAttribute("NORMAL", normalAccessor)
    .setAttribute("TEXCOORD_0", uvAccessor)
    .setIndices(indexAccessor)
    .setMode(4); // TRIANGLES

  const mesh = doc.createMesh("degenerate-fixture-mesh");
  mesh.addPrimitive(primitive);
  const node = doc.createNode("degenerate-fixture-node").setMesh(mesh);
  doc.createScene("degenerate-fixture-scene").addChild(node);
  return doc;
}

void test("T/I/K/P: a real, on-disk synthetic GLB with a genuine degenerate triangle and an unreferenced vertex is correctly cleaned by the adapter through the real production accessor APIs, and the on-disk fixture file itself is left byte-unchanged", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "rsp6b-adapter-test-"));
  const fixturePath = path.join(tmpDir, "synthetic-degenerate.glb");
  try {
    const io = new NodeIO();
    await io.write(fixturePath, buildSyntheticDegenerateGlbDocument());
    const hashBefore = sha256(fixturePath);

    // Re-read exactly like a real production job would -- a fresh
    // Document parsed from real on-disk bytes, not the in-memory Document
    // used to construct the fixture.
    const doc = await io.read(fixturePath);
    const primitive = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
    assert.ok(primitive !== undefined);

    const result = prepareGeometryForPrimitive(primitive, {
      identity: IDENTITY,
      maxTriangleCountForDeepAnalysis: BUDGET.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: true,
      translationEligibility: ELIGIBLE,
    });

    assert.equal(result.vertexStreamKnowledge.allStreamsKnownAndRemappable, true);
    assert.deepEqual([...result.appliedRepairKinds].sort(), ["DEGENERATE_TRIANGLE_REMOVAL", "UNREFERENCED_VERTEX_PRUNE"]);
    assert.equal(result.mutationApplied, true);
    assert.equal(result.preparationResult.metrics.triangleCountBefore, 2);
    assert.equal(result.preparationResult.metrics.triangleCountAfter, 1);
    assert.equal(result.preparationResult.metrics.vertexCountBefore, 6);
    assert.equal(result.preparationResult.metrics.vertexCountAfter, 3);
    assert.equal(result.preparationResult.metrics.countsChangedOnlyDueToTechnicalCleanup, true);
    assert.equal(result.preparationResult.readyForDownstreamSimplification, true);

    // Verify the REAL mutated accessors on the real Document -- not just
    // the pure-package plan's own claims about what it computed.
    const mutatedPrimitive = primitive;
    const newIndices = mutatedPrimitive.getIndices()?.getArray();
    assert.deepEqual(Array.from(newIndices ?? []), [0, 1, 2]);
    const newPositions = mutatedPrimitive.getAttribute("POSITION")?.getArray();
    // Surviving original vertices were 2,4,5 -> expect their POSITION rows, in that order.
    assert.deepEqual(Array.from(newPositions ?? []), [2, 0, 0, 4, 0, 0, 5, 1, 0]);
    const newUvs = Array.from(mutatedPrimitive.getAttribute("TEXCOORD_0")?.getArray() ?? []);
    const expectedUvs = [0.4, 0, 0.8, 0, 1, 1];
    assert.equal(newUvs.length, expectedUvs.length);
    newUvs.forEach((v, i) => {
      // Float32 storage round-trip noise (e.g. 0.4 -> 0.4000000059604645) is
      // expected and is not a semantic difference -- RSP-6B §21: never
      // assert exact byte/float equality of a derived re-encoding.
      assert.ok(Math.abs(v - (expectedUvs[i] as number)) < 1e-6, `TEXCOORD_0[${String(i)}] expected ~${String(expectedUvs[i])}, got ${String(v)}`);
    });

    // The mutated Document must still re-encode and re-parse as a valid GLB
    // (round-trip sanity -- never leave a Document in a state that cannot
    // be honestly materialized).
    const outPath = path.join(tmpDir, "cleaned.glb");
    await io.write(outPath, doc);
    const reread = await io.read(outPath);
    const rereadPrimitive = reread.getRoot().listMeshes()[0]?.listPrimitives()[0];
    assert.equal(rereadPrimitive?.getIndices()?.getCount(), 3);
    assert.equal(rereadPrimitive?.getAttribute("POSITION")?.getCount(), 3);

    // The ORIGINAL on-disk fixture (read into a separate Document above)
    // must remain completely untouched (RSP-6B §16/§21/test P) --
    // glTF-Transform mutation happens only on the in-memory Document.
    assert.equal(sha256(fixturePath), hashBefore);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

void test("assess-only policy (applyAutoSafeRepairs: false) against a real Document never mutates real accessors", async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), "rsp6b-adapter-test-assessonly-"));
  const fixturePath = path.join(tmpDir, "synthetic-degenerate.glb");
  try {
    const io = new NodeIO();
    await io.write(fixturePath, buildSyntheticDegenerateGlbDocument());
    const doc = await io.read(fixturePath);
    const primitive = doc.getRoot().listMeshes()[0]?.listPrimitives()[0];
    assert.ok(primitive !== undefined);
    const indicesBefore = Array.from(primitive.getIndices()?.getArray() ?? []);

    const result = prepareGeometryForPrimitive(primitive, {
      identity: IDENTITY,
      maxTriangleCountForDeepAnalysis: BUDGET.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: false,
    });

    assert.equal(result.mutationApplied, false);
    const degen = result.preparationResult.repairAssessments.find((a) => a.kind === "DEGENERATE_TRIANGLE_REMOVAL");
    assert.equal(degen?.disposition, "AUTO_SAFE", "disposition is still honestly computed under assess-only policy");
    assert.deepEqual(Array.from(primitive.getIndices()?.getArray() ?? []), indicesBefore);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
