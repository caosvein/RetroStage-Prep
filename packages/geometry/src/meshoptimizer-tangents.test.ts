/**
 * RSP-6F-D: minimal, direct sanity coverage for `meshoptimizer-tangents.ts`
 * itself -- the narrow, single-purpose third-party wrapper
 * `tangent-regeneration.ts`'s own tests already exercise indirectly
 * through `repairTangentsForCandidate`. This file exists specifically to
 * pin down, with a real call, the one load-bearing factual claim this
 * package's doc comments repeat: the real, admitted
 * `MeshoptTangents.generateTangents` ALWAYS returns per-CORNER output
 * (`indices.length * 4`), never auto-collapsed to the indexed vertex
 * domain, regardless of whether an index buffer was supplied -- so the
 * corner-to-vertex collapse/split-detection logic in
 * `tangent-corner-domain.ts` is never optional.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { ensureMeshoptimizerTangentsReady, generateCornerTangents } from "./index.ts";

void test("MeshoptTangents reports supported on this host", async () => {
  const readiness = await ensureMeshoptimizerTangentsReady();
  assert.equal(readiness.supported, true);
});

void test("generateTangents always returns per-CORNER output (indices.length * 4), even for a simple 1-triangle indexed call", async () => {
  await ensureMeshoptimizerTangentsReady();
  const indices = new Uint32Array([0, 1, 2]);
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1]);
  const result = generateCornerTangents({ indices, positions, normals, uvs });
  // 3 corners * 4 components -- NOT 3 vertices * 4 (which would also be
  // 12 for this specific fixture, so the real, discriminating proof is
  // the shared-vertex fixture below, where corner count and vertex count
  // genuinely differ).
  assert.equal(result.length, indices.length * 4);
});

void test("generateTangents returns per-CORNER output even when two triangles share vertices (corner count = 6 != vertex count = 4)", async () => {
  await ensureMeshoptimizerTangentsReady();
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const result = generateCornerTangents({ indices, positions, normals, uvs });
  assert.equal(result.length, 24); // 6 corners * 4, NOT 4 vertices * 4 (16)
  assert.notEqual(result.length, 16);
});
