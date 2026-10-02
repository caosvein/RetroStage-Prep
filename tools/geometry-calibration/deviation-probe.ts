/**
 * RSP-6G-D (D1/D2): the INDEPENDENT deviation oracle.
 *
 * Calibration must not grade the production preservation gates with the production preservation gates, so this module measures how far a candidate
 * surface is from its source surface with a separate, deliberately plain method: deterministic surface samples (every referenced vertex, every triangle
 * centroid and every edge midpoint) are measured against the exact point-to-triangle distance to the OTHER surface, in both directions.
 *
 *   sourceToCandidate   how far the source surface is from the candidate surface (lost shape: the thing simplification damages)
 *   candidateToSource   how far the candidate surface is from the source surface (invented shape)
 *   symmetricMax        the sampled symmetric Hausdorff distance (the larger of the two maxima)
 *
 * All distances are in mesh-local units; callers normalize by the bounds diagonal or by a raster pixel. The module is pure and deterministic (no
 * randomness, fixed sampling order, fixed traversal order), has no dependency on any production package and never imports the harness's own gate
 * measures. It is a MEASUREMENT ORACLE: it selects nothing.
 *
 * Accuracy statement: samples are finite, so the reported maxima are LOWER bounds of the true Hausdorff distance. The sampling density is fixed
 * (vertex + centroid + edge midpoints) and recorded with every result, so a result is only ever compared with results taken the same way.
 */

export interface SurfaceBuffers {
  readonly positions: ArrayLike<number>;
  readonly indices: ArrayLike<number>;
}

export interface DeviationResult {
  readonly sourceToCandidateMax: number;
  readonly candidateToSourceMax: number;
  readonly symmetricMax: number;
  readonly sourceToCandidateMean: number;
  readonly candidateToSourceMean: number;
  readonly sourceSampleCount: number;
  readonly candidateSampleCount: number;
}

/** Sampling density labels recorded with every result. */
export type SamplingDensity = "VERTEX_CENTROID_EDGE_MIDPOINT" | "VERTEX_CENTROID";

/** Above this many triangles the edge midpoints are dropped (vertex + centroid only) so a probe stays bounded; the label travels with the result. */
export const DEVIATION_PROBE_MIDPOINT_TRIANGLE_LIMIT = 60_000 as const;

export const DEVIATION_PROBE_VERSION = "rsp6gd.deviationProbe.v1" as const;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Reads one component of a fixed-size numeric tuple by axis (the axis is always in range, so the fallback is never taken). */
function at(tuple: readonly number[], axis: number): number {
  return tuple[axis] ?? 0;
}

export interface MeshBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
  readonly diagonal: number;
}

export function boundsOfPositions(positions: ArrayLike<number>, indices?: ArrayLike<number>): MeshBounds {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const visit = (vertex: number): void => {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[vertex * 3 + axis] ?? 0;
      if (value < at(min, axis)) min[axis] = value;
      if (value > at(max, axis)) max[axis] = value;
    }
  };
  if (indices === undefined) {
    for (let vertex = 0; vertex < Math.floor(positions.length / 3); vertex += 1) visit(vertex);
  } else {
    for (let i = 0; i < indices.length; i += 1) visit(indices[i] ?? 0);
  }
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0], diagonal: 0 };
  const diagonal = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  return { min, max, diagonal };
}

// ---------------------------------------------------------------------------
// Exact point-to-triangle distance (Ericson, Real-Time Collision Detection 5.1.5)
// ---------------------------------------------------------------------------

function pointTriangleDistanceSquared(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const acx = cx - ax;
  const acy = cy - ay;
  const acz = cz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;
  const bpx = px - bx;
  const bpy = py - by;
  const bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const denominator = d1 - d3;
    const v = denominator === 0 ? 0 : d1 / denominator;
    const qx = ax + v * abx - px;
    const qy = ay + v * aby - py;
    const qz = az + v * abz - pz;
    return qx * qx + qy * qy + qz * qz;
  }
  const cpx = px - cx;
  const cpy = py - cy;
  const cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const denominator = d2 - d6;
    const w = denominator === 0 ? 0 : d2 / denominator;
    const qx = ax + w * acx - px;
    const qy = ay + w * acy - py;
    const qz = az + w * acz - pz;
    return qx * qx + qy * qy + qz * qz;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const denominator = d4 - d3 + (d5 - d6);
    const w = denominator === 0 ? 0 : (d4 - d3) / denominator;
    const qx = bx + w * (cx - bx) - px;
    const qy = by + w * (cy - by) - py;
    const qz = bz + w * (cz - bz) - pz;
    return qx * qx + qy * qy + qz * qz;
  }
  const sum = va + vb + vc;
  if (sum === 0) return apx * apx + apy * apy + apz * apz;
  const denominator = 1 / sum;
  const v = vb * denominator;
  const w = vc * denominator;
  const qx = ax + abx * v + acx * w - px;
  const qy = ay + aby * v + acy * w - py;
  const qz = az + abz * v + acz * w - pz;
  return qx * qx + qy * qy + qz * qz;
}

// ---------------------------------------------------------------------------
// Uniform-grid distance index (build once per surface)
// ---------------------------------------------------------------------------

export interface DistanceIndex {
  readonly positions: ArrayLike<number>;
  readonly indices: ArrayLike<number>;
  readonly triangleCount: number;
  readonly bounds: MeshBounds;
  readonly cellCounts: readonly [number, number, number];
  readonly cellOrigin: readonly [number, number, number];
  readonly cellSize: readonly [number, number, number];
  /** CSR cell -> triangle lists. */
  readonly cellStart: Int32Array;
  readonly cellTriangles: Int32Array;
  readonly shellStep: number;
}

const MAX_CELLS_PER_AXIS = 64;

export function buildDistanceIndex(surface: SurfaceBuffers): DistanceIndex {
  const triangleCount = Math.floor(surface.indices.length / 3);
  const bounds = boundsOfPositions(surface.positions, surface.indices);
  const target = Math.min(MAX_CELLS_PER_AXIS, Math.max(2, Math.ceil(Math.cbrt(Math.max(triangleCount, 1)) * 1.5)));
  const h = bounds.diagonal > 0 ? bounds.diagonal / target : 1;
  const cellCounts: [number, number, number] = [1, 1, 1];
  const cellSize: [number, number, number] = [h, h, h];
  const cellOrigin: [number, number, number] = [bounds.min[0], bounds.min[1], bounds.min[2]];
  for (let axis = 0; axis < 3; axis += 1) {
    const extent = at(bounds.max, axis) - at(bounds.min, axis);
    const count = Math.min(MAX_CELLS_PER_AXIS, Math.max(1, Math.ceil(extent / h)));
    cellCounts[axis] = count;
    cellSize[axis] = extent > 0 ? extent / count : h;
  }
  const total = cellCounts[0] * cellCounts[1] * cellCounts[2];
  const cellOf = (value: number, axis: number): number => {
    const index = Math.floor((value - at(cellOrigin, axis)) / at(cellSize, axis));
    return index < 0 ? 0 : index >= at(cellCounts, axis) ? at(cellCounts, axis) - 1 : index;
  };
  const counts = new Int32Array(total + 1);
  const forEachCell = (triangle: number, visit: (cell: number) => void): void => {
    let lo0 = Infinity, lo1 = Infinity, lo2 = Infinity, hi0 = -Infinity, hi1 = -Infinity, hi2 = -Infinity;
    for (let corner = 0; corner < 3; corner += 1) {
      const vertex = surface.indices[triangle * 3 + corner] ?? 0;
      const x = surface.positions[vertex * 3] ?? 0;
      const y = surface.positions[vertex * 3 + 1] ?? 0;
      const z = surface.positions[vertex * 3 + 2] ?? 0;
      if (x < lo0) lo0 = x;
      if (x > hi0) hi0 = x;
      if (y < lo1) lo1 = y;
      if (y > hi1) hi1 = y;
      if (z < lo2) lo2 = z;
      if (z > hi2) hi2 = z;
    }
    const x0 = cellOf(lo0, 0), x1 = cellOf(hi0, 0), y0 = cellOf(lo1, 1), y1 = cellOf(hi1, 1), z0 = cellOf(lo2, 2), z1 = cellOf(hi2, 2);
    for (let z = z0; z <= z1; z += 1) for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) visit((z * cellCounts[1] + y) * cellCounts[0] + x);
  };
  for (let triangle = 0; triangle < triangleCount; triangle += 1) forEachCell(triangle, (cell) => { counts[cell + 1] = (counts[cell + 1] ?? 0) + 1; });
  const cellStart = new Int32Array(total + 1);
  for (let cell = 0; cell < total; cell += 1) cellStart[cell + 1] = (cellStart[cell] ?? 0) + (counts[cell + 1] ?? 0);
  const fill = new Int32Array(total);
  const cellTriangles = new Int32Array(cellStart[total] ?? 0);
  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    forEachCell(triangle, (cell) => {
      cellTriangles[(cellStart[cell] ?? 0) + (fill[cell] ?? 0)] = triangle;
      fill[cell] = (fill[cell] ?? 0) + 1;
    });
  }
  const finest = Math.min(...[0, 1, 2].filter((axis) => at(cellCounts, axis) > 1).map((axis) => at(cellSize, axis)));
  return { positions: surface.positions, indices: surface.indices, triangleCount, bounds, cellCounts, cellOrigin, cellSize, cellStart, cellTriangles, shellStep: Number.isFinite(finest) ? finest : Infinity };
}

/** Exact distance from a point to the indexed surface (Infinity for an empty surface). */
export function distanceToSurface(index: DistanceIndex, px: number, py: number, pz: number): number {
  if (index.triangleCount === 0) return Infinity;
  const [nx, ny, nz] = index.cellCounts;
  const clampCell = (value: number, axis: number): number => {
    const c = Math.floor((value - at(index.cellOrigin, axis)) / at(index.cellSize, axis));
    return c < 0 ? 0 : c >= at(index.cellCounts, axis) ? at(index.cellCounts, axis) - 1 : c;
  };
  const cx = clampCell(px, 0), cy = clampCell(py, 1), cz = clampCell(pz, 2);
  let best = Infinity;
  const { positions, indices, cellStart, cellTriangles } = index;
  const scanCell = (x: number, y: number, z: number): void => {
    const cell = (z * ny + y) * nx + x;
    const end = cellStart[cell + 1] ?? 0;
    for (let slot = cellStart[cell] ?? 0; slot < end; slot += 1) {
      const t = cellTriangles[slot] ?? 0;
      const a = (indices[t * 3] ?? 0) * 3;
      const b = (indices[t * 3 + 1] ?? 0) * 3;
      const c = (indices[t * 3 + 2] ?? 0) * 3;
      const d = pointTriangleDistanceSquared(px, py, pz, positions[a] ?? 0, positions[a + 1] ?? 0, positions[a + 2] ?? 0, positions[b] ?? 0, positions[b + 1] ?? 0, positions[b + 2] ?? 0, positions[c] ?? 0, positions[c + 1] ?? 0, positions[c + 2] ?? 0);
      if (d < best) best = d;
    }
  };
  const maxShell = Math.max(nx, ny, nz);
  for (let shell = 0; shell <= maxShell; shell += 1) {
    if (shell > 0 && Math.sqrt(best) <= (shell - 1) * index.shellStep) break;
    const x0 = cx - shell, x1 = cx + shell, y0 = cy - shell, y1 = cy + shell, z0 = cz - shell, z1 = cz + shell;
    for (let z = Math.max(0, z0); z <= Math.min(nz - 1, z1); z += 1) {
      for (let y = Math.max(0, y0); y <= Math.min(ny - 1, y1); y += 1) {
        const onZY = z === z0 || z === z1 || y === y0 || y === y1;
        if (onZY) {
          for (let x = Math.max(0, x0); x <= Math.min(nx - 1, x1); x += 1) scanCell(x, y, z);
        } else {
          if (x0 >= 0) scanCell(x0, y, z);
          if (x1 <= nx - 1 && x1 !== x0) scanCell(x1, y, z);
        }
      }
    }
  }
  return Math.sqrt(best);
}

// ---------------------------------------------------------------------------
// Surface samples and the two-way probe
// ---------------------------------------------------------------------------

export function samplingDensityFor(triangleCount: number): SamplingDensity {
  return triangleCount > DEVIATION_PROBE_MIDPOINT_TRIANGLE_LIMIT ? "VERTEX_CENTROID" : "VERTEX_CENTROID_EDGE_MIDPOINT";
}

/** Deterministic samples: every referenced vertex once (ascending vertex id), then per triangle its centroid and (unless dropped) its three edge midpoints. */
export function surfaceSamples(surface: SurfaceBuffers, density: SamplingDensity = samplingDensityFor(Math.floor(surface.indices.length / 3))): Float64Array {
  const triangleCount = Math.floor(surface.indices.length / 3);
  const vertexCount = Math.floor(surface.positions.length / 3);
  const referenced = new Uint8Array(vertexCount);
  for (let i = 0; i < surface.indices.length; i += 1) referenced[surface.indices[i] ?? 0] = 1;
  let referencedCount = 0;
  for (let v = 0; v < vertexCount; v += 1) referencedCount += referenced[v] ?? 0;
  const perTriangle = density === "VERTEX_CENTROID_EDGE_MIDPOINT" ? 4 : 1;
  const out = new Float64Array((referencedCount + triangleCount * perTriangle) * 3);
  let cursor = 0;
  const push = (x: number, y: number, z: number): void => {
    out[cursor] = x;
    out[cursor + 1] = y;
    out[cursor + 2] = z;
    cursor += 3;
  };
  for (let v = 0; v < vertexCount; v += 1) if (referenced[v] === 1) push(surface.positions[v * 3] ?? 0, surface.positions[v * 3 + 1] ?? 0, surface.positions[v * 3 + 2] ?? 0);
  for (let t = 0; t < triangleCount; t += 1) {
    const a = (surface.indices[t * 3] ?? 0) * 3;
    const b = (surface.indices[t * 3 + 1] ?? 0) * 3;
    const c = (surface.indices[t * 3 + 2] ?? 0) * 3;
    const p: readonly [Vec3, Vec3, Vec3] = [
      { x: surface.positions[a] ?? 0, y: surface.positions[a + 1] ?? 0, z: surface.positions[a + 2] ?? 0 },
      { x: surface.positions[b] ?? 0, y: surface.positions[b + 1] ?? 0, z: surface.positions[b + 2] ?? 0 },
      { x: surface.positions[c] ?? 0, y: surface.positions[c + 1] ?? 0, z: surface.positions[c + 2] ?? 0 },
    ];
    push((p[0].x + p[1].x + p[2].x) / 3, (p[0].y + p[1].y + p[2].y) / 3, (p[0].z + p[1].z + p[2].z) / 3);
    if (density === "VERTEX_CENTROID_EDGE_MIDPOINT") {
      push((p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2, (p[0].z + p[1].z) / 2);
      push((p[1].x + p[2].x) / 2, (p[1].y + p[2].y) / 2, (p[1].z + p[2].z) / 2);
      push((p[2].x + p[0].x) / 2, (p[2].y + p[0].y) / 2, (p[2].z + p[0].z) / 2);
    }
  }
  return out;
}

function directedDistances(samples: Float64Array, index: DistanceIndex): { readonly max: number; readonly mean: number; readonly count: number } {
  const count = Math.floor(samples.length / 3);
  if (count === 0) return { max: 0, mean: 0, count: 0 };
  let max = 0;
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    const d = distanceToSurface(index, samples[i * 3] ?? 0, samples[i * 3 + 1] ?? 0, samples[i * 3 + 2] ?? 0);
    if (d > max) max = d;
    sum += d;
  }
  return { max, mean: sum / count, count };
}

/** A source prepared for repeated probing: its samples and its distance index are built once. */
export interface ProbeSource {
  readonly surface: SurfaceBuffers;
  readonly index: DistanceIndex;
  readonly samples: Float64Array;
  readonly density: SamplingDensity;
  readonly bounds: MeshBounds;
}

export function prepareProbeSource(surface: SurfaceBuffers): ProbeSource {
  const triangleCount = Math.floor(surface.indices.length / 3);
  const density = samplingDensityFor(triangleCount);
  return { surface, index: buildDistanceIndex(surface), samples: surfaceSamples(surface, density), density, bounds: boundsOfPositions(surface.positions, surface.indices) };
}

/** Two-way deviation of `candidate` from the prepared source. An empty candidate has no surface: every source sample is then at infinite distance (reported as Infinity). */
export function probeDeviation(source: ProbeSource, candidate: SurfaceBuffers): DeviationResult {
  const candidateIndex = buildDistanceIndex(candidate);
  const candidateSamples = surfaceSamples(candidate, source.density);
  const forward = directedDistances(source.samples, candidateIndex);
  const backward = directedDistances(candidateSamples, source.index);
  return {
    sourceToCandidateMax: forward.max,
    candidateToSourceMax: backward.max,
    symmetricMax: Math.max(forward.max, backward.max),
    sourceToCandidateMean: forward.mean,
    candidateToSourceMean: backward.mean,
    sourceSampleCount: forward.count,
    candidateSampleCount: backward.count,
  };
}
