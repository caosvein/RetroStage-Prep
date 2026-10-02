/**
 * RSP-6G-D test group CAT: the SHIPPED calibrated Geometry Policy Catalog V1 (`GEOMETRY_POLICY_CATALOG_V1`).
 *
 * These tests assert STRUCTURE and ORDER, never a calibrated number: that the catalog is valid and complete for the resolver, that every role x relevance x
 * precision-level request resolves, that every emitted number has provenance, and that the monotonicity laws the calibration proved hold on what a request
 * actually resolves to (tier, precision, relevance; UNSPECIFIED never loosens). The numbers themselves are validated against the calibration evidence by the
 * calibration tooling (`tools/geometry-calibration`); the resolver mechanics are exercised over a TEST_ONLY catalog in `geometry-policy-resolver.test.ts`.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  CANDIDATE_LADDER_TIERS,
  GEOMETRY_ASSET_ROLES,
  GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
  GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
  GEOMETRY_POLICY_CATALOG_V1,
  GEOMETRY_POLICY_CATALOG_VERSION,
  GEOMETRY_RELEVANCE_HINTS,
  findGeometryPolicyCatalogInvalidity,
  findGeometryPolicyProvenance,
  findGeometryTargetResolutionPolicyInvalidity,
  listGeometryPolicyProvenance,
  resolveGeometryPolicy,
  type CandidateLadderTier,
  type GeometryAssetRole,
  type GeometryPolicyResolution,
  type GeometryPolicyResolutionRequest,
  type GeometryRelevanceHint,
} from "./index.ts";

const LEVELS = ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const;
const QUANTIZING_LEVELS = ["PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const;
const EXPLICIT_ROLES: readonly GeometryAssetRole[] = ["STATIC_PROP", "ENVIRONMENT_MODULE"];
const EXPLICIT_RELEVANCES: readonly GeometryRelevanceHint[] = ["CLOSE_VIEW", "MID_VIEW", "DISTANT"];
const BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const;
const PREPARED_TRIANGLES = 100_000;
const PRESENCES = [
  { normal: true, texcoordSet0: true },
  { normal: true, texcoordSet0: false },
  { normal: false, texcoordSet0: true },
  { normal: false, texcoordSet0: false },
] as const;

function resolve(role: GeometryAssetRole, relevance: GeometryRelevanceHint, precisionLevel: GeometryPolicyResolutionRequest["precisionLevel"], presence: GeometryPolicyResolutionRequest["attributePresence"] = PRESENCES[0]): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy({ role, relevance, precisionLevel, preparedBounds: BOUNDS, preparedTriangleCount: PREPARED_TRIANGLES, attributePresence: presence }, GEOMETRY_POLICY_CATALOG_V1);
  assert.equal(outcome.kind, "RESOLVED", outcome.kind === "INVALID_REQUEST" ? `${role}/${relevance}/${precisionLevel}: ${outcome.code}: ${outcome.reason}` : "");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

const retentionOf = (resolution: GeometryPolicyResolution, tier: CandidateLadderTier): number => {
  const table = resolution.targetResolutionPolicy.retentionByTier[tier];
  return resolution.relevance === "CLOSE_VIEW" ? table.closeView : resolution.relevance === "MID_VIEW" ? table.midView : resolution.relevance === "DISTANT" ? table.distant : Math.max(table.closeView, table.midView, table.distant);
};

const limitsOf = (resolution: GeometryPolicyResolution, tier: CandidateLadderTier): Readonly<Record<string, number>> => {
  const out: Record<string, number> = {};
  for (const [kind, constraint] of Object.entries(resolution.tiers[tier].gateConstraints)) {
    if (constraint !== undefined) out[kind] = constraint.limit;
  }
  return out;
};

void test("CAT1: the shipped catalog is structurally valid and labelled for the golden subset only", () => {
  assert.equal(findGeometryPolicyCatalogInvalidity(GEOMETRY_POLICY_CATALOG_V1), undefined);
  assert.equal(GEOMETRY_POLICY_CATALOG_V1.catalogVersion, GEOMETRY_POLICY_CATALOG_VERSION);
  assert.equal(GEOMETRY_POLICY_CATALOG_V1.statusLabel, GEOMETRY_POLICY_CATALOG_STATUS_LABEL);
  assert.equal(GEOMETRY_POLICY_CATALOG_V1.statusLabel, "CALIBRATED_ON_RSP6_GEOMETRY_GOLDEN_SUBSET_V1");
  assert.equal(GEOMETRY_POLICY_CATALOG_V1.selectionRuleVersion, GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION);
  assert.match(GEOMETRY_POLICY_CATALOG_V1.evidenceDigest, /^[0-9a-f]{64}$/);
});

void test("CAT2: every entry carries full provenance and the catalog expands to one provenance record per entry", () => {
  const records = listGeometryPolicyProvenance(GEOMETRY_POLICY_CATALOG_V1);
  assert.equal(records.length, GEOMETRY_POLICY_CATALOG_V1.families.reduce((sum, family) => sum + family.entries.length, 0));
  assert.equal(new Set(records.map((record) => record.parameterId)).size, records.length, "parameter ids are unique");
  for (const record of records) {
    assert.equal(record.catalogVersion, GEOMETRY_POLICY_CATALOG_VERSION);
    assert.match(record.measurementDigest, /^[0-9a-f]{64}$/, record.parameterId);
    assert.ok(record.selectionRule.length > 0, record.parameterId);
    assert.ok(record.units.length > 0, record.parameterId);
    if (record.status === "CALIBRATED") assert.ok(record.value !== null, `${record.parameterId}: CALIBRATED needs a value`);
    if (record.value !== null && typeof record.value === "number") assert.ok(Number.isFinite(record.value), `${record.parameterId}: finite`);
    assert.ok(findGeometryPolicyProvenance(GEOMETRY_POLICY_CATALOG_V1, record.parameterId) !== undefined, record.parameterId);
  }
});

void test("CAT3: the full role x relevance x precision-level x attribute-presence matrix resolves, deterministically, with provenance for every emitted number", () => {
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const relevance of GEOMETRY_RELEVANCE_HINTS) {
      for (const level of LEVELS) {
        for (const presence of PRESENCES) {
          const resolution = resolve(role, relevance, level, presence);
          assert.deepEqual(resolution, resolve(role, relevance, level, presence), "deterministic");
          assert.equal(resolution.catalogEvidenceDigest, GEOMETRY_POLICY_CATALOG_V1.evidenceDigest);
          assert.equal(findGeometryTargetResolutionPolicyInvalidity(resolution.targetResolutionPolicy), undefined, `${role}/${relevance}/${level}: DF-1 policy`);
          for (const reference of resolution.numbers) {
            const provenance = findGeometryPolicyProvenance(GEOMETRY_POLICY_CATALOG_V1, reference.parameterId);
            assert.ok(provenance !== undefined, `${role}/${relevance}/${level}: no provenance for ${reference.parameterId}`);
            assert.equal(provenance.value, reference.value);
          }
        }
      }
    }
  }
});

void test("CAT4: the catalog never resolves an unknown role or relevance (no HERO_PROP, no inference)", () => {
  for (const role of ["HERO_PROP", "CHARACTER", "static_prop", ""]) {
    const outcome = resolveGeometryPolicy({ role: role as GeometryAssetRole, relevance: "MID_VIEW", precisionLevel: "PRECISION_NONE", preparedBounds: BOUNDS, preparedTriangleCount: PREPARED_TRIANGLES, attributePresence: PRESENCES[0] }, GEOMETRY_POLICY_CATALOG_V1);
    assert.equal(outcome.kind, "INVALID_REQUEST", role);
  }
  for (const relevance of ["HERO", "FAR", ""]) {
    const outcome = resolveGeometryPolicy({ role: "STATIC_PROP", relevance: relevance as GeometryRelevanceHint, precisionLevel: "PRECISION_NONE", preparedBounds: BOUNDS, preparedTriangleCount: PREPARED_TRIANGLES, attributePresence: PRESENCES[0] }, GEOMETRY_POLICY_CATALOG_V1);
    assert.equal(outcome.kind, "INVALID_REQUEST", relevance);
  }
});

void test("CAT5: tier monotonicity holds on every resolution (a more aggressive tier never retains more, never tightens a limit)", () => {
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const relevance of GEOMETRY_RELEVANCE_HINTS) {
      for (const level of LEVELS) {
        const resolution = resolve(role, relevance, level);
        const [conservative, balanced, aggressive] = CANDIDATE_LADDER_TIERS;
        assert.ok(conservative !== undefined && balanced !== undefined && aggressive !== undefined);
        const label = `${role}/${relevance}/${level}`;
        assert.ok(retentionOf(resolution, conservative) >= retentionOf(resolution, balanced), `${label}: retention Conservative >= Balanced`);
        assert.ok(retentionOf(resolution, balanced) >= retentionOf(resolution, aggressive), `${label}: retention Balanced >= Aggressive`);
        assert.ok(resolution.tiers[conservative].targetError <= resolution.tiers[balanced].targetError, `${label}: targetError Conservative <= Balanced`);
        assert.ok(resolution.tiers[balanced].targetError <= resolution.tiers[aggressive].targetError, `${label}: targetError Balanced <= Aggressive`);
        const c = limitsOf(resolution, conservative);
        const b = limitsOf(resolution, balanced);
        const a = limitsOf(resolution, aggressive);
        assert.deepEqual(Object.keys(c).sort(), Object.keys(b).sort(), `${label}: the same gate kinds in every tier`);
        assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort(), `${label}: the same gate kinds in every tier`);
        for (const kind of Object.keys(c)) {
          assert.ok((c[kind] ?? 0) <= (b[kind] ?? 0), `${label}: ${kind} limit Conservative <= Balanced`);
          assert.ok((b[kind] ?? 0) <= (a[kind] ?? 0), `${label}: ${kind} limit Balanced <= Aggressive`);
        }
      }
    }
  }
});

void test("CAT6: precision monotonicity holds on every resolution (a coarser level never quantizes finer; NONE is the finest)", () => {
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const relevance of GEOMETRY_RELEVANCE_HINTS) {
      const steps = LEVELS.map((level) => resolve(role, relevance, level).precision);
      // POSITION: NONE (no quantization) is finer than any step; steps never shrink as the level coarsens.
      let previousStep = 0;
      for (const [index, precision] of steps.entries()) {
        const step = precision.position.policy === "QUANTIZE" ? precision.position.step : 0;
        if (precision.position.policy === "NONE") assert.equal(previousStep, 0, `${role}/${relevance}: position ${LEVELS[index] ?? ""} is NONE after a quantizing finer level`);
        assert.ok(step >= previousStep, `${role}/${relevance}: position step ${LEVELS[index] ?? ""} never finer than the previous level`);
        previousStep = step;
      }
      // NORMAL: more levels = finer; NONE is the finest.
      let previousLevels = Infinity;
      for (const [index, precision] of steps.entries()) {
        const levels = precision.normal.policy === "QUANTIZE" ? precision.normal.levels : Infinity;
        assert.ok(levels <= previousLevels, `${role}/${relevance}: NORMAL levels ${LEVELS[index] ?? ""} never finer than the previous level`);
        previousLevels = levels;
      }
      // TEXCOORD: smaller step = finer; NONE is the finest.
      let previousTexcoord = 0;
      for (const [index, precision] of steps.entries()) {
        const step = precision.texcoord.policy === "QUANTIZE" ? precision.texcoord.step : 0;
        if (precision.texcoord.policy === "NONE") assert.equal(previousTexcoord, 0, `${role}/${relevance}: TEXCOORD ${LEVELS[index] ?? ""} is NONE after a quantizing finer level`);
        assert.ok(step >= previousTexcoord, `${role}/${relevance}: TEXCOORD step ${LEVELS[index] ?? ""} never finer than the previous level`);
        previousTexcoord = step;
      }
    }
  }
  assert.equal(resolve("STATIC_PROP", "MID_VIEW", "PRECISION_NONE").precision.requestsQuantization, false);
});

void test("CAT7: relevance monotonicity holds (a closer view never retains less, never loosens a limit, never uses a smaller raster)", () => {
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const tier of CANDIDATE_LADDER_TIERS) {
      for (const level of LEVELS) {
        const close = resolve(role, "CLOSE_VIEW", level);
        const mid = resolve(role, "MID_VIEW", level);
        const distant = resolve(role, "DISTANT", level);
        const label = `${role}/${tier}/${level}`;
        assert.ok(retentionOf(close, tier) >= retentionOf(mid, tier), `${label}: retention CLOSE >= MID`);
        assert.ok(retentionOf(mid, tier) >= retentionOf(distant, tier), `${label}: retention MID >= DISTANT`);
        assert.ok(close.tiers[tier].targetError <= mid.tiers[tier].targetError && mid.tiers[tier].targetError <= distant.tiers[tier].targetError, `${label}: targetError CLOSE <= MID <= DISTANT`);
        const lc = limitsOf(close, tier);
        const lm = limitsOf(mid, tier);
        const ld = limitsOf(distant, tier);
        for (const kind of Object.keys(lc)) {
          assert.ok((lc[kind] ?? 0) <= (lm[kind] ?? 0), `${label}: ${kind} limit CLOSE <= MID`);
          assert.ok((lm[kind] ?? 0) <= (ld[kind] ?? 0), `${label}: ${kind} limit MID <= DISTANT`);
        }
      }
    }
    const raster = resolve(role, "MID_VIEW", "PRECISION_NONE").rasterPolicy;
    assert.ok(raster.closeView.width >= raster.midView.width && raster.midView.width >= raster.distant.width, `${role}: a closer view never uses a smaller raster (width)`);
    assert.ok(raster.closeView.height >= raster.midView.height && raster.midView.height >= raster.distant.height, `${role}: a closer view never uses a smaller raster (height)`);
  }
});

void test("CAT8: UNSPECIFIED never loosens (relevance and role): it retains at least, and limits at most, what every explicit reading does", () => {
  for (const role of EXPLICIT_ROLES) {
    for (const tier of CANDIDATE_LADDER_TIERS) {
      for (const level of LEVELS) {
        const unspecified = resolve(role, "UNSPECIFIED", level);
        const explicit = EXPLICIT_RELEVANCES.map((relevance) => resolve(role, relevance, level));
        const label = `${role}/${tier}/${level}`;
        for (const reading of explicit) {
          assert.ok(retentionOf(unspecified, tier) >= retentionOf(reading, tier), `${label}: UNSPECIFIED retention >= ${reading.relevance}`);
          assert.ok(unspecified.tiers[tier].targetError <= reading.tiers[tier].targetError, `${label}: UNSPECIFIED targetError <= ${reading.relevance}`);
          const lu = limitsOf(unspecified, tier);
          const le = limitsOf(reading, tier);
          for (const kind of Object.keys(lu)) assert.ok((lu[kind] ?? 0) <= (le[kind] ?? 0), `${label}: ${kind} limit UNSPECIFIED <= ${reading.relevance}`);
        }
      }
    }
  }
  // The UNSPECIFIED raster edge entry is never smaller than the largest explicit one (the rig resolves UNSPECIFIED to the componentwise maximum).
  const edge = (relevance: GeometryRelevanceHint): number => {
    const record = findGeometryPolicyProvenance(GEOMETRY_POLICY_CATALOG_V1, `rsp6g.geometry.rasterEdge.${relevance}`);
    assert.ok(record !== undefined && typeof record.value === "number", `rasterEdge.${relevance}`);
    return record.value;
  };
  assert.ok(edge("UNSPECIFIED") >= Math.max(edge("CLOSE_VIEW"), edge("MID_VIEW"), edge("DISTANT")), "the UNSPECIFIED raster edge is at least the largest explicit one");
  for (const relevance of GEOMETRY_RELEVANCE_HINTS) {
    for (const tier of CANDIDATE_LADDER_TIERS) {
      for (const level of LEVELS) {
        const unspecified = resolve("UNSPECIFIED", relevance, level);
        const label = `UNSPECIFIED-role/${relevance}/${tier}/${level}`;
        for (const role of EXPLICIT_ROLES) {
          const reading = resolve(role, relevance, level);
          assert.ok(retentionOf(unspecified, tier) >= retentionOf(reading, tier), `${label}: retention >= ${role}`);
          assert.ok(unspecified.tiers[tier].targetError <= reading.tiers[tier].targetError, `${label}: targetError <= ${role}`);
          const lu = limitsOf(unspecified, tier);
          const le = limitsOf(reading, tier);
          for (const kind of Object.keys(lu)) assert.ok((lu[kind] ?? 0) <= (le[kind] ?? 0), `${label}: ${kind} limit <= ${role}`);
        }
      }
    }
  }
});

void test("CAT9: precision-dependent gates exist exactly when the attribute is quantized and present (no gate for an absent or unquantized attribute)", () => {
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const level of QUANTIZING_LEVELS) {
      for (const presence of PRESENCES) {
        const resolution = resolve(role, "MID_VIEW", level, presence);
        for (const tier of CANDIDATE_LADDER_TIERS) {
          const constraints = resolution.tiers[tier].gateConstraints;
          const normalQuantized = resolution.precision.normal.policy === "QUANTIZE";
          const texcoordQuantized = resolution.precision.texcoord.policy === "QUANTIZE";
          assert.equal(constraints.NORMAL_QUANTIZATION_DEVIATION !== undefined, normalQuantized, `${role}/${level}: NORMAL gate iff NORMAL is quantized`);
          assert.equal(constraints.INTRODUCED_UV_DEGENERACY !== undefined, texcoordQuantized, `${role}/${level}: UV-degeneracy gate iff TEXCOORD is quantized`);
          if (!presence.normal) assert.equal(normalQuantized, false);
          if (!presence.texcoordSet0) assert.equal(texcoordQuantized, false);
        }
      }
    }
  }
});

void test("CAT10: the incomplete-evidence action is fail-closed and the violation disposition is review-class in every resolution", () => {
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const relevance of GEOMETRY_RELEVANCE_HINTS) {
      const resolution = resolve(role, relevance, "PRECISION_MEDIUM");
      assert.ok(["REVIEW_REQUIRED", "UNSAFE_TO_AUTO_TRANSLATE", "BLOCKED"].includes(resolution.incompleteEvidenceAction), `${role}/${relevance}`);
      assert.equal(resolution.onViolation, "REVIEW_REQUIRED");
    }
  }
});

void test("CAT11: the catalog names no aesthetic profile, creator-facing default or recommendation", () => {
  const text = JSON.stringify(GEOMETRY_POLICY_CATALOG_V1).toLowerCase();
  for (const forbidden of ["brutalist", "psx", "ps1", "ps2", "early-ps", "survival horror", "recommended", "best tier", "default tier", "candidatedisposition"]) {
    assert.ok(!text.includes(forbidden), `the catalog mentions "${forbidden}"`);
  }
});

void test("CAT12: no orphan number -- a MEASURED cell names the fixtures it was measured on, and every other cell names the rule or donor it was derived from", () => {
  const records = listGeometryPolicyProvenance(GEOMETRY_POLICY_CATALOG_V1);
  assert.ok(records.length > 0);
  for (const record of records) {
    for (const fixtureId of record.fixtureIds) assert.ok(fixtureId.length > 0, `${record.parameterId}: empty fixture id`);
    if (record.derivation === "MEASURED") {
      assert.ok(record.fixtureIds.length > 0, `${record.parameterId}: a MEASURED cell has no evidence reference (no fixture set)`);
    } else {
      const namesFixtures = record.fixtureIds.length > 0;
      const namesRuleOrDonor = record.limitation !== null && record.limitation.length > 0;
      const existingProductConstant = record.derivation === "DIRECT" && record.status === "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" && record.measurementDigest.length > 0;
      assert.ok(namesFixtures || namesRuleOrDonor || existingProductConstant, `${record.parameterId}: a ${record.derivation} cell names neither fixtures, a rule or donor, nor an existing product constant under a measurement digest`);
    }
  }
});
