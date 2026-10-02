/**
 * Test category: RSP-6G-D independent deviation oracle (pure, deterministic, no production package, no worker).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { boundsOfPositions, buildDistanceIndex, distanceToSurface, prepareProbeSource, probeDeviation, samplingDensityFor, surfaceSamples } from "./deviation-probe.ts";
import { box, cylinder, uvSphereWelded } from "./mesh-generators.ts";

/** Reference: brute-force exact point-to-surface distance (independent of the grid index). */
function bruteForceDistance(positions: ArrayLike<number>, indices: ArrayLike<number>, p: readonly [number, number, number]): number {
  // Sample the surface densely and take the minimum: an UPPER bound on the exact distance, used with a tolerance proportional to the sample spacing.
  let best = Infinity;
  const triangleCount = Math.floor(indices.length / 3);
  const steps = 24;
  for (let t = 0; t < triangleCount; t += 1) {
    const a = (indices[t * 3] ?? 0) * 3;
    const b = (indices[t * 3 + 1] ?? 0) * 3;
    const c = (indices[t * 3 + 2] ?? 0) * 3;
    for (let i = 0; i <= steps; i += 1) {
      for (let j = 0; j <= steps - i; j += 1) {
        const u = i / steps;
        const v = j / steps;
        const w = 1 - u - v;
        const x = w * (positions[a] ?? 0) + u * (positions[b] ?? 0) + v * (positions[c] ?? 0);
        const y = w * (positions[a + 1] ?? 0) + u * (positions[b + 1] ?? 0) + v * (positions[c + 1] ?? 0);
        const z = w * (positions[a + 2] ?? 0) + u * (positions[b + 2] ?? 0) + v * (positions[c + 2] ?? 0);
        const d = Math.hypot(x - p[0], y - p[1], z - p[2]);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

void test("DP1: the grid index agrees with a dense brute-force sampling of the surface", () => {
  const mesh = uvSphereWelded({ rings: 10, segments: 14, radius: 1 });
  const index = buildDistanceIndex(mesh);
  const points: (readonly [number, number, number])[] = [
    [0, 0, 0],
    [2, 0.3, -0.4],
    [0.2, 0.9, 0.1],
    [-3, -3, 3],
    [0.01, -1.01, 0.02],
    [1, 1, 1],
  ];
  for (const p of points) {
    const exact = distanceToSurface(index, p[0], p[1], p[2]);
    const brute = bruteForceDistance(mesh.positions, mesh.indices, p);
    // The dense-sampling distance is an upper bound within the sample spacing (<= ~0.05 on this mesh).
    assert.ok(exact <= brute + 1e-12, `exact ${String(exact)} must not exceed the sampled upper bound ${String(brute)} at ${p.join(",")}`);
    assert.ok(brute - exact < 0.06, `sampled bound ${String(brute)} too far from exact ${String(exact)} at ${p.join(",")}`);
  }
});

void test("DP2: a surface has zero deviation from itself and the result records both sample counts", () => {
  const mesh = cylinder({ radialSegments: 12, heightSegments: 3, capped: true });
  const source = prepareProbeSource(mesh);
  const result = probeDeviation(source, mesh);
  assert.ok(result.symmetricMax < 1e-9, `self deviation ${String(result.symmetricMax)} must be zero up to float round-off`);
  assert.ok(result.sourceToCandidateMean < 1e-9);
  assert.ok(result.sourceSampleCount > 0);
  assert.equal(result.sourceSampleCount, result.candidateSampleCount);
});

void test("DP3: a rigid translation by d deviates by at most d, and by exactly d for a far-from-surface-aligned shift of a flat box face", () => {
  const mesh = box({ width: 2, height: 2, depth: 2, subdivisions: 2 });
  const source = prepareProbeSource(mesh);
  const shifted = { positions: Float32Array.from(mesh.positions, (value, index) => (index % 3 === 1 ? value + 0.25 : value)), indices: mesh.indices };
  const result = probeDeviation(source, shifted);
  assert.ok(result.symmetricMax <= 0.25 + 1e-6, `translation deviation ${String(result.symmetricMax)} must not exceed the translation`);
  assert.ok(result.symmetricMax >= 0.24, `translation deviation ${String(result.symmetricMax)} should reach the translation along the shifted axis`);
});

void test("DP4: dropping part of the surface is seen as source-to-candidate loss, not as invented shape", () => {
  const mesh = uvSphereWelded({ rings: 12, segments: 16, radius: 1 });
  const keepTriangles = Math.floor(mesh.indices.length / 3 / 2);
  const half = { positions: mesh.positions, indices: mesh.indices.slice(0, keepTriangles * 3) };
  const result = probeDeviation(prepareProbeSource(mesh), half);
  assert.ok(result.sourceToCandidateMax > 0.3, `half a sphere removed: lost shape ${String(result.sourceToCandidateMax)} must be large`);
  assert.ok(result.candidateToSourceMax < 1e-9, `the kept half lies on the source: invented shape ${String(result.candidateToSourceMax)} must be ~0`);
  assert.equal(result.symmetricMax, Math.max(result.sourceToCandidateMax, result.candidateToSourceMax));
});

void test("DP5: an empty candidate has no surface: every source sample is at infinite distance", () => {
  const mesh = box({ width: 1, height: 1, depth: 1 });
  const result = probeDeviation(prepareProbeSource(mesh), { positions: mesh.positions, indices: new Uint32Array(0) });
  assert.equal(result.sourceToCandidateMax, Infinity);
  assert.equal(result.candidateSampleCount, 0);
});

void test("DP6: the probe is deterministic (identical inputs give a byte-identical result) and sampling is bounded by the documented triangle limit", () => {
  const mesh = uvSphereWelded({ rings: 20, segments: 24 });
  const a = probeDeviation(prepareProbeSource(mesh), { positions: mesh.positions, indices: mesh.indices.slice(0, 300 * 3) });
  const b = probeDeviation(prepareProbeSource(mesh), { positions: mesh.positions, indices: mesh.indices.slice(0, 300 * 3) });
  assert.deepEqual(a, b);
  assert.equal(samplingDensityFor(60_000), "VERTEX_CENTROID_EDGE_MIDPOINT");
  assert.equal(samplingDensityFor(60_001), "VERTEX_CENTROID");
  const samples = surfaceSamples(mesh);
  const triangles = mesh.indices.length / 3;
  const referencedVertices = new Set(Array.from(mesh.indices)).size;
  assert.equal(samples.length, (referencedVertices + triangles * 4) * 3);
});

void test("DP7: bounds of a surface honour only referenced vertices when indices are given", () => {
  const positions = Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 100, 100, 100);
  const referencedOnly = boundsOfPositions(positions, Uint32Array.of(0, 1, 2));
  assert.deepEqual(referencedOnly.max, [1, 1, 0]);
  assert.equal(boundsOfPositions(positions).max[0], 100);
});
