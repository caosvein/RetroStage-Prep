/**
 * Test category: the TEST-ONLY parameter grid (statement, shape, conversion
 * rules, no default/recommendation vocabulary).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { PROFILE_FAMILY_IDS, TEST_GRID, findFamily, retentionToTarget, roundStep, stepFractionToAbsolute } from "./grid.ts";
import { TEST_GRID_NOT_PRODUCT_STATEMENT, TEST_GRID_VERSION } from "./harness-version.ts";

void test("the grid carries the versioned TEST-ONLY statement", () => {
  assert.equal(TEST_GRID.version, TEST_GRID_VERSION);
  assert.equal(TEST_GRID.statement, TEST_GRID_NOT_PRODUCT_STATEMENT);
  assert.match(TEST_GRID.statement, /TEST-ONLY/);
  assert.match(TEST_GRID.statement, /NO DEFAULT/);
  assert.match(TEST_GRID.statement, /NO RECOMMENDATION/);
});

void test("family ids are unique and every profile lists only known families", () => {
  const ids = TEST_GRID.families.map((family) => family.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const [profile, familyIds] of Object.entries(PROFILE_FAMILY_IDS)) {
    assert.ok(familyIds.length > 0, `profile ${profile} is empty`);
    for (const id of familyIds) assert.ok(ids.includes(id), `profile ${profile} references unknown family ${id}`);
  }
  assert.ok(PROFILE_FAMILY_IDS.smoke.length < PROFILE_FAMILY_IDS.standard.length, "smoke is a strict subset of standard");
});

void test("every family fills all three slots and stays inside the production parser's ranges", () => {
  for (const family of TEST_GRID.families) {
    assert.equal(family.targetError.length, 3);
    for (const value of family.targetError) assert.ok(value >= 0 && value <= 1, `${family.id}: targetError ${String(value)}`);
    assert.ok((family.retention === undefined) !== (family.absoluteTargets === undefined), `${family.id}: exactly one of retention / absoluteTargets`);
    for (const value of family.retention ?? []) assert.ok(value > 0 && value <= 1);
    for (const value of family.absoluteTargets ?? []) assert.ok(Number.isInteger(value) && value >= 1);
    for (const value of family.precisionStepFractions ?? []) assert.ok(value > 0 && value < 1);
    if (family.precisionStepFractions !== undefined) assert.equal(family.precisionStepFractions.length, 3);
  }
});

void test("the grid has no default, recommended or product-tier vocabulary in any key", () => {
  const text = JSON.stringify(TEST_GRID);
  assert.doesNotMatch(text, /"(?:default|recommended|recommendation|product|high|medium|coarse)"/i);
  for (const family of TEST_GRID.families) {
    assert.doesNotMatch(family.id, /default|recommend/i);
  }
});

void test("retentionToTarget clamps to base-1 and 1 and rounds", () => {
  assert.equal(retentionToTarget(0.5, 100), 50);
  assert.equal(retentionToTarget(1, 100), 99, "retention 1.0 means the largest accepted target, base - 1");
  assert.equal(retentionToTarget(0.001, 100), 1);
  assert.equal(retentionToTarget(0.75, 3), 2);
  assert.throws(() => retentionToTarget(0, 100), RangeError);
  assert.throws(() => retentionToTarget(0.5, 1), RangeError);
  assert.throws(() => retentionToTarget(0.5, 10.5), RangeError);
});

void test("roundStep keeps 6 significant digits and stepFractionToAbsolute scales by the bounds diagonal", () => {
  assert.equal(roundStep(0.123456789), 0.123457);
  assert.equal(roundStep(123456.789), 123457);
  assert.equal(stepFractionToAbsolute(0.002, 3.4641016151377544), Number((0.002 * 3.4641016151377544).toPrecision(6)));
  assert.throws(() => roundStep(0), RangeError);
  assert.throws(() => stepFractionToAbsolute(0.1, 0), RangeError);
});

void test("findFamily returns the family or throws", () => {
  assert.equal(findFamily("topology-loose").id, "topology-loose");
  assert.throws(() => findFamily("no-such-family"), RangeError);
});

void test("only the precision families request Geometry Precision and the protected family needs NORMAL and TEXCOORD_0", () => {
  const withPrecision = TEST_GRID.families.filter((family) => family.precisionStepFractions !== undefined).map((family) => family.id);
  assert.deepEqual(withPrecision, ["precision-only", "topology+precision"]);
  assert.deepEqual(TEST_GRID.protectedSimplification.requiredAttributes, ["NORMAL", "TEXCOORD_0"]);
});
