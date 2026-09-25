/**
 * RSP-6E §16-22: the deterministic, headless, CPU-only silhouette
 * rasterizer and Manhattan-distance thin-part detector. No GPU/DOM/
 * Electron/Canvas/Babylon/image-library dependency (RSP-6E §16) -- pure
 * arithmetic over typed arrays only.
 *
 * CAMERA MODEL (RSP-6E §16): this module never invents one. Every
 * reference view's `clipFromPreparedPosition` is an explicit, caller-
 * precomposed 4x4 matrix; this module only applies it and rasterizes the
 * result. No built-in front/back/near/mid/far/resolution preset exists
 * anywhere in this file.
 *
 * v1 SCOPE (RSP-6E §16): pixel-center triangle coverage, no
 * antialiasing/color/material/shading/lighting. Perspective divide is
 * performed only for triangles whose three vertices all produce finite,
 * `w > 0` homogeneous coordinates (standard "in front of the eye"
 * validity, not a camera-angle policy choice) -- a triangle with any
 * vertex failing that check is excluded from the rasterized mask rather
 * than fabricated; if EVERY triangle referencing renderable geometry
 * fails that check, the whole view is reported non-renderable (RSP-6E
 * §16/§18 "never fabricate zero-deviation for an unmeasurable view").
 * This is a v1 simplification (no true near-plane clipping) documented
 * here, not silently assumed.
 */
import type { NumericBuffer } from "./primitive-input.ts";
import type {
  GeometryPreservationBoundingRectangle,
  GeometryPreservationReferenceView,
  GeometryPreservationResourceBudget,
  GeometryPreservationSilhouetteViewMetrics,
  GeometryPreservationThinRegionClassification,
  GeometryPreservationThinRegionLossLocation,
} from "./geometry-preservation-types.ts";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}
// CORR5 lint pass: the root cause of the `no-unsafe-assignment` finding at
// the loop below is `Array.isArray`'s own ambient lib type --
// `(arg: any) => arg is any[]`. Applying it directly to
// `view.clipFromPreparedPosition` (declared `readonly number[]`) replaces
// that property's narrowed type with `any[]` for the rest of this
// function's control flow (a documented TS/typescript-eslint pitfall: the
// predicate's `any[]` always wins over the already-known, more specific
// type). Every later indexed read then resolves to `any`, and adding an
// explicit annotation on the destination (CORR4's earlier attempt) does
// not help -- the rule fires on the `any`-typed source, not on whether the
// destination has a declared type. This local re-declaration performs the
// identical runtime check (`Array.isArray` under the hood -- no behavior
// change) but with an explicit `value is readonly unknown[]` predicate.
// Because `readonly number[]` is already a subtype of `readonly unknown[]`,
// TypeScript keeps the original, more specific `readonly number[]` type
// after this guard instead of widening to `any[]`, so no `any` is ever
// introduced at any point in this function.
function isArrayValue(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

/** RSP-6E §36: strict structural validation of one explicit reference view -- non-empty `viewId`, exactly 16 finite matrix elements, positive integer raster dimensions. Never silently normalizes a malformed matrix. */
export function findReferenceViewStructuralInvalidity(view: GeometryPreservationReferenceView): string | undefined {
  if (typeof view.viewId !== "string" || view.viewId.length === 0) {
    return "viewId must be a non-empty string.";
  }
  if (!isArrayValue(view.clipFromPreparedPosition) || view.clipFromPreparedPosition.length !== 16) {
    return `clipFromPreparedPosition must contain exactly 16 elements; got ${String(view.clipFromPreparedPosition.length)}.`;
  }
  for (let i = 0; i < 16; i += 1) {
    // With `clipFromPreparedPosition` now staying `readonly number[]`
    // (see `isArrayValue` above), and this package's
    // `noUncheckedIndexedAccess: true`, this indexed read is genuinely
    // `number | undefined` -- never `any` -- so no annotation is needed
    // here; `isFiniteNumber` still performs the real runtime
    // narrowing/validation below, unchanged.
    const value = view.clipFromPreparedPosition[i];
    if (!isFiniteNumber(value)) {
      return `clipFromPreparedPosition[${String(i)}] is not a finite number.`;
    }
  }
  if (!isPositiveInteger(view.rasterWidth)) {
    return `rasterWidth must be a positive integer; got ${String(view.rasterWidth)}.`;
  }
  if (!isPositiveInteger(view.rasterHeight)) {
    return `rasterHeight must be a positive integer; got ${String(view.rasterHeight)}.`;
  }
  return undefined;
}

/** RSP-6E §16/§24: per-view resource-budget compliance -- checked with CHEAP scalar arithmetic before any mask is allocated. `remainingTotalRasterPixelBudget` is the caller's own running total across every view already accepted in this evaluation (RSP-6E §24 "excessive total view pixels rejected before repeated allocations"). */
export function findReferenceViewBudgetViolation(
  view: GeometryPreservationReferenceView,
  budget: GeometryPreservationResourceBudget,
  remainingTotalRasterPixelBudget: number,
): string | undefined {
  if (view.rasterWidth > budget.maxRasterWidth) {
    return `rasterWidth (${String(view.rasterWidth)}) exceeds maxRasterWidth (${String(budget.maxRasterWidth)}).`;
  }
  if (view.rasterHeight > budget.maxRasterHeight) {
    return `rasterHeight (${String(view.rasterHeight)}) exceeds maxRasterHeight (${String(budget.maxRasterHeight)}).`;
  }
  const pixelCount = view.rasterWidth * view.rasterHeight;
  if (pixelCount > remainingTotalRasterPixelBudget) {
    return `view "${view.viewId}" (${String(pixelCount)} pixels) exceeds the remaining total raster pixel budget (${String(remainingTotalRasterPixelBudget)} of maxTotalRasterPixels=${String(budget.maxTotalRasterPixels)}).`;
  }
  return undefined;
}

interface HomogeneousPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
  readonly usable: boolean;
}

/** Column-major 4x4 `matrix` applied to point `(x,y,z,1)`, full homogeneous output (no divide). */
function transformHomogeneous(matrix: readonly number[], x: number, y: number, z: number): HomogeneousPoint {
  const m = matrix;
  const cx = (m[0] as number) * x + (m[4] as number) * y + (m[8] as number) * z + (m[12] as number);
  const cy = (m[1] as number) * x + (m[5] as number) * y + (m[9] as number) * z + (m[13] as number);
  const cz = (m[2] as number) * x + (m[6] as number) * y + (m[10] as number) * z + (m[14] as number);
  const cw = (m[3] as number) * x + (m[7] as number) * y + (m[11] as number) * z + (m[15] as number);
  const usable = Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz) && Number.isFinite(cw) && cw > 0;
  return { x: cx, y: cy, z: cz, w: cw, usable };
}

export type RasterizeSilhouetteMaskOutcome =
  | { readonly kind: "RENDERED"; readonly mask: Uint8Array; readonly coveredPixelCount: number }
  | { readonly kind: "NOT_RENDERABLE"; readonly reason: string };

function readIndex(indices: NumericBuffer, i: number): number {
  const value = indices[i];
  if (value === undefined) {
    throw new Error(`geometry-preservation-raster: index ${String(i)} is out of bounds for the supplied index buffer.`);
  }
  return value;
}

/**
 * RSP-6E §16/§17: deterministic CPU binary-mask rasterization -- pixel-
 * center triangle coverage (a pixel is covered iff its center point lies
 * inside, or exactly on the edge of, at least one triangle), clipped to
 * image bounds. Caller (`geometry-preservation-evaluation.ts`) is
 * responsible for structural/budget validation before calling this (RSP-6E
 * §16 "never allocate before resource-budget checks").
 */
export function rasterizeSilhouetteMask(
  positions: NumericBuffer,
  indices: NumericBuffer,
  view: GeometryPreservationReferenceView,
): RasterizeSilhouetteMaskOutcome {
  const { rasterWidth: width, rasterHeight: height, clipFromPreparedPosition: matrix } = view;
  const mask = new Uint8Array(width * height);
  let anyUsableVertex = false;
  let anyTriangleRasterized = false;

  const triangleCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triangleCount; t += 1) {
    const i0 = readIndex(indices, t * 3);
    const i1 = readIndex(indices, t * 3 + 1);
    const i2 = readIndex(indices, t * 3 + 2);

    const p0 = readVertex(positions, i0);
    const p1 = readVertex(positions, i1);
    const p2 = readVertex(positions, i2);
    if (p0 === undefined || p1 === undefined || p2 === undefined) {
      continue;
    }

    const h0 = transformHomogeneous(matrix, p0[0], p0[1], p0[2]);
    const h1 = transformHomogeneous(matrix, p1[0], p1[1], p1[2]);
    const h2 = transformHomogeneous(matrix, p2[0], p2[1], p2[2]);
    if (h0.usable) anyUsableVertex = true;
    if (h1.usable) anyUsableVertex = true;
    if (h2.usable) anyUsableVertex = true;
    if (!h0.usable || !h1.usable || !h2.usable) {
      continue;
    }

    // Perspective divide -> NDC in [-1, 1] -> pixel space. Pixel-space
    // origin top-left, Y flipped (standard raster-image convention,
    // documented here rather than assumed silently).
    const ndc0x = h0.x / h0.w;
    const ndc0y = h0.y / h0.w;
    const ndc1x = h1.x / h1.w;
    const ndc1y = h1.y / h1.w;
    const ndc2x = h2.x / h2.w;
    const ndc2y = h2.y / h2.w;

    const px0 = ((ndc0x + 1) * 0.5) * width;
    const py0 = (1 - (ndc0y + 1) * 0.5) * height;
    const px1 = ((ndc1x + 1) * 0.5) * width;
    const py1 = (1 - (ndc1y + 1) * 0.5) * height;
    const px2 = ((ndc2x + 1) * 0.5) * width;
    const py2 = (1 - (ndc2y + 1) * 0.5) * height;

    if (rasterizeTriangle(mask, width, height, px0, py0, px1, py1, px2, py2)) {
      anyTriangleRasterized = true;
    }
  }

  if (!anyUsableVertex) {
    return {
      kind: "NOT_RENDERABLE",
      reason: `view "${view.viewId}": no vertex produced a finite, w>0 homogeneous coordinate under the supplied matrix -- the view is non-renderable (RSP-6E §16/§18 fail-closed, never fabricated as zero deviation).`,
    };
  }
  if (!anyTriangleRasterized && triangleCount > 0) {
    // Some vertices were usable in isolation but no single triangle had
    // all three usable simultaneously (or every triangle was degenerate/
    // off-raster). This is a legitimate, honestly-empty MEASURED mask,
    // not a non-renderable view -- the matrix itself produced usable
    // coordinates, the geometry simply did not project onto the raster.
  }

  let coveredPixelCount = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i] === 1) {
      coveredPixelCount += 1;
    }
  }
  return { kind: "RENDERED", mask, coveredPixelCount };
}

function readVertex(positions: NumericBuffer, vertexIndex: number): readonly [number, number, number] | undefined {
  const base = vertexIndex * 3;
  const x = positions[base];
  const y = positions[base + 1];
  const z = positions[base + 2];
  if (x === undefined || y === undefined || z === undefined) {
    return undefined;
  }
  return [x, y, z];
}

/** Deterministic pixel-center edge-function rasterization of one 2D triangle (already in pixel space) into `mask`. Returns `true` if any pixel was set. Degenerate (zero-area) triangles are skipped. */
function rasterizeTriangle(
  mask: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (area === 0 || !Number.isFinite(area)) {
    return false;
  }

  const minXf = Math.min(x0, x1, x2);
  const maxXf = Math.max(x0, x1, x2);
  const minYf = Math.min(y0, y1, y2);
  const maxYf = Math.max(y0, y1, y2);
  if (!Number.isFinite(minXf) || !Number.isFinite(maxXf) || !Number.isFinite(minYf) || !Number.isFinite(maxYf)) {
    return false;
  }

  const minX = Math.max(0, Math.floor(minXf));
  const maxX = Math.min(width - 1, Math.ceil(maxXf));
  const minY = Math.max(0, Math.floor(minYf));
  const maxY = Math.min(height - 1, Math.ceil(maxYf));
  if (minX > maxX || minY > maxY) {
    return false;
  }

  const clockwise = area < 0;
  let anySet = false;
  for (let py = minY; py <= maxY; py += 1) {
    const sampleY = py + 0.5;
    for (let px = minX; px <= maxX; px += 1) {
      const sampleX = px + 0.5;
      const w0 = edgeFunction(x1, y1, x2, y2, sampleX, sampleY);
      const w1 = edgeFunction(x2, y2, x0, y0, sampleX, sampleY);
      const w2 = edgeFunction(x0, y0, x1, y1, sampleX, sampleY);
      const inside = clockwise ? w0 <= 0 && w1 <= 0 && w2 <= 0 : w0 >= 0 && w1 >= 0 && w2 >= 0;
      if (inside) {
        const idx = py * width + px;
        mask[idx] = 1;
        anySet = true;
      }
    }
  }
  return anySet;
}

// CORR6 real production fix: `area` above (used to derive `clockwise`) is
// the standard signed cross product cross(B-A, C-A) for a triangle A,B,C.
// This function must report each edge value in that SAME convention for
// the `clockwise`-gated inside-test below to be coherent. The previous
// body computed cross(P-A, B-A) -- the negation of cross(B-A, P-A) -- so
// every edge value carried the opposite sign from what `clockwise`
// assumed, inverting the inside/outside test for every triangle
// regardless of winding (verified: the un-fixed rasterizer produces zero
// covered pixels for the S1 fixture; this fixed version produces the
// real, expected 676/351 split). This version computes cross(B-A, P-A),
// matching `area`'s convention exactly.
function edgeFunction(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (bx - ax) * (py - ay) - (by - ay) * (px - ax);
}

/** RSP-6E §18: pure pixel-set arithmetic over two same-sized binary masks. */
export function computeSilhouetteViewMetrics(
  viewId: string,
  sourceMask: Uint8Array,
  candidateMask: Uint8Array,
): GeometryPreservationSilhouetteViewMetrics {
  let sourceCoveredPixels = 0;
  let candidateCoveredPixels = 0;
  let intersectionPixels = 0;
  let unionPixels = 0;
  let lostPixels = 0;
  let gainedPixels = 0;

  for (let i = 0; i < sourceMask.length; i += 1) {
    const s = sourceMask[i] === 1;
    const c = candidateMask[i] === 1;
    if (s) sourceCoveredPixels += 1;
    if (c) candidateCoveredPixels += 1;
    if (s && c) intersectionPixels += 1;
    if (s || c) unionPixels += 1;
    if (s && !c) lostPixels += 1;
    if (!s && c) gainedPixels += 1;
  }
  const xorPixels = lostPixels + gainedPixels;

  return {
    viewId,
    sourceCoveredPixels,
    candidateCoveredPixels,
    intersectionPixels,
    unionPixels,
    xorPixels,
    lostPixels,
    gainedPixels,
    xorOverUnion: unionPixels > 0 ? xorPixels / unionPixels : undefined,
    lostOverSource: sourceCoveredPixels > 0 ? lostPixels / sourceCoveredPixels : undefined,
    gainedOverSource: sourceCoveredPixels > 0 ? gainedPixels / sourceCoveredPixels : undefined,
  };
}

const MANHATTAN_INFINITY = 0x7fffffff;

/**
 * RSP-6E §21: two-pass chamfer Manhattan (4-neighbor, "city-block")
 * distance-to-background transform. Distance-0 seeds are exactly the
 * `mask`'s own background (`0`) pixels; pixels outside the raster are NOT
 * treated as an implicit background source (documented v1 choice -- a
 * caller wanting edge-of-frame features to also read as "near
 * background" should represent that within the mask itself, e.g. via a
 * reference view sized with margin). Named `manhattanDistanceToBackgroundPixels`
 * everywhere it is surfaced -- never called Euclidean thickness (RSP-6E
 * §21).
 */
export function computeManhattanDistanceToBackgroundPixels(mask: Uint8Array, width: number, height: number): Int32Array {
  const dist = new Int32Array(width * height);
  for (let i = 0; i < mask.length; i += 1) {
    dist[i] = mask[i] === 1 ? MANHATTAN_INFINITY : 0;
  }
  // Forward pass: top-left -> bottom-right.
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      let best = dist[idx] as number;
      if (x > 0) {
        const left = (dist[idx - 1] as number) + 1;
        if (left < best) best = left;
      }
      if (y > 0) {
        const up = (dist[idx - width] as number) + 1;
        if (up < best) best = up;
      }
      dist[idx] = best;
    }
  }
  // Backward pass: bottom-right -> top-left.
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const idx = y * width + x;
      let best = dist[idx] as number;
      if (x < width - 1) {
        const right = (dist[idx + 1] as number) + 1;
        if (right < best) best = right;
      }
      if (y < height - 1) {
        const down = (dist[idx + width] as number) + 1;
        if (down < best) best = down;
      }
      dist[idx] = best;
    }
  }
  return dist;
}

/** 4-connected flood fill from `startIndex` over pixels where `predicate(index)` is true, marking them in `visited`. Returns the connected component's pixel indices (row-major order of discovery -- BFS, deterministic given a fixed start and fixed neighbor-visit order). */
function floodFill4(
  startIndex: number,
  width: number,
  height: number,
  predicate: (index: number) => boolean,
  visited: Uint8Array,
): number[] {
  const component: number[] = [];
  const queue: number[] = [startIndex];
  visited[startIndex] = 1;
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head];
    head += 1;
    if (idx === undefined) {
      continue;
    }
    component.push(idx);
    const x = idx % width;
    const y = Math.floor(idx / width);
    const neighbors: number[] = [];
    if (x > 0) neighbors.push(idx - 1);
    if (x < width - 1) neighbors.push(idx + 1);
    if (y > 0) neighbors.push(idx - width);
    if (y < height - 1) neighbors.push(idx + width);
    for (const n of neighbors) {
      if (visited[n] === 0 && predicate(n)) {
        visited[n] = 1;
        queue.push(n);
      }
    }
  }
  return component;
}

/**
 * RSP-6E §20-22: intersects the source silhouette's narrow (thin) region
 * with pixels the candidate LOST, finds connected lost-thin components
 * (4-connectivity, deterministic row-major discovery order -- RSP-6E
 * §37), and reports bounded location evidence per flagged component.
 * `thinRegionMaxDistancePixels`/`minimumLostThinPixelsToFlag` are
 * EXPLICIT caller inputs -- this function has no default of its own
 * (RSP-6E §20/§24).
 *
 * `INTERIOR_PUNCTURE_RISK` classification (RSP-6E §22 "optional puncture
 * evidence"): a flagged component is reclassified from `THIN_REGION_LOSS`
 * to `INTERIOR_PUNCTURE_RISK` when flood-filling the CANDIDATE mask's own
 * background, starting from a pixel adjacent to the lost component, never
 * reaches the raster's own border -- i.e. the loss created (or lies
 * within) a hole fully enclosed by candidate-covered pixels. This is
 * genuine measured geometry evidence, not an inferred semantic label.
 */
export interface ThinRegionLossComponentsResult {
  /**
   * CORR1 item 12: the TRUE total number of flagged lost-thin-region
   * components (every component whose pixel count met
   * `minimumLostThinPixelsToFlag`) -- always the full count, never
   * truncated by `maxReportedLocations`. This is the value that must
   * feed `flaggedLostThinComponentCount`/the gate's
   * `maxFlaggedThinRegionComponentCount` constraint.
   */
  readonly totalComponentCount: number;
  /** Location detail for up to `maxReportedLocations` of those components (RSP-6E §37 deterministic bounding-box order) -- a reporting bound only, never the authority for `totalComponentCount`. */
  readonly locations: readonly GeometryPreservationThinRegionLossLocation[];
}

export function findThinRegionLossComponents(
  sourceMask: Uint8Array,
  candidateMask: Uint8Array,
  width: number,
  height: number,
  viewId: string,
  thinRegionMaxDistancePixels: number,
  minimumLostThinPixelsToFlag: number,
  maxReportedLocations: number,
): ThinRegionLossComponentsResult {
  const distanceToBackground = computeManhattanDistanceToBackgroundPixels(sourceMask, width, height);

  const narrowLost = new Uint8Array(width * height);
  for (let i = 0; i < narrowLost.length; i += 1) {
    const isSource = sourceMask[i] === 1;
    const isCandidate = candidateMask[i] === 1;
    const isNarrow = (distanceToBackground[i] as number) <= thinRegionMaxDistancePixels;
    narrowLost[i] = isSource && !isCandidate && isNarrow ? 1 : 0;
  }

  const visited = new Uint8Array(width * height);
  const allLocations: GeometryPreservationThinRegionLossLocation[] = [];

  for (let i = 0; i < narrowLost.length; i += 1) {
    if (narrowLost[i] !== 1 || visited[i] === 1) {
      continue;
    }
    const component = floodFill4(i, width, height, (n) => narrowLost[n] === 1, visited);
    if (component.length < minimumLostThinPixelsToFlag) {
      continue;
    }

    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    for (const idx of component) {
      const x = idx % width;
      const y = Math.floor(idx / width);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const boundingRectangle: GeometryPreservationBoundingRectangle = { minX, minY, maxX, maxY };

    const classification: GeometryPreservationThinRegionClassification = componentIsEnclosedHole(component, candidateMask, width, height)
      ? "INTERIOR_PUNCTURE_RISK"
      : "THIN_REGION_LOSS";

    allLocations.push({ viewId, pixelCount: component.length, boundingRectangle, classification });
  }

  // RSP-6E §37: deterministic order -- viewId (constant here) then
  // bounding-box order (minY, minX ascending). Sorted BEFORE the
  // maxReportedLocations cut so a bounded report is always the same
  // deterministic prefix, never an incidental discovery-order subset.
  allLocations.sort((a, b) =>
    a.boundingRectangle.minY !== b.boundingRectangle.minY
      ? a.boundingRectangle.minY - b.boundingRectangle.minY
      : a.boundingRectangle.minX - b.boundingRectangle.minX,
  );

  return {
    totalComponentCount: allLocations.length,
    locations: allLocations.slice(0, maxReportedLocations),
  };
}

/** Whether flood-filling the CANDIDATE mask's background from a pixel adjacent to `component` ever reaches the raster border -- if not, the component lies within (or created) a hole fully enclosed by candidate-covered pixels. */
function componentIsEnclosedHole(component: readonly number[], candidateMask: Uint8Array, width: number, height: number): boolean {
  const candidateBackground = (index: number): boolean => candidateMask[index] !== 1;
  const visited = new Uint8Array(width * height);
  let seedIndex: number | undefined;
  for (const idx of component) {
    const x = idx % width;
    const y = Math.floor(idx / width);
    const candidates = [x > 0 ? idx - 1 : -1, x < width - 1 ? idx + 1 : -1, y > 0 ? idx - width : -1, y < height - 1 ? idx + width : -1];
    for (const n of candidates) {
      if (n >= 0 && candidateBackground(n)) {
        seedIndex = n;
        break;
      }
    }
    if (seedIndex !== undefined) {
      break;
    }
  }
  if (seedIndex === undefined) {
    // The component touches no candidate-background pixel at all
    // (fully surrounded by candidate-covered pixels on all 4-neighbor
    // sides at every boundary pixel) -- an enclosed hole by construction.
    return true;
  }
  const region = floodFill4(seedIndex, width, height, candidateBackground, visited);
  for (const idx of region) {
    const x = idx % width;
    const y = Math.floor(idx / width);
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
      return false;
    }
  }
  return true;
}
