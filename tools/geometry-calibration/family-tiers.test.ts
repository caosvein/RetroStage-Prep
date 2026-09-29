/**
 * Test category: grid family -> three tier requests (the explicit, test-only
 * DF-1 target-count and DF-2 absolute-step conversion seams).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { TEST_GRID, findFamily, retentionToTarget, stepFractionToAbsolute } from "./grid.ts";
import { planFamily, type FamilyPlan } from "./family-tiers.ts";
import { HARNESS_VIEW_ID_PREFIX } from "./reference-views.ts";
import { LADDER_TIER_SLOTS } from "./recipes.ts";

const bounds = { min: [-1, -1, -1] as const, max: [1, 1, 1] as const, diagonal: Math.hypot(2, 2, 2) };
const allAttributes = ["POSITION", "NORMAL", "TEXCOORD_0"];

function planned(id: string, base = 1000, attributes: readonly string[] = allAttributes): Extract<FamilyPlan, { kind: "PLANNED" }> {
  const plan = planFamily({ family: findFamily(id), baseTriangleCount: base, bounds: { min: [...bounds.min], max: [...bounds.max], diagonal: bounds.diagonal }, attributes });
  assert.equal(plan.kind, "PLANNED", plan.kind === "SKIPPED" ? plan.reason : "");
  if (plan.kind !== "PLANNED") throw new Error("unreachable");
  return plan;
}

void test("every family plans three tiers in canonical slot order", () => {
  for (const family of TEST_GRID.families) {
    const plan = planned(family.id);
    assert.deepEqual(
      plan.tiers.map((tier) => tier.tier),
      [...LADDER_TIER_SLOTS],
    );
  }
});

void test("retention families convert through retentionToTarget against the supplied base (DF-1 seam)", () => {
  const plan = planned("topology-loose", 1104);
  assert.deepEqual(
    plan.tiers.map((tier) => tier.targetTriangleCount),
    [0.75, 0.5, 0.25].map((fraction) => retentionToTarget(fraction, 1104)),
  );
  assert.equal(plan.retentionBaseTriangleCount, 1104);
});

void test("absolute-target families ignore the base and record no retention base", () => {
  const plan = planned("very-low-targets", 5000);
  assert.deepEqual(
    plan.tiers.map((tier) => tier.targetTriangleCount),
    [12, 4, 1],
  );
  assert.equal(plan.retentionBaseTriangleCount, null);
});

void test("precision families convert step fractions with the bounds diagonal (DF-2 seam); others request no precision", () => {
  const plan = planned("precision-only");
  assert.deepEqual(
    plan.tiers.map((tier) => tier.precisionStep),
    [0.0005, 0.002, 0.008].map((fraction) => stepFractionToAbsolute(fraction, bounds.diagonal)),
  );
  assert.equal(plan.boundsDiagonal, bounds.diagonal);
  for (const tier of planned("topology-loose").tiers) assert.equal(tier.precisionStep, undefined);
});

void test("precision-only retention 1.0 becomes base - 1 (the largest target the production request accepts)", () => {
  for (const tier of planned("precision-only", 400).tiers) assert.equal(tier.targetTriangleCount, 399);
});

void test("preservation modes: NONE has no request, EVALUATE_BASELINE is BASELINE on every tier, EVALUATE_PROTECTED is ATTRIBUTE_AWARE with border and seam protection", () => {
  for (const tier of planned("very-low-targets").tiers) {
    assert.equal(tier.preservationSimplification, undefined);
    assert.equal(tier.preservationValidation, undefined);
  }
  for (const tier of planned("topology-loose").tiers) {
    assert.equal(tier.preservationSimplification?.mode, "BASELINE");
    assert.equal(tier.preservationSimplification?.protectPrimitiveBorders, false);
    assert.ok(tier.preservationValidation !== undefined);
  }
  for (const tier of planned("preservation-protected").tiers) {
    assert.equal(tier.preservationSimplification?.mode, "ATTRIBUTE_AWARE");
    assert.equal(tier.preservationSimplification?.protectPrimitiveBorders, true);
    assert.equal(tier.preservationSimplification?.protectUvSeams, true);
    assert.deepEqual(
      tier.preservationSimplification?.attributeWeights.map((entry) => entry.semantic),
      ["NORMAL", "TEXCOORD_0"],
    );
  }
});

void test("evaluation requests carry harness-only views, a thin-part policy and an EMPTY gate policy (evidence only, no tolerance imposed)", () => {
  const validation = planned("topology-loose").tiers[0]?.preservationValidation;
  assert.ok(validation !== undefined);
  assert.equal(validation.referenceViews.length, 4);
  for (const view of validation.referenceViews) {
    assert.ok(view.viewId.startsWith(HARNESS_VIEW_ID_PREFIX));
    assert.equal(view.rasterWidth, TEST_GRID.referenceViewRasterSize);
  }
  assert.deepEqual(validation.gatePolicy, {});
  assert.deepEqual(validation.thinPartPolicy, TEST_GRID.thinPartPolicy);
});

void test("planning is skipped, with a reason, when no strictly smaller target exists, attributes are missing or bounds are degenerate", () => {
  const skippedTiny = planFamily({ family: findFamily("topology-loose"), baseTriangleCount: 1, bounds: { min: [...bounds.min], max: [...bounds.max], diagonal: bounds.diagonal }, attributes: allAttributes });
  assert.equal(skippedTiny.kind, "SKIPPED");
  const skippedAttributes = planFamily({ family: findFamily("preservation-protected"), baseTriangleCount: 100, bounds: { min: [...bounds.min], max: [...bounds.max], diagonal: bounds.diagonal }, attributes: ["POSITION"] });
  assert.equal(skippedAttributes.kind, "SKIPPED");
  assert.match(skippedAttributes.kind === "SKIPPED" ? skippedAttributes.reason : "", /NORMAL/);
  const skippedBounds = planFamily({ family: findFamily("precision-only"), baseTriangleCount: 100, bounds: { min: [0, 0, 0], max: [0, 0, 0], diagonal: 0 }, attributes: allAttributes });
  assert.equal(skippedBounds.kind, "SKIPPED");
});

void test("planning is deterministic", () => {
  assert.deepEqual(planned("topology+precision", 777), planned("topology+precision", 777));
});
