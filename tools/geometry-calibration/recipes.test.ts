/**
 * Test category: recipe / toolchain / identity assembly through the TRUSTED
 * production parsers (no forged identity, no bypass).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { planFamily } from "./family-tiers.ts";
import { findFamily } from "./grid.ts";
import { HarnessSetupError, LADDER_TIER_SLOTS, assembleHarnessLadder, buildHarnessToolchain, idToken, sourceGraphHashFor, type TierRequest } from "./recipes.ts";

const bounds = { min: [-1, -1, -1] as const, max: [1, 1, 1] as const, diagonal: Math.hypot(2, 2, 2) };
const source = { assetId: "L1-recipe-test", sourceDigest: "a".repeat(64) };
const target = { meshIndex: 0, primitiveIndex: 0 };

function tiersFor(familyId: string): readonly [TierRequest, TierRequest, TierRequest] {
  const plan = planFamily({ family: findFamily(familyId), baseTriangleCount: 1000, bounds: { min: [...bounds.min], max: [...bounds.max], diagonal: bounds.diagonal }, attributes: ["POSITION", "NORMAL", "TEXCOORD_0"] });
  if (plan.kind !== "PLANNED") throw new Error(plan.reason);
  return plan.tiers;
}

void test("the harness toolchain admits the full capability superset and has a stable identity", () => {
  const first = buildHarnessToolchain();
  const second = buildHarnessToolchain();
  assert.equal(first.identity, second.identity);
  assert.equal(first.manifest.prepEngineVersion, "prep-engine-rsp6ga-harness");
});

void test("idToken produces identifier-safe tokens", () => {
  assert.equal(idToken("L1-Sphere_Welded 5k!"), "l1-sphere-welded-5k");
  assert.equal(idToken("--A--"), "a");
});

void test("a topology-only family assembles NOT_REQUESTED precision bindings through the trusted parsers", () => {
  const assembled = assembleHarnessLadder({ source, runId: "t1", target, tiers: tiersFor("topology-loose"), toolchain: buildHarnessToolchain() });
  for (const tier of LADDER_TIER_SLOTS) assert.equal(assembled.bindings[tier].kind, "NOT_REQUESTED");
  assert.equal(assembled.anyPrecisionRequested, false);
  assert.equal(assembled.anyPreservationSimplification, true);
  assert.equal(assembled.anyPreservationValidation, true);
  assert.equal(assembled.ladder.tiers.length, 3);
});

void test("a precision family assembles REQUESTED bindings and flags precision", () => {
  const assembled = assembleHarnessLadder({ source, runId: "t2", target, tiers: tiersFor("precision-only"), toolchain: buildHarnessToolchain() });
  for (const tier of LADDER_TIER_SLOTS) assert.equal(assembled.bindings[tier].kind, "REQUESTED");
  assert.equal(assembled.anyPrecisionRequested, true);
  assert.equal(assembled.anyPreservationSimplification, false);
});

void test("the analysis identity is deterministic, four-field complete, and follows the source graph", () => {
  const toolchain = buildHarnessToolchain();
  const a = assembleHarnessLadder({ source, runId: "t3", target, tiers: tiersFor("topology-loose"), toolchain });
  const b = assembleHarnessLadder({ source, runId: "t3", target, tiers: tiersFor("topology-loose"), toolchain });
  assert.deepEqual(a.identity, b.identity);
  for (const key of ["sourceGraphHash", "primitiveLocatorValue", "meshLocatorValue", "contentSelectionIdentityValue"] as const) {
    const value = a.identity[key];
    assert.equal(typeof value, "string", key);
    assert.ok((value ?? "").length > 0, key);
  }
  const other = assembleHarnessLadder({ source: { ...source, sourceDigest: "b".repeat(64) }, runId: "t3", target, tiers: tiersFor("topology-loose"), toolchain });
  assert.notEqual(other.identity.sourceGraphHash, a.identity.sourceGraphHash);
  const otherPrimitive = assembleHarnessLadder({ source, runId: "t3", target: { meshIndex: 0, primitiveIndex: 1 }, tiers: tiersFor("topology-loose"), toolchain });
  assert.notEqual(otherPrimitive.identity.primitiveLocatorValue, a.identity.primitiveLocatorValue);
});

void test("sourceGraphHashFor equals the hash the assembled ladder identity carries (locators line up with inspection)", () => {
  const assembled = assembleHarnessLadder({ source, runId: "t4", target, tiers: tiersFor("topology-loose"), toolchain: buildHarnessToolchain() });
  assert.equal(sourceGraphHashFor(source), assembled.identity.sourceGraphHash);
});

void test("tiers must be supplied in canonical slot order", () => {
  const [conservative, balanced, aggressive] = tiersFor("topology-loose");
  assert.throws(() => assembleHarnessLadder({ source, runId: "t5", target, tiers: [balanced, conservative, aggressive], toolchain: buildHarnessToolchain() }), HarnessSetupError);
});

void test("a request the production parser rejects surfaces as HarnessSetupError, never a silent fallback", () => {
  const [conservative, balanced, aggressive] = tiersFor("topology-loose");
  const invalid: TierRequest = { ...conservative, targetError: 7 };
  assert.throws(() => assembleHarnessLadder({ source, runId: "t6", target, tiers: [invalid, balanced, aggressive], toolchain: buildHarnessToolchain() }), HarnessSetupError);
});
