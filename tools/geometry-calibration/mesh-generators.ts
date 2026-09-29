/**
 * Deterministic procedural mesh generators for the RSP-6G-A calibration
 * corpus (L0/L1). Pure functions: no I/O, no randomness, no clock. Every
 * generator returns fresh typed arrays, so callers may keep or mutate
 * their own copy freely.
 *
 * No third-party art and no binaries: everything here is arithmetic.
 * Positions are stored as Float32 (the storage type glTF POSITION uses),
 * so the values a generator returns are already exactly what the glTF
 * builder writes. Trigonometric constants come from `Math.sin`/`Math.cos`;
 * the harness makes no cross-platform bitwise claim.
 *
 * Winding is counter-clockwise seen from outside (right-handed, +Y up),
 * matching glTF. `computeMeshStats` proves it: a closed outward-wound mesh
 * has a positive signed volume.
 */

export interface MeshData {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
  readonly normals?: Float32Array;
  readonly uv0?: Float32Array;
  readonly uv1?: Float32Array;
  readonly tangents?: Float32Array;
}

export type Vec3 = readonly [number, number, number];

export interface MeshStats {
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly referencedVertexCount: number;
  readonly degenerateTriangleCount: number;
  /** Signed volume via the divergence theorem; > 0 for a closed, outward (CCW) mesh. */
  readonly signedVolume: number;
  readonly boundsMin: Vec3;
  readonly boundsMax: Vec3;
  readonly boundsDiagonal: number;
}

const TWO_PI = Math.PI * 2;

function normalize3(x: number, y: number, z: number): Vec3 {
  const length = Math.hypot(x, y, z);
  if (length === 0) return [0, 0, 0];
  return [x / length, y / length, z / length];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function assertPositiveInteger(name: string, value: number, minimum = 1): void {
  if (!Number.isInteger(value) || value < minimum) {
    throw new RangeError(`${name} must be an integer >= ${String(minimum)}; got ${String(value)}`);
  }
}

function assertPositiveFinite(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a finite number > 0; got ${String(value)}`);
  }
}

/** Reads one triangle's three vertex positions. */
function trianglePositions(positions: Float32Array, indices: Uint32Array, triangle: number): [Vec3, Vec3, Vec3] {
  const read = (slot: number): Vec3 => {
    const vertex = indices[triangle * 3 + slot] ?? 0;
    return [positions[vertex * 3] ?? 0, positions[vertex * 3 + 1] ?? 0, positions[vertex * 3 + 2] ?? 0];
  };
  return [read(0), read(1), read(2)];
}

export function computeMeshStats(mesh: Pick<MeshData, "positions" | "indices">): MeshStats {
  const vertexCount = mesh.positions.length / 3;
  const triangleCount = mesh.indices.length / 3;
  const referenced = new Uint8Array(vertexCount);
  let degenerate = 0;
  let volume = 0;
  for (let t = 0; t < triangleCount; t += 1) {
    const [a, b, c] = trianglePositions(mesh.positions, mesh.indices, t);
    referenced[mesh.indices[t * 3] ?? 0] = 1;
    referenced[mesh.indices[t * 3 + 1] ?? 0] = 1;
    referenced[mesh.indices[t * 3 + 2] ?? 0] = 1;
    const n = cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    if (Math.hypot(n[0], n[1], n[2]) === 0) degenerate += 1;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  let referencedCount = 0;
  for (const flag of referenced) referencedCount += flag;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < vertexCount; v += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = mesh.positions[v * 3 + axis] ?? 0;
      if (value < (min[axis] ?? Infinity)) min[axis] = value;
      if (value > (max[axis] ?? -Infinity)) max[axis] = value;
    }
  }
  const boundsMin: Vec3 = vertexCount === 0 ? [0, 0, 0] : min;
  const boundsMax: Vec3 = vertexCount === 0 ? [0, 0, 0] : max;
  return {
    vertexCount,
    triangleCount,
    referencedVertexCount: referencedCount,
    degenerateTriangleCount: degenerate,
    signedVolume: volume,
    boundsMin,
    boundsMax,
    boundsDiagonal: Math.hypot(boundsMax[0] - boundsMin[0], boundsMax[1] - boundsMin[1], boundsMax[2] - boundsMin[2]),
  };
}

/** Removes vertices no triangle references and remaps indices (attribute arrays are compacted alike). Order of the surviving vertices is preserved. */
export function dropUnreferencedVertices(mesh: MeshData): MeshData {
  const vertexCount = mesh.positions.length / 3;
  const used = new Uint8Array(vertexCount);
  for (const index of mesh.indices) used[index] = 1;
  const remap = new Int32Array(vertexCount).fill(-1);
  let next = 0;
  for (let v = 0; v < vertexCount; v += 1) {
    if (used[v] === 1) {
      remap[v] = next;
      next += 1;
    }
  }
  if (next === vertexCount) return mesh;
  const compact = (source: Float32Array | undefined, width: number): Float32Array | undefined => {
    if (source === undefined) return undefined;
    const out = new Float32Array(next * width);
    for (let v = 0; v < vertexCount; v += 1) {
      const target = remap[v] ?? -1;
      if (target < 0) continue;
      for (let c = 0; c < width; c += 1) out[target * width + c] = source[v * width + c] ?? 0;
    }
    return out;
  };
  const indices = new Uint32Array(mesh.indices.length);
  for (let i = 0; i < indices.length; i += 1) indices[i] = remap[mesh.indices[i] ?? 0] ?? 0;
  const normals = compact(mesh.normals, 3);
  const uv0 = compact(mesh.uv0, 2);
  const uv1 = compact(mesh.uv1, 2);
  const tangents = compact(mesh.tangents, 4);
  return {
    positions: compact(mesh.positions, 3) ?? new Float32Array(0),
    indices,
    ...(normals !== undefined ? { normals } : {}),
    ...(uv0 !== undefined ? { uv0 } : {}),
    ...(uv1 !== undefined ? { uv1 } : {}),
    ...(tangents !== undefined ? { tangents } : {}),
  };
}

/**
 * Welded UV sphere: one vertex per distinct position (single pole vertices, no seam duplicates), so the
 * mesh is a closed 2-manifold in INDEX topology. UV set 0 is a seam-free planar projection (u = 0.5 + x/2r,
 * v = 0.5 + z/2r). Triangles: `2 * segments * (rings - 1)`.
 */
export function uvSphereWelded(options: { readonly rings: number; readonly segments: number; readonly radius?: number; readonly withTangents?: boolean }): MeshData {
  const { rings, segments } = options;
  const radius = options.radius ?? 1;
  assertPositiveInteger("rings", rings, 2);
  assertPositiveInteger("segments", segments, 3);
  assertPositiveFinite("radius", radius);
  const positions: number[] = [0, radius, 0];
  const normals: number[] = [0, 1, 0];
  const uvs: number[] = [0.5, 0.5];
  const tangents: number[] = [1, 0, 0, 1];
  const pushVertex = (nx: number, ny: number, nz: number): void => {
    positions.push(radius * nx, radius * ny, radius * nz);
    normals.push(nx, ny, nz);
    uvs.push(0.5 + nx / 2, 0.5 + nz / 2);
    const [tx, ty, tz] = normalize3(-nz, 0, nx);
    tangents.push(tx, ty, tz, 1);
  };
  for (let r = 1; r < rings; r += 1) {
    const theta = (Math.PI * r) / rings;
    for (let s = 0; s < segments; s += 1) {
      const phi = (TWO_PI * s) / segments;
      pushVertex(Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi));
    }
  }
  const south = positions.length / 3;
  positions.push(0, -radius, 0);
  normals.push(0, -1, 0);
  uvs.push(0.5, 0.5);
  tangents.push(1, 0, 0, 1);
  const ring = (r: number, s: number): number => 1 + (r - 1) * segments + (s % segments);
  const indices: number[] = [];
  for (let s = 0; s < segments; s += 1) indices.push(0, ring(1, s + 1), ring(1, s));
  for (let r = 1; r < rings - 1; r += 1) {
    for (let s = 0; s < segments; s += 1) {
      const a = ring(r, s);
      const b = ring(r, s + 1);
      const c = ring(r + 1, s);
      const d = ring(r + 1, s + 1);
      indices.push(a, b, c, b, d, c);
    }
  }
  for (let s = 0; s < segments; s += 1) indices.push(south, ring(rings - 1, s), ring(rings - 1, s + 1));
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    normals: new Float32Array(normals),
    uv0: new Float32Array(uvs),
    ...(options.withTangents === true ? { tangents: new Float32Array(tangents) } : {}),
  };
}

/** Welded torus: `majorSegments * minorSegments` vertices, wrapping in both directions, closed 2-manifold in index topology. */
export function torusWelded(options: { readonly majorSegments: number; readonly minorSegments: number; readonly majorRadius?: number; readonly minorRadius?: number }): MeshData {
  const { majorSegments, minorSegments } = options;
  const majorRadius = options.majorRadius ?? 1;
  const minorRadius = options.minorRadius ?? 0.3;
  assertPositiveInteger("majorSegments", majorSegments, 3);
  assertPositiveInteger("minorSegments", minorSegments, 3);
  assertPositiveFinite("majorRadius", majorRadius);
  assertPositiveFinite("minorRadius", minorRadius);
  const positions: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i < majorSegments; i += 1) {
    const theta = (TWO_PI * i) / majorSegments;
    for (let j = 0; j < minorSegments; j += 1) {
      const phi = (TWO_PI * j) / minorSegments;
      const nx = Math.cos(phi) * Math.cos(theta);
      const ny = Math.sin(phi);
      const nz = Math.cos(phi) * Math.sin(theta);
      positions.push(majorRadius * Math.cos(theta) + minorRadius * nx, minorRadius * ny, majorRadius * Math.sin(theta) + minorRadius * nz);
      normals.push(nx, ny, nz);
    }
  }
  const index = (i: number, j: number): number => (i % majorSegments) * minorSegments + (j % minorSegments);
  const indices: number[] = [];
  for (let i = 0; i < majorSegments; i += 1) {
    for (let j = 0; j < minorSegments; j += 1) {
      const a = index(i, j);
      const b = index(i + 1, j);
      const c = index(i, j + 1);
      const d = index(i + 1, j + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), normals: new Float32Array(normals) };
}

/** UV sphere. Seam and pole vertices are duplicated (a genuine UV seam); vertices no triangle uses are dropped. Triangles: `segments * (2 * rings - 2)`. */
export function uvSphere(options: { readonly rings: number; readonly segments: number; readonly radius?: number; readonly withTangents?: boolean }): MeshData {
  const { rings, segments } = options;
  const radius = options.radius ?? 1;
  assertPositiveInteger("rings", rings, 2);
  assertPositiveInteger("segments", segments, 3);
  assertPositiveFinite("radius", radius);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const tangents: number[] = [];
  for (let r = 0; r <= rings; r += 1) {
    const theta = (Math.PI * r) / rings;
    for (let s = 0; s <= segments; s += 1) {
      const phi = (TWO_PI * s) / segments;
      const nx = Math.sin(theta) * Math.cos(phi);
      const ny = Math.cos(theta);
      const nz = Math.sin(theta) * Math.sin(phi);
      positions.push(radius * nx, radius * ny, radius * nz);
      normals.push(nx, ny, nz);
      uvs.push(s / segments, r / rings);
      tangents.push(-Math.sin(phi), 0, Math.cos(phi), 1);
    }
  }
  const index = (r: number, s: number): number => r * (segments + 1) + s;
  const indices: number[] = [];
  for (let r = 0; r < rings; r += 1) {
    for (let s = 0; s < segments; s += 1) {
      const a = index(r, s);
      const b = index(r, s + 1);
      const c = index(r + 1, s);
      const d = index(r + 1, s + 1);
      if (r !== 0) indices.push(a, b, c);
      if (r !== rings - 1) indices.push(b, d, c);
    }
  }
  return dropUnreferencedVertices({
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    normals: new Float32Array(normals),
    uv0: new Float32Array(uvs),
    ...(options.withTangents === true ? { tangents: new Float32Array(tangents) } : {}),
  });
}

export function torus(options: { readonly majorSegments: number; readonly minorSegments: number; readonly majorRadius?: number; readonly minorRadius?: number }): MeshData {
  const { majorSegments, minorSegments } = options;
  const majorRadius = options.majorRadius ?? 1;
  const minorRadius = options.minorRadius ?? 0.3;
  assertPositiveInteger("majorSegments", majorSegments, 3);
  assertPositiveInteger("minorSegments", minorSegments, 3);
  assertPositiveFinite("majorRadius", majorRadius);
  assertPositiveFinite("minorRadius", minorRadius);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i <= majorSegments; i += 1) {
    const theta = (TWO_PI * i) / majorSegments;
    for (let j = 0; j <= minorSegments; j += 1) {
      const phi = (TWO_PI * j) / minorSegments;
      const nx = Math.cos(phi) * Math.cos(theta);
      const ny = Math.sin(phi);
      const nz = Math.cos(phi) * Math.sin(theta);
      positions.push(majorRadius * Math.cos(theta) + minorRadius * nx, minorRadius * ny, majorRadius * Math.sin(theta) + minorRadius * nz);
      normals.push(nx, ny, nz);
      uvs.push(i / majorSegments, j / minorSegments);
    }
  }
  const index = (i: number, j: number): number => i * (minorSegments + 1) + j;
  const indices: number[] = [];
  for (let i = 0; i < majorSegments; i += 1) {
    for (let j = 0; j < minorSegments; j += 1) {
      const a = index(i, j);
      const b = index(i + 1, j);
      const c = index(i, j + 1);
      const d = index(i + 1, j + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), normals: new Float32Array(normals), uv0: new Float32Array(uvs) };
}

/** Capped cylinder, axis +Y, centered on the origin. Smooth sides (seam duplicated), flat caps. */
export function cylinder(options: { readonly radialSegments: number; readonly heightSegments: number; readonly radius?: number; readonly height?: number; readonly capped?: boolean }): MeshData {
  const { radialSegments, heightSegments } = options;
  const radius = options.radius ?? 1;
  const height = options.height ?? 2;
  const capped = options.capped ?? true;
  assertPositiveInteger("radialSegments", radialSegments, 3);
  assertPositiveInteger("heightSegments", heightSegments, 1);
  assertPositiveFinite("radius", radius);
  assertPositiveFinite("height", height);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (let j = 0; j <= heightSegments; j += 1) {
    const y = -height / 2 + (height * j) / heightSegments;
    for (let s = 0; s <= radialSegments; s += 1) {
      const phi = (TWO_PI * s) / radialSegments;
      positions.push(radius * Math.cos(phi), y, radius * Math.sin(phi));
      normals.push(Math.cos(phi), 0, Math.sin(phi));
      uvs.push(s / radialSegments, j / heightSegments);
    }
  }
  const index = (s: number, j: number): number => j * (radialSegments + 1) + s;
  const indices: number[] = [];
  for (let j = 0; j < heightSegments; j += 1) {
    for (let s = 0; s < radialSegments; s += 1) {
      const a = index(s, j);
      const b = index(s + 1, j);
      const c = index(s, j + 1);
      const d = index(s + 1, j + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  if (capped) {
    for (const top of [true, false]) {
      const y = top ? height / 2 : -height / 2;
      const centerIndex = positions.length / 3;
      positions.push(0, y, 0);
      normals.push(0, top ? 1 : -1, 0);
      uvs.push(0.5, 0.5);
      const ringStart = positions.length / 3;
      for (let s = 0; s <= radialSegments; s += 1) {
        const phi = (TWO_PI * s) / radialSegments;
        positions.push(radius * Math.cos(phi), y, radius * Math.sin(phi));
        normals.push(0, top ? 1 : -1, 0);
        uvs.push(0.5 + 0.5 * Math.cos(phi), 0.5 + 0.5 * Math.sin(phi));
      }
      for (let s = 0; s < radialSegments; s += 1) {
        if (top) indices.push(centerIndex, ringStart + s + 1, ringStart + s);
        else indices.push(centerIndex, ringStart + s, ringStart + s + 1);
      }
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), normals: new Float32Array(normals), uv0: new Float32Array(uvs) };
}

/**
 * A subdivided quad patch: vertex (i, j) sits at `origin + i/cellsU * uAxis + j/cellsV * vAxis`. The
 * normal is `normalize(uAxis x vAxis)` and triangles wind counter-clockwise seen from that side.
 * UVs run 0..`uvScale` across each axis (values above 1 are deliberately tiled / out of [0,1]).
 */
export function gridPatch(options: { readonly origin: Vec3; readonly uAxis: Vec3; readonly vAxis: Vec3; readonly cellsU: number; readonly cellsV: number; readonly uvScale?: number }): MeshData {
  const { origin, uAxis, vAxis, cellsU, cellsV } = options;
  const uvScale = options.uvScale ?? 1;
  assertPositiveInteger("cellsU", cellsU);
  assertPositiveInteger("cellsV", cellsV);
  const n = normalize3(...cross3(uAxis, vAxis));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (let j = 0; j <= cellsV; j += 1) {
    for (let i = 0; i <= cellsU; i += 1) {
      const fu = i / cellsU;
      const fv = j / cellsV;
      positions.push(origin[0] + fu * uAxis[0] + fv * vAxis[0], origin[1] + fu * uAxis[1] + fv * vAxis[1], origin[2] + fu * uAxis[2] + fv * vAxis[2]);
      normals.push(n[0], n[1], n[2]);
      uvs.push(fu * uvScale, fv * uvScale);
    }
  }
  const index = (i: number, j: number): number => j * (cellsU + 1) + i;
  const indices: number[] = [];
  for (let j = 0; j < cellsV; j += 1) {
    for (let i = 0; i < cellsU; i += 1) {
      const p00 = index(i, j);
      const p10 = index(i + 1, j);
      const p01 = index(i, j + 1);
      const p11 = index(i + 1, j + 1);
      indices.push(p00, p10, p01, p10, p11, p01);
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), normals: new Float32Array(normals), uv0: new Float32Array(uvs) };
}

/** Axis-aligned box centered on the origin: six separate face patches (hard normals, split UVs). 12 triangles at `subdivisions` 1. */
export function box(options: { readonly width: number; readonly height: number; readonly depth: number; readonly subdivisions?: number }): MeshData {
  const { width: w, height: h, depth: d } = options;
  const s = options.subdivisions ?? 1;
  assertPositiveFinite("width", w);
  assertPositiveFinite("height", h);
  assertPositiveFinite("depth", d);
  const hx = w / 2;
  const hy = h / 2;
  const hz = d / 2;
  return mergeMeshData([
    gridPatch({ origin: [-hx, hy, hz], uAxis: [w, 0, 0], vAxis: [0, 0, -d], cellsU: s, cellsV: s }),
    gridPatch({ origin: [-hx, -hy, -hz], uAxis: [w, 0, 0], vAxis: [0, 0, d], cellsU: s, cellsV: s }),
    gridPatch({ origin: [hx, -hy, hz], uAxis: [0, 0, -d], vAxis: [0, h, 0], cellsU: s, cellsV: s }),
    gridPatch({ origin: [-hx, -hy, -hz], uAxis: [0, 0, d], vAxis: [0, h, 0], cellsU: s, cellsV: s }),
    gridPatch({ origin: [-hx, -hy, hz], uAxis: [w, 0, 0], vAxis: [0, h, 0], cellsU: s, cellsV: s }),
    gridPatch({ origin: [hx, -hy, -hz], uAxis: [-w, 0, 0], vAxis: [0, h, 0], cellsU: s, cellsV: s }),
  ]);
}

/**
 * An 8-vertex cube whose corners are SHARED between faces (one position, one normal, one UV per
 * corner). Used to build a vertex-domain-disagreement fixture: the per-corner tangents derived from
 * the faces cannot all agree at a shared vertex.
 */
export function sharedCornerCube(options: { readonly halfExtent?: number }): MeshData {
  const e = options.halfExtent ?? 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    const x = i & 1 ? e : -e;
    const y = i & 2 ? e : -e;
    const z = i & 4 ? e : -e;
    positions.push(x, y, z);
    const n = normalize3(x, y, z);
    normals.push(n[0], n[1], n[2]);
    uvs.push(i & 1 ? 1 : 0, i & 2 ? 1 : 0);
  }
  // Each face as two CCW triangles seen from outside.
  const quads: readonly (readonly [number, number, number, number])[] = [
    [0, 4, 6, 2], // -X
    [1, 3, 7, 5], // +X
    [0, 1, 5, 4], // -Y
    [2, 6, 7, 3], // +Y
    [0, 2, 3, 1], // -Z
    [4, 5, 7, 6], // +Z
  ];
  const indices: number[] = [];
  for (const [a, b, c, d] of quads) indices.push(a, b, c, a, c, d);
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), normals: new Float32Array(normals), uv0: new Float32Array(uvs) };
}

/** Concatenates meshes; an optional attribute survives only if EVERY part carries it. */
export function mergeMeshData(parts: readonly MeshData[]): MeshData {
  if (parts.length === 0) throw new RangeError("mergeMeshData requires at least one part");
  const positions: number[] = [];
  const indices: number[] = [];
  const normals: number[] = [];
  const uv0: number[] = [];
  const uv1: number[] = [];
  const tangents: number[] = [];
  let vertexOffset = 0;
  for (const part of parts) {
    for (const value of part.positions) positions.push(value);
    for (const value of part.indices) indices.push(value + vertexOffset);
    if (part.normals !== undefined) for (const value of part.normals) normals.push(value);
    if (part.uv0 !== undefined) for (const value of part.uv0) uv0.push(value);
    if (part.uv1 !== undefined) for (const value of part.uv1) uv1.push(value);
    if (part.tangents !== undefined) for (const value of part.tangents) tangents.push(value);
    vertexOffset += part.positions.length / 3;
  }
  const all = (pick: (part: MeshData) => Float32Array | undefined): boolean => parts.every((part) => pick(part) !== undefined);
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    ...(all((p) => p.normals) ? { normals: new Float32Array(normals) } : {}),
    ...(all((p) => p.uv0) ? { uv0: new Float32Array(uv0) } : {}),
    ...(all((p) => p.uv1) ? { uv1: new Float32Array(uv1) } : {}),
    ...(all((p) => p.tangents) ? { tangents: new Float32Array(tangents) } : {}),
  };
}

/** Uniform scale then translation applied to positions only (normals are unchanged, which is exact for uniform scale). */
export function transformMesh(mesh: MeshData, options: { readonly scale?: number; readonly translate?: Vec3 }): MeshData {
  const scale = options.scale ?? 1;
  const translate = options.translate ?? [0, 0, 0];
  assertPositiveFinite("scale", scale);
  const positions = new Float32Array(mesh.positions.length);
  for (let v = 0; v < mesh.positions.length / 3; v += 1) {
    positions[v * 3] = (mesh.positions[v * 3] ?? 0) * scale + translate[0];
    positions[v * 3 + 1] = (mesh.positions[v * 3 + 1] ?? 0) * scale + translate[1];
    positions[v * 3 + 2] = (mesh.positions[v * 3 + 2] ?? 0) * scale + translate[2];
  }
  return { ...mesh, positions };
}

/** Copies UV set 0 into UV set 1 with a deterministic remap (`uv1 = fract-free affine of uv0`), giving a second, distinct TEXCOORD set. */
export function withSecondUvSet(mesh: MeshData): MeshData {
  if (mesh.uv0 === undefined) throw new RangeError("withSecondUvSet requires uv0");
  const uv1 = new Float32Array(mesh.uv0.length);
  for (let i = 0; i < uv1.length; i += 2) {
    uv1[i] = 1 - (mesh.uv0[i] ?? 0);
    uv1[i + 1] = (mesh.uv0[i + 1] ?? 0) * 0.5 + 0.25;
  }
  return { ...mesh, uv1 };
}

/** Unwelds every triangle into its own three vertices with the geometric FACE normal (hard normals everywhere). UVs are carried over. */
export function flatShaded(mesh: MeshData): MeshData {
  const triangleCount = mesh.indices.length / 3;
  const positions = new Float32Array(triangleCount * 9);
  const normals = new Float32Array(triangleCount * 9);
  const uv0 = mesh.uv0 === undefined ? undefined : new Float32Array(triangleCount * 6);
  const indices = new Uint32Array(triangleCount * 3);
  for (let t = 0; t < triangleCount; t += 1) {
    const [a, b, c] = trianglePositions(mesh.positions, mesh.indices, t);
    const n = normalize3(...cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    for (let slot = 0; slot < 3; slot += 1) {
      const source = mesh.indices[t * 3 + slot] ?? 0;
      const target = t * 3 + slot;
      positions[target * 3] = mesh.positions[source * 3] ?? 0;
      positions[target * 3 + 1] = mesh.positions[source * 3 + 1] ?? 0;
      positions[target * 3 + 2] = mesh.positions[source * 3 + 2] ?? 0;
      normals[target * 3] = n[0];
      normals[target * 3 + 1] = n[1];
      normals[target * 3 + 2] = n[2];
      if (uv0 !== undefined && mesh.uv0 !== undefined) {
        uv0[target * 2] = mesh.uv0[source * 2] ?? 0;
        uv0[target * 2 + 1] = mesh.uv0[source * 2 + 1] ?? 0;
      }
      indices[target] = target;
    }
  }
  return { positions, indices, normals, ...(uv0 !== undefined ? { uv0 } : {}) };
}

/** A room-like environment module: floor and four walls as separate subdivided patches, UVs tiled in metres (out of [0,1]). */
export function roomModule(options: { readonly width: number; readonly depth: number; readonly height: number; readonly cellsPerSide: number }): MeshData {
  const { width: w, depth: d, height: h, cellsPerSide: n } = options;
  assertPositiveFinite("width", w);
  assertPositiveFinite("depth", d);
  assertPositiveFinite("height", h);
  assertPositiveInteger("cellsPerSide", n);
  const tile = Math.max(w, d);
  return mergeMeshData([
    gridPatch({ origin: [0, 0, d], uAxis: [w, 0, 0], vAxis: [0, 0, -d], cellsU: n, cellsV: n, uvScale: tile }),
    gridPatch({ origin: [0, 0, 0], uAxis: [w, 0, 0], vAxis: [0, h, 0], cellsU: n, cellsV: Math.max(1, Math.round(n * (h / w))), uvScale: tile }),
    gridPatch({ origin: [w, 0, d], uAxis: [-w, 0, 0], vAxis: [0, h, 0], cellsU: n, cellsV: Math.max(1, Math.round(n * (h / w))), uvScale: tile }),
    gridPatch({ origin: [0, 0, d], uAxis: [0, 0, -d], vAxis: [0, h, 0], cellsU: n, cellsV: Math.max(1, Math.round(n * (h / d))), uvScale: tile }),
    gridPatch({ origin: [w, 0, 0], uAxis: [0, 0, d], vAxis: [0, h, 0], cellsU: n, cellsV: Math.max(1, Math.round(n * (h / d))), uvScale: tile }),
  ]);
}

/** Thin geometry: `postCount` posts with two horizontal rails, all thin boxes merged into one primitive. */
export function fence(options: { readonly postCount: number; readonly spacing: number; readonly postHeight: number; readonly thickness: number; readonly subdivisions?: number }): MeshData {
  const { postCount, spacing, postHeight, thickness } = options;
  const subdivisions = options.subdivisions ?? 1;
  assertPositiveInteger("postCount", postCount, 2);
  assertPositiveFinite("spacing", spacing);
  assertPositiveFinite("postHeight", postHeight);
  assertPositiveFinite("thickness", thickness);
  const parts: MeshData[] = [];
  for (let i = 0; i < postCount; i += 1) {
    parts.push(transformMesh(box({ width: thickness, height: postHeight, depth: thickness, subdivisions }), { translate: [i * spacing, postHeight / 2, 0] }));
  }
  const railLength = (postCount - 1) * spacing;
  for (const railY of [postHeight * 0.3, postHeight * 0.8]) {
    parts.push(transformMesh(box({ width: railLength, height: thickness, depth: thickness, subdivisions }), { translate: [railLength / 2, railY, 0] }));
  }
  return mergeMeshData(parts);
}

/** A large flat plate with one tiny raised pyramid at its centre: a small feature against a coarse quantization grid. */
export function plateWithTinyFeature(options: { readonly plateSize: number; readonly plateCells: number; readonly featureSize: number }): MeshData {
  const { plateSize, plateCells, featureSize } = options;
  assertPositiveFinite("plateSize", plateSize);
  assertPositiveInteger("plateCells", plateCells);
  assertPositiveFinite("featureSize", featureSize);
  const half = plateSize / 2;
  const plate = gridPatch({ origin: [-half, 0, half], uAxis: [plateSize, 0, 0], vAxis: [0, 0, -plateSize], cellsU: plateCells, cellsV: plateCells });
  const f = featureSize / 2;
  const apex: Vec3 = [0, featureSize, 0];
  const base: readonly Vec3[] = [
    [-f, 0, f],
    [f, 0, f],
    [f, 0, -f],
    [-f, 0, -f],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let side = 0; side < 4; side += 1) {
    const p = base[side] ?? [0, 0, 0];
    const q = base[(side + 1) % 4] ?? [0, 0, 0];
    const n = normalize3(...cross3([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [apex[0] - p[0], apex[1] - p[1], apex[2] - p[2]]));
    const start = positions.length / 3;
    for (const point of [p, q, apex]) {
      positions.push(point[0], point[1], point[2]);
      normals.push(n[0], n[1], n[2]);
    }
    uvs.push(0, 0, 1, 0, 0.5, 1);
    indices.push(start, start + 1, start + 2);
  }
  const feature: MeshData = { positions: new Float32Array(positions), indices: new Uint32Array(indices), normals: new Float32Array(normals), uv0: new Float32Array(uvs) };
  return mergeMeshData([plate, feature]);
}

/** Appends one vertex that no triangle references (position at the origin, unit +Y normal, zero UV): a deliberate technical-cleanup fixture. */
export function withUnreferencedVertex(mesh: MeshData): MeshData {
  const grow = (source: Float32Array | undefined, extra: readonly number[]): Float32Array | undefined => {
    if (source === undefined) return undefined;
    const out = new Float32Array(source.length + extra.length);
    out.set(source);
    out.set(extra, source.length);
    return out;
  };
  const normals = grow(mesh.normals, [0, 1, 0]);
  const uv0 = grow(mesh.uv0, [0, 0]);
  const uv1 = grow(mesh.uv1, [0, 0]);
  const tangents = grow(mesh.tangents, [1, 0, 0, 1]);
  return {
    positions: grow(mesh.positions, [0, 0, 0]) ?? mesh.positions,
    indices: mesh.indices,
    ...(normals !== undefined ? { normals } : {}),
    ...(uv0 !== undefined ? { uv0 } : {}),
    ...(uv1 !== undefined ? { uv1 } : {}),
    ...(tangents !== undefined ? { tangents } : {}),
  };
}

/** Appends `count` zero-area triangles that repeat an existing vertex index (technical-cleanup fixture). Requires at least 3 vertices. */
export function withDegenerateTriangles(mesh: MeshData, count: number): MeshData {
  assertPositiveInteger("count", count);
  const extra: number[] = [];
  for (let i = 0; i < count; i += 1) extra.push(i % 3, i % 3, (i + 1) % 3);
  const indices = new Uint32Array(mesh.indices.length + extra.length);
  indices.set(mesh.indices);
  indices.set(extra, mesh.indices.length);
  return { ...mesh, indices };
}

/** Expands an indexed mesh into a non-indexed triangle soup (three vertices per triangle, attributes duplicated); returns arrays only, no indices. */
export function expandToNonIndexed(mesh: MeshData): { readonly positions: Float32Array; readonly normals?: Float32Array; readonly uv0?: Float32Array } {
  const count = mesh.indices.length;
  const positions = new Float32Array(count * 3);
  const normals = mesh.normals === undefined ? undefined : new Float32Array(count * 3);
  const uv0 = mesh.uv0 === undefined ? undefined : new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    const v = mesh.indices[i] ?? 0;
    for (let c = 0; c < 3; c += 1) {
      positions[i * 3 + c] = mesh.positions[v * 3 + c] ?? 0;
      if (normals !== undefined && mesh.normals !== undefined) normals[i * 3 + c] = mesh.normals[v * 3 + c] ?? 0;
    }
    if (uv0 !== undefined && mesh.uv0 !== undefined) {
      uv0[i * 2] = mesh.uv0[v * 2] ?? 0;
      uv0[i * 2 + 1] = mesh.uv0[v * 2 + 1] ?? 0;
    }
  }
  return { positions, ...(normals !== undefined ? { normals } : {}), ...(uv0 !== undefined ? { uv0 } : {}) };
}
