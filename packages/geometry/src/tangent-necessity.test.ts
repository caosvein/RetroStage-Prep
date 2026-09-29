/**
 * RSP-6F-D test group TN1-TN7: `evaluateTangentNecessity` exercised in
 * isolation against every branch of `tangent-necessity.ts`'s own truth
 * table -- pure evidence in, pure decision out, no I/O, no third-party
 * call, no glTF concept anywhere in this file. Each test names the
 * governing-task anti-heuristic regression it proves, matching
 * `tangent-necessity.ts`'s own per-branch comments.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { evaluateTangentNecessity } from "./index.ts";
import type { TangentNecessityEvidence } from "./index.ts";

const FULLY_AVAILABLE: Pick<TangentNecessityEvidence, "normalSemanticAvailable" | "effectiveTexcoordSemanticAvailable"> = {
  normalSemanticAvailable: true,
  effectiveTexcoordSemanticAvailable: true,
};

void test("TN1: material does not use tangent-space detail -> NOT_REQUIRED, even with an existing tangent AND a changed topology (must NOT auto-regenerate)", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: false,
    existingTangentPresent: true,
    topologyChanged: true,
    positionsChanged: false,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "NOT_REQUIRED");
});

void test("TN2: material uses tangent-space detail, no existing tangent, hard preconditions available -> REGENERATION_REQUIRED regardless of topology/position change", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: false,
    topologyChanged: false,
    positionsChanged: false,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED");
});

void test("TN3: same as TN2 but NORMAL is unavailable -> REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE, never silently downgraded to NOT_REQUIRED", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: false,
    topologyChanged: false,
    positionsChanged: false,
    normalSemanticAvailable: false,
    effectiveTexcoordSemanticAvailable: true,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE");
});

void test("TN4: material uses tangent-space detail, existing tangent present, neither topology nor positions changed -> PRESERVED (do not regenerate merely because Geometry Precision was requested)", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: false,
    positionsChanged: false,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "PRESERVED");
});

void test("TN5: existing tangent present but topology changed (Geometry Precision NONE) -> REGENERATION_REQUIRED from topology change alone", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: true,
    positionsChanged: false,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED");
});

void test("TN6: existing tangent present, topology unchanged (NO_REDUCTION), but Geometry Precision changed real positions -> REGENERATION_REQUIRED from position change alone", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: false,
    positionsChanged: true,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED");
});

void test("TN7: existing tangent is stale (topology changed) but the effective UV set is unavailable -> REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: true,
    positionsChanged: false,
    normalSemanticAvailable: true,
    effectiveTexcoordSemanticAvailable: false,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE");
});

void test("negative control: NO_REDUCTION (topology unchanged) with no real position change and material relevance -> PRESERVED, never REGENERATED merely because a TANGENT accessor exists", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: false,
    positionsChanged: false,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "PRESERVED");
  assert.match(decision.reason, /preserved/i);
});
