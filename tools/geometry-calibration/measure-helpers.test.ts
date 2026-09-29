/**
 * Test category: pure helpers of the measurement layer (median, keys,
 * eligibility forcing, family selection, budget derivation).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { HARNESS_DEFAULT_JOB_TIMEOUT_MS, deriveBudgets } from "./budgets.ts";
import { PROFILE_FAMILY_IDS } from "./grid.ts";
import { assertedEligibility, median, selectFamilies, targetKey } from "./measure-asset.ts";

void test("median handles empty, odd and even samples without mutating the input", () => {
  assert.equal(median([]), 0);
  assert.equal(median([5]), 5);
  assert.equal(median([9, 1, 5]), 5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  const samples = [3, 1, 2];
  median(samples);
  assert.deepEqual(samples, [3, 1, 2]);
});

void test("targetKey is stable and distinguishes primitives", () => {
  assert.equal(targetKey("A", { meshIndex: 1, primitiveIndex: 2 }), "A#m1p2");
  assert.notEqual(targetKey("A", { meshIndex: 0, primitiveIndex: 0 }), targetKey("A", { meshIndex: 0, primitiveIndex: 1 }));
});

void test("the forced-eligibility probe is a plain ELIGIBLE record bound to the given identity and carries no reasons", () => {
  const identity = { sourceGraphHash: "g", primitiveLocatorValue: "p", meshLocatorValue: "m", contentSelectionIdentityValue: "c" };
  const evidence = assertedEligibility(identity);
  assert.equal(evidence.identity, identity);
  assert.equal(evidence.eligibility.status, "ELIGIBLE");
  assert.deepEqual(evidence.eligibility.reasons, []);
});

void test("family selection follows the profile, honours an override and keeps grid order", () => {
  assert.deepEqual(
    selectFamilies("smoke").map((family) => family.id),
    ["topology-loose", "precision-only"],
  );
  assert.deepEqual(
    selectFamilies("standard").map((family) => family.id),
    [...PROFILE_FAMILY_IDS.standard],
  );
  assert.deepEqual(
    selectFamilies("smoke", ["precision-only", "topology-loose"]).map((family) => family.id),
    ["topology-loose", "precision-only"],
  );
});

void test("derived budgets scale with the counts and factor and are harness inputs (default timeout named)", () => {
  const small = deriveBudgets({ triangleCount: 100, vertexCount: 60 });
  const large = deriveBudgets({ triangleCount: 100, vertexCount: 60 }, 64);
  assert.equal(small.timeoutMsPerJob, HARNESS_DEFAULT_JOB_TIMEOUT_MS);
  assert.equal(small.domain.maxInputTriangleCount, 400);
  assert.equal(large.domain.maxInputTriangleCount, 6400);
  assert.ok(large.quantization.maxOutputBufferBytes > small.quantization.maxOutputBufferBytes);
  assert.equal(deriveBudgets({ triangleCount: 1, vertexCount: 1 }).domain.maxInputTriangleCount, 48, "counts below 12 are raised to 12");
  assert.equal(deriveBudgets({ triangleCount: 100, vertexCount: 60 }, 4, 777).timeoutMsPerJob, 777);
});
