/**
 * RSP-6G-D test group R: the pure policy resolver and the catalog structure
 * checks, over a TEST_ONLY synthetic catalog.
 *
 * Every number below is a clearly labelled `TEST_ONLY_` value that exists only
 * to exercise the mechanics: it is NOT a calibrated product number, and no test
 * here depends on the shipped catalog's values (those are validated by the
 * calibration tooling against the calibration evidence).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  GOLDEN_FULL_INDICES,
  GOLDEN_POSITIONS,
  GOLDEN_PROVEN_EDGES,
  GOLDEN_SEAM_INTENT,
  GOLDEN_VIEW_FRONT,
  GOLDEN_VIEW_UNRENDERABLE,
  goldenBaseInput,
} from "./geometry-preservation-golden-fixtures.ts";
import { IDENTITY_MATRIX, trsToMat4 } from "./matrix-utils.ts";
import {
  CANDIDATE_LADDER_TIERS,
  GEOMETRY_ASSET_ROLES,
  GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
  GEOMETRY_INFORMATION_BUDGET_EVIDENCE_AVAILABILITIES,
  GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS,
  GEOMETRY_INFORMATION_BUDGET_VERSION,
  GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
  GEOMETRY_POLICY_CATALOG_VERSION,
  GEOMETRY_POLICY_RESOLVER_VERSION,
  GEOMETRY_RELEVANCE_HINTS,
  buildFullCoverageGatePolicy,
  buildGeometryInformationBudgetMaterialBoundaryChannel,
  buildGeometryInformationBudgetRecord,
  buildGeometryInformationBudgetSilhouetteChannel,
  buildMeshLocalPrecisionScaleEvidence,
  evaluateGeometryCandidatePreservation,
  findGeometryPolicyCatalogInvalidity,
  findGeometryPolicyProvenance,
  findGeometryTargetResolutionPolicyInvalidity,
  findRequiredGateCoverageKinds,
  geometryPolicyParameterId as pid,
  listGeometryPolicyProvenance,
  resolveGeometryAbsoluteCountLimit,
  resolveGeometryAbsolutePositionStep,
  resolveGeometryPolicy,
  resolveGeometryTopologyTarget,
  type CandidateLadderTier,
  type GeometryAssetRole,
  type GeometryCandidatePreservationEvaluation,
  type GeometryInformationBudgetChannel,
  type GeometryInformationBudgetMaterialFacts,
  type GeometryInformationBudgetRecord,
  type GeometryInformationBudgetSilhouetteFacts,
  type GeometryMeshLocalPrecisionScaleEvidence,
  type GeometryOccurrenceTransform,
  type GeometryPolicyCalibrationStatus,
  type GeometryPolicyCatalog,
  type GeometryPolicyCatalogEntry,
  type GeometryPolicyCatalogFamily,
  type GeometryPolicyDerivation,
  type GeometryPolicyResolution,
  type GeometryPolicyResolutionRequest,
  type GeometryPolicyValue,
  type GeometryRelevanceHint,
  type GeometryResolvedPositionPolicy,
  type GeometryTargetResolutionRecord,
} from "./index.ts";

const ROLES: readonly GeometryAssetRole[] = GEOMETRY_ASSET_ROLES;
const RELEVANCES: readonly GeometryRelevanceHint[] = GEOMETRY_RELEVANCE_HINTS;
const EXPLICIT: readonly GeometryRelevanceHint[] = ["CLOSE_VIEW", "MID_VIEW", "DISTANT"];
const LEVELS = ["PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const;
const BASE_KINDS = ["SILHOUETTE_XOR_OVER_UNION", "LOST_SILHOUETTE_RATIO", "THIN_REGION_COMPONENTS", "MISSING_UV_SEAM_EDGES", "MISSING_MATERIAL_BOUNDARY_EDGES", "INTRODUCED_DEGENERACY", "COLLAPSED_PROTECTED_EDGES"] as const;
/** Kinds whose stored limit is a rate over the prepared triangle count; the thin-component kind is stored as an absolute count (PA-6) and passes through. */
const COUNT_KINDS = new Set<string>(["MISSING_UV_SEAM_EDGES", "MISSING_MATERIAL_BOUNDARY_EDGES", "INTRODUCED_DEGENERACY", "COLLAPSED_PROTECTED_EDGES"]);
const THIN_KIND = "THIN_REGION_COMPONENTS";

// ---------------------------------------------------------------------------
// TEST_ONLY catalog builder
// ---------------------------------------------------------------------------

const TEST_ONLY_RETENTION: Readonly<Record<CandidateLadderTier, readonly [number, number, number]>> = {
  Conservative: [0.9, 0.8, 0.6],
  Balanced: [0.6, 0.5, 0.4],
  Aggressive: [0.3, 0.25, 0.1],
};
const TEST_ONLY_TARGET_ERROR: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 0.01, Balanced: 0.05, Aggressive: 0.2 };
const TEST_ONLY_RATIO_LIMIT: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 0.02, Balanced: 0.05, Aggressive: 0.1 };
const TEST_ONLY_RATE_LIMIT: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 0.001, Balanced: 0.004, Aggressive: 0.016 };
const TEST_ONLY_THIN_COUNT_LIMIT: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 1, Balanced: 2, Aggressive: 4 };
const TEST_ONLY_POSITION_FRACTION = { PRECISION_HIGH: 0.001, PRECISION_MEDIUM: 0.004, PRECISION_COARSE: 0.016 } as const;
const TEST_ONLY_NORMAL_LEVELS = { PRECISION_HIGH: 64, PRECISION_MEDIUM: 16, PRECISION_COARSE: 4 } as const;
const TEST_ONLY_TEXCOORD_STEP = { PRECISION_HIGH: 0.001, PRECISION_MEDIUM: 0.004, PRECISION_COARSE: 0.016 } as const;
const TEST_ONLY_RASTER = { CLOSE_VIEW: 96, MID_VIEW: 64, DISTANT: 32, UNSPECIFIED: 96 } as const;
const TIER_OF_LEVEL = { PRECISION_HIGH: "Conservative", PRECISION_MEDIUM: "Balanced", PRECISION_COARSE: "Aggressive" } as const;

interface EntrySpec {
  readonly id: string;
  readonly role?: GeometryAssetRole | null;
  readonly relevance?: GeometryRelevanceHint | null;
  readonly context?: string | null;
  readonly value: GeometryPolicyValue;
  readonly status?: GeometryPolicyCalibrationStatus;
  readonly derivation?: GeometryPolicyDerivation;
}

function makeEntry(spec: EntrySpec): GeometryPolicyCatalogEntry {
  return {
    parameterId: spec.id,
    role: spec.role ?? null,
    relevance: spec.relevance ?? null,
    context: spec.context ?? null,
    value: spec.value,
    status: spec.status ?? "CALIBRATED",
    derivation: spec.derivation ?? "MEASURED",
    fixtureSetId: "fs-test",
    bindingFixtureSetId: "fs-binding",
    selectedCandidate: spec.value,
    limitation: null,
  };
}

function family(key: string, units: string, entries: readonly GeometryPolicyCatalogEntry[]): GeometryPolicyCatalogFamily {
  return { family: key, units, selectionRule: `${GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION}#test-only`, measurementDigest: `digest-${key}`, gridId: "grid-test", entries };
}

type CatalogOverrides = Readonly<Record<string, Partial<EntrySpec> & { readonly drop?: true }>>;

/** Builds a complete TEST_ONLY catalog; `overrides` (keyed by parameterId) replace or drop single entries. */
function buildTestOnlyCatalog(overrides: CatalogOverrides = {}): GeometryPolicyCatalog {
  const byFamily = new Map<string, { units: string; entries: GeometryPolicyCatalogEntry[] }>();
  const push = (familyKey: string, units: string, spec: EntrySpec): void => {
    const override = overrides[spec.id];
    if (override?.drop === true) return;
    const bucket = byFamily.get(familyKey) ?? { units, entries: [] };
    bucket.entries.push(makeEntry({ ...spec, ...(override ?? {}) }));
    byFamily.set(familyKey, bucket);
  };

  for (const relevance of RELEVANCES) push("rasterEdge", "PIXELS_SQUARE_EDGE", { id: pid("rasterEdge", relevance), relevance, value: TEST_ONLY_RASTER[relevance] });
  push("thinPartPolicy.thinRegionMaxDistancePixels", "PIXELS", { id: pid("thinPartPolicy.thinRegionMaxDistancePixels"), value: 2 });
  push("thinPartPolicy.minimumLostThinPixelsToFlag", "PIXELS", { id: pid("thinPartPolicy.minimumLostThinPixelsToFlag"), value: 2 });
  push("preservationIntent.mode", "ENUM", { id: pid("preservationIntent.mode"), value: "BASELINE", derivation: "DIRECT" });
  push("preservationIntent.protectPrimitiveBorders", "BOOLEAN", { id: pid("preservationIntent.protectPrimitiveBorders"), value: false, derivation: "DIRECT" });
  push("preservationIntent.protectUvSeams", "BOOLEAN", { id: pid("preservationIntent.protectUvSeams"), value: true, derivation: "DIRECT" });
  push("preservationIntent.fallback", "ENUM", { id: pid("preservationIntent.fallback"), value: "NONE", derivation: "DIRECT" });
  push("gatePolicy.onViolation", "ENUM", { id: pid("gatePolicy.onViolation"), value: "REVIEW_REQUIRED", derivation: "DECLARED_NOT_CALIBRATED", status: "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" });
  push("gatePolicy.incompleteEvidenceAction", "ENUM", { id: pid("gatePolicy.incompleteEvidenceAction"), value: "REVIEW_REQUIRED", derivation: "DECLARED_NOT_CALIBRATED", status: "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" });

  for (const role of ROLES) {
    for (const [tierIndex, tier] of CANDIDATE_LADDER_TIERS.entries()) {
      for (const relevance of RELEVANCES) {
        const base = { role, relevance, context: tier } as const;
        const retention = relevance === "UNSPECIFIED" ? TEST_ONLY_RETENTION[tier][0] : TEST_ONLY_RETENTION[tier][EXPLICIT.indexOf(relevance)] ?? 0;
        push("retention", "FRACTION_OF_PREPARED_TRIANGLES", { ...base, id: pid("retention", role, tier, relevance), value: retention });
        push("targetError", "RELATIVE_TO_MESH_EXTENT", { ...base, id: pid("targetError", role, tier, relevance), value: TEST_ONLY_TARGET_ERROR[tier] });
        for (const kind of BASE_KINDS) {
          const units = kind === THIN_KIND ? "COUNT_ABSOLUTE" : COUNT_KINDS.has(kind) ? "COUNT_RATE_PER_PREPARED_TRIANGLE" : "RATIO";
          const value = kind === THIN_KIND ? TEST_ONLY_THIN_COUNT_LIMIT[tier] : COUNT_KINDS.has(kind) ? TEST_ONLY_RATE_LIMIT[tier] : TEST_ONLY_RATIO_LIMIT[tier];
          push(`gateLimit.${kind}`, units, { ...base, id: pid(`gateLimit.${kind}`, role, tier, relevance), value });
        }
      }
      void tierIndex;
    }
    for (const level of LEVELS) {
      for (const relevance of RELEVANCES) {
        const base = { role, relevance, context: level } as const;
        push("precision.POSITION", "FRACTION_OF_BOUNDS_DIAGONAL", { ...base, id: pid("precision.POSITION", role, level, relevance), value: TEST_ONLY_POSITION_FRACTION[level] });
        push("precision.NORMAL", "OCTAHEDRAL_LEVELS", { ...base, id: pid("precision.NORMAL", role, level, relevance), value: TEST_ONLY_NORMAL_LEVELS[level] });
        push("precision.TEXCOORD", "UV_STEP", { ...base, id: pid("precision.TEXCOORD", role, level, relevance), value: TEST_ONLY_TEXCOORD_STEP[level] });
        push("gateLimit.NORMAL_QUANTIZATION_DEVIATION", "RADIANS", { ...base, id: pid("gateLimit.NORMAL_QUANTIZATION_DEVIATION", role, level, relevance), value: TEST_ONLY_RATIO_LIMIT[TIER_OF_LEVEL[level]] });
        push("gateLimit.INTRODUCED_UV_DEGENERACY", "COUNT", { ...base, id: pid("gateLimit.INTRODUCED_UV_DEGENERACY", role, level, relevance), value: 0 });
      }
    }
  }
  return {
    catalogVersion: GEOMETRY_POLICY_CATALOG_VERSION,
    statusLabel: GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
    selectionRuleVersion: GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
    protocolVersion: "test-only-protocol",
    gridVersion: "test-only-grid",
    evidenceDigest: "test-only-evidence-digest",
    grids: { "grid-test": [1, 2, 3] },
    fixtureSets: { "fs-test": ["TEST-fixture-a", "TEST-fixture-b"], "fs-binding": ["TEST-fixture-a"] },
    families: [...byFamily.entries()].map(([key, bucket]) => family(key, bucket.units, bucket.entries)),
  };
}

const BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const; // diagonal 7
const DIAGONAL = 7;
const FULL_PRESENCE = { normal: true, texcoordSet0: true } as const;

function request(overrides: Partial<GeometryPolicyResolutionRequest> = {}): GeometryPolicyResolutionRequest {
  return { role: "STATIC_PROP", relevance: "MID_VIEW", precisionLevel: "PRECISION_MEDIUM", preparedBounds: BOUNDS, preparedTriangleCount: 1000, attributePresence: FULL_PRESENCE, ...overrides };
}

function mustResolve(req: GeometryPolicyResolutionRequest, catalog: GeometryPolicyCatalog): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy(req, catalog);
  assert.equal(outcome.kind, "RESOLVED", outcome.kind === "INVALID_REQUEST" ? `${outcome.code}: ${outcome.reason}` : "");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

const CATALOG = buildTestOnlyCatalog();

// ---------------------------------------------------------------------------
// structure
// ---------------------------------------------------------------------------

void test("R1: the TEST_ONLY catalog is structurally valid and its provenance expands completely", () => {
  assert.equal(findGeometryPolicyCatalogInvalidity(CATALOG), undefined);
  const records = listGeometryPolicyProvenance(CATALOG);
  assert.equal(records.length, CATALOG.families.reduce((sum, f) => sum + f.entries.length, 0));
  const first = records[0];
  assert.ok(first !== undefined);
  assert.equal(first.catalogVersion, GEOMETRY_POLICY_CATALOG_VERSION);
  assert.deepEqual(first.fixtureIds, ["TEST-fixture-a", "TEST-fixture-b"]);
  assert.deepEqual(first.bindingFixtureIds, ["TEST-fixture-a"]);
  assert.deepEqual(first.testedCandidateValues, [1, 2, 3]);
  assert.ok(first.selectionRule.startsWith(GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION));
  assert.ok(first.measurementDigest.length > 0);
  assert.equal(findGeometryPolicyProvenance(CATALOG, "rsp6g.geometry.nope"), undefined);
});

void test("R2: structural invalidity is named (duplicate id, CALIBRATED without a value, unknown grid / fixture set, wrong version)", () => {
  const dup = buildTestOnlyCatalog();
  const firstFamily = dup.families[0];
  assert.ok(firstFamily !== undefined);
  const dupEntry = firstFamily.entries[0];
  assert.ok(dupEntry !== undefined);
  assert.match(findGeometryPolicyCatalogInvalidity({ ...dup, families: [{ ...firstFamily, entries: [...firstFamily.entries, dupEntry] }, ...dup.families.slice(1)] }) ?? "", /duplicate parameterId/);

  const noValue = buildTestOnlyCatalog({ [pid("rasterEdge", "CLOSE_VIEW")]: { value: null } });
  assert.match(findGeometryPolicyCatalogInvalidity(noValue) ?? "", /CALIBRATED but carries no value/);

  const badGrid = buildTestOnlyCatalog();
  assert.match(findGeometryPolicyCatalogInvalidity({ ...badGrid, grids: {} }) ?? "", /unknown grid/);
  assert.match(findGeometryPolicyCatalogInvalidity({ ...badGrid, fixtureSets: {} }) ?? "", /unknown fixture set/);
  assert.match(findGeometryPolicyCatalogInvalidity({ ...badGrid, catalogVersion: "rsp6g.geometryPolicyCatalog.v0" as typeof GEOMETRY_POLICY_CATALOG_VERSION }) ?? "", /catalogVersion/);
  assert.match(findGeometryPolicyCatalogInvalidity({ ...badGrid, evidenceDigest: "" }) ?? "", /evidenceDigest/);
});

// ---------------------------------------------------------------------------
// resolution
// ---------------------------------------------------------------------------

void test("R3: resolution is deterministic, deep-frozen and carries the resolver / catalog provenance", () => {
  const a = mustResolve(request(), CATALOG);
  const b = mustResolve(request(), CATALOG);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.tiers) && Object.isFrozen(a.tiers.Balanced.gateConstraints) && Object.isFrozen(a.precision));
  assert.equal(a.resolverVersion, GEOMETRY_POLICY_RESOLVER_VERSION);
  assert.equal(a.catalogVersion, GEOMETRY_POLICY_CATALOG_VERSION);
  assert.equal(a.catalogStatusLabel, GEOMETRY_POLICY_CATALOG_STATUS_LABEL);
  assert.equal(a.catalogEvidenceDigest, "test-only-evidence-digest");
});

void test("R4: the full role x relevance x precision-level matrix resolves, and every emitted number has provenance in the catalog", () => {
  for (const role of ROLES) {
    for (const relevance of RELEVANCES) {
      for (const precisionLevel of ["PRECISION_NONE", ...LEVELS] as const) {
        const resolution = mustResolve(request({ role, relevance, precisionLevel }), CATALOG);
        assert.equal(resolution.role, role);
        assert.equal(resolution.relevance, relevance);
        assert.equal(resolution.precisionLevel, precisionLevel);
        for (const reference of resolution.numbers) {
          const provenance = findGeometryPolicyProvenance(CATALOG, reference.parameterId);
          assert.ok(provenance !== undefined, `no provenance for ${reference.parameterId}`);
          assert.equal(provenance.value, reference.value);
          assert.equal(provenance.status, reference.status);
          assert.equal(provenance.derivation, reference.derivation);
        }
        assert.equal(new Set(resolution.numbers.map((r) => r.parameterId)).size, resolution.numbers.length, "references are unique");
      }
    }
  }
});

void test("R5: role and relevance are validated against the closed vocabularies (no HERO_PROP, no unknown strings, no inference)", () => {
  for (const role of ["HERO_PROP", "static_prop", "", "CHARACTER"]) {
    const outcome = resolveGeometryPolicy(request({ role: role as GeometryAssetRole }), CATALOG);
    assert.equal(outcome.kind, "INVALID_REQUEST");
    if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, "INVALID_ROLE");
  }
  for (const relevance of ["NEAR", "close_view", "HERO_VIEW"]) {
    const outcome = resolveGeometryPolicy(request({ relevance: relevance as GeometryRelevanceHint }), CATALOG);
    assert.equal(outcome.kind, "INVALID_REQUEST");
    if (outcome.kind === "INVALID_REQUEST") assert.equal(outcome.code, "INVALID_RELEVANCE");
  }
  const badLevel = resolveGeometryPolicy(request({ precisionLevel: "PRECISION_ULTRA" as never }), CATALOG);
  assert.equal(badLevel.kind === "INVALID_REQUEST" ? badLevel.code : badLevel.kind, "INVALID_PRECISION_LEVEL");
});

void test("R6: request inputs are validated (bounds, prepared triangle count, attribute presence)", () => {
  const codeOf = (overrides: Partial<GeometryPolicyResolutionRequest>): string => {
    const outcome = resolveGeometryPolicy(request(overrides), CATALOG);
    return outcome.kind === "INVALID_REQUEST" ? outcome.code : outcome.kind;
  };
  assert.equal(codeOf({ preparedBounds: { min: [0, 0, 0], max: [0, 0, 0] } }), "INVALID_BOUNDS");
  assert.equal(codeOf({ preparedBounds: { min: [0, 0, 0], max: [Number.NaN, 1, 1] } }), "INVALID_BOUNDS");
  assert.equal(codeOf({ preparedBounds: { min: [2, 0, 0], max: [1, 1, 1] } }), "INVALID_BOUNDS");
  assert.equal(codeOf({ preparedTriangleCount: 0 }), "INVALID_PREPARED_TRIANGLE_COUNT");
  assert.equal(codeOf({ preparedTriangleCount: 10.5 }), "INVALID_PREPARED_TRIANGLE_COUNT");
  assert.equal(codeOf({ attributePresence: { normal: true } as never }), "INVALID_ATTRIBUTE_PRESENCE");
});

void test("R7: absolute numbers use the documented arithmetic (position step from the diagonal; count limits from a rate over the prepared triangles)", () => {
  assert.equal(resolveGeometryAbsolutePositionStep(DIAGONAL, 0.004), Number((DIAGONAL * 0.004).toPrecision(9)));
  assert.equal(resolveGeometryAbsoluteCountLimit(0, 1000), 0);
  assert.equal(resolveGeometryAbsoluteCountLimit(0.004, 1000), 4);
  assert.equal(resolveGeometryAbsoluteCountLimit(0.004, 1001), 5);
  assert.equal(resolveGeometryAbsoluteCountLimit(0.0001, 10), 1);

  const resolution = mustResolve(request({ preparedTriangleCount: 1001 }), CATALOG);
  assert.deepEqual(resolution.precision.position, { policy: "QUANTIZE", step: Number((DIAGONAL * TEST_ONLY_POSITION_FRACTION.PRECISION_MEDIUM).toPrecision(9)) });
  assert.deepEqual(resolution.precision.normal, { policy: "QUANTIZE", levels: 16 });
  assert.deepEqual(resolution.precision.texcoord, { policy: "QUANTIZE", step: 0.004, sets: [0] });
  assert.equal(resolution.precision.geometryPrecisionIntent, "PRECISION_MEDIUM");
  assert.equal(resolution.precision.requestsQuantization, true);
  for (const tier of CANDIDATE_LADDER_TIERS) {
    const tierPolicy = resolution.tiers[tier];
    assert.equal(tierPolicy.targetError, TEST_ONLY_TARGET_ERROR[tier]);
    for (const kind of BASE_KINDS) {
      const constraint = tierPolicy.gateConstraints[kind];
      assert.ok(constraint !== undefined);
      const expected = kind === THIN_KIND ? TEST_ONLY_THIN_COUNT_LIMIT[tier] : COUNT_KINDS.has(kind) ? resolveGeometryAbsoluteCountLimit(TEST_ONLY_RATE_LIMIT[tier], 1001) : TEST_ONLY_RATIO_LIMIT[tier];
      assert.equal(constraint.limit, expected, `${kind}: the thin-component limit is an absolute count that does not scale with the triangle count`);
      assert.equal(constraint.onViolation, "REVIEW_REQUIRED");
    }
    assert.equal(tierPolicy.gateConstraints.NORMAL_QUANTIZATION_DEVIATION?.limit, TEST_ONLY_RATIO_LIMIT.Balanced);
    assert.equal(tierPolicy.gateConstraints.INTRODUCED_UV_DEGENERACY?.limit, 0);
  }
  const large = mustResolve(request({ preparedTriangleCount: 1_000_001 }), CATALOG);
  for (const tier of CANDIDATE_LADDER_TIERS) {
    assert.equal(large.tiers[tier].gateConstraints.THIN_REGION_COMPONENTS?.limit, TEST_ONLY_THIN_COUNT_LIMIT[tier], "the thin-component limit is independent of the prepared triangle count");
    assert.equal(large.tiers[tier].gateConstraints.MISSING_UV_SEAM_EDGES?.limit, resolveGeometryAbsoluteCountLimit(TEST_ONLY_RATE_LIMIT[tier], 1_000_001), "a rate kind still scales with it");
  }
});

void test("R8: PRECISION_NONE asks for no quantization and looks no precision cell up", () => {
  const resolution = mustResolve(request({ precisionLevel: "PRECISION_NONE" }), CATALOG);
  assert.deepEqual(resolution.precision, { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" }, normal: { policy: "NONE" }, texcoord: { policy: "NONE" }, requestsQuantization: false });
  assert.equal(resolution.numbers.some((reference) => reference.parameterId.includes(".precision.")), false);
  for (const tier of CANDIDATE_LADDER_TIERS) {
    assert.equal(resolution.tiers[tier].gateConstraints.NORMAL_QUANTIZATION_DEVIATION, undefined);
    assert.equal(resolution.tiers[tier].gateConstraints.INTRODUCED_UV_DEGENERACY, undefined);
    assert.deepEqual(resolution.tiers[tier].attributeQuantizationRequested, { normal: false, texcoord: false });
  }
});

void test("R9: a NONE catalog cell resolves to NONE (never to a default), and an absent attribute is never quantized or gated", () => {
  const level = "PRECISION_COARSE";
  const catalog = buildTestOnlyCatalog({
    [pid("precision.POSITION", "STATIC_PROP", level, "MID_VIEW")]: { value: null, status: "NONE_WITH_EVIDENCE" },
    [pid("precision.NORMAL", "STATIC_PROP", level, "MID_VIEW")]: { value: null, status: "NONE_WITH_EVIDENCE" },
    [pid("precision.TEXCOORD", "STATIC_PROP", level, "MID_VIEW")]: { value: null, status: "NONE_WITH_EVIDENCE" },
  });
  const resolution = mustResolve(request({ precisionLevel: level }), catalog);
  assert.deepEqual(resolution.precision.position, { policy: "NONE" });
  assert.deepEqual(resolution.precision.normal, { policy: "NONE" });
  assert.deepEqual(resolution.precision.texcoord, { policy: "NONE" });
  assert.equal(resolution.precision.requestsQuantization, false);
  assert.ok(resolution.notes.some((note) => note.includes("resolves to no quantization")));
  assert.ok(resolution.notes.some((note) => note.includes("NONE_WITH_EVIDENCE")));

  const noAttributes = mustResolve(request({ attributePresence: { normal: false, texcoordSet0: false } }), CATALOG);
  assert.deepEqual(noAttributes.precision.normal, { policy: "NONE" });
  assert.deepEqual(noAttributes.precision.texcoord, { policy: "NONE" });
  assert.equal(noAttributes.precision.position.policy, "QUANTIZE");
  assert.equal(noAttributes.tiers.Balanced.gateConstraints.NORMAL_QUANTIZATION_DEVIATION, undefined);
  assert.equal(noAttributes.tiers.Balanced.gateConstraints.INTRODUCED_UV_DEGENERACY, undefined);
});

void test("R10: the resolved gate constraints are exactly the required full-coverage kinds and build a full-coverage policy for every tier", () => {
  for (const presence of [{ normal: false, texcoordSet0: false }, { normal: true, texcoordSet0: false }, { normal: false, texcoordSet0: true }, FULL_PRESENCE]) {
    const resolution = mustResolve(request({ attributePresence: presence }), CATALOG);
    for (const tier of CANDIDATE_LADDER_TIERS) {
      const tierPolicy = resolution.tiers[tier];
      const required = findRequiredGateCoverageKinds({ attributeQuantizationRequested: tierPolicy.attributeQuantizationRequested });
      assert.deepEqual(Object.keys(tierPolicy.gateConstraints).sort(), [...required].sort());
      const built = buildFullCoverageGatePolicy({
        tier: { protectUvSeams: true, referenceViewCount: 10, thinPartPolicyPresent: true, attributeQuantizationRequested: tierPolicy.attributeQuantizationRequested },
        constraints: tierPolicy.gateConstraints,
        incompleteEvidenceAction: resolution.incompleteEvidenceAction,
      });
      assert.equal(built.kind, "BUILT", built.kind === "INVALID" ? built.reason : "");
    }
  }
});

void test("R11: the role-specific DF-1 policy is valid and drives the existing target resolver", () => {
  for (const role of ROLES) {
    const resolution = mustResolve(request({ role }), CATALOG);
    assert.equal(findGeometryTargetResolutionPolicyInvalidity(resolution.targetResolutionPolicy), undefined);
    assert.ok(resolution.targetResolutionPolicy.policyInputIdentity.includes(`role=${role}`));
    assert.ok(resolution.targetResolutionPolicy.policyInputIdentity.includes(CATALOG.evidenceDigest));
    const targets = CANDIDATE_LADDER_TIERS.map((tier) => {
      const outcome = resolveGeometryTopologyTarget({
        basis: { identity: { sourceGraphHash: "sha256:r", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" }, preparedTriangleCount: 1000, preparationEvidenceIdentity: "evidence:r" },
        tier,
        role,
        relevance: "MID_VIEW",
        policy: resolution.targetResolutionPolicy,
      });
      assert.equal(outcome.kind, "RESOLVED");
      return outcome.kind === "RESOLVED" && outcome.record.resolved.kind === "TARGET_TRIANGLE_COUNT" ? outcome.record.resolved.targetTriangleCount : -1;
    });
    assert.deepEqual(targets, [800, 500, 250]);
  }
});

void test("R12: UNSPECIFIED looks up its own cells, which must agree with the rig / DF-1 rules (never looser than any explicit reading)", () => {
  const unspecified = mustResolve(request({ relevance: "UNSPECIFIED", role: "UNSPECIFIED" }), CATALOG);
  assert.deepEqual(unspecified.rasterPolicy.closeView, { width: 96, height: 96 });
  assert.ok(unspecified.numbers.some((reference) => reference.parameterId === pid("rasterEdge", "UNSPECIFIED")));
  assert.ok(unspecified.numbers.some((reference) => reference.parameterId === pid("retention", "UNSPECIFIED", "Balanced", "UNSPECIFIED")));
  // an UNSPECIFIED retention cell that is LESS conservative than the largest explicit one is refused
  const looser = buildTestOnlyCatalog({ [pid("retention", "STATIC_PROP", "Balanced", "UNSPECIFIED")]: { value: 0.1 } });
  const outcome = resolveGeometryPolicy(request({ relevance: "UNSPECIFIED", role: "STATIC_PROP" }), looser);
  assert.equal(outcome.kind === "INVALID_REQUEST" ? outcome.code : outcome.kind, "CATALOG_VALUE_UNUSABLE");
  // ... and so is an UNSPECIFIED raster smaller than the explicit maximum
  const smallerRaster = buildTestOnlyCatalog({ [pid("rasterEdge", "UNSPECIFIED")]: { value: 32 } });
  const rasterOutcome = resolveGeometryPolicy(request({ relevance: "UNSPECIFIED" }), smallerRaster);
  assert.equal(rasterOutcome.kind === "INVALID_REQUEST" ? rasterOutcome.code : rasterOutcome.kind, "CATALOG_VALUE_UNUSABLE");
});

void test("R13: a missing entry is refused by name (no default, no nearest-cell fallback)", () => {
  const id = pid("targetError", "STATIC_PROP", "Balanced", "MID_VIEW");
  const outcome = resolveGeometryPolicy(request(), buildTestOnlyCatalog({ [id]: { drop: true } }));
  assert.equal(outcome.kind, "INVALID_REQUEST");
  if (outcome.kind === "INVALID_REQUEST") {
    assert.equal(outcome.code, "CATALOG_INCOMPLETE");
    assert.ok(outcome.reason.includes(id));
  }
  // the same request for a role whose cells are intact still resolves
  assert.equal(resolveGeometryPolicy(request({ role: "ENVIRONMENT_MODULE" }), buildTestOnlyCatalog({ [id]: { drop: true } })).kind, "RESOLVED");
});

void test("R14: unusable catalog values are refused (non-positive step, IGNORE / WARN incomplete-evidence action, relaxed UV-seam protection, inverted retention)", () => {
  const codeFor = (overrides: CatalogOverrides, req = request()): string => {
    const outcome = resolveGeometryPolicy(req, buildTestOnlyCatalog(overrides));
    return outcome.kind === "INVALID_REQUEST" ? outcome.code : outcome.kind;
  };
  assert.equal(codeFor({ [pid("precision.POSITION", "STATIC_PROP", "PRECISION_MEDIUM", "MID_VIEW")]: { value: -0.1 } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("precision.NORMAL", "STATIC_PROP", "PRECISION_MEDIUM", "MID_VIEW")]: { value: 2.5 } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("gatePolicy.incompleteEvidenceAction")]: { value: "IGNORE" } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("gatePolicy.incompleteEvidenceAction")]: { value: "WARN" } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("gatePolicy.onViolation")]: { value: "IGNORE" } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("preservationIntent.protectUvSeams")]: { value: false } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("retention", "STATIC_PROP", "Balanced", "MID_VIEW")]: { value: 0.95 } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("rasterEdge", "CLOSE_VIEW")]: { value: 16 } }), "CATALOG_VALUE_UNUSABLE");
  assert.equal(codeFor({ [pid("targetError", "STATIC_PROP", "Balanced", "MID_VIEW")]: { value: 0 } }), "CATALOG_VALUE_UNUSABLE");
});

void test("R15: the resolver reads ONLY the catalog it is given (no default catalog, profile or hidden state)", () => {
  const changed = buildTestOnlyCatalog({ [pid("targetError", "STATIC_PROP", "Balanced", "MID_VIEW")]: { value: 0.123 }, [pid("precision.POSITION", "STATIC_PROP", "PRECISION_MEDIUM", "MID_VIEW")]: { value: 0.5 } });
  const base = mustResolve(request(), CATALOG);
  const other = mustResolve(request(), changed);
  assert.equal(base.tiers.Balanced.targetError, TEST_ONLY_TARGET_ERROR.Balanced);
  assert.equal(other.tiers.Balanced.targetError, 0.123);
  assert.deepEqual(other.precision.position, { policy: "QUANTIZE", step: Number((DIAGONAL * 0.5).toPrecision(9)) });
  // interleaving other resolutions never changes a result (no call-order state)
  mustResolve(request({ role: "ENVIRONMENT_MODULE", relevance: "DISTANT", precisionLevel: "PRECISION_COARSE" }), changed);
  assert.deepEqual(mustResolve(request(), CATALOG), base);
});

void test("R16: only the cells a request needs change the resolution (equal numbers from catalogs that differ only in labels and provenance)", () => {
  const relabelled: GeometryPolicyCatalog = { ...CATALOG, evidenceDigest: "another-digest", protocolVersion: "another-protocol", gridVersion: "another-grid", grids: { "grid-test": [9, 9, 9] } };
  const a = mustResolve(request(), CATALOG);
  const b = mustResolve(request(), relabelled);
  // every absolute number and operation is identical; only provenance labels differ
  assert.deepEqual(a.tiers, b.tiers);
  assert.deepEqual(a.precision, b.precision);
  assert.deepEqual(a.rasterPolicy, b.rasterPolicy);
  assert.deepEqual(a.thinPartPolicy, b.thinPartPolicy);
  assert.deepEqual(a.simplification, b.simplification);
  assert.notEqual(a.catalogEvidenceDigest, b.catalogEvidenceDigest);
});

void test("R17: non-CALIBRATED or derived numbers are surfaced as notes (never silently), and nothing is recommended", () => {
  const catalog = buildTestOnlyCatalog({
    [pid("targetError", "STATIC_PROP", "Balanced", "MID_VIEW")]: { status: "INSUFFICIENT_EVIDENCE", derivation: "MONOTONICITY_CLOSURE" },
  });
  const resolution = mustResolve(request(), catalog);
  assert.ok(resolution.notes.some((note) => note.includes(pid("targetError", "STATIC_PROP", "Balanced", "MID_VIEW")) && note.includes("INSUFFICIENT_EVIDENCE")));
  const text = JSON.stringify(resolution).toLowerCase();
  for (const forbidden of ["recommend", "best", "rank", "winner", "adopt"]) assert.equal(text.includes(forbidden), false, `resolution must not contain "${forbidden}"`);
});

void test("R18: the information-budget record restates the resolution without ranking anything", () => {
  const resolution = mustResolve(request({ preparedTriangleCount: 1000 }), CATALOG);
  const targetRecordsByTier = Object.fromEntries(
    CANDIDATE_LADDER_TIERS.map((tier) => {
      const outcome = resolveGeometryTopologyTarget({
        basis: { identity: { sourceGraphHash: "sha256:r", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" }, preparedTriangleCount: 1000, preparationEvidenceIdentity: "evidence:r" },
        tier,
        role: "STATIC_PROP",
        relevance: "MID_VIEW",
        policy: resolution.targetResolutionPolicy,
      });
      if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
      return [tier, outcome.record] as const;
    }),
  ) as Record<CandidateLadderTier, Parameters<typeof buildGeometryInformationBudgetRecord>[0]["targetRecordsByTier"][CandidateLadderTier]>;
  // CORR1: the three evidence channels are REQUIRED inputs; this test supplies none of them (explicitly NOT_MEASURED), which must change nothing it asserts below.
  const evidenceChannels = {
    silhouetteEvidence: { availability: "NOT_MEASURED", reason: "TEST_ONLY_NOT_SUPPLIED" },
    materialComplexityEvidence: { availability: "NOT_MEASURED", reason: "TEST_ONLY_NOT_SUPPLIED" },
    scaleRiskEvidence: buildMeshLocalPrecisionScaleEvidence({ position: resolution.precision.position, occurrences: undefined }),
  } as const;
  const record = buildGeometryInformationBudgetRecord({ resolution, preparedBounds: BOUNDS, preparedTriangleCount: 1000, targetRecordsByTier, ...evidenceChannels });
  assert.equal(record.boundsDiagonal, DIAGONAL);
  assert.equal(record.rasterEdge, TEST_ONLY_RASTER.MID_VIEW);
  assert.deepEqual(record.tiers.map((tier) => tier.keptTriangleCount), [800, 500, 250]);
  assert.deepEqual(record.tiers.map((tier) => tier.keptOverPrepared), [0.8, 0.5, 0.25]);
  assert.equal(record.position.kind, "QUANTIZE");
  if (record.position.kind === "QUANTIZE") {
    assert.equal(record.position.stepOverDiagonal, 0.004);
    assert.equal(record.position.gridCellsPerAxis[0], Number((2 / record.position.step).toPrecision(9)));
  }
  assert.deepEqual(record.normal, { kind: "QUANTIZE", levels: 16, gridPointsPerHalfRange: 16 });
  assert.equal(record.texcoord.kind, "QUANTIZE");
  assert.equal(record.nonCalibratedNumberCount, resolution.numbers.filter((reference) => reference.status !== "CALIBRATED").length);
  assert.equal(JSON.stringify(record), JSON.stringify(buildGeometryInformationBudgetRecord({ resolution, preparedBounds: BOUNDS, preparedTriangleCount: 1000, targetRecordsByTier, ...evidenceChannels })));
  assert.deepEqual(record.evidenceCoverage.missingEvidence, ["SILHOUETTE", "MATERIAL_COMPLEXITY", "SCALE_RISK"], "evidence that was not supplied is reported missing, never zero");
});

// ---------------------------------------------------------------------------
// RSP-6G-D CORR1 (Blocker 3): the information-budget EVIDENCE CHANNELS.
//
// The record carries three channels the caller supplies from evidence it already
// holds (silhouette, material complexity, scale risk) plus a coverage summary.
// Every number below is a TEST_ONLY value that exists only to prove the
// mechanics (carried exactly, missing never read as zero, no ranking).
// ---------------------------------------------------------------------------

const NOT_MEASURED_CHANNEL = { availability: "NOT_MEASURED", reason: "TEST_ONLY_NOT_SUPPLIED" } as const;
const NOT_APPLICABLE_CHANNEL = { availability: "NOT_APPLICABLE", reason: "TEST_ONLY_NOT_APPLICABLE" } as const;

/** More than nine significant digits (so a re-rounding would show) and a MEASURED zero (which is a fact, not a missing value). */
const TEST_ONLY_SILHOUETTE_FACTS: GeometryInformationBudgetSilhouetteFacts = {
  measuredAtRasterEdge: 64,
  referenceViewCount: 3,
  measuredViewCount: 2,
  worstSilhouetteXorOverUnion: 0.123456789012345,
  meanSilhouetteXorOverUnion: 0.0625,
  worstViewLostOverSource: 0.03125,
  measuredThinPartViewCount: 2,
  flaggedLostThinComponentSum: 0,
};
const TEST_ONLY_MATERIAL_FACTS: GeometryInformationBudgetMaterialFacts = {
  materialCount: 3,
  primitiveMaterialAssignmentCount: 5,
  materialBoundary: { availability: "MEASURED", facts: { sourceProtectedEdgeCount: 7 } },
};

interface EvidenceChannels {
  readonly silhouetteEvidence: GeometryInformationBudgetChannel<GeometryInformationBudgetSilhouetteFacts>;
  readonly materialComplexityEvidence: GeometryInformationBudgetChannel<GeometryInformationBudgetMaterialFacts>;
  readonly scaleRiskEvidence: GeometryMeshLocalPrecisionScaleEvidence;
}
type PreparedBounds = Parameters<typeof buildGeometryInformationBudgetRecord>[0]["preparedBounds"];

function targetRecordsFor(resolution: GeometryPolicyResolution, preparedTriangleCount: number): Record<CandidateLadderTier, GeometryTargetResolutionRecord> {
  const recordOf = (tier: CandidateLadderTier): GeometryTargetResolutionRecord => {
    const outcome = resolveGeometryTopologyTarget({
      basis: { identity: { sourceGraphHash: "sha256:ib", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" }, preparedTriangleCount, preparationEvidenceIdentity: "evidence:ib" },
      tier,
      role: resolution.role,
      relevance: resolution.relevance,
      policy: resolution.targetResolutionPolicy,
    });
    if (outcome.kind !== "RESOLVED") throw new Error(`DF-1 did not resolve ${tier}`);
    return outcome.record;
  };
  return { Conservative: recordOf("Conservative"), Balanced: recordOf("Balanced"), Aggressive: recordOf("Aggressive") };
}

function worldOccurrence(id: string, scale: readonly [number, number, number]): GeometryOccurrenceTransform {
  return { occurrenceId: id, localMatrix: IDENTITY_MATRIX, worldMatrix: trsToMat4([0, 0, 0], [0, 0, 0, 1], scale) };
}

function scaleOf(resolution: GeometryPolicyResolution, occurrences: readonly GeometryOccurrenceTransform[] | undefined): GeometryMeshLocalPrecisionScaleEvidence {
  return buildMeshLocalPrecisionScaleEvidence({ position: resolution.precision.position, occurrences });
}

function budgetOf(resolution: GeometryPolicyResolution, channels: EvidenceChannels, preparedTriangleCount = 1000, preparedBounds: PreparedBounds = BOUNDS): GeometryInformationBudgetRecord {
  return buildGeometryInformationBudgetRecord({ resolution, preparedBounds, preparedTriangleCount, targetRecordsByTier: targetRecordsFor(resolution, preparedTriangleCount), ...channels });
}

/** Channels with nothing supplied except the scale evidence (built, never guessed, from the resolution itself). */
function emptyChannels(resolution: GeometryPolicyResolution): EvidenceChannels {
  return { silhouetteEvidence: NOT_MEASURED_CHANNEL, materialComplexityEvidence: NOT_MEASURED_CHANNEL, scaleRiskEvidence: scaleOf(resolution, undefined) };
}

const CORR1_RECORD_KEYS: ReadonlySet<string> = new Set(["silhouetteEvidence", "materialComplexityEvidence", "scaleRiskEvidence", "evidenceCoverage"]);
/** Everything the record carried BEFORE CORR1 (topology / precision / raster / counts). */
function legacyFields(record: GeometryInformationBudgetRecord): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !CORR1_RECORD_KEYS.has(key)));
}

function collectKeys(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    const items: readonly unknown[] = value;
    for (const item of items) collectKeys(item, into);
  } else if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      into.add(key);
      collectKeys(child, into);
    }
  }
  return into;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

void test("R19: a MEASURED silhouette channel is carried EXACTLY (no re-rounding, a measured zero stays zero) and the coverage reports it known", () => {
  const resolution = mustResolve(request(), CATALOG);
  const record = budgetOf(resolution, { ...emptyChannels(resolution), silhouetteEvidence: { availability: "MEASURED", facts: TEST_ONLY_SILHOUETTE_FACTS } });
  assert.deepEqual(record.silhouetteEvidence, { availability: "MEASURED", facts: TEST_ONLY_SILHOUETTE_FACTS });
  assert.ok(JSON.stringify(record.silhouetteEvidence).includes("0.123456789012345"), "more than nine significant digits survive");
  assert.equal(record.silhouetteEvidence.availability, "MEASURED");
  if (record.silhouetteEvidence.availability === "MEASURED") {
    assert.equal(record.silhouetteEvidence.facts.worstSilhouetteXorOverUnion, 0.123456789012345);
    assert.equal(record.silhouetteEvidence.facts.flaggedLostThinComponentSum, 0, "a measured zero is carried as zero");
  }
  assert.equal(record.evidenceCoverage.silhouette, "MEASURED");
  assert.equal(record.evidenceCoverage.missingEvidence.includes("SILHOUETTE"), false);
  assert.equal(GEOMETRY_INFORMATION_BUDGET_VERSION, "rsp6g.geometryInformationBudget.v1", "the budget version is not bumped");
  assert.equal(record.budgetVersion, GEOMETRY_INFORMATION_BUDGET_VERSION);
  assert.deepEqual([...GEOMETRY_INFORMATION_BUDGET_EVIDENCE_AVAILABILITIES], ["MEASURED", "NOT_MEASURED", "NOT_APPLICABLE"]);
  assert.deepEqual([...GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS], ["SILHOUETTE", "MATERIAL_COMPLEXITY", "MATERIAL_BOUNDARY", "SCALE_RISK"]);
});

void test("R20: a NOT_MEASURED silhouette channel stays NOT_MEASURED, carries no numbers and is reported missing", () => {
  const resolution = mustResolve(request(), CATALOG);
  const record = budgetOf(resolution, emptyChannels(resolution));
  assert.deepEqual(record.silhouetteEvidence, NOT_MEASURED_CHANNEL);
  assert.equal("facts" in record.silhouetteEvidence, false, "a not-measured channel has no facts at all");
  assert.equal(record.evidenceCoverage.silhouette, "NOT_MEASURED");
  assert.ok(record.evidenceCoverage.missingEvidence.includes("SILHOUETTE"));
  assert.equal(/xorOverUnion|lostOverSource|flaggedLostThin/i.test(JSON.stringify(record.silhouetteEvidence)), false, "no silhouette number is invented");
});

void test("R21: the material-complexity channel carries material count, primitive/material assignments and boundary evidence EXACTLY; a missing material channel stays NOT_MEASURED", () => {
  const resolution = mustResolve(request(), CATALOG);
  const measured = budgetOf(resolution, { ...emptyChannels(resolution), materialComplexityEvidence: { availability: "MEASURED", facts: TEST_ONLY_MATERIAL_FACTS } });
  assert.deepEqual(measured.materialComplexityEvidence, { availability: "MEASURED", facts: TEST_ONLY_MATERIAL_FACTS });
  assert.equal(measured.evidenceCoverage.materialComplexity, "MEASURED");
  assert.equal(measured.evidenceCoverage.missingEvidence.includes("MATERIAL_COMPLEXITY"), false);
  assert.equal(measured.evidenceCoverage.missingEvidence.includes("MATERIAL_BOUNDARY"), false);

  // material counts known, boundary evidence NOT measured: only the boundary is missing.
  const boundaryMissing = budgetOf(resolution, {
    ...emptyChannels(resolution),
    materialComplexityEvidence: { availability: "MEASURED", facts: { ...TEST_ONLY_MATERIAL_FACTS, materialBoundary: NOT_MEASURED_CHANNEL } },
  });
  assert.equal(boundaryMissing.evidenceCoverage.materialComplexity, "MEASURED");
  assert.deepEqual(boundaryMissing.evidenceCoverage.missingEvidence, ["SILHOUETTE", "MATERIAL_BOUNDARY", "SCALE_RISK"]);

  // no material evidence at all: NOT_MEASURED, no count, never zero.
  const missing = budgetOf(resolution, emptyChannels(resolution));
  assert.deepEqual(missing.materialComplexityEvidence, NOT_MEASURED_CHANNEL);
  assert.equal(missing.evidenceCoverage.materialComplexity, "NOT_MEASURED");
  assert.equal(/materialCount|primitiveMaterialAssignmentCount|sourceProtectedEdgeCount/.test(JSON.stringify(missing.materialComplexityEvidence)), false);
  assert.ok(missing.evidenceCoverage.missingEvidence.includes("MATERIAL_COMPLEXITY"));
});

void test("R22: NOT_APPLICABLE is not zero and not NOT_MEASURED (three distinct, never-coerced states), for the material and the silhouette channel", () => {
  const resolution = mustResolve(request(), CATALOG);
  const zeroMaterial: GeometryInformationBudgetChannel<GeometryInformationBudgetMaterialFacts> = {
    availability: "MEASURED",
    facts: { materialCount: 0, primitiveMaterialAssignmentCount: 0, materialBoundary: NOT_APPLICABLE_CHANNEL },
  };
  const states = [zeroMaterial, NOT_APPLICABLE_CHANNEL, NOT_MEASURED_CHANNEL] as const;
  const records = states.map((state) => budgetOf(resolution, { ...emptyChannels(resolution), materialComplexityEvidence: state }));
  assert.deepEqual(records.map((record) => record.evidenceCoverage.materialComplexity), ["MEASURED", "NOT_APPLICABLE", "NOT_MEASURED"]);
  assert.equal(new Set(records.map((record) => JSON.stringify(record.materialComplexityEvidence))).size, 3, "the three states are pairwise distinguishable");
  const [measuredZero, notApplicable, notMeasured] = records;
  assert.ok(measuredZero !== undefined && notApplicable !== undefined && notMeasured !== undefined);
  assert.equal(measuredZero.evidenceCoverage.missingEvidence.includes("MATERIAL_COMPLEXITY"), false, "a measured zero is a known fact");
  assert.equal(measuredZero.evidenceCoverage.missingEvidence.includes("MATERIAL_BOUNDARY"), false, "a NOT_APPLICABLE boundary is not missing");
  assert.equal(notApplicable.evidenceCoverage.missingEvidence.includes("MATERIAL_COMPLEXITY"), false, "NOT_APPLICABLE is not missing evidence");
  assert.ok(notMeasured.evidenceCoverage.missingEvidence.includes("MATERIAL_COMPLEXITY"));
  assert.equal("facts" in notApplicable.materialComplexityEvidence, false);
  assert.equal(/materialCount/.test(JSON.stringify(notApplicable.materialComplexityEvidence)), false, "NOT_APPLICABLE carries no zero count");

  const silhouette = budgetOf(resolution, { ...emptyChannels(resolution), silhouetteEvidence: NOT_APPLICABLE_CHANNEL });
  assert.equal(silhouette.evidenceCoverage.silhouette, "NOT_APPLICABLE");
  assert.equal(silhouette.evidenceCoverage.missingEvidence.includes("SILHOUETTE"), false);
  assert.equal(/xorOverUnion/.test(JSON.stringify(silhouette.silhouetteEvidence)), false);

  // position precision NONE: the scale-risk channel is NOT_APPLICABLE (nothing is quantized), never a clean "0 risk".
  const none = mustResolve(request({ precisionLevel: "PRECISION_NONE" }), CATALOG);
  const noneRecord = budgetOf(none, emptyChannels(none));
  assert.equal(noneRecord.evidenceCoverage.scaleRisk, "NOT_APPLICABLE");
  assert.equal(noneRecord.evidenceCoverage.missingEvidence.includes("SCALE_RISK"), false);
  assert.equal(noneRecord.evidenceCoverage.scaleRiskConsistentWithResolution, true);
});

void test("R23: the scale-risk evidence is carried exactly with its own closed status and review diagnostic, and the coverage says whether it is complete", () => {
  const resolution = mustResolve(request(), CATALOG);
  assert.equal(resolution.precision.position.policy, "QUANTIZE");
  const step = resolution.precision.position.policy === "QUANTIZE" ? resolution.precision.position.step : Number.NaN;

  const enlarged = scaleOf(resolution, [worldOccurrence("a", [8, 8, 8])]);
  const record = budgetOf(resolution, { ...emptyChannels(resolution), scaleRiskEvidence: enlarged });
  assert.deepEqual(record.scaleRiskEvidence, enlarged);
  assert.equal(record.scaleRiskEvidence.status, "NON_UNIT_SCALE_MEASURED");
  assert.equal(record.scaleRiskEvidence.diagnostics[0]?.code, "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED");
  assert.equal(record.evidenceCoverage.scaleRisk, "MEASURED");
  assert.equal(record.evidenceCoverage.scaleRiskConsistentWithResolution, true);
  assert.equal(record.evidenceCoverage.missingEvidence.includes("SCALE_RISK"), false);

  // a unit scale is measured and benign: known, with no diagnostic (never "no risk by default").
  const unit = budgetOf(resolution, { ...emptyChannels(resolution), scaleRiskEvidence: scaleOf(resolution, [worldOccurrence("u", [1, 1, 1])]) });
  assert.equal(unit.scaleRiskEvidence.status, "SCALE_MEASURED_UNIT");
  assert.deepEqual(unit.scaleRiskEvidence.diagnostics, []);
  assert.equal(unit.evidenceCoverage.scaleRisk, "MEASURED");

  // several scale contexts on the same geometry
  const multi = scaleOf(resolution, [worldOccurrence("a", [1, 1, 1]), worldOccurrence("b", [8, 8, 8]), worldOccurrence("c", [1, 4, 0.25])]);
  const multiRecord = budgetOf(resolution, { ...emptyChannels(resolution), scaleRiskEvidence: multi });
  assert.equal(multiRecord.scaleRiskEvidence.status, "MULTIPLE_SCALE_CONTEXTS_MEASURED");
  assert.deepEqual(multiRecord.scaleRiskEvidence, multi);

  // scale unavailable: NOT_MEASURED review evidence, reported missing, never guessed
  const unavailable = budgetOf(resolution, emptyChannels(resolution));
  assert.equal(unavailable.scaleRiskEvidence.status, "SCALE_NOT_MEASURED");
  assert.equal(unavailable.evidenceCoverage.scaleRisk, "NOT_MEASURED");
  assert.ok(unavailable.evidenceCoverage.missingEvidence.includes("SCALE_RISK"));

  // partially measured scale is missing, never complete
  const partial = scaleOf(resolution, [worldOccurrence("a", [2, 2, 2]), { occurrenceId: "b", localMatrix: IDENTITY_MATRIX }]);
  assert.equal(partial.scaleEvidence, "PARTIAL");
  const partialRecord = budgetOf(resolution, { ...emptyChannels(resolution), scaleRiskEvidence: partial });
  assert.equal(partialRecord.evidenceCoverage.scaleRisk, "NOT_MEASURED");
  assert.ok(partialRecord.evidenceCoverage.missingEvidence.includes("SCALE_RISK"));
  assert.deepEqual(partialRecord.scaleRiskEvidence, partial, "carried as supplied");

  // evidence built for a DIFFERENT position request is flagged, never corrected
  const otherStep: GeometryResolvedPositionPolicy = { policy: "QUANTIZE", step: step * 2 };
  const foreign = buildMeshLocalPrecisionScaleEvidence({ position: otherStep, occurrences: [worldOccurrence("a", [1, 1, 1])] });
  const foreignRecord = budgetOf(resolution, { ...emptyChannels(resolution), scaleRiskEvidence: foreign });
  assert.equal(foreignRecord.evidenceCoverage.scaleRiskConsistentWithResolution, false);
  assert.deepEqual(foreignRecord.scaleRiskEvidence, foreign);
  const none = mustResolve(request({ precisionLevel: "PRECISION_NONE" }), CATALOG);
  assert.equal(budgetOf(none, { ...emptyChannels(none), scaleRiskEvidence: enlarged }).evidenceCoverage.scaleRiskConsistentWithResolution, false);
});

void test("R24: the record is pure plain data -- equal inputs give JSON-equal records, frozen inputs are not mutated", () => {
  const resolution = mustResolve(request(), CATALOG);
  const channels: EvidenceChannels = {
    silhouetteEvidence: { availability: "MEASURED", facts: TEST_ONLY_SILHOUETTE_FACTS },
    materialComplexityEvidence: { availability: "MEASURED", facts: TEST_ONLY_MATERIAL_FACTS },
    scaleRiskEvidence: scaleOf(resolution, [worldOccurrence("a", [1, 1, 1]), worldOccurrence("b", [2, 2, 2])]),
  };
  const before = JSON.stringify({ resolution, channels });
  deepFreeze(channels);
  const a = budgetOf(resolution, channels);
  const b = budgetOf(resolution, channels);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(JSON.stringify({ resolution, channels }), before, "the inputs are not mutated");
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a, "plain JSON data: no undefined, no class instances");
  assert.deepEqual(a.silhouetteEvidence, channels.silhouetteEvidence);
  assert.deepEqual(a.materialComplexityEvidence, channels.materialComplexityEvidence);
  assert.deepEqual(a.scaleRiskEvidence, channels.scaleRiskEvidence);
});

void test("R25: the evidence channels change none of the topology / precision / raster fields, and nothing is ranked, scored or recommended", () => {
  const resolution = mustResolve(request(), CATALOG);
  const bare = budgetOf(resolution, emptyChannels(resolution));
  const full = budgetOf(resolution, {
    silhouetteEvidence: { availability: "MEASURED", facts: TEST_ONLY_SILHOUETTE_FACTS },
    materialComplexityEvidence: { availability: "MEASURED", facts: TEST_ONLY_MATERIAL_FACTS },
    scaleRiskEvidence: scaleOf(resolution, [worldOccurrence("a", [8, 8, 8])]),
  });
  assert.equal(JSON.stringify(legacyFields(bare)), JSON.stringify(legacyFields(full)), "the evidence state never moves a pre-CORR1 field");
  assert.deepEqual(Object.keys(legacyFields(bare)), [
    "budgetVersion",
    "catalogVersion",
    "resolverVersion",
    "role",
    "relevance",
    "precisionLevel",
    "preparedTriangleCount",
    "boundsExtents",
    "boundsDiagonal",
    "rasterEdge",
    "position",
    "normal",
    "texcoord",
    "tiers",
    "nonCalibratedNumberCount",
    "emittedNumberCount",
  ]);
  assert.deepEqual(Object.keys(bare), [...Object.keys(legacyFields(bare)), "silhouetteEvidence", "materialComplexityEvidence", "scaleRiskEvidence", "evidenceCoverage"]);
  assert.equal(full.role, "STATIC_PROP");
  assert.equal(full.relevance, "MID_VIEW");
  for (const record of [bare, full]) {
    const keys = [...collectKeys(record)];
    assert.deepEqual(keys.filter((key) => /rank|score|recommend|best|winner|disposition|importance|profile|select/i.test(key)), [], "no ranking / score / recommendation / disposition / selection field");
    assert.equal(/recommend|rank|winner|adopt/i.test(JSON.stringify(record)), false);
  }
});

void test("R26: building the channels and the record neither reads nor changes any identity (RecipeHash / ToolchainIdentity / LogicalOutputIdentity material)", () => {
  const input = goldenBaseInput();
  const evaluation = evaluateGolden(input);
  const evaluationBefore = JSON.stringify(evaluation);
  const logicalBefore = JSON.stringify(evaluation.logicalOutputIdentity);
  const resolution = mustResolve(request(), CATALOG);
  const record = budgetOf(resolution, {
    silhouetteEvidence: buildGeometryInformationBudgetSilhouetteChannel(evaluation, 16),
    materialComplexityEvidence: NOT_APPLICABLE_CHANNEL,
    scaleRiskEvidence: scaleOf(resolution, [worldOccurrence("a", [4, 4, 4])]),
  });
  assert.equal(JSON.stringify(evaluation), evaluationBefore, "the preservation evaluation is not modified");
  assert.equal(JSON.stringify(evaluation.logicalOutputIdentity), logicalBefore, "LogicalOutputIdentity is not modified");
  assert.equal(JSON.stringify(input.logicalOutputIdentity), logicalBefore, "and it is the identity the caller supplied");
  assert.deepEqual([...collectKeys(record)].filter((key) => /recipe|toolchain|logicalOutput|hash|digest/i.test(key)), [], "the record carries no identity / hash / digest field");
  for (const file of ["./geometry-information-budget.ts", "./geometry-precision-scale-risk.ts"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    const specifiers = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1] ?? "");
    assert.ok(specifiers.length > 0, `${file} imports something`);
    assert.deepEqual(specifiers.filter((specifier) => /recipe|toolchain|identity|logical|processing-ir|translation-core|project-domain|intake/i.test(specifier)), [], `${file} imports no recipe / identity module`);
  }
});

function evaluateGolden(input: ReturnType<typeof goldenBaseInput>): GeometryCandidatePreservationEvaluation {
  const outcome = evaluateGeometryCandidatePreservation(input);
  if (outcome.kind !== "EVALUATED") throw new Error(`the golden evaluation did not complete: ${outcome.kind}`);
  return outcome.evaluation;
}

function boundsOfPositions(positions: Float32Array): { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] } {
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  for (let offset = 0; offset + 2 < positions.length; offset += 3) {
    xs.push(positions[offset] ?? 0);
    ys.push(positions[offset + 1] ?? 0);
    zs.push(positions[offset + 2] ?? 0);
  }
  return { min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)], max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)] };
}

/** The golden half-candidate with PROVEN protected edges and a thin-part policy: every evidence kind the channels project is requested. */
function fullEvidenceGoldenInput(): ReturnType<typeof goldenBaseInput> {
  return goldenBaseInput({
    preservationIntent: GOLDEN_SEAM_INTENT,
    uvSeamInput: { kind: "PROVEN", edges: GOLDEN_PROVEN_EDGES },
    materialBoundaryInput: { kind: "PROVEN", edges: GOLDEN_PROVEN_EDGES.slice(2) },
    thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 1 },
  });
}

void test("R27: the silhouette and material-boundary channels project the EXISTING preservation evidence faithfully, and unmeasured evidence stays unmeasured", () => {
  const evaluation = evaluateGolden(fullEvidenceGoldenInput());
  const channel = buildGeometryInformationBudgetSilhouetteChannel(evaluation, 16);
  if (channel.availability !== "MEASURED") return assert.fail(`expected a MEASURED silhouette channel, got ${channel.availability}`);
  const { facts } = channel;
  const measuredViews = evaluation.silhouette.perView.filter((view) => view.completeness === "MEASURED");
  assert.equal(facts.measuredAtRasterEdge, 16);
  assert.equal(facts.referenceViewCount, evaluation.silhouette.perView.length);
  assert.equal(facts.referenceViewCount, 2);
  assert.equal(facts.measuredViewCount, measuredViews.length);
  assert.equal(facts.worstSilhouetteXorOverUnion, evaluation.silhouette.worstMeasuredView?.xorOverUnion ?? null);
  assert.equal(facts.meanSilhouetteXorOverUnion, evaluation.silhouette.meanXorOverUnionOfMeasuredViews ?? null);
  assert.equal(facts.worstViewLostOverSource, evaluation.silhouette.worstMeasuredView?.lostOverSource ?? null);
  const measuredThin = evaluation.thinParts.flatMap((view) => (view.completeness === "MEASURED" ? [view.value.flaggedLostThinComponentCount] : []));
  assert.equal(facts.measuredThinPartViewCount, measuredThin.length);
  assert.equal(facts.flaggedLostThinComponentSum, measuredThin.length === 0 ? null : measuredThin.reduce((sum, count) => sum + count, 0));

  const boundary = buildGeometryInformationBudgetMaterialBoundaryChannel(evaluation.materialBoundaries);
  if (boundary.availability !== "MEASURED") return assert.fail(`expected a MEASURED boundary channel, got ${boundary.availability}`);
  assert.equal(evaluation.materialBoundaries.completeness, "MEASURED");
  assert.equal(boundary.facts.sourceProtectedEdgeCount, evaluation.materialBoundaries.completeness === "MEASURED" ? evaluation.materialBoundaries.value.sourceProtectedEdgeCount : Number.NaN);
  assert.equal(boundary.facts.sourceProtectedEdgeCount, GOLDEN_PROVEN_EDGES.slice(2).length);

  // thin-part evidence NOT requested: the silhouette is still known, the thin sum is null (never 0).
  const noThin = buildGeometryInformationBudgetSilhouetteChannel(evaluateGolden(goldenBaseInput()), 16);
  if (noThin.availability !== "MEASURED") return assert.fail("expected a MEASURED silhouette channel");
  assert.equal(noThin.facts.measuredThinPartViewCount, 0);
  assert.equal(noThin.facts.flaggedLostThinComponentSum, null);

  // no reference view / no measurable view: NOT_MEASURED with a reason, never an empty-facts channel.
  const noViews = buildGeometryInformationBudgetSilhouetteChannel(evaluateGolden(goldenBaseInput({ referenceViews: [] })), 16);
  assert.deepEqual(noViews, { availability: "NOT_MEASURED", reason: "NO_REFERENCE_VIEWS" });
  const unrenderable = buildGeometryInformationBudgetSilhouetteChannel(evaluateGolden(goldenBaseInput({ referenceViews: [GOLDEN_VIEW_UNRENDERABLE] })), 16);
  assert.deepEqual(unrenderable, { availability: "NOT_MEASURED", reason: "NO_SILHOUETTE_VIEW_MEASURED" });
  const mixed = buildGeometryInformationBudgetSilhouetteChannel(evaluateGolden(goldenBaseInput({ referenceViews: [GOLDEN_VIEW_FRONT, GOLDEN_VIEW_UNRENDERABLE] })), 16);
  if (mixed.availability !== "MEASURED") return assert.fail("expected a MEASURED silhouette channel");
  assert.equal(mixed.facts.referenceViewCount, 2);
  assert.equal(mixed.facts.measuredViewCount, 1, "an unmeasured view is counted as a reference view but never as measured");

  // material boundary: not requested -> NOT_APPLICABLE; unavailable / skipped -> NOT_MEASURED (neither is a zero count).
  const notRequested = buildGeometryInformationBudgetMaterialBoundaryChannel(evaluateGolden(goldenBaseInput()).materialBoundaries);
  assert.equal(notRequested.availability, "NOT_APPLICABLE");
  const skipped = evaluateGolden(
    goldenBaseInput({
      preservationIntent: GOLDEN_SEAM_INTENT,
      uvSeamInput: { kind: "UNAVAILABLE", reason: "test: no usable UV channel" },
      materialBoundaryInput: { kind: "SKIPPED_RESOURCE_LIMIT", reason: "test: over the edge-record budget" },
    }),
  );
  const skippedChannel = buildGeometryInformationBudgetMaterialBoundaryChannel(skipped.materialBoundaries);
  assert.equal(skippedChannel.availability, "NOT_MEASURED");
  assert.equal("facts" in skippedChannel, false);
  assert.equal(/sourceProtectedEdgeCount/.test(JSON.stringify(skippedChannel)), false);
});

void test("R28: end to end -- prepared facts + catalog resolution + DF-1 targets + real preservation evidence + material evidence + scale evidence give one complete, unranked record", () => {
  const preparedPositionsBefore = Array.from(GOLDEN_POSITIONS);
  const preparedIndicesBefore = Array.from(GOLDEN_FULL_INDICES);
  const input = fullEvidenceGoldenInput();
  const evaluation = evaluateGolden(input);
  const evaluationBefore = JSON.stringify(evaluation);
  const bounds = boundsOfPositions(GOLDEN_POSITIONS);
  const preparedTriangleCount = GOLDEN_FULL_INDICES.length / 3;
  assert.equal(preparedTriangleCount, 8);

  const buildFor = (role: GeometryAssetRole): { readonly record: GeometryInformationBudgetRecord; readonly channels: EvidenceChannels } => {
    const resolution = mustResolve(request({ role, relevance: "MID_VIEW", precisionLevel: "PRECISION_MEDIUM", preparedBounds: bounds, preparedTriangleCount }), CATALOG);
    const channels: EvidenceChannels = {
      silhouetteEvidence: buildGeometryInformationBudgetSilhouetteChannel(evaluation, 16),
      materialComplexityEvidence: {
        availability: "MEASURED",
        facts: { materialCount: 2, primitiveMaterialAssignmentCount: 2, materialBoundary: buildGeometryInformationBudgetMaterialBoundaryChannel(evaluation.materialBoundaries) },
      },
      scaleRiskEvidence: scaleOf(resolution, [worldOccurrence("inst-a", [1, 1, 1]), worldOccurrence("inst-b", [2, 2, 2])]),
    };
    return { record: budgetOf(resolution, channels, preparedTriangleCount, bounds), channels };
  };

  const { record, channels } = buildFor("STATIC_PROP");
  assert.deepEqual(record.evidenceCoverage, { silhouette: "MEASURED", materialComplexity: "MEASURED", scaleRisk: "MEASURED", missingEvidence: [], scaleRiskConsistentWithResolution: true });
  assert.equal(record.role, "STATIC_PROP");
  assert.equal(record.relevance, "MID_VIEW");
  assert.equal(record.precisionLevel, "PRECISION_MEDIUM");
  assert.equal(record.preparedTriangleCount, 8);
  assert.deepEqual(record.boundsExtents, [2, 2, 0]);
  assert.equal(record.boundsDiagonal, Number(Math.hypot(2, 2, 0).toPrecision(9)));
  assert.equal(record.tiers.length, CANDIDATE_LADDER_TIERS.length);
  assert.deepEqual(record.silhouetteEvidence, channels.silhouetteEvidence);
  assert.deepEqual(record.materialComplexityEvidence, channels.materialComplexityEvidence);
  assert.equal(record.scaleRiskEvidence.status, "MULTIPLE_SCALE_CONTEXTS_MEASURED");
  assert.deepEqual(record.scaleRiskEvidence, channels.scaleRiskEvidence);

  // the evidence is the caller's: the same evidence under every role gives byte-identical channels, and the role is only ever the one supplied (no role inference).
  for (const role of ROLES) {
    const other = buildFor(role).record;
    assert.equal(other.role, role);
    assert.equal(JSON.stringify(other.silhouetteEvidence), JSON.stringify(record.silhouetteEvidence));
    assert.equal(JSON.stringify(other.materialComplexityEvidence), JSON.stringify(record.materialComplexityEvidence));
  }

  // nothing is ranked / recommended, and no source data or evidence was modified.
  assert.deepEqual([...collectKeys(record)].filter((key) => /rank|score|recommend|best|winner|disposition|importance|select/i.test(key)), []);
  assert.deepEqual(Array.from(GOLDEN_POSITIONS), preparedPositionsBefore, "the prepared positions are unchanged");
  assert.deepEqual(Array.from(GOLDEN_FULL_INDICES), preparedIndicesBefore, "the prepared indices are unchanged");
  assert.equal(JSON.stringify(evaluation), evaluationBefore, "the preservation evidence is unchanged");
  assert.equal(JSON.stringify(buildFor("STATIC_PROP").record), JSON.stringify(record), "the record is reproducible");
});
