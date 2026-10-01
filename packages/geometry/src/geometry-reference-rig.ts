/**
 * RSP-6G-C: the Geometry Preservation Reference View Rig builder.
 *
 * A pure function of its explicit inputs (mesh-shared PREPARED-position
 * bounds, a caller-supplied relevance -> raster-size table, a relevance,
 * a role and the existing RSP-6E raster budgets). No filesystem, clock,
 * randomness, module-level mutable state, camera library or Babylon
 * object is involved, so identical input always yields byte-identical
 * serialized output on a validated platform (IEEE-754 arithmetic plus the
 * exactly specified `Number.prototype.toPrecision`).
 *
 * VIEW SET (`rsp6g.gpvr.v1`), canonical order:
 *
 *   1-6.  six axis-aligned directions: +X, -X, +Y, -Y, +Z, -Z
 *   7-10. four fixed oblique directions: the body diagonals of the unit
 *         cube with a positive Y component -- (+,+,+), (-,+,+), (+,+,-),
 *         (-,+,-) in (x, y, z) sign order
 *
 * WHY THE OBLIQUE SET IS FOUR BODY DIAGONALS (see the RSP-6G-C
 * architecture document for the measured evidence): an orthographic
 * silhouette seen along `d` is the exact mirror image of the one seen
 * along `-d`, so the four remaining body diagonals would add no
 * information; four is the smallest set that samples every distinct
 * diagonal aspect once.
 *
 * PROJECTION: orthographic only (`w` is always 1). The RSP-6E rasterizer
 * consumes only NDC x/y (`pixel = ((ndc + 1) / 2) * size`, origin top
 * left, y flipped), so each view is a column-major
 * `clipFromPreparedPosition` whose rows are
 * `[right / HWx, tx]`, `[up / HWy, ty]`, `[forward / HD, tz]`, `[0 0 0 1]`
 * with the fit below.
 *
 * FIT (per view, deterministic): the bounds' half extents are
 * `e = (max - min) / 2` and its centre `c = min / 2 + max / 2`. For a unit
 * axis `a` the projected half extent of the (centre-symmetric) box is
 * `sum(|a_i| * e_i)`. With margin `m` the isotropic pixel size is
 * `p = max(2 * hr * (1 + m) / W, 2 * hu * (1 + m) / H)`, so world units per
 * pixel are identical horizontally and vertically for any raster shape,
 * the window half extents are `HWx = p * W / 2`, `HWy = p * H / 2`, and
 * the depth half range is `HD = max(hf, hr, hu) * (1 + m)`. The whole box
 * therefore projects strictly inside `[-1, 1]^3`.
 *
 * ROUNDING: every matrix entry is canonicalized to 12 significant digits
 * with `-0` mapped to `0`. The rig then RE-VERIFIES, against the rounded
 * matrix, that all eight box corners project inside the clip volume, and
 * fails closed (`FRAMING_NOT_CONTAINED`) rather than emit a view that does
 * not contain the bounds.
 *
 * FAIL-CLOSED: invalid, non-finite or degenerate input, an invalid
 * raster policy, or a raster size/count beyond the caller's existing
 * raster budgets returns an explicit non-`BUILT` outcome. A rig is built
 * completely or not at all.
 */
import {
  GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION,
  GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS,
  GEOMETRY_REFERENCE_RIG_VERSION,
  GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX,
} from "./geometry-reference-rig-version.ts";
import type {
  GeometryReferenceRig,
  GeometryReferenceRigBounds,
  GeometryReferenceRigDirection,
  GeometryReferenceRigOutcome,
  GeometryReferenceRigRasterBudget,
  GeometryReferenceRigRasterPolicy,
  GeometryReferenceRigRasterRule,
  GeometryReferenceRigRasterSize,
  GeometryReferenceRigRequest,
  GeometryReferenceRigVec3,
} from "./geometry-reference-rig-types.ts";
import { isGeometryAssetRole, isGeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";
import type { GeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";
import type { GeometryPreservationReferenceView } from "./geometry-preservation-types.ts";

const INVERSE_SQRT_3 = 1 / Math.sqrt(3);

/** The six axis-aligned directions, in canonical order. */
export const GEOMETRY_REFERENCE_RIG_AXIS_DIRECTIONS: readonly GeometryReferenceRigDirection[] = [
  { name: "axis-px", kind: "AXIS_ALIGNED", forward: [1, 0, 0] },
  { name: "axis-nx", kind: "AXIS_ALIGNED", forward: [-1, 0, 0] },
  { name: "axis-py", kind: "AXIS_ALIGNED", forward: [0, 1, 0] },
  { name: "axis-ny", kind: "AXIS_ALIGNED", forward: [0, -1, 0] },
  { name: "axis-pz", kind: "AXIS_ALIGNED", forward: [0, 0, 1] },
  { name: "axis-nz", kind: "AXIS_ALIGNED", forward: [0, 0, -1] },
];

/** The fixed oblique directions, in canonical order: body diagonals with a positive Y component. The suffix letters are the (x, y, z) signs. */
export const GEOMETRY_REFERENCE_RIG_OBLIQUE_DIRECTIONS: readonly GeometryReferenceRigDirection[] = [
  { name: "oblique-ppp", kind: "OBLIQUE", forward: [INVERSE_SQRT_3, INVERSE_SQRT_3, INVERSE_SQRT_3] },
  { name: "oblique-npp", kind: "OBLIQUE", forward: [-INVERSE_SQRT_3, INVERSE_SQRT_3, INVERSE_SQRT_3] },
  { name: "oblique-ppn", kind: "OBLIQUE", forward: [INVERSE_SQRT_3, INVERSE_SQRT_3, -INVERSE_SQRT_3] },
  { name: "oblique-npn", kind: "OBLIQUE", forward: [-INVERSE_SQRT_3, INVERSE_SQRT_3, -INVERSE_SQRT_3] },
];

/** Every direction of the rig in canonical order (axis-aligned first). */
export const GEOMETRY_REFERENCE_RIG_DIRECTIONS: readonly GeometryReferenceRigDirection[] = [
  ...GEOMETRY_REFERENCE_RIG_AXIS_DIRECTIONS,
  ...GEOMETRY_REFERENCE_RIG_OBLIQUE_DIRECTIONS,
];

/** The number of views every successfully built rig contains. */
export const GEOMETRY_REFERENCE_RIG_VIEW_COUNT: number = GEOMETRY_REFERENCE_RIG_DIRECTIONS.length;

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function findRasterSizeInvalidity(name: string, size: GeometryReferenceRigRasterSize): string | undefined {
  if (size === null || typeof size !== "object") {
    return `${name} must be an object with positive integer width and height.`;
  }
  if (!isPositiveInteger(size.width)) {
    return `${name}.width must be a positive integer; got ${String(size.width)}.`;
  }
  if (!isPositiveInteger(size.height)) {
    return `${name}.height must be a positive integer; got ${String(size.height)}.`;
  }
  return undefined;
}

/**
 * Validates the caller's relevance -> raster-size table: every member is
 * present with positive-integer dimensions, and a "farther" relevance is
 * never given a larger raster than a "closer" one (`closeView >= midView >=
 * distant` in both dimensions). Returns a reason, or `undefined` when valid.
 */
export function findGeometryReferenceRigRasterPolicyInvalidity(policy: GeometryReferenceRigRasterPolicy): string | undefined {
  if (policy === null || typeof policy !== "object") {
    return "rasterPolicy must be an object with closeView, midView and distant sizes; there is no default.";
  }
  const invalid =
    findRasterSizeInvalidity("rasterPolicy.closeView", policy.closeView) ??
    findRasterSizeInvalidity("rasterPolicy.midView", policy.midView) ??
    findRasterSizeInvalidity("rasterPolicy.distant", policy.distant);
  if (invalid !== undefined) {
    return invalid;
  }
  if (policy.closeView.width < policy.midView.width || policy.closeView.height < policy.midView.height) {
    return "rasterPolicy.closeView must not be smaller than rasterPolicy.midView in either dimension (a smaller raster stands in for a farther view).";
  }
  if (policy.midView.width < policy.distant.width || policy.midView.height < policy.distant.height) {
    return "rasterPolicy.midView must not be smaller than rasterPolicy.distant in either dimension (a smaller raster stands in for a farther view).";
  }
  return undefined;
}

/**
 * The raster size a relevance resolves to under an explicit table. A known
 * relevance uses exactly its own entry. `UNSPECIFIED` resolves to the
 * component-wise MAXIMUM of every supplied size, so it is never smaller
 * than any known choice in either dimension: uncertainty may raise the
 * amount of preservation evidence but never lowers it. The table must
 * already be valid (see `findGeometryReferenceRigRasterPolicyInvalidity`).
 */
export function resolveGeometryReferenceRigRasterSize(
  relevance: GeometryRelevanceHint,
  policy: GeometryReferenceRigRasterPolicy,
): { readonly size: GeometryReferenceRigRasterSize; readonly rule: GeometryReferenceRigRasterRule } {
  switch (relevance) {
    case "CLOSE_VIEW":
      return { size: { width: policy.closeView.width, height: policy.closeView.height }, rule: "EXPLICIT_SIZE_FOR_RELEVANCE" };
    case "MID_VIEW":
      return { size: { width: policy.midView.width, height: policy.midView.height }, rule: "EXPLICIT_SIZE_FOR_RELEVANCE" };
    case "DISTANT":
      return { size: { width: policy.distant.width, height: policy.distant.height }, rule: "EXPLICIT_SIZE_FOR_RELEVANCE" };
    case "UNSPECIFIED":
      return {
        size: {
          width: Math.max(policy.closeView.width, policy.midView.width, policy.distant.width),
          height: Math.max(policy.closeView.height, policy.midView.height, policy.distant.height),
        },
        rule: "UNSPECIFIED_COMPONENTWISE_MAX_OF_SUPPLIED_SIZES",
      };
  }
}

function findRasterBudgetInvalidity(budget: GeometryReferenceRigRasterBudget): string | undefined {
  if (budget === null || typeof budget !== "object") {
    return "rasterBudget must be an object.";
  }
  for (const field of ["maxReferenceViewCount", "maxRasterWidth", "maxRasterHeight", "maxTotalRasterPixels"] as const) {
    const value: unknown = budget[field];
    if (!isPositiveInteger(value)) {
      return `rasterBudget.${field} must be a positive integer; got ${String(value)}.`;
    }
  }
  return undefined;
}

type Vec3 = readonly [number, number, number];

function isFiniteVec3(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every((component: unknown) => typeof component === "number" && Number.isFinite(component));
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize(v: Vec3): Vec3 {
  const length = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
}

/** The right-handed orthonormal camera frame of a view. `forward` is the depth axis; the up hint is world +Y, or -Z for a direction along +/-Y (where +Y would be degenerate). */
function viewFrame(forward: GeometryReferenceRigVec3): { readonly right: Vec3; readonly up: Vec3; readonly forward: Vec3 } {
  const alongY = forward[0] === 0 && forward[2] === 0;
  const upHint: Vec3 = alongY ? [0, 0, -1] : [0, 1, 0];
  const right = normalize(cross(upHint, forward));
  const up = cross(forward, right);
  return { right, up, forward };
}

/** Canonical matrix entry: 12 significant digits, `-0` -> `0`. */
function canonicalize(value: number): number {
  if (value === 0) {
    return 0;
  }
  return Number(value.toPrecision(GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS));
}

function projectedHalfExtent(axis: Vec3, halfExtents: Vec3): number {
  return Math.abs(axis[0]) * halfExtents[0] + Math.abs(axis[1]) * halfExtents[1] + Math.abs(axis[2]) * halfExtents[2];
}

type ViewBuildOutcome =
  | { readonly kind: "VIEW"; readonly view: GeometryPreservationReferenceView }
  | { readonly kind: "FAILED"; readonly code: "DEGENERATE_VIEW_FIT" | "NON_FINITE_MATRIX" | "FRAMING_NOT_CONTAINED"; readonly reason: string };

function buildView(
  direction: GeometryReferenceRigDirection,
  centre: Vec3,
  halfExtents: Vec3,
  size: GeometryReferenceRigRasterSize,
): ViewBuildOutcome {
  const { right, up, forward } = viewFrame(direction.forward);
  const margin = 1 + GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION;
  const hr = projectedHalfExtent(right, halfExtents);
  const hu = projectedHalfExtent(up, halfExtents);
  const hf = projectedHalfExtent(forward, halfExtents);

  const pixelSize = Math.max((2 * hr * margin) / size.width, (2 * hu * margin) / size.height);
  if (!Number.isFinite(pixelSize) || !(pixelSize > 0)) {
    return {
      kind: "FAILED",
      code: "DEGENERATE_VIEW_FIT",
      reason: `view "${direction.name}": the bounds have no projected extent along this view's right/up axes (pixel size ${String(pixelSize)}); the view cannot be fitted.`,
    };
  }
  const halfWidth = (pixelSize * size.width) / 2;
  const halfHeight = (pixelSize * size.height) / 2;
  const halfDepth = Math.max(hf, hr, hu) * margin;

  const rows: readonly (readonly [number, number, number, number])[] = [
    [right[0] / halfWidth, right[1] / halfWidth, right[2] / halfWidth, -dot(right, centre) / halfWidth],
    [up[0] / halfHeight, up[1] / halfHeight, up[2] / halfHeight, -dot(up, centre) / halfHeight],
    [forward[0] / halfDepth, forward[1] / halfDepth, forward[2] / halfDepth, -dot(forward, centre) / halfDepth],
    [0, 0, 0, 1],
  ];
  const matrix: number[] = [];
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      matrix.push(canonicalize(rows[row]?.[column] ?? Number.NaN));
    }
  }
  if (!matrix.every((entry) => Number.isFinite(entry))) {
    return { kind: "FAILED", code: "NON_FINITE_MATRIX", reason: `view "${direction.name}": the fitted matrix has a non-finite entry (the bounds are too small or too large to frame in double precision).` };
  }

  // Re-verify containment against the ROUNDED matrix: all eight box corners must project inside [-1, 1] on every clip axis.
  for (let corner = 0; corner < 8; corner += 1) {
    const point: Vec3 = [
      centre[0] + ((corner & 1) === 0 ? -halfExtents[0] : halfExtents[0]),
      centre[1] + ((corner & 2) === 0 ? -halfExtents[1] : halfExtents[1]),
      centre[2] + ((corner & 4) === 0 ? -halfExtents[2] : halfExtents[2]),
    ];
    for (let axis = 0; axis < 3; axis += 1) {
      const value = (matrix[axis] ?? Number.NaN) * point[0] + (matrix[4 + axis] ?? Number.NaN) * point[1] + (matrix[8 + axis] ?? Number.NaN) * point[2] + (matrix[12 + axis] ?? Number.NaN);
      if (!(Math.abs(value) <= 1)) {
        return {
          kind: "FAILED",
          code: "FRAMING_NOT_CONTAINED",
          reason: `view "${direction.name}": a bounds corner projects outside the clip volume on axis ${String(axis)} (${String(value)}); the bounds are too far from the origin relative to their size for the 12-digit canonical matrix.`,
        };
      }
    }
  }

  return {
    kind: "VIEW",
    view: {
      viewId: `${GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX}${direction.name}@${String(size.width)}x${String(size.height)}`,
      clipFromPreparedPosition: matrix,
      rasterWidth: size.width,
      rasterHeight: size.height,
    },
  };
}

function findBoundsInvalidity(bounds: GeometryReferenceRigBounds): string | undefined {
  if (bounds === null || typeof bounds !== "object") {
    return "bounds must be an object with min and max.";
  }
  if (!isFiniteVec3(bounds.min) || !isFiniteVec3(bounds.max)) {
    return "bounds.min and bounds.max must each be three finite numbers.";
  }
  for (let axis = 0; axis < 3; axis += 1) {
    if ((bounds.min[axis] as number) > (bounds.max[axis] as number)) {
      return `bounds.min[${String(axis)}] (${String(bounds.min[axis])}) is greater than bounds.max[${String(axis)}] (${String(bounds.max[axis])}).`;
    }
  }
  return undefined;
}

/**
 * Builds the rig. See the module documentation for the exact view set, fit
 * and rounding. Never throws for an invalid request: every failure is an
 * explicit `INVALID_REQUEST` (with a stable `code`) or `RESOURCE_LIMIT`
 * outcome, and a rig is either complete or not returned at all.
 */
export function buildGeometryReferenceRig(request: GeometryReferenceRigRequest): GeometryReferenceRigOutcome {
  if (!isGeometryRelevanceHint(request.relevance)) {
    return { kind: "INVALID_REQUEST", code: "INVALID_RELEVANCE", reason: `relevance must be one of CLOSE_VIEW, MID_VIEW, DISTANT, UNSPECIFIED; got ${String(request.relevance)}.` };
  }
  if (!isGeometryAssetRole(request.role)) {
    return { kind: "INVALID_REQUEST", code: "INVALID_ROLE", reason: `role must be one of STATIC_PROP, ENVIRONMENT_MODULE, UNSPECIFIED; got ${String(request.role)}.` };
  }
  const boundsInvalidity = findBoundsInvalidity(request.bounds);
  if (boundsInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", code: "INVALID_BOUNDS", reason: boundsInvalidity };
  }
  const policyInvalidity = findGeometryReferenceRigRasterPolicyInvalidity(request.rasterPolicy);
  if (policyInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", code: "INVALID_RASTER_POLICY", reason: policyInvalidity };
  }
  const budgetInvalidity = findRasterBudgetInvalidity(request.rasterBudget);
  if (budgetInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", code: "INVALID_RASTER_BUDGET", reason: budgetInvalidity };
  }

  const { min, max } = request.bounds;
  const halfExtents: Vec3 = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
  if (!halfExtents.every((extent) => Number.isFinite(extent))) {
    return { kind: "INVALID_REQUEST", code: "INVALID_BOUNDS", reason: "bounds extent overflows double precision." };
  }
  if (!(Math.max(halfExtents[0], halfExtents[1], halfExtents[2]) > 0)) {
    return { kind: "INVALID_REQUEST", code: "DEGENERATE_BOUNDS", reason: "bounds have zero extent on every axis (a single point); no view can be framed." };
  }
  const centre: Vec3 = [min[0] / 2 + max[0] / 2, min[1] / 2 + max[1] / 2, min[2] / 2 + max[2] / 2];

  const { size, rule } = resolveGeometryReferenceRigRasterSize(request.relevance, request.rasterPolicy);

  // Resource limits mirror the evaluator's own per-view checks (RSP-6E raster budgets), evaluated up front so an over-budget rig is never built.
  const budget = request.rasterBudget;
  if (GEOMETRY_REFERENCE_RIG_VIEW_COUNT > budget.maxReferenceViewCount) {
    return { kind: "RESOURCE_LIMIT", reason: `the rig has ${String(GEOMETRY_REFERENCE_RIG_VIEW_COUNT)} views, exceeding rasterBudget.maxReferenceViewCount (${String(budget.maxReferenceViewCount)}).` };
  }
  if (size.width > budget.maxRasterWidth) {
    return { kind: "RESOURCE_LIMIT", reason: `the resolved raster width (${String(size.width)}) exceeds rasterBudget.maxRasterWidth (${String(budget.maxRasterWidth)}).` };
  }
  if (size.height > budget.maxRasterHeight) {
    return { kind: "RESOURCE_LIMIT", reason: `the resolved raster height (${String(size.height)}) exceeds rasterBudget.maxRasterHeight (${String(budget.maxRasterHeight)}).` };
  }
  const totalPixels = GEOMETRY_REFERENCE_RIG_VIEW_COUNT * size.width * size.height;
  if (totalPixels > budget.maxTotalRasterPixels) {
    return { kind: "RESOURCE_LIMIT", reason: `the rig's total raster pixels (${String(totalPixels)}) exceed rasterBudget.maxTotalRasterPixels (${String(budget.maxTotalRasterPixels)}).` };
  }

  const views: GeometryPreservationReferenceView[] = [];
  for (const direction of GEOMETRY_REFERENCE_RIG_DIRECTIONS) {
    const built = buildView(direction, centre, halfExtents, size);
    if (built.kind === "FAILED") {
      return { kind: "INVALID_REQUEST", code: built.code, reason: built.reason };
    }
    views.push(built.view);
  }

  const rig: GeometryReferenceRig = {
    rigVersion: GEOMETRY_REFERENCE_RIG_VERSION,
    viewIdPrefix: GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX,
    projection: "ORTHOGRAPHIC",
    framingMarginFraction: GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION,
    matrixSignificantDigits: GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS,
    role: request.role,
    relevance: request.relevance,
    rasterRule: rule,
    rasterSize: size,
    viewNames: GEOMETRY_REFERENCE_RIG_DIRECTIONS.map((direction) => direction.name),
    views,
  };
  return { kind: "BUILT", rig };
}
