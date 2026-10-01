/**
 * RSP-6G-C (C1): the Geometry Preservation Reference View Rig test matrix.
 *
 * Every raster size below is a clearly labelled `TEST_ONLY_` value: the rig
 * ships no production raster sizes, and none of these numbers is a product
 * choice. The tests prove the rig's MECHANICS: determinism, canonical order,
 * orthographic framing/containment, canonical rounding, fail-closed
 * validation, existing-budget respect, the relevance -> raster-size rule
 * (including the conservative `UNSPECIFIED` rule), and that a built rig is
 * consumable by the real RSP-6E evaluator.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  GEOMETRY_ASSET_ROLES,
  GEOMETRY_POLICY_MECHANICS_VERSION,
  GEOMETRY_REFERENCE_RIG_AXIS_DIRECTIONS,
  GEOMETRY_REFERENCE_RIG_DIRECTIONS,
  GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION,
  GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS,
  GEOMETRY_REFERENCE_RIG_OBLIQUE_DIRECTIONS,
  GEOMETRY_REFERENCE_RIG_VERSION,
  GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
  GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX,
  GEOMETRY_RELEVANCE_HINTS,
  buildGeometryReferenceRig,
  evaluateGeometryCandidatePreservation,
  findGeometryReferenceRigRasterPolicyInvalidity,
  isGeometryAssetRole,
  isGeometryRelevanceHint,
  resolveGeometryReferenceRigRasterSize,
  type GeometryAssetRole,
  type GeometryCandidatePreservationEvaluationInput,
  type GeometryPreservationReferenceView,
  type GeometryReferenceRig,
  type GeometryReferenceRigBounds,
  type GeometryReferenceRigRasterBudget,
  type GeometryReferenceRigRasterPolicy,
  type GeometryReferenceRigRequest,
  type GeometryRelevanceHint,
} from "./index.ts";

/** TEST_ONLY raster sizes -- NOT product numbers. */
const TEST_ONLY_RASTER_POLICY: GeometryReferenceRigRasterPolicy = {
  closeView: { width: 64, height: 64 },
  midView: { width: 32, height: 32 },
  distant: { width: 16, height: 16 },
};
/** TEST_ONLY raster budget -- NOT a product budget. */
const TEST_ONLY_RASTER_BUDGET: GeometryReferenceRigRasterBudget = {
  maxReferenceViewCount: 16,
  maxRasterWidth: 128,
  maxRasterHeight: 128,
  maxTotalRasterPixels: 200_000,
};
const UNIT_CUBE_BOUNDS: GeometryReferenceRigBounds = { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] };

function request(overrides: Partial<GeometryReferenceRigRequest> = {}): GeometryReferenceRigRequest {
  return {
    bounds: UNIT_CUBE_BOUNDS,
    rasterPolicy: TEST_ONLY_RASTER_POLICY,
    relevance: "CLOSE_VIEW",
    role: "STATIC_PROP",
    rasterBudget: TEST_ONLY_RASTER_BUDGET,
    ...overrides,
  };
}

function built(req: GeometryReferenceRigRequest): GeometryReferenceRig {
  const outcome = buildGeometryReferenceRig(req);
  assert.equal(outcome.kind, "BUILT", outcome.kind === "BUILT" ? "" : JSON.stringify(outcome));
  if (outcome.kind !== "BUILT") {
    throw new Error("unreachable: asserted BUILT above");
  }
  return outcome.rig;
}

/** Applies a column-major 4x4 matrix to (x, y, z, 1). */
function applyMatrix(matrix: readonly number[], point: readonly [number, number, number]): readonly [number, number, number, number] {
  const at = (row: number): number => (matrix[row] ?? Number.NaN) * point[0] + (matrix[4 + row] ?? Number.NaN) * point[1] + (matrix[8 + row] ?? Number.NaN) * point[2] + (matrix[12 + row] ?? Number.NaN);
  return [at(0), at(1), at(2), at(3)];
}

function boundsCorners(bounds: GeometryReferenceRigBounds): readonly (readonly [number, number, number])[] {
  const corners: (readonly [number, number, number])[] = [];
  for (let corner = 0; corner < 8; corner += 1) {
    corners.push([
      (corner & 1) === 0 ? bounds.min[0] : bounds.max[0],
      (corner & 2) === 0 ? bounds.min[1] : bounds.max[1],
      (corner & 4) === 0 ? bounds.min[2] : bounds.max[2],
    ]);
  }
  return corners;
}

/** Every bounds corner projects inside [-1, 1]^3 under every view. */
function assertContained(views: readonly GeometryPreservationReferenceView[], bounds: GeometryReferenceRigBounds): void {
  for (const view of views) {
    for (const corner of boundsCorners(bounds)) {
      const [x, y, z, w] = applyMatrix(view.clipFromPreparedPosition, corner);
      assert.equal(w, 1, `${view.viewId}: orthographic w must be exactly 1`);
      assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 1 && Math.abs(z) <= 1, `${view.viewId}: corner ${JSON.stringify(corner)} projects outside the clip volume: ${JSON.stringify([x, y, z])}`);
    }
  }
}

// ===========================================================================
// RIG1: constants, vocabulary and version discipline.
// ===========================================================================

void test("RIG1: version, viewId prefix, framing margin and rounding constants are the documented rsp6g.gpvr.v1 values", () => {
  assert.equal(GEOMETRY_REFERENCE_RIG_VERSION, "rsp6g.gpvr.v1");
  assert.equal(GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX, `${GEOMETRY_REFERENCE_RIG_VERSION}/`);
  assert.equal(GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION, 0.0625);
  assert.equal(GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS, 12);
  assert.equal(GEOMETRY_POLICY_MECHANICS_VERSION, "rsp6g.policyMechanics.v1");
});

void test("RIG2: role and relevance vocabularies are closed, ordered, and have no HERO_PROP", () => {
  assert.deepEqual([...GEOMETRY_ASSET_ROLES], ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"]);
  assert.deepEqual([...GEOMETRY_RELEVANCE_HINTS], ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"]);
  assert.equal(isGeometryAssetRole("HERO_PROP"), false);
  assert.equal(isGeometryAssetRole("static_prop"), false);
  assert.equal(isGeometryRelevanceHint("NEAR"), false);
  assert.equal(isGeometryRelevanceHint(undefined), false);
  for (const role of GEOMETRY_ASSET_ROLES) assert.equal(isGeometryAssetRole(role), true);
  for (const relevance of GEOMETRY_RELEVANCE_HINTS) assert.equal(isGeometryRelevanceHint(relevance), true);
});

void test("RIG3: the direction set is six axis-aligned directions then four fixed oblique body diagonals, in canonical order, all unit length", () => {
  assert.equal(GEOMETRY_REFERENCE_RIG_VIEW_COUNT, 10);
  assert.deepEqual(
    GEOMETRY_REFERENCE_RIG_DIRECTIONS.map((direction) => direction.name),
    ["axis-px", "axis-nx", "axis-py", "axis-ny", "axis-pz", "axis-nz", "oblique-ppp", "oblique-npp", "oblique-ppn", "oblique-npn"],
  );
  assert.deepEqual(GEOMETRY_REFERENCE_RIG_AXIS_DIRECTIONS.map((direction) => direction.forward), [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ]);
  assert.equal(GEOMETRY_REFERENCE_RIG_OBLIQUE_DIRECTIONS.length, 4);
  for (const direction of GEOMETRY_REFERENCE_RIG_DIRECTIONS) {
    const [x, y, z] = direction.forward;
    assert.ok(Math.abs(Math.sqrt(x * x + y * y + z * z) - 1) < 1e-15, `${direction.name} must be a unit vector`);
  }
  for (const direction of GEOMETRY_REFERENCE_RIG_OBLIQUE_DIRECTIONS) {
    assert.equal(direction.kind, "OBLIQUE");
    assert.ok(direction.forward[1] > 0, `${direction.name}: oblique set uses the positive-Y body diagonals (their negatives are mirror silhouettes)`);
    assert.ok(direction.forward.every((component) => Math.abs(component) === Math.abs(direction.forward[0])), `${direction.name}: a body diagonal has equal-magnitude components`);
  }
  for (const direction of GEOMETRY_REFERENCE_RIG_AXIS_DIRECTIONS) assert.equal(direction.kind, "AXIS_ALIGNED");
});

// ===========================================================================
// RIG4: determinism, order, viewId layout.
// ===========================================================================

void test("RIG4: identical input yields byte-identical serialized rigs; the input is never mutated", () => {
  const req = request({ bounds: { min: [-1.25, 0.5, 3], max: [4.75, 2.5, 3.5] } });
  const snapshot = JSON.stringify(req);
  const first = JSON.stringify(built(req));
  const second = JSON.stringify(built(req));
  assert.equal(first, second);
  assert.equal(JSON.stringify(req), snapshot, "the request must not be mutated");
});

void test("RIG5: views are emitted in canonical order with versioned, unique viewIds carrying name and raster size", () => {
  const rig = built(request());
  assert.equal(rig.views.length, GEOMETRY_REFERENCE_RIG_VIEW_COUNT);
  assert.deepEqual(rig.viewNames, GEOMETRY_REFERENCE_RIG_DIRECTIONS.map((direction) => direction.name));
  rig.views.forEach((view, index) => {
    const direction = GEOMETRY_REFERENCE_RIG_DIRECTIONS[index];
    assert.ok(direction !== undefined);
    assert.equal(view.viewId, `${GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX}${direction.name}@64x64`);
    assert.ok(view.viewId.startsWith("rsp6g.gpvr.v1/"));
    assert.equal(view.rasterWidth, 64);
    assert.equal(view.rasterHeight, 64);
  });
  assert.equal(new Set(rig.views.map((view) => view.viewId)).size, rig.views.length, "viewIds must be unique");
  assert.equal(rig.rigVersion, GEOMETRY_REFERENCE_RIG_VERSION);
  assert.equal(rig.viewIdPrefix, GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX);
  assert.equal(rig.projection, "ORTHOGRAPHIC");
  assert.equal(rig.framingMarginFraction, GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION);
});

// ===========================================================================
// RIG6: matrices -- finite, canonical, orthographic, orthonormal frame.
// ===========================================================================

void test("RIG6: every matrix is 16 finite canonical (12-significant-digit, no -0) column-major entries with an orthographic bottom row", () => {
  for (const bounds of [UNIT_CUBE_BOUNDS, { min: [-3.1, 7.7, 0.001], max: [12.9, 8.1, 40.02] } satisfies GeometryReferenceRigBounds]) {
    for (const view of built(request({ bounds })).views) {
      assert.equal(view.clipFromPreparedPosition.length, 16);
      for (const entry of view.clipFromPreparedPosition) {
        assert.ok(Number.isFinite(entry));
        assert.equal(Object.is(entry, -0), false, "-0 must be canonicalized to 0");
        assert.equal(entry, entry === 0 ? 0 : Number(entry.toPrecision(GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS)), "entry must already be canonical");
      }
      assert.deepEqual([view.clipFromPreparedPosition[3], view.clipFromPreparedPosition[7], view.clipFromPreparedPosition[11], view.clipFromPreparedPosition[15]], [0, 0, 0, 1]);
    }
  }
});

void test("RIG7: each view's x/y/z rows are an orthonormal right/up/forward frame and the depth row points along the documented direction", () => {
  const rig = built(request({ bounds: { min: [-2, -1, -0.5], max: [3, 1.5, 2] } }));
  rig.views.forEach((view, index) => {
    const direction = GEOMETRY_REFERENCE_RIG_DIRECTIONS[index];
    assert.ok(direction !== undefined);
    const m = view.clipFromPreparedPosition;
    const rows = [0, 1, 2].map((row) => [m[row] ?? Number.NaN, m[4 + row] ?? Number.NaN, m[8 + row] ?? Number.NaN] as const);
    const unit = rows.map(([x, y, z]) => {
      const length = Math.sqrt(x * x + y * y + z * z);
      return [x / length, y / length, z / length] as const;
    });
    const dot = (a: readonly number[], b: readonly number[]): number => (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
    assert.ok(Math.abs(dot(unit[0] ?? [], unit[1] ?? [])) < 1e-9, `${direction.name}: right must be perpendicular to up`);
    assert.ok(Math.abs(dot(unit[0] ?? [], unit[2] ?? [])) < 1e-9, `${direction.name}: right must be perpendicular to forward`);
    assert.ok(Math.abs(dot(unit[1] ?? [], unit[2] ?? [])) < 1e-9, `${direction.name}: up must be perpendicular to forward`);
    const forwardRow = unit[2] ?? [];
    direction.forward.forEach((component, axis) => assert.ok(Math.abs((forwardRow[axis] ?? Number.NaN) - component) < 1e-9, `${direction.name}: forward axis ${String(axis)}`));
  });
});

// ===========================================================================
// RIG8: framing -- orthographic fit with the fixed margin.
// ===========================================================================

const FRAMING_BOUNDS: readonly (readonly [string, GeometryReferenceRigBounds])[] = [
  ["centred unit cube", UNIT_CUBE_BOUNDS],
  ["non-origin asymmetric box", { min: [10, -4, 0.25], max: [14.5, 3, 2] }],
  ["very small bounds", { min: [1e-6, 2e-6, 3e-6], max: [1.5e-6, 2.25e-6, 3.75e-6] }],
  ["very large bounds", { min: [-2e6, -3e6, -1e6], max: [4e6, 1e6, 5e6] }],
  ["flat plane (zero Z extent)", { min: [0, 0, 5], max: [2, 3, 5] }],
  ["far from origin", { min: [1e6, 1e6, 1e6], max: [1e6 + 2, 1e6 + 1, 1e6 + 3] }],
];

void test("RIG8: every bounds corner projects inside the clip volume under every view, for centred, offset, tiny, huge, flat and far-from-origin bounds", () => {
  for (const [label, bounds] of FRAMING_BOUNDS) {
    const rig = built(request({ bounds }));
    assert.equal(rig.views.length, GEOMETRY_REFERENCE_RIG_VIEW_COUNT, label);
    assertContained(rig.views, bounds);
  }
});

void test("RIG9: the fit is tight -- in every view the bounds reach 1/(1 + margin) of the clip window on the limiting axis (fixed framing margin)", () => {
  const limit = 1 / (1 + GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION);
  for (const [label, bounds] of FRAMING_BOUNDS) {
    for (const view of built(request({ bounds })).views) {
      let widest = 0;
      for (const corner of boundsCorners(bounds)) {
        const [x, y] = applyMatrix(view.clipFromPreparedPosition, corner);
        widest = Math.max(widest, Math.abs(x), Math.abs(y));
      }
      assert.ok(Math.abs(widest - limit) < 1e-6, `${label} / ${view.viewId}: limiting extent ${String(widest)} should be ${String(limit)}`);
    }
  }
});

void test("RIG10: a non-square raster keeps square pixels (identical world units per pixel horizontally and vertically) and still contains the bounds", () => {
  const bounds: GeometryReferenceRigBounds = { min: [0, 0, 0], max: [8, 2, 4] };
  const rig = built(request({ bounds, rasterPolicy: { closeView: { width: 128, height: 32 }, midView: { width: 64, height: 16 }, distant: { width: 32, height: 8 } } }));
  assertContained(rig.views, bounds);
  for (const view of rig.views) {
    const m = view.clipFromPreparedPosition;
    const horizontalScale = Math.sqrt((m[0] ?? 0) ** 2 + (m[4] ?? 0) ** 2 + (m[8] ?? 0) ** 2);
    const verticalScale = Math.sqrt((m[1] ?? 0) ** 2 + (m[5] ?? 0) ** 2 + (m[9] ?? 0) ** 2);
    const worldPerPixelX = 2 / horizontalScale / view.rasterWidth;
    const worldPerPixelY = 2 / verticalScale / view.rasterHeight;
    assert.ok(Math.abs(worldPerPixelX - worldPerPixelY) / worldPerPixelX < 1e-9, `${view.viewId}: pixels must be square`);
  }
});

void test("RIG11: canonical rounding is stable -- the result for an offset the double grid cannot represent exactly is identical on every build, and translation entries are canonical", () => {
  const bounds: GeometryReferenceRigBounds = { min: [0.1, 0.2, 0.3], max: [0.7, 1.1, 1.9] };
  const a = built(request({ bounds }));
  const b = built(request({ bounds }));
  assert.deepEqual(a.views, b.views);
  for (const view of a.views) {
    for (const index of [12, 13, 14]) {
      const entry = view.clipFromPreparedPosition[index] ?? Number.NaN;
      assert.equal(entry, entry === 0 ? 0 : Number(entry.toPrecision(12)));
    }
  }
});

// ===========================================================================
// RIG12: fail closed.
// ===========================================================================

void test("RIG12: invalid, non-finite or degenerate bounds fail closed with a stable code and never return a partial rig", () => {
  const cases: readonly (readonly [string, GeometryReferenceRigBounds, string])[] = [
    ["NaN min", { min: [Number.NaN, 0, 0], max: [1, 1, 1] }, "INVALID_BOUNDS"],
    ["Infinity max", { min: [0, 0, 0], max: [1, Number.POSITIVE_INFINITY, 1] }, "INVALID_BOUNDS"],
    ["min greater than max", { min: [2, 0, 0], max: [1, 1, 1] }, "INVALID_BOUNDS"],
    ["extent overflows double precision", { min: [-1.7e308, 0, 0], max: [1.7e308, 1, 1] }, "INVALID_BOUNDS"],
    ["single point", { min: [1, 2, 3], max: [1, 2, 3] }, "DEGENERATE_BOUNDS"],
  ];
  for (const [label, bounds, code] of cases) {
    const outcome = buildGeometryReferenceRig(request({ bounds }));
    assert.equal(outcome.kind, "INVALID_REQUEST", label);
    if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, code, label);
  }
  assert.equal(buildGeometryReferenceRig(request({ bounds: { min: [0, 0, 0] } as unknown as GeometryReferenceRigBounds })).kind, "INVALID_REQUEST");
  assert.equal(buildGeometryReferenceRig(request({ bounds: null as unknown as GeometryReferenceRigBounds })).kind, "INVALID_REQUEST");
  assert.equal(buildGeometryReferenceRig(request({ bounds: { min: [0, 0], max: [1, 1] } as unknown as GeometryReferenceRigBounds })).kind, "INVALID_REQUEST");
});

void test("RIG13: a collinear (line-segment) bounds cannot frame the view along the line and the whole rig fails closed", () => {
  const outcome = buildGeometryReferenceRig(request({ bounds: { min: [0, 0, 0], max: [4, 0, 0] } }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
  if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, "DEGENERATE_VIEW_FIT");
});

void test("RIG14: bounds so small that no finite matrix can frame them fail closed instead of emitting a non-finite or non-containing view", () => {
  const outcome = buildGeometryReferenceRig(request({ bounds: { min: [0, 0, 0], max: [5e-324, 5e-324, 5e-324] } }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
  if (outcome.kind === "INVALID_REQUEST") assert.ok(["DEGENERATE_VIEW_FIT", "NON_FINITE_MATRIX", "FRAMING_NOT_CONTAINED", "DEGENERATE_BOUNDS"].includes(outcome.code), outcome.code);
});

void test("RIG15: an offset the 12-digit canonical matrix cannot frame fails closed with FRAMING_NOT_CONTAINED; whenever a rig IS built its views contain the bounds", () => {
  const far: GeometryReferenceRigBounds = { min: [1e14, 1e14, 1e14], max: [1e14 + 1, 1e14 + 1, 1e14 + 1] };
  const outcome = buildGeometryReferenceRig(request({ bounds: far }));
  if (outcome.kind === "BUILT") {
    assertContained(outcome.rig.views, far);
  } else {
    assert.equal(outcome.kind, "INVALID_REQUEST");
    if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, "FRAMING_NOT_CONTAINED");
  }
  // The deterministic extreme: an offset 1e18 times the extent cannot possibly be contained by 12 significant digits.
  const extreme: GeometryReferenceRigBounds = { min: [1e18, 1e18, 1e18], max: [1e18 + 1e3, 1e18 + 1e3, 1e18 + 1e3] };
  const extremeOutcome = buildGeometryReferenceRig(request({ bounds: extreme }));
  if (extremeOutcome.kind === "BUILT") {
    assertContained(extremeOutcome.rig.views, extreme);
  } else {
    assert.equal(extremeOutcome.kind, "INVALID_REQUEST");
  }
});

void test("RIG16: invalid relevance, role, raster policy and raster budget are explicit INVALID_REQUEST outcomes", () => {
  const invalidRelevance = buildGeometryReferenceRig(request({ relevance: "NEAR" as unknown as GeometryRelevanceHint }));
  assert.equal(invalidRelevance.kind, "INVALID_REQUEST");
  if (invalidRelevance.kind === "INVALID_REQUEST") assert.equal(invalidRelevance.code, "INVALID_RELEVANCE");

  const invalidRole = buildGeometryReferenceRig(request({ role: "HERO_PROP" as unknown as GeometryAssetRole }));
  assert.equal(invalidRole.kind, "INVALID_REQUEST");
  if (invalidRole.kind === "INVALID_REQUEST") assert.equal(invalidRole.code, "INVALID_ROLE");

  const badPolicies: readonly (readonly [string, unknown])[] = [
    ["missing distant", { closeView: { width: 8, height: 8 }, midView: { width: 8, height: 8 } }],
    ["zero width", { ...TEST_ONLY_RASTER_POLICY, distant: { width: 0, height: 16 } }],
    ["fractional height", { ...TEST_ONLY_RASTER_POLICY, midView: { width: 32, height: 32.5 } }],
    ["NaN width", { ...TEST_ONLY_RASTER_POLICY, closeView: { width: Number.NaN, height: 64 } }],
    ["close smaller than mid", { closeView: { width: 16, height: 16 }, midView: { width: 32, height: 32 }, distant: { width: 8, height: 8 } }],
    ["mid smaller than distant in one dimension", { closeView: { width: 64, height: 64 }, midView: { width: 32, height: 8 }, distant: { width: 16, height: 16 } }],
    ["null", null],
  ];
  for (const [label, policy] of badPolicies) {
    const outcome = buildGeometryReferenceRig(request({ rasterPolicy: policy as GeometryReferenceRigRasterPolicy }));
    assert.equal(outcome.kind, "INVALID_REQUEST", label);
    if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, "INVALID_RASTER_POLICY", label);
    assert.equal(typeof findGeometryReferenceRigRasterPolicyInvalidity(policy as GeometryReferenceRigRasterPolicy), "string", label);
  }
  assert.equal(findGeometryReferenceRigRasterPolicyInvalidity(TEST_ONLY_RASTER_POLICY), undefined);

  for (const field of ["maxReferenceViewCount", "maxRasterWidth", "maxRasterHeight", "maxTotalRasterPixels"] as const) {
    for (const value of [0, -1, 1.5, Number.NaN]) {
      const outcome = buildGeometryReferenceRig(request({ rasterBudget: { ...TEST_ONLY_RASTER_BUDGET, [field]: value } }));
      assert.equal(outcome.kind, "INVALID_REQUEST", `${field}=${String(value)}`);
      if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, "INVALID_RASTER_BUDGET");
    }
  }
});

// ===========================================================================
// RIG17: existing raster budgets.
// ===========================================================================

void test("RIG17: a raster size or view count beyond the existing RSP-6E raster budgets is RESOURCE_LIMIT; exactly at the limit builds", () => {
  const overBudget: readonly (readonly [string, GeometryReferenceRigRasterBudget])[] = [
    ["view count", { ...TEST_ONLY_RASTER_BUDGET, maxReferenceViewCount: GEOMETRY_REFERENCE_RIG_VIEW_COUNT - 1 }],
    ["width", { ...TEST_ONLY_RASTER_BUDGET, maxRasterWidth: 63 }],
    ["height", { ...TEST_ONLY_RASTER_BUDGET, maxRasterHeight: 63 }],
    ["total pixels", { ...TEST_ONLY_RASTER_BUDGET, maxTotalRasterPixels: GEOMETRY_REFERENCE_RIG_VIEW_COUNT * 64 * 64 - 1 }],
  ];
  for (const [label, rasterBudget] of overBudget) {
    assert.equal(buildGeometryReferenceRig(request({ rasterBudget })).kind, "RESOURCE_LIMIT", label);
  }
  const exact: GeometryReferenceRigRasterBudget = {
    maxReferenceViewCount: GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
    maxRasterWidth: 64,
    maxRasterHeight: 64,
    maxTotalRasterPixels: GEOMETRY_REFERENCE_RIG_VIEW_COUNT * 64 * 64,
  };
  assert.equal(buildGeometryReferenceRig(request({ rasterBudget: exact })).kind, "BUILT");
});

// ===========================================================================
// RIG18: relevance -> raster size, UNSPECIFIED conservative.
// ===========================================================================

void test("RIG18: CLOSE_VIEW / MID_VIEW / DISTANT use exactly the caller's explicit sizes, embedded in the viewIds", () => {
  const expected: readonly (readonly [GeometryRelevanceHint, number])[] = [
    ["CLOSE_VIEW", 64],
    ["MID_VIEW", 32],
    ["DISTANT", 16],
  ];
  for (const [relevance, size] of expected) {
    const rig = built(request({ relevance }));
    assert.deepEqual(rig.rasterSize, { width: size, height: size });
    assert.equal(rig.rasterRule, "EXPLICIT_SIZE_FOR_RELEVANCE");
    assert.equal(rig.relevance, relevance);
    for (const view of rig.views) {
      assert.equal(view.rasterWidth, size);
      assert.equal(view.rasterHeight, size);
      assert.ok(view.viewId.endsWith(`@${String(size)}x${String(size)}`));
    }
  }
});

void test("RIG19: UNSPECIFIED resolves to a raster at least as large as every supplied known choice, in both dimensions -- never a hidden smaller default", () => {
  const policies: readonly GeometryReferenceRigRasterPolicy[] = [
    TEST_ONLY_RASTER_POLICY,
    { closeView: { width: 128, height: 64 }, midView: { width: 64, height: 64 }, distant: { width: 32, height: 16 } },
    { closeView: { width: 10, height: 10 }, midView: { width: 10, height: 10 }, distant: { width: 10, height: 10 } },
  ];
  for (const policy of policies) {
    const unspecified = resolveGeometryReferenceRigRasterSize("UNSPECIFIED", policy);
    assert.equal(unspecified.rule, "UNSPECIFIED_COMPONENTWISE_MAX_OF_SUPPLIED_SIZES");
    for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const) {
      const known = resolveGeometryReferenceRigRasterSize(relevance, policy);
      assert.ok(unspecified.size.width >= known.size.width, `${relevance}: width`);
      assert.ok(unspecified.size.height >= known.size.height, `${relevance}: height`);
    }
    // Raster size is monotone in relevance: closer never smaller than farther.
    const close = resolveGeometryReferenceRigRasterSize("CLOSE_VIEW", policy).size;
    const mid = resolveGeometryReferenceRigRasterSize("MID_VIEW", policy).size;
    const distant = resolveGeometryReferenceRigRasterSize("DISTANT", policy).size;
    assert.ok(close.width >= mid.width && mid.width >= distant.width);
    assert.ok(close.height >= mid.height && mid.height >= distant.height);
  }
  const rig = built(request({ relevance: "UNSPECIFIED" }));
  assert.deepEqual(rig.rasterSize, { width: 64, height: 64 });
  assert.equal(rig.rasterRule, "UNSPECIFIED_COMPONENTWISE_MAX_OF_SUPPLIED_SIZES");
});

void test("RIG20: UNSPECIFIED whose resolved (largest) size exceeds the raster budget is RESOURCE_LIMIT -- it is never silently downgraded to a smaller raster", () => {
  const rasterBudget: GeometryReferenceRigRasterBudget = { ...TEST_ONLY_RASTER_BUDGET, maxRasterWidth: 32, maxRasterHeight: 32 };
  assert.equal(buildGeometryReferenceRig(request({ relevance: "MID_VIEW", rasterBudget })).kind, "BUILT");
  assert.equal(buildGeometryReferenceRig(request({ relevance: "UNSPECIFIED", rasterBudget })).kind, "RESOURCE_LIMIT");
});

void test("RIG21: relevance and role are never inferred from geometry, and the role is provenance only (views do not depend on it)", () => {
  const small = built(request({ relevance: "UNSPECIFIED", bounds: { min: [0, 0, 0], max: [0.01, 0.01, 0.01] } }));
  const large = built(request({ relevance: "UNSPECIFIED", bounds: { min: [0, 0, 0], max: [500, 500, 500] } }));
  assert.deepEqual(small.rasterSize, large.rasterSize, "raster size may not depend on the size of the geometry");
  assert.equal(small.relevance, "UNSPECIFIED");
  const base = built(request({ role: "STATIC_PROP" }));
  for (const role of GEOMETRY_ASSET_ROLES) {
    const rig = built(request({ role }));
    assert.equal(rig.role, role);
    assert.deepEqual(rig.views, base.views, `views must not depend on role ${role}`);
  }
});

// ===========================================================================
// RIG22: the built views are consumable by the real RSP-6E evaluator.
// ===========================================================================

void test("RIG22: a built rig drives the real preservation evaluator -- every view is MEASURED; identical topology has zero xor and a halved quad is detected", () => {
  // A flat 2x2-cell grid in the XY plane at z = 0 (8 triangles); the candidate drops the right column of cells.
  const positions = Float32Array.from([0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 0, 0, 2, 0, 1, 2, 0, 2, 2, 0]);
  const indices: number[] = [];
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 2; col += 1) {
      const a = row * 3 + col;
      indices.push(a, a + 1, a + 4, a, a + 4, a + 3);
    }
  }
  const full = Uint32Array.from(indices);
  const leftHalf = Uint32Array.from(indices.filter((_, i) => Math.floor(i / 6) % 2 === 0));
  const rig = built(request({ bounds: { min: [0, 0, 0], max: [2, 2, 0] } }));

  const input = (candidateIndices: Uint32Array): GeometryCandidatePreservationEvaluationInput => ({
    identity: { sourceGraphHash: "sha256:rsp6gc-rig-test", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
    logicalOutputIdentity: createLogicalOutputIdentity("logical-output:rsp6gc-rig-test"),
    preparedPositions: positions,
    preparedIndices: full,
    candidateIndices,
    preservationIntent: { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [], fallback: "NONE" },
    uvSeamInput: { kind: "NOT_APPLICABLE", reason: "not requested" },
    materialBoundaryInput: { kind: "NOT_APPLICABLE", reason: "no siblings" },
    referenceViews: rig.views,
    resourceBudget: {
      maxInputTriangleCount: 1000,
      maxProtectedEdgeCount: 1000,
      maxReferenceViewCount: 16,
      maxRasterWidth: 128,
      maxRasterHeight: 128,
      maxTotalRasterPixels: 200_000,
      maxAttributeScalarCount: 1000,
      maxEdgeRecordsForPreservationAnalysis: 10_000,
      maxReportedMissingEdgeLocations: 100,
      maxReportedThinRegionLocations: 100,
    },
    gatePolicy: {},
  });

  const same = evaluateGeometryCandidatePreservation(input(full));
  assert.equal(same.kind, "EVALUATED");
  if (same.kind !== "EVALUATED") return;
  assert.equal(same.evaluation.silhouette.perView.length, GEOMETRY_REFERENCE_RIG_VIEW_COUNT);
  for (const entry of same.evaluation.silhouette.perView) {
    assert.equal(entry.completeness, "MEASURED");
    if (entry.completeness === "MEASURED") assert.ok(entry.value.xorPixels === 0);
  }
  const faceOn = same.evaluation.silhouette.perView[4]; // axis-pz
  assert.ok(faceOn !== undefined && faceOn.completeness === "MEASURED" && faceOn.value.sourceCoveredPixels > 0, "the face-on view must actually cover pixels");

  const halved = evaluateGeometryCandidatePreservation(input(leftHalf));
  assert.equal(halved.kind, "EVALUATED");
  if (halved.kind !== "EVALUATED") return;
  const worst = halved.evaluation.silhouette.worstMeasuredView;
  assert.ok(worst !== undefined && (worst.xorOverUnion ?? 0) > 0.2, "removing half the quad must be visible in the rig's face-on views");
  assert.ok(worst.viewId.startsWith(GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX));
});

// ===========================================================================
// RIG23: negative proofs -- the rig stays a pure, dependency-free, number-free mechanic.
// ===========================================================================

void test("RIG23: the rig sources import no camera/math/raster library, no Babylon/DOM/fs, and fix no production raster size", () => {
  const here = fileURLToPath(new URL(".", import.meta.url));
  for (const name of ["geometry-reference-rig.ts", "geometry-reference-rig-types.ts", "geometry-reference-rig-version.ts", "geometry-policy-vocabulary.ts"]) {
    const source = readFileSync(path.join(here, name), "utf8");
    const importSpecifiers = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map((match) => match[1] ?? "");
    for (const specifier of importSpecifiers) {
      assert.ok(specifier.startsWith("./"), `${name}: only sibling imports are allowed; found "${specifier}"`);
    }
    assert.equal(/Math\.random|Date\.now|performance\.now|process\.env|\bfs\b|node:fs/.test(source.replace(/\/\*[\s\S]*?\*\//g, "")), false, `${name}: must be a pure function of its inputs`);
  }
  // No other module may already own a second reference-rig implementation.
  const rigModules = readdirSync(here).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && /reference-rig/.test(name));
  assert.deepEqual(rigModules.sort(), ["geometry-reference-rig-types.ts", "geometry-reference-rig-version.ts", "geometry-reference-rig.ts"]);
});
