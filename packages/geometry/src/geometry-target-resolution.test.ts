/**
 * RSP-6G-C (C4) test group DF: the DF-1 (Option A) pure target-resolution
 * mechanics -- exact-prepared-basis resolution, explicit NO_REDUCTION_NEEDED,
 * the conservative `UNSPECIFIED` rule, the execution-shape mapping, and the
 * structured fail-closed basis check.
 *
 * Every retention fraction below is a clearly labelled `TEST_ONLY_` value:
 * these mechanics ship no ratio, and none of these numbers is a product
 * choice (RSP-6G-D owns calibration).
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  CANDIDATE_LADDER_TIERS,
  GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES,
  GEOMETRY_NO_REDUCTION_NEEDED_REASONS,
  GEOMETRY_POLICY_MECHANICS_VERSION,
  GEOMETRY_RELEVANCE_HINTS,
  GEOMETRY_TARGET_RESOLUTION_VERSION,
  checkGeometryPreparedBasis,
  findGeometryTargetResolutionPolicyInvalidity,
  resolveGeometryTargetRetentionFraction,
  resolveGeometryTierExecutionShape,
  resolveGeometryTopologyTarget,
  type CandidateLadderTier,
  type GeometryPreparedTriangleBasis,
  type GeometryTargetResolutionInvalidCode,
  type GeometryTargetResolutionPolicy,
  type GeometryTargetResolutionRecord,
  type GeometryTargetResolutionRequest,
} from "./index.ts";

/** TEST_ONLY retention table -- NOT a product ratio. Monotone in relevance and in tier. */
const TEST_ONLY_POLICY: GeometryTargetResolutionPolicy = {
  policyInputIdentity: "test-only-catalog-v0",
  retentionByTier: {
    Conservative: { closeView: 0.9, midView: 0.8, distant: 0.6 },
    Balanced: { closeView: 0.6, midView: 0.5, distant: 0.4 },
    Aggressive: { closeView: 0.3, midView: 0.25, distant: 0.1 },
  },
};

function basis(preparedTriangleCount: number, preparationEvidenceIdentity = "evidence:test-prep"): GeometryPreparedTriangleBasis {
  return {
    identity: { sourceGraphHash: "sha256:df-test", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0", contentSelectionIdentityValue: "selection:df-test" },
    preparedTriangleCount,
    preparationEvidenceIdentity,
  };
}

function request(overrides: Partial<GeometryTargetResolutionRequest> = {}): GeometryTargetResolutionRequest {
  return { basis: basis(256), tier: "Balanced", role: "STATIC_PROP", relevance: "MID_VIEW", policy: TEST_ONLY_POLICY, ...overrides };
}

function resolvedRecord(overrides: Partial<GeometryTargetResolutionRequest> = {}): GeometryTargetResolutionRecord {
  const outcome = resolveGeometryTopologyTarget(request(overrides));
  assert.equal(outcome.kind, "RESOLVED", outcome.kind === "INVALID_REQUEST" ? outcome.reason : "");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.record;
}

/** A single-tier-uniform policy helper: every relevance of every tier uses `fraction`. */
function uniformPolicy(fraction: number): GeometryTargetResolutionPolicy {
  const table = { closeView: fraction, midView: fraction, distant: fraction };
  return { policyInputIdentity: "test-only-uniform", retentionByTier: { Conservative: table, Balanced: table, Aggressive: table } };
}

void test("DF1: a target is resolved from the EXACT prepared count with the documented rounding rule, per tier and relevance", () => {
  const expected: Record<CandidateLadderTier, Record<string, number>> = {
    Conservative: { CLOSE_VIEW: 230, MID_VIEW: 205, DISTANT: 154 },
    Balanced: { CLOSE_VIEW: 154, MID_VIEW: 128, DISTANT: 102 },
    Aggressive: { CLOSE_VIEW: 77, MID_VIEW: 64, DISTANT: 26 },
  };
  for (const tier of CANDIDATE_LADDER_TIERS) {
    for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT"] as const) {
      const record = resolvedRecord({ tier, relevance });
      assert.deepEqual(record.resolved, { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: expected[tier]?.[relevance] }, `${tier}/${relevance}`);
      assert.equal(record.relevanceRule, "EXPLICIT_RETENTION_FOR_RELEVANCE");
    }
  }
});

void test("DF2: the record binds the answer to the exact basis, the policy input identity, role, relevance and BOTH version markers; it is frozen and deterministic", () => {
  const first = resolvedRecord();
  const second = resolvedRecord();
  assert.deepEqual(first, second, "equal requests yield equal records");
  assert.equal(first.resolutionVersion, GEOMETRY_TARGET_RESOLUTION_VERSION);
  assert.equal(first.resolutionVersion, "rsp6g.targetResolution.v1");
  assert.equal(first.mechanicsVersion, GEOMETRY_POLICY_MECHANICS_VERSION);
  assert.equal(first.policyInputIdentity, "test-only-catalog-v0");
  assert.equal(first.basis.preparedTriangleCount, 256);
  assert.equal(first.basis.preparationEvidenceIdentity, "evidence:test-prep");
  assert.equal(first.basis.identity.sourceGraphHash, "sha256:df-test");
  assert.equal(first.basis.identity.contentSelectionIdentityValue, "selection:df-test");
  assert.equal(first.role, "STATIC_PROP");
  assert.equal(first.relevance, "MID_VIEW");
  assert.equal(first.tier, "Balanced");
  assert.equal(first.retentionFraction, 0.5);
  assert.ok(Object.isFrozen(first) && Object.isFrozen(first.basis) && Object.isFrozen(first.basis.identity) && Object.isFrozen(first.resolved));
  assert.doesNotThrow(() => JSON.stringify(first), "the record is plain JSON-safe data");
});

void test("DF3: the exact prepared count, not an inspection estimate, is the base -- the same policy on 14 vs 12 triangles resolves different absolute targets (the 6G-A degenerate-cube divergence)", () => {
  const policy = uniformPolicy(0.5);
  const fromInspectionEstimate = resolvedRecord({ basis: basis(14), policy });
  const fromPreparedCount = resolvedRecord({ basis: basis(12), policy });
  assert.deepEqual(fromInspectionEstimate.resolved, { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: 7 });
  assert.deepEqual(fromPreparedCount.resolved, { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: 6 });
});

void test("DF4: NO_REDUCTION_NEEDED is explicit and deterministic -- a computed target at or above the prepared count, or a prepared count below 2, is NEVER turned into prepared-1", () => {
  const full = resolvedRecord({ basis: basis(12), policy: uniformPolicy(1) });
  assert.deepEqual(full.resolved, { kind: "NO_REDUCTION_NEEDED", reason: "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED" });
  // 0.96 * 12 = 11.52 rounds to 12 (== prepared): no reduction, NOT 11.
  assert.deepEqual(resolvedRecord({ basis: basis(12), policy: uniformPolicy(0.96) }).resolved, { kind: "NO_REDUCTION_NEEDED", reason: "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED" });
  // 0.95 * 12 = 11.4 rounds to 11 (== prepared - 1): this is a COMPUTED target, not a clamp.
  assert.deepEqual(resolvedRecord({ basis: basis(12), policy: uniformPolicy(0.95) }).resolved, { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: 11 });
  assert.deepEqual(resolvedRecord({ basis: basis(1), policy: uniformPolicy(0.5) }).resolved, { kind: "NO_REDUCTION_NEEDED", reason: "PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION" });
  for (const reason of ["PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION", "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED"] as const) {
    assert.ok((GEOMETRY_NO_REDUCTION_NEEDED_REASONS as readonly string[]).includes(reason));
  }
});

void test("DF5: the smallest target is 1 (never 0) and the result never reaches the core's at-or-above-prepared rejection", () => {
  const record = resolvedRecord({ basis: basis(3), policy: uniformPolicy(0.1) });
  assert.deepEqual(record.resolved, { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: 1 });
  for (let prepared = 2; prepared <= 300; prepared += 1) {
    for (const fraction of [0.05, 0.3, 0.5, 0.75, 0.99, 1]) {
      const { resolved } = resolvedRecord({ basis: basis(prepared), policy: uniformPolicy(fraction) });
      if (resolved.kind === "TARGET_TRIANGLE_COUNT") {
        assert.ok(resolved.targetTriangleCount >= 1 && resolved.targetTriangleCount < prepared, `prepared ${String(prepared)} fraction ${String(fraction)} -> ${String(resolved.targetTriangleCount)}`);
      }
    }
  }
});

void test("DF6: UNSPECIFIED relevance resolves to the MAXIMUM retention of the supplied entries -- never more reduction than any known relevance", () => {
  for (const tier of CANDIDATE_LADDER_TIERS) {
    const table = TEST_ONLY_POLICY.retentionByTier[tier];
    const { retentionFraction, rule } = resolveGeometryTargetRetentionFraction("UNSPECIFIED", table);
    assert.equal(retentionFraction, Math.max(table.closeView, table.midView, table.distant));
    assert.equal(rule, "UNSPECIFIED_MAXIMUM_OF_SUPPLIED_RETENTION_ENTRIES");
    const unspecified = resolvedRecord({ tier, relevance: "UNSPECIFIED" });
    for (const relevance of GEOMETRY_RELEVANCE_HINTS) {
      if (relevance === "UNSPECIFIED") continue;
      const known = resolvedRecord({ tier, relevance });
      const unspecifiedTarget = unspecified.resolved.kind === "TARGET_TRIANGLE_COUNT" ? unspecified.resolved.targetTriangleCount : Number.POSITIVE_INFINITY;
      const knownTarget = known.resolved.kind === "TARGET_TRIANGLE_COUNT" ? known.resolved.targetTriangleCount : Number.POSITIVE_INFINITY;
      assert.ok(unspecifiedTarget >= knownTarget, `${tier}: UNSPECIFIED (${String(unspecifiedTarget)}) must never reduce more than ${relevance} (${String(knownTarget)})`);
    }
    assert.equal(unspecified.relevanceRule, "UNSPECIFIED_MAXIMUM_OF_SUPPLIED_RETENTION_ENTRIES");
  }
});

void test("DF7: the role is validated and recorded but selects no number -- an UNSPECIFIED role cannot loosen or tighten a target", () => {
  const specified = resolvedRecord({ role: "STATIC_PROP" });
  const unspecified = resolvedRecord({ role: "UNSPECIFIED" });
  const environmentModule = resolvedRecord({ role: "ENVIRONMENT_MODULE" });
  assert.deepEqual(unspecified.resolved, specified.resolved);
  assert.deepEqual(environmentModule.resolved, specified.resolved);
  assert.equal(unspecified.role, "UNSPECIFIED");
  assert.equal(environmentModule.role, "ENVIRONMENT_MODULE");
});

void test("DF8: fail-closed validation -- a bad basis, tier, role, relevance or policy is a named INVALID_REQUEST, never a default", () => {
  const cases: { readonly name: string; readonly overrides: Partial<GeometryTargetResolutionRequest>; readonly code: GeometryTargetResolutionInvalidCode }[] = [
    { name: "zero prepared count", overrides: { basis: basis(0) }, code: "INVALID_BASIS" },
    { name: "negative prepared count", overrides: { basis: basis(-4) }, code: "INVALID_BASIS" },
    { name: "fractional prepared count", overrides: { basis: basis(12.5) }, code: "INVALID_BASIS" },
    { name: "NaN prepared count", overrides: { basis: basis(Number.NaN) }, code: "INVALID_BASIS" },
    { name: "empty evidence identity", overrides: { basis: basis(12, "") }, code: "INVALID_BASIS" },
    { name: "identity without a sourceGraphHash", overrides: { basis: { ...basis(12), identity: { sourceGraphHash: "", primitiveLocatorValue: "p", meshLocatorValue: "m" } } }, code: "INVALID_BASIS" },
    { name: "unknown tier", overrides: { tier: "Reckless" as unknown as CandidateLadderTier }, code: "INVALID_TIER" },
    { name: "unknown role", overrides: { role: "HERO_PROP" as unknown as GeometryTargetResolutionRequest["role"] }, code: "INVALID_ROLE" },
    { name: "unknown relevance", overrides: { relevance: "NEAR" as unknown as GeometryTargetResolutionRequest["relevance"] }, code: "INVALID_RELEVANCE" },
    { name: "empty policy identity", overrides: { policy: { ...TEST_ONLY_POLICY, policyInputIdentity: "" } }, code: "INVALID_POLICY" },
  ];
  for (const { name, overrides, code } of cases) {
    const outcome = resolveGeometryTopologyTarget(request(overrides));
    assert.equal(outcome.kind, "INVALID_REQUEST", name);
    if (outcome.kind === "INVALID_REQUEST") {
      assert.equal(outcome.code, code, name);
      assert.ok(outcome.reason.length > 0, name);
    }
  }
});

void test("DF9: policy validation -- fractions must be in (0, 1], ordered by relevance and by tier; a missing tier table is refused", () => {
  const conservative = TEST_ONLY_POLICY.retentionByTier.Conservative;
  const bad = (mutate: (tables: Record<CandidateLadderTier, { closeView: number; midView: number; distant: number }>) => void): GeometryTargetResolutionPolicy => {
    const tables = {
      Conservative: { ...TEST_ONLY_POLICY.retentionByTier.Conservative },
      Balanced: { ...TEST_ONLY_POLICY.retentionByTier.Balanced },
      Aggressive: { ...TEST_ONLY_POLICY.retentionByTier.Aggressive },
    };
    mutate(tables);
    return { policyInputIdentity: "test-only-bad", retentionByTier: tables };
  };
  assert.equal(findGeometryTargetResolutionPolicyInvalidity(TEST_ONLY_POLICY), undefined);
  assert.ok(conservative.closeView > 0);
  const badPolicies: readonly [string, GeometryTargetResolutionPolicy][] = [
    ["zero fraction", bad((t) => { t.Aggressive.distant = 0; })],
    ["fraction above 1", bad((t) => { t.Conservative.closeView = 1.5; })],
    ["NaN fraction", bad((t) => { t.Balanced.midView = Number.NaN; })],
    ["relevance order violated (close < mid)", bad((t) => { t.Balanced.closeView = 0.4; t.Balanced.midView = 0.5; })],
    ["tier order violated (Balanced > Conservative)", bad((t) => { t.Balanced.midView = 0.95; t.Balanced.closeView = 0.96; })],
    ["tier order violated (Aggressive > Balanced)", bad((t) => { t.Aggressive.distant = 0.45; t.Aggressive.midView = 0.46; t.Aggressive.closeView = 0.47; })],
  ];
  for (const [name, policy] of badPolicies) {
    assert.notEqual(findGeometryTargetResolutionPolicyInvalidity(policy), undefined, name);
    const outcome = resolveGeometryTopologyTarget(request({ policy }));
    assert.equal(outcome.kind, "INVALID_REQUEST", name);
    if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, "INVALID_POLICY", name);
  }
  const missingTier = { policyInputIdentity: "x", retentionByTier: { Conservative: conservative, Balanced: TEST_ONLY_POLICY.retentionByTier.Balanced } } as unknown as GeometryTargetResolutionPolicy;
  assert.notEqual(findGeometryTargetResolutionPolicyInvalidity(missingTier), undefined);
});

void test("DF10: the execution-shape mapping -- a target is a simplification tier; NO_REDUCTION_NEEDED is the precision-only shape (DI-1) when precision is requested and NO transform candidate otherwise", () => {
  const targetRecord = resolvedRecord();
  assert.deepEqual(resolveGeometryTierExecutionShape(targetRecord, false), { kind: "SIMPLIFICATION_TIER", targetTriangleCount: 128 });
  assert.deepEqual(resolveGeometryTierExecutionShape(targetRecord, true), { kind: "SIMPLIFICATION_TIER", targetTriangleCount: 128 }, "Stage 40 after a real simplification is the existing legacy combination");
  const noReduction = resolvedRecord({ basis: basis(12), policy: uniformPolicy(1) });
  assert.deepEqual(resolveGeometryTierExecutionShape(noReduction, true), { kind: "PRECISION_ONLY_TIER" });
  assert.deepEqual(resolveGeometryTierExecutionShape(noReduction, false), { kind: "NO_TRANSFORM_CANDIDATE" });
});

void test("DF11: the basis check is structured and fail-closed -- MATCH, count mismatch first, evidence mismatch only when both sides carry an identity, reason code in the closed vocabulary", () => {
  assert.deepEqual(checkGeometryPreparedBasis({ preparedTriangleCount: 12 }, { preparedTriangleCount: 12 }), { kind: "MATCH" });
  assert.deepEqual(checkGeometryPreparedBasis({ preparedTriangleCount: 12, preparationEvidenceIdentity: "a" }, { preparedTriangleCount: 12, preparationEvidenceIdentity: "a" }), { kind: "MATCH" });
  const countMismatch = checkGeometryPreparedBasis({ preparedTriangleCount: 14, preparationEvidenceIdentity: "a" }, { preparedTriangleCount: 12, preparationEvidenceIdentity: "b" });
  assert.deepEqual(countMismatch, { kind: "PREPARED_BASIS_MISMATCH", reasonCode: "PREPARED_BASIS_MISMATCH", field: "PREPARED_TRIANGLE_COUNT", expected: "14", actual: "12" });
  const evidenceMismatch = checkGeometryPreparedBasis({ preparedTriangleCount: 12, preparationEvidenceIdentity: "a" }, { preparedTriangleCount: 12, preparationEvidenceIdentity: "b" });
  assert.deepEqual(evidenceMismatch, { kind: "PREPARED_BASIS_MISMATCH", reasonCode: "PREPARED_BASIS_MISMATCH", field: "PREPARATION_EVIDENCE_IDENTITY", expected: "a", actual: "b" });
  assert.deepEqual(checkGeometryPreparedBasis({ preparedTriangleCount: 12, preparationEvidenceIdentity: "a" }, { preparedTriangleCount: 12 }), { kind: "MATCH" }, "a one-sided identity is not compared");
  assert.ok((GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES as readonly string[]).includes(countMismatch.kind === "PREPARED_BASIS_MISMATCH" ? countMismatch.reasonCode : ""));
});

void test("DF12: resolution is pure -- frozen inputs are accepted and unchanged, and repeated calls never drift", () => {
  const frozenRequest = Object.freeze(request({ basis: Object.freeze(basis(256)) }));
  const before = JSON.stringify(frozenRequest);
  const first = resolveGeometryTopologyTarget(frozenRequest);
  for (let i = 0; i < 25; i += 1) {
    assert.deepEqual(resolveGeometryTopologyTarget(frozenRequest), first);
  }
  assert.equal(JSON.stringify(frozenRequest), before);
});
