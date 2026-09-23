/**
 * RSP-6A prompt §17/§18/§19/§25/§27/§46: the single bounded, single-pass
 * per-triangle scan that produces degenerate/zero-area-triangle evidence,
 * edge-adjacency winding/manifold/boundary evidence, connected-component
 * evidence, closed-shell signed-volume evidence, and normal-vs-face-
 * orientation evidence together -- one pass, one shared resource-budget
 * gate, rather than three or four independent full scans over the same
 * triangle list. This is deliberate: RSP-6A prompt §46 warns specifically
 * against "a 9-million-edge JavaScript Map... without a resource gate" --
 * the one gate here (triangle count vs. the caller's
 * `GeometryAnalysisResourceBudget`) bounds every one of these evidence
 * kinds at once, before any of their memory is allocated.
 *
 * Adjacency rule (RSP-6A prompt §17): two triangles sharing a manifold
 * edge should traverse that shared edge in opposite directions for
 * consistent winding. For each undirected edge we track how many times it
 * was seen, and in how many of those the two endpoints were visited in
 * the same relative order (`sorted-pair` order) -- twice in the same
 * order means the two triangles wind that edge the same way, which is an
 * inconsistency; once each way is the healthy manifold case.
 */
import { ZERO_AREA_TRIANGLE_EPSILON } from "./constants.ts";
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import type { NumericBuffer } from "./primitive-input.ts";

export interface TriangleScanInput {
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  readonly positions: NumericBuffer;
  readonly indices?: NumericBuffer;
  readonly normals?: NumericBuffer;
  readonly maxTriangleCount: number;
}

export interface TriangleScanResult {
  readonly trianglesScanned: number;
  readonly invalidIndexTriangleCount: number;
  readonly nonFinitePositionTriangleCount: number;
  readonly degenerateTriangleCount: number;
  readonly zeroAreaTriangleCount: number;
  readonly boundaryEdgeCount: number;
  readonly manifoldEdgeCount: number;
  readonly nonManifoldEdgeCount: number;
  readonly windingInconsistentEdgeCount: number;
  readonly connectedComponentCount: number;
  /** Meaningful shell-orientation evidence only when `boundaryEdgeCount === 0` (a fully closed surface); still reported otherwise for transparency, but callers must gate on closedness themselves. */
  readonly signedVolume: number;
  /** `undefined` when no `normals` buffer was supplied. */
  readonly normalOpposesFaceCount: number | undefined;
  readonly normalTrianglesEvaluated: number | undefined;
}

export type TriangleScanOutcome =
  | { readonly kind: "NOT_APPLICABLE"; readonly reason: string }
  | { readonly kind: "SKIPPED_RESOURCE_LIMIT"; readonly triangleCount: number; readonly budget: number }
  | { readonly kind: "MEASURED"; readonly result: TriangleScanResult };

function triangleCountForMode(
  mode: GeometryPrimitiveMode,
  indexed: boolean,
  indexCount: number,
  vertexCount: number,
): number | undefined {
  const n = indexed ? indexCount : vertexCount;
  switch (mode) {
    case "TRIANGLES":
      return Math.floor(n / 3);
    case "TRIANGLE_STRIP":
    case "TRIANGLE_FAN":
      return Math.max(0, n - 2);
    default:
      return undefined;
  }
}

function triangleVertexIndices(
  mode: GeometryPrimitiveMode,
  indexed: boolean,
  indices: NumericBuffer | undefined,
  triangleIndex: number,
): readonly [number, number, number] {
  const at = (i: number): number => (indexed && indices !== undefined ? (indices[i] as number) : i);
  switch (mode) {
    case "TRIANGLES":
      return [at(triangleIndex * 3), at(triangleIndex * 3 + 1), at(triangleIndex * 3 + 2)];
    case "TRIANGLE_STRIP":
      return triangleIndex % 2 === 0
        ? [at(triangleIndex), at(triangleIndex + 1), at(triangleIndex + 2)]
        : [at(triangleIndex + 1), at(triangleIndex), at(triangleIndex + 2)];
    case "TRIANGLE_FAN":
      return [at(0), at(triangleIndex + 1), at(triangleIndex + 2)];
    default:
      throw new Error(`triangleVertexIndices called for non-triangle-family mode ${mode}`);
  }
}

class UnionFind {
  private readonly parent: Int32Array;
  private readonly rank: Uint8Array;
  constructor(size: number) {
    this.parent = new Int32Array(size);
    for (let i = 0; i < size; i++) this.parent[i] = i;
    this.rank = new Uint8Array(size);
  }
  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) {
      root = this.parent[root] as number;
    }
    let cur = x;
    while (this.parent[cur] !== root) {
      const next = this.parent[cur] as number;
      this.parent[cur] = root;
      cur = next;
    }
    return root;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    const rankA = this.rank[ra] as number;
    const rankB = this.rank[rb] as number;
    if (rankA < rankB) {
      this.parent[ra] = rb;
    } else if (rankA > rankB) {
      this.parent[rb] = ra;
    } else {
      this.parent[rb] = ra;
      this.rank[ra] = rankA + 1;
    }
  }
  /**
   * CORR2-FIX1: counts distinct components only among the given triangle
   * indices, never `0..size`. A skipped (invalid-index or non-finite-
   * position) triangle is never `union()`-ed with anything -- it stays
   * at its own default singleton root from the constructor -- so
   * counting roots across every declared triangle index (including
   * skipped ones) falsely inflated `connectedComponentCount` by one per
   * skipped triangle. Callers must pass only the indices of triangles
   * that were actually scanned (i.e. survived both validity checks).
   */
  countRootsAmong(indices: readonly number[]): number {
    const roots = new Set<number>();
    for (const i of indices) roots.add(this.find(i));
    return roots.size;
  }
}

function sub(a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function length(a: readonly [number, number, number]): number {
  return Math.sqrt(dot(a, a));
}

export function runTriangleScan(input: TriangleScanInput): TriangleScanOutcome {
  const { mode, indexed, vertexCount, positions, indices, normals } = input;
  const indexCount = indices !== undefined ? indices.length : 0;
  const triangleCount = triangleCountForMode(mode, indexed, indexCount, vertexCount);
  if (triangleCount === undefined) {
    return { kind: "NOT_APPLICABLE", reason: `primitive mode ${mode} is not a triangle-family mode` };
  }
  if (triangleCount > input.maxTriangleCount) {
    return { kind: "SKIPPED_RESOURCE_LIMIT", triangleCount, budget: input.maxTriangleCount };
  }
  if (triangleCount === 0) {
    return {
      kind: "MEASURED",
      result: {
        trianglesScanned: 0,
        invalidIndexTriangleCount: 0,
        nonFinitePositionTriangleCount: 0,
        degenerateTriangleCount: 0,
        zeroAreaTriangleCount: 0,
        boundaryEdgeCount: 0,
        manifoldEdgeCount: 0,
        nonManifoldEdgeCount: 0,
        windingInconsistentEdgeCount: 0,
        connectedComponentCount: 0,
        signedVolume: 0,
        normalOpposesFaceCount: normals !== undefined ? 0 : undefined,
        normalTrianglesEvaluated: normals !== undefined ? 0 : undefined,
      },
    };
  }

  const uf = new UnionFind(triangleCount);
  // Undirected edge key -> { seenCount, forwardCount, firstTriangle }. Bounded
  // to at most 3 * triangleCount entries, itself bounded by maxTriangleCount
  // (RSP-6A prompt §46).
  const edges = new Map<string, { seenCount: number; forwardCount: number; firstTriangle: number }>();

  let invalidIndexTriangleCount = 0;
  let nonFinitePositionTriangleCount = 0;
  let degenerateTriangleCount = 0;
  let zeroAreaTriangleCount = 0;
  let signedVolume = 0;
  let normalOpposesFaceCount = 0;
  let normalTrianglesEvaluated = 0;
  // CORR2-FIX1: the set of triangle indices that actually survived both
  // the index-validity and position-finiteness checks below -- used to
  // compute `connectedComponentCount` honestly (see `countRootsAmong`
  // above), never over the full declared `triangleCount`, which would
  // count each skipped triangle as its own phantom component.
  const validTriangleIndices: number[] = [];

  const vertexCountForBoundsCheck = indexed ? vertexCount : vertexCount;

  // CORR2 (blocker B): a position accessor read is only VALID when the
  // index is in-bounds AND every one of its three components is finite --
  // previously this function only checked the index, so a triangle whose
  // POSITION data was NaN/Infinity silently continued into edge/topology
  // evidence, area, and signed-volume accumulation (see this file's own
  // caller loop below, and orientation-analysis.ts's `closedShellSignedVolume`
  // gate, which already correctly checked `nonFinitePositionTriangleCount`
  // -- a check that could never fire while this function never actually
  // produced a non-zero count). Fixed at the source: a non-finite position
  // now makes this function return `undefined`, exactly like an
  // out-of-range index already did.
  function readPosition(i: number): readonly [number, number, number] | undefined {
    if (!Number.isInteger(i) || i < 0 || i >= vertexCountForBoundsCheck) {
      return undefined;
    }
    const x = positions[i * 3] as number;
    const y = positions[i * 3 + 1] as number;
    const z = positions[i * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return undefined;
    }
    return [x, y, z];
  }

  function readNormal(i: number): readonly [number, number, number] | undefined {
    if (normals === undefined || !Number.isInteger(i) || i < 0 || i * 3 + 2 >= normals.length) {
      return undefined;
    }
    const x = normals[i * 3] as number;
    const y = normals[i * 3 + 1] as number;
    const z = normals[i * 3 + 2] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return undefined;
    }
    return [x, y, z];
  }

  function recordEdge(from: number, to: number, triangleIndex: number): void {
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    const key = `${String(a)},${String(b)}`;
    const forward = from < to;
    const existing = edges.get(key);
    if (existing === undefined) {
      edges.set(key, { seenCount: 1, forwardCount: forward ? 1 : 0, firstTriangle: triangleIndex });
      return;
    }
    existing.seenCount += 1;
    if (forward) existing.forwardCount += 1;
    uf.union(triangleIndex, existing.firstTriangle);
  }

  for (let t = 0; t < triangleCount; t++) {
    const [ia, ib, ic] = triangleVertexIndices(mode, indexed, indices, t);
    const validIndices =
      Number.isInteger(ia) && Number.isInteger(ib) && Number.isInteger(ic) &&
      ia >= 0 && ib >= 0 && ic >= 0 &&
      ia < vertexCountForBoundsCheck && ib < vertexCountForBoundsCheck && ic < vertexCountForBoundsCheck;
    if (!validIndices) {
      invalidIndexTriangleCount++;
      continue;
    }

    // CORR2 (blocker B): position validity is now checked BEFORE this
    // triangle contributes ANY evidence -- not just before area/signed-
    // volume. A triangle with non-finite positions must not silently
    // create misleading edge/manifold/boundary/connected-component
    // evidence either (the same principle this file already applied to
    // invalid-index triangles above, which never reach `recordEdge`).
    const pa = readPosition(ia);
    const pb = readPosition(ib);
    const pc = readPosition(ic);
    if (pa === undefined || pb === undefined || pc === undefined) {
      nonFinitePositionTriangleCount++;
      continue;
    }

    // CORR2-FIX1: this triangle has valid indices and finite positions --
    // it will actually contribute edge/area/signed-volume evidence below,
    // so it is eligible to be counted as (part of) a connected component.
    validTriangleIndices.push(t);

    if (ia === ib || ib === ic || ia === ic) {
      degenerateTriangleCount++;
    }

    recordEdge(ia, ib, t);
    recordEdge(ib, ic, t);
    recordEdge(ic, ia, t);

    const e1 = sub(pb, pa);
    const e2 = sub(pc, pa);
    const faceCross = cross(e1, e2);
    const area = 0.5 * length(faceCross);
    if (area < ZERO_AREA_TRIANGLE_EPSILON) {
      zeroAreaTriangleCount++;
    }
    signedVolume += dot(pa, cross(pb, pc)) / 6;

    if (normals !== undefined && area >= ZERO_AREA_TRIANGLE_EPSILON) {
      const na = readNormal(ia);
      const nb = readNormal(ib);
      const nc = readNormal(ic);
      if (na !== undefined && nb !== undefined && nc !== undefined) {
        const avg: [number, number, number] = [
          (na[0] + nb[0] + nc[0]) / 3,
          (na[1] + nb[1] + nc[1]) / 3,
          (na[2] + nb[2] + nc[2]) / 3,
        ];
        const avgLen = length(avg);
        if (avgLen > 0) {
          normalTrianglesEvaluated++;
          const d = dot(faceCross, avg) / (length(faceCross) * avgLen);
          if (d < 0) {
            normalOpposesFaceCount++;
          }
        }
      }
    }
  }

  let boundaryEdgeCount = 0;
  let manifoldEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  let windingInconsistentEdgeCount = 0;
  for (const edge of edges.values()) {
    if (edge.seenCount === 1) {
      boundaryEdgeCount++;
    } else if (edge.seenCount === 2) {
      if (edge.forwardCount === 1) {
        manifoldEdgeCount++;
      } else {
        windingInconsistentEdgeCount++;
      }
    } else {
      nonManifoldEdgeCount++;
    }
  }

  return {
    kind: "MEASURED",
    result: {
      trianglesScanned: triangleCount,
      invalidIndexTriangleCount,
      nonFinitePositionTriangleCount,
      degenerateTriangleCount,
      zeroAreaTriangleCount,
      boundaryEdgeCount,
      manifoldEdgeCount,
      nonManifoldEdgeCount,
      windingInconsistentEdgeCount,
      connectedComponentCount: uf.countRootsAmong(validTriangleIndices),
      signedVolume,
      normalOpposesFaceCount: normals !== undefined ? normalOpposesFaceCount : undefined,
      normalTrianglesEvaluated: normals !== undefined ? normalTrianglesEvaluated : undefined,
    },
  };
}
