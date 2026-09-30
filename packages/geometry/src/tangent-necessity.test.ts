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

// ---------------------------------------------------------------------------
// RSP-6G-B2: the two ADDITIVE, optional change facts (`normalsChanged`,
// `effectiveUvChanged`). Every legacy evidence value (which carries
// neither field) must decide byte-for-byte as before; the new facts may
// only ever ADD a staleness cause for an existing tangent.
// ---------------------------------------------------------------------------

void test("TN8 (RSP-6G-B2): existing tangent present, topology/positions unchanged, but the NORMALS changed -> REGENERATION_REQUIRED from the normal change alone", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: false,
    positionsChanged: false,
    normalsChanged: true,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED");
  assert.match(decision.reason, /final normals changed/);
});

void test("TN9 (RSP-6G-B2): existing tangent present, nothing else changed, but the EFFECTIVE normal-texture UV set changed -> REGENERATION_REQUIRED from the UV change alone", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: false,
    positionsChanged: false,
    effectiveUvChanged: true,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED");
  assert.match(decision.reason, /effective normal-texture UV set changed/);
});

void test("TN10 (RSP-6G-B2): explicit false for both new facts is PRESERVED, exactly like absent -- an existing tangent is never regenerated merely because attribute quantization was requested", () => {
  for (const extra of [{}, { normalsChanged: false }, { effectiveUvChanged: false }, { normalsChanged: false, effectiveUvChanged: false }]) {
    const decision = evaluateTangentNecessity({
      materialUsesTangentSpaceDetail: true,
      existingTangentPresent: true,
      topologyChanged: false,
      positionsChanged: false,
      ...extra,
      ...FULLY_AVAILABLE,
    });
    assert.equal(decision.kind, "PRESERVED", JSON.stringify(extra));
  }
});

void test("TN11 (RSP-6G-B2): a changed normal/effective UV never overrides NOT_REQUIRED -- no tangent-space detail means no regeneration, existing tangent untouched", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: false,
    existingTangentPresent: true,
    topologyChanged: false,
    positionsChanged: false,
    normalsChanged: true,
    effectiveUvChanged: true,
    ...FULLY_AVAILABLE,
  });
  assert.equal(decision.kind, "NOT_REQUIRED");
});

void test("TN12 (RSP-6G-B2): a stale tangent due to changed normals but an unavailable hard precondition is REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE, never silently PRESERVED", () => {
  const decision = evaluateTangentNecessity({
    materialUsesTangentSpaceDetail: true,
    existingTangentPresent: true,
    topologyChanged: false,
    positionsChanged: false,
    normalsChanged: true,
    normalSemanticAvailable: true,
    effectiveTexcoordSemanticAvailable: false,
  });
  assert.equal(decision.kind, "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE");
});

void test("TN13 (RSP-6G-B2 legacy parity): over the ENTIRE legacy truth table (2^6 combinations) an evidence value WITHOUT the new fields decides identically to the same value with both explicitly false", () => {
  const bools = [false, true] as const;
  let checked = 0;
  for (const materialUsesTangentSpaceDetail of bools) {
    for (const existingTangentPresent of bools) {
      for (const topologyChanged of bools) {
        for (const positionsChanged of bools) {
          for (const normalSemanticAvailable of bools) {
            for (const effectiveTexcoordSemanticAvailable of bools) {
              const legacy: TangentNecessityEvidence = {
                materialUsesTangentSpaceDetail,
                existingTangentPresent,
                topologyChanged,
                positionsChanged,
                normalSemanticAvailable,
                effectiveTexcoordSemanticAvailable,
              };
              const explicit: TangentNecessityEvidence = { ...legacy, normalsChanged: false, effectiveUvChanged: false };
              assert.deepEqual(evaluateTangentNecessity(legacy), evaluateTangentNecessity(explicit), JSON.stringify(legacy));
              checked += 1;
            }
          }
        }
      }
    }
  }
  assert.equal(checked, 64);
});
