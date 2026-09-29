/**
 * Test category: harness-only hand-built reference views (test-only, not the
 * production Geometry Preservation Reference View Rig of RSP-6G-C).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Vec3 } from "./mesh-generators.ts";
import { HARNESS_FRAMING_FACTOR, HARNESS_VIEW_ID_PREFIX, buildHarnessReferenceViews, projectToNdc } from "./reference-views.ts";

const bounds = { min: [-1, -2, -3] as Vec3, max: [4, 5, 6] as Vec3 };

function corners(min: Vec3, max: Vec3): Vec3[] {
  const result: Vec3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) result.push([x, y, z]);
  return result;
}

void test("four views with harness-prefixed unique ids and the requested square raster", () => {
  const views = buildHarnessReferenceViews(bounds, 64);
  assert.equal(views.length, 4);
  assert.equal(new Set(views.map((view) => view.viewId)).size, 4);
  for (const view of views) {
    assert.ok(view.viewId.startsWith(HARNESS_VIEW_ID_PREFIX));
    assert.equal(view.rasterWidth, 64);
    assert.equal(view.rasterHeight, 64);
    assert.equal(view.clipFromPreparedPosition.length, 16);
  }
});

void test("every bounding-box corner projects strictly inside the clip square for every view", () => {
  for (const view of buildHarnessReferenceViews(bounds, 32)) {
    for (const corner of corners(bounds.min, bounds.max)) {
      const { x, y } = projectToNdc(view, corner);
      assert.ok(Math.abs(x) < 1 && Math.abs(y) < 1, `${view.viewId} corner ${corner.join(",")} -> ${String(x)},${String(y)}`);
    }
  }
});

void test("the bounds centre projects to the clip origin", () => {
  for (const view of buildHarnessReferenceViews(bounds, 32)) {
    const { x, y } = projectToNdc(view, [1.5, 1.5, 1.5]);
    assert.ok(Math.abs(x) < 1e-8 && Math.abs(y) < 1e-8);
  }
});

void test("views are deterministic and depend on the raster size only through the id and size", () => {
  const first = buildHarnessReferenceViews(bounds, 64);
  const second = buildHarnessReferenceViews(bounds, 64);
  assert.deepEqual(first, second);
  const other = buildHarnessReferenceViews(bounds, 128);
  assert.deepEqual(
    first.map((view) => view.clipFromPreparedPosition),
    other.map((view) => view.clipFromPreparedPosition),
  );
  assert.notEqual(first[0]?.viewId, other[0]?.viewId);
});

void test("the framing factor exceeds 1 and matrix entries are finite, rounded values", () => {
  assert.ok(HARNESS_FRAMING_FACTOR > 1);
  for (const view of buildHarnessReferenceViews(bounds, 16)) {
    for (const entry of view.clipFromPreparedPosition) {
      assert.ok(Number.isFinite(entry));
      assert.equal(entry, Math.round(entry * 1e9) / 1e9);
    }
  }
});

void test("invalid raster sizes and empty bounds are rejected", () => {
  assert.throws(() => buildHarnessReferenceViews(bounds, 0), RangeError);
  assert.throws(() => buildHarnessReferenceViews(bounds, 1.5), RangeError);
  assert.throws(() => buildHarnessReferenceViews({ min: [0, 0, 0], max: [0, 0, 0] }, 16), RangeError);
});
