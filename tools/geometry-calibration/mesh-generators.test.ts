/**
 * Test category: deterministic procedural generators (L0/L1 corpus inputs).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { sha256OfTypedArray } from "./canonical-json.ts";
import {
  box,
  computeMeshStats,
  cylinder,
  dropUnreferencedVertices,
  expandToNonIndexed,
  flatShaded,
  mergeMeshData,
  plateWithTinyFeature,
  torusWelded,
  transformMesh,
  uvSphere,
  uvSphereWelded,
  withDegenerateTriangles,
  withUnreferencedVertex,
} from "./mesh-generators.ts";

function digest(mesh: { readonly positions: Float32Array; readonly indices: Uint32Array }): string {
  return `${sha256OfTypedArray(mesh.positions)}:${sha256OfTypedArray(mesh.indices)}`;
}

void test("generators are deterministic: equal inputs give byte-equal arrays and fresh buffers", () => {
  const first = uvSphereWelded({ rings: 12, segments: 16 });
  const second = uvSphereWelded({ rings: 12, segments: 16 });
  assert.equal(digest(first), digest(second));
  assert.notEqual(first.positions.buffer, second.positions.buffer);
  first.positions[0] = 99;
  assert.notEqual(digest(first), digest(second));
});

void test("welded sphere and torus are closed and outward wound (positive signed volume) with no degenerate triangles", () => {
  for (const mesh of [uvSphereWelded({ rings: 10, segments: 14 }), torusWelded({ majorSegments: 12, minorSegments: 8 })]) {
    const stats = computeMeshStats(mesh);
    assert.ok(stats.signedVolume > 0, `signed volume ${String(stats.signedVolume)}`);
    assert.equal(stats.degenerateTriangleCount, 0);
    assert.equal(stats.referencedVertexCount, stats.vertexCount);
  }
});

void test("uv-seam sphere duplicates seam vertices relative to the welded sphere but keeps the same shape", () => {
  const seam = computeMeshStats(uvSphere({ rings: 10, segments: 14 }));
  const welded = computeMeshStats(uvSphereWelded({ rings: 10, segments: 14 }));
  assert.ok(seam.vertexCount > welded.vertexCount);
  assert.equal(seam.triangleCount, welded.triangleCount);
  assert.ok(Math.abs(seam.signedVolume - welded.signedVolume) < 1e-3);
});

void test("triangle counts follow the documented formulas", () => {
  const rings = 8;
  const segments = 12;
  assert.equal(computeMeshStats(uvSphereWelded({ rings, segments })).triangleCount, 2 * segments * (rings - 1));
  assert.equal(computeMeshStats(torusWelded({ majorSegments: 9, minorSegments: 7 })).triangleCount, 2 * 9 * 7);
});

void test("capped cylinder and subdivided box are closed and outward wound", () => {
  assert.ok(computeMeshStats(cylinder({ radialSegments: 12, heightSegments: 3, capped: true })).signedVolume > 0);
  assert.ok(computeMeshStats(box({ width: 1, height: 2, depth: 3, subdivisions: 4 })).signedVolume > 0);
});

void test("flat shading un-shares vertices without changing the triangle count or volume", () => {
  const smooth = uvSphereWelded({ rings: 8, segments: 10 });
  const flat = flatShaded(smooth);
  assert.equal(computeMeshStats(flat).triangleCount, computeMeshStats(smooth).triangleCount);
  assert.equal(computeMeshStats(flat).vertexCount, computeMeshStats(flat).triangleCount * 3);
  assert.ok(Math.abs(computeMeshStats(flat).signedVolume - computeMeshStats(smooth).signedVolume) < 1e-4);
});

void test("defect helpers produce exactly the defect they advertise", () => {
  const base = uvSphereWelded({ rings: 8, segments: 10 });
  const baseStats = computeMeshStats(base);

  const unreferenced = computeMeshStats(withUnreferencedVertex(base));
  assert.equal(unreferenced.vertexCount, baseStats.vertexCount + 1);
  assert.equal(unreferenced.referencedVertexCount, baseStats.referencedVertexCount);
  assert.equal(computeMeshStats(dropUnreferencedVertices(withUnreferencedVertex(base))).vertexCount, baseStats.vertexCount);

  const degenerate = computeMeshStats(withDegenerateTriangles(base, 3));
  assert.equal(degenerate.triangleCount, baseStats.triangleCount + 3);
  assert.equal(degenerate.degenerateTriangleCount, 3);

  const expanded = expandToNonIndexed(base);
  assert.equal(expanded.positions.length, baseStats.triangleCount * 9);
});

void test("merge and transform preserve counts and apply scale then translation", () => {
  const cube = box({ width: 1, height: 1, depth: 1 });
  const merged = mergeMeshData([cube, transformMesh(cube, { scale: 2, translate: [10, 0, 0] })]);
  const stats = computeMeshStats(merged);
  assert.equal(stats.triangleCount, computeMeshStats(cube).triangleCount * 2);
  assert.ok(stats.boundsMax[0] > 10);
  assert.ok(computeMeshStats(transformMesh(cube, { scale: 2 })).boundsDiagonal > computeMeshStats(cube).boundsDiagonal * 1.99);
});

void test("tiny-feature plate contains a feature far smaller than the plate", () => {
  const stats = computeMeshStats(plateWithTinyFeature({ plateSize: 10, plateCells: 8, featureSize: 0.2 }));
  assert.ok(stats.triangleCount > 0);
  assert.ok(stats.boundsDiagonal >= 10);
});

void test("invalid generator arguments are rejected with RangeError", () => {
  assert.throws(() => uvSphereWelded({ rings: 1, segments: 8 }), RangeError);
  assert.throws(() => torusWelded({ majorSegments: 2, minorSegments: 8 }), RangeError);
});
