/**
 * HARNESS-ONLY, hand-built orthographic reference views for the 6E
 * preservation evaluator (M3).
 *
 * This is NOT the production Geometry Preservation Reference View Rig
 * (`geometry-reference-rig.ts`, RSP-6G-C) and it fixes no production view
 * count, direction set, framing margin or raster size. It exists so the
 * harness can feed the existing evaluator explicit `clipFromPreparedPosition`
 * matrices (the evaluator never invents a camera) and record what the
 * evidence looks like. View ids carry the prefix `rsp6ga.harness.view/` so
 * they can never be mistaken for a production rig id.
 *
 * Matrices are column-major, orthographic, framed to the mesh-shared
 * bounds: NDC x/y = (p - centre) . (right|up) / halfExtent, with
 * halfExtent = 0.5 * diagonal * FRAMING_FACTOR, so the whole bounding box
 * projects inside [-1, 1] for every view direction. Entries are rounded to
 * 9 decimals (a stable, documented rule for the harness).
 */
import type { Vec3 } from "./mesh-generators.ts";

export const HARNESS_VIEW_ID_PREFIX = "rsp6ga.harness.view/" as const;

/** Test-only framing factor (> 1 keeps the bounding box strictly inside the clip volume for any direction). */
export const HARNESS_FRAMING_FACTOR = 1.1 as const;

export interface HarnessReferenceView {
  readonly viewId: string;
  readonly clipFromPreparedPosition: readonly number[];
  readonly rasterWidth: number;
  readonly rasterHeight: number;
}

export interface HarnessViewBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

interface ViewBasis {
  readonly id: string;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
}

function normalize(v: Vec3): Vec3 {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function obliqueBasis(): ViewBasis {
  const forward = normalize([1, 1, 1]);
  const right = normalize(cross([0, 1, 0], forward));
  const up = cross(forward, right);
  return { id: "oblique", right, up, forward };
}

const AXIS_BASES: readonly ViewBasis[] = [
  { id: "front", right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1] },
  { id: "side", right: [0, 0, 1], up: [0, 1, 0], forward: [1, 0, 0] },
  { id: "top", right: [1, 0, 0], up: [0, 0, -1], forward: [0, 1, 0] },
];

function round9(value: number): number {
  const rounded = Math.round(value * 1e9) / 1e9;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function matrixFor(basis: ViewBasis, centre: Vec3, halfExtent: number): number[] {
  const rows: readonly (readonly [number, number, number, number])[] = [
    [basis.right[0] / halfExtent, basis.right[1] / halfExtent, basis.right[2] / halfExtent, -dot(basis.right, centre) / halfExtent],
    [basis.up[0] / halfExtent, basis.up[1] / halfExtent, basis.up[2] / halfExtent, -dot(basis.up, centre) / halfExtent],
    [basis.forward[0] / halfExtent, basis.forward[1] / halfExtent, basis.forward[2] / halfExtent, -dot(basis.forward, centre) / halfExtent],
    [0, 0, 0, 1],
  ];
  const columnMajor: number[] = [];
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      columnMajor.push(round9(rows[row]?.[column] ?? 0));
    }
  }
  return columnMajor;
}

/**
 * Three axis-aligned views (front, side, top) plus one fixed oblique view,
 * all at the given square raster size. Deterministic for equal inputs.
 */
export function buildHarnessReferenceViews(bounds: HarnessViewBounds, rasterSize: number): readonly HarnessReferenceView[] {
  if (!Number.isInteger(rasterSize) || rasterSize < 1) {
    throw new RangeError(`rasterSize must be a positive integer; got ${String(rasterSize)}`);
  }
  const centre: Vec3 = [(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2, (bounds.min[2] + bounds.max[2]) / 2];
  const diagonal = Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]);
  if (!(diagonal > 0)) {
    throw new RangeError("bounds must have a positive diagonal");
  }
  const halfExtent = 0.5 * diagonal * HARNESS_FRAMING_FACTOR;
  return [...AXIS_BASES, obliqueBasis()].map((basis) => ({
    viewId: `${HARNESS_VIEW_ID_PREFIX}${basis.id}-${String(rasterSize)}`,
    clipFromPreparedPosition: matrixFor(basis, centre, halfExtent),
    rasterWidth: rasterSize,
    rasterHeight: rasterSize,
  }));
}

/** Applies a column-major view matrix to a point and returns NDC x/y (orthographic, w = 1). Used by tests to prove containment. */
export function projectToNdc(view: HarnessReferenceView, point: Vec3): { readonly x: number; readonly y: number } {
  const m = view.clipFromPreparedPosition;
  const at = (row: number): number => (m[row] ?? 0) * point[0] + (m[4 + row] ?? 0) * point[1] + (m[8 + row] ?? 0) * point[2] + (m[12 + row] ?? 0);
  return { x: at(0), y: at(1) };
}
