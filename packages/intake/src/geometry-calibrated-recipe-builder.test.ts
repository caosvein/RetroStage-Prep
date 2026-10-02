/**
 * RSP-6G-D test group CB: the calibrated-recipe builder (policy resolution +
 * DF-1 target -> recipe operations), its round trip through the REAL recipe
 * parsers, and its identity discipline.
 *
 * Every number is a clearly labelled `TEST_ONLY_` value over a synthetic
 * catalog: these tests exercise mechanics and identity, never a calibrated
 * product value (the shipped catalog is checked against the calibration
 * evidence by the calibration tooling).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createProfileId,
  createRecipeId,
  createSchemaVersion,
  createSourceAssetId,
  createSourceGraphId,
  createSourceResourceId,
} from "@retrostage-prep/contracts";
import { computeToolchainIdentity } from "@retrostage-prep/processing-ir";
import {
  createProfileComposition,
  createRecipe,
  createResolvedResourceEntry,
  createSourceResourceGraph,
  type RecipeOperation,
} from "@retrostage-prep/project-domain";
import { createOperationClassificationRegistry, resolveRecipe, type ResolvedRecipe } from "@retrostage-prep/translation-core";
import {
  CANDIDATE_LADDER_TIERS,
  GEOMETRY_ASSET_ROLES,
  GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
  GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
  GEOMETRY_POLICY_CATALOG_VERSION,
  GEOMETRY_RELEVANCE_HINTS,
  findMissingRequiredGateCoverageKinds,
  geometryPolicyParameterId as pid,
  resolveGeometryPolicy,
  resolveGeometryTopologyTarget,
  type CandidateLadderTier,
  type GeometryAssetRole,
  type GeometryPolicyCalibrationStatus,
  type GeometryPolicyCatalog,
  type GeometryPolicyCatalogEntry,
  type GeometryPolicyCatalogFamily,
  type GeometryPolicyDerivation,
  type GeometryPolicyResolution,
  type GeometryPolicyValue,
  type GeometryPrecisionIntent,
  type GeometryRelevanceHint,
  type GeometryTargetResolutionRecord,
} from "@retrostage-prep/geometry";

import { ASSET_SAFE_CLEANUP_OPERATION_TYPE } from "./asset-safe-cleanup-operation-definition.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import {
  buildGeometryCalibratedTierRecipeOperations,
  GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION,
  type GeometryCalibratedTierRecipeInput,
  type GeometryCalibratedTierRecipeOutcome,
} from "./geometry-calibrated-recipe-builder.ts";
import { buildPolicyFixtureManifest, policyFixtureGeometryAnalysisIdentity } from "./geometry-policy-mechanics-ladder-fixture.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import { parsePrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";
import { parseGeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";

// ---------------------------------------------------------------------------
// TEST_ONLY synthetic catalog
// ---------------------------------------------------------------------------

const RELEVANCES: readonly GeometryRelevanceHint[] = GEOMETRY_RELEVANCE_HINTS;
const EXPLICIT: readonly GeometryRelevanceHint[] = ["CLOSE_VIEW", "MID_VIEW", "DISTANT"];
const LEVELS = ["PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const;
const BASE_KINDS = ["SILHOUETTE_XOR_OVER_UNION", "LOST_SILHOUETTE_RATIO", "THIN_REGION_COMPONENTS", "MISSING_UV_SEAM_EDGES", "MISSING_MATERIAL_BOUNDARY_EDGES", "INTRODUCED_DEGENERACY", "COLLAPSED_PROTECTED_EDGES"] as const;
/** Kinds stored as a rate over the prepared triangle count; the thin-component kind is an absolute count (PA-6). */
const COUNT_KINDS = new Set<string>(["MISSING_UV_SEAM_EDGES", "MISSING_MATERIAL_BOUNDARY_EDGES", "INTRODUCED_DEGENERACY", "COLLAPSED_PROTECTED_EDGES"]);
const THIN_KIND = "THIN_REGION_COMPONENTS";
const TEST_ONLY_THIN_COUNT_LIMIT: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 1, Balanced: 2, Aggressive: 4 };
const TEST_ONLY_RETENTION: Readonly<Record<CandidateLadderTier, readonly [number, number, number]>> = { Conservative: [0.9, 0.8, 0.6], Balanced: [0.6, 0.5, 0.4], Aggressive: [0.3, 0.25, 0.1] };
const TEST_ONLY_TARGET_ERROR: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 0.01, Balanced: 0.05, Aggressive: 0.2 };
const TEST_ONLY_RATIO_LIMIT: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 0.02, Balanced: 0.05, Aggressive: 0.1 };
const TEST_ONLY_RATE_LIMIT: Readonly<Record<CandidateLadderTier, number>> = { Conservative: 0.001, Balanced: 0.004, Aggressive: 0.016 };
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
  readonly derivation?: GeometryPolicyDerivation;
  readonly status?: GeometryPolicyCalibrationStatus;
}

interface CatalogMetadata {
  readonly evidenceDigest?: string;
  readonly measurementDigest?: string;
  readonly selectionRule?: string;
  readonly limitation?: string | null;
  readonly fixtureSetId?: string;
  readonly protocolVersion?: string;
  readonly gridVersion?: string;
  readonly derivationOverride?: GeometryPolicyDerivation;
}

/** A complete TEST_ONLY catalog. `values` overrides emitted VALUES by parameterId; `meta` changes only catalog-side labels and provenance. */
function buildCatalog(values: Readonly<Record<string, GeometryPolicyValue>> = {}, meta: CatalogMetadata = {}): GeometryPolicyCatalog {
  const byFamily = new Map<string, { units: string; entries: GeometryPolicyCatalogEntry[] }>();
  const push = (familyKey: string, units: string, spec: EntrySpec): void => {
    const value = spec.id in values ? (values[spec.id] as GeometryPolicyValue) : spec.value;
    const entry: GeometryPolicyCatalogEntry = {
      parameterId: spec.id,
      role: spec.role ?? null,
      relevance: spec.relevance ?? null,
      context: spec.context ?? null,
      value,
      status: spec.status ?? "CALIBRATED",
      derivation: meta.derivationOverride ?? spec.derivation ?? "MEASURED",
      fixtureSetId: meta.fixtureSetId ?? "fs-test",
      bindingFixtureSetId: "fs-binding",
      selectedCandidate: value,
      limitation: meta.limitation ?? null,
    };
    const bucket = byFamily.get(familyKey) ?? { units, entries: [] };
    bucket.entries.push(entry);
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
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const tier of CANDIDATE_LADDER_TIERS) {
      for (const relevance of RELEVANCES) {
        const base = { role, relevance, context: tier } as const;
        const retention = relevance === "UNSPECIFIED" ? TEST_ONLY_RETENTION[tier][0] : (TEST_ONLY_RETENTION[tier][EXPLICIT.indexOf(relevance)] ?? 0);
        push("retention", "FRACTION_OF_PREPARED_TRIANGLES", { ...base, id: pid("retention", role, tier, relevance), value: retention });
        push("targetError", "RELATIVE_TO_MESH_EXTENT", { ...base, id: pid("targetError", role, tier, relevance), value: TEST_ONLY_TARGET_ERROR[tier] });
        for (const kind of BASE_KINDS) {
          const units = kind === THIN_KIND ? "COUNT_ABSOLUTE" : COUNT_KINDS.has(kind) ? "COUNT_RATE_PER_PREPARED_TRIANGLE" : "RATIO";
          const value = kind === THIN_KIND ? TEST_ONLY_THIN_COUNT_LIMIT[tier] : COUNT_KINDS.has(kind) ? TEST_ONLY_RATE_LIMIT[tier] : TEST_ONLY_RATIO_LIMIT[tier];
          push(`gateLimit.${kind}`, units, { ...base, id: pid(`gateLimit.${kind}`, role, tier, relevance), value });
        }
      }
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
  const families: GeometryPolicyCatalogFamily[] = [...byFamily.entries()].map(([key, bucket]) => ({
    family: key,
    units: bucket.units,
    selectionRule: meta.selectionRule ?? `${GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION}#test-only`,
    measurementDigest: meta.measurementDigest ?? `digest-${key}`,
    gridId: "grid-test",
    entries: bucket.entries,
  }));
  return {
    catalogVersion: GEOMETRY_POLICY_CATALOG_VERSION,
    statusLabel: GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
    selectionRuleVersion: GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
    protocolVersion: meta.protocolVersion ?? "test-only-protocol",
    gridVersion: meta.gridVersion ?? "test-only-grid",
    evidenceDigest: meta.evidenceDigest ?? "test-only-evidence-digest",
    grids: { "grid-test": [1, 2, 3] },
    fixtureSets: { "fs-test": ["TEST-fixture-a", "TEST-fixture-b"], "fs-binding": ["TEST-fixture-a"], "fs-other": ["TEST-fixture-c"] },
    families,
  };
}

// ---------------------------------------------------------------------------
// Builders over the REAL recipe stack
// ---------------------------------------------------------------------------

const PREPARED_BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const; // diagonal 7
const RASTER_BUDGET = { maxReferenceViewCount: 16, maxRasterWidth: 512, maxRasterHeight: 512, maxTotalRasterPixels: 10_000_000 } as const;
const FULL_PRESENCE = { normal: true, texcoordSet0: true } as const;

const sourceGraphId = createSourceGraphId("graph-rsp6gd-calibrated-builder");
const sourceAssetId = createSourceAssetId("asset-rsp6gd-calibrated-builder-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gd-calibrated-builder");

interface Scenario {
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  readonly precisionLevel: GeometryPrecisionIntent;
  readonly tier: CandidateLadderTier;
  readonly preparedTriangleCount: number;
}
const DEFAULT_SCENARIO: Scenario = { role: "STATIC_PROP", relevance: "MID_VIEW", precisionLevel: "PRECISION_MEDIUM", tier: "Balanced", preparedTriangleCount: 1000 };

function resolution(catalog: GeometryPolicyCatalog, scenario: Scenario): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy(
    { role: scenario.role, relevance: scenario.relevance, precisionLevel: scenario.precisionLevel, preparedBounds: PREPARED_BOUNDS, preparedTriangleCount: scenario.preparedTriangleCount, attributePresence: FULL_PRESENCE },
    catalog,
  );
  assert.equal(outcome.kind, "RESOLVED", outcome.kind === "INVALID_REQUEST" ? `${outcome.code}: ${outcome.reason}` : "");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

function targetRecord(res: GeometryPolicyResolution, scenario: Scenario): GeometryTargetResolutionRecord {
  const outcome = resolveGeometryTopologyTarget({
    basis: { identity: { sourceGraphHash: "sha256:cb", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" }, preparedTriangleCount: scenario.preparedTriangleCount, preparationEvidenceIdentity: "evidence:cb" },
    tier: scenario.tier,
    role: scenario.role,
    relevance: scenario.relevance,
    policy: res.targetResolutionPolicy,
  });
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.record;
}

function buildOperations(catalog: GeometryPolicyCatalog, scenario: Scenario = DEFAULT_SCENARIO, extra: Partial<GeometryCalibratedTierRecipeInput> = {}): GeometryCalibratedTierRecipeOutcome {
  const res = resolution(catalog, scenario);
  return buildGeometryCalibratedTierRecipeOperations({
    resolution: res,
    tier: scenario.tier,
    targetRecord: targetRecord(res, scenario),
    preparedBounds: PREPARED_BOUNDS,
    rasterBudget: RASTER_BUDGET,
    operationIdPrefix: "cb",
    ...extra,
  });
}

function mustBuild(catalog: GeometryPolicyCatalog, scenario: Scenario = DEFAULT_SCENARIO, extra: Partial<GeometryCalibratedTierRecipeInput> = {}) {
  const outcome = buildOperations(catalog, scenario, extra);
  assert.ok(outcome.kind === "SIMPLIFICATION_TIER" || outcome.kind === "PRECISION_ONLY_TIER", outcome.kind === "INVALID_INPUT" ? `${outcome.code}: ${outcome.reason}` : outcome.kind);
  if (outcome.kind !== "SIMPLIFICATION_TIER" && outcome.kind !== "PRECISION_ONLY_TIER") throw new Error("unreachable");
  return outcome;
}

function resolvedRecipeOf(operations: readonly RecipeOperation[]): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [createResolvedResourceEntry({ sourceResourceId: sourceResourceIdRoot, referencePath: "fixture.glb", state: "RESOLVED", sourceAssetId, contentHash: "sha256:rsp6gd-calibrated-builder" })],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6gd-calibrated-builder"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6G-D Calibrated Builder",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: [...operations],
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      [ASSET_SAFE_CLEANUP_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

function recipeHashFor(catalog: GeometryPolicyCatalog, scenario: Scenario = DEFAULT_SCENARIO): string {
  return resolvedRecipeOf(mustBuild(catalog, scenario).operations).recipeHash;
}

const CATALOG = buildCatalog();

// ---------------------------------------------------------------------------
// structure
// ---------------------------------------------------------------------------

void test("CB1: a simplification tier is built in the fixed operation order from the resolution's absolute numbers", () => {
  const built = mustBuild(CATALOG);
  assert.equal(built.kind, "SIMPLIFICATION_TIER");
  assert.equal(built.builderVersion, GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION);
  assert.deepEqual(built.operations.map((operation) => operation.operationType), [SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE]);
  assert.deepEqual(built.operations.map((operation) => operation.operationId as string), ["op-cb-simplify", "op-cb-quantize", "op-cb-attributes"]);
  assert.equal(built.referenceViewCount, 10);

  const simplify = built.parameters.simplify as { ladderTier: string; targetTriangleCount: number; targetError: number; preservation: { simplification: Record<string, unknown>; validation: { referenceViews: { rasterWidth: number; rasterHeight: number }[]; gatePolicy: Record<string, unknown>; thinPartPolicy: Record<string, unknown> } } };
  assert.equal(simplify.ladderTier, "Balanced");
  assert.equal(simplify.targetTriangleCount, 500, "round(0.5 x 1000) from the TEST_ONLY retention cell");
  assert.equal(simplify.targetError, TEST_ONLY_TARGET_ERROR.Balanced);
  assert.deepEqual(simplify.preservation.simplification, { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: true, attributeWeights: [], fallback: "NONE" });
  assert.equal(simplify.preservation.validation.referenceViews.length, 10);
  for (const view of simplify.preservation.validation.referenceViews) {
    assert.equal(view.rasterWidth, TEST_ONLY_RASTER.MID_VIEW);
    assert.equal(view.rasterHeight, TEST_ONLY_RASTER.MID_VIEW);
  }
  assert.deepEqual(simplify.preservation.validation.thinPartPolicy, { thinRegionMaxDistancePixels: 2, minimumLostThinPixelsToFlag: 2 });

  const res = resolution(CATALOG, DEFAULT_SCENARIO);
  assert.deepEqual(built.parameters.position, { geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: res.precision.position.policy === "QUANTIZE" ? res.precision.position.step : -1 } });
  assert.equal(res.precision.position.policy === "QUANTIZE" ? res.precision.position.step : -1, Number((7 * TEST_ONLY_POSITION_FRACTION.PRECISION_MEDIUM).toPrecision(9)));
  assert.deepEqual(built.parameters.attributes, {
    geometryPrecisionIntent: "PRECISION_MEDIUM",
    normal: { policy: "QUANTIZE", levels: TEST_ONLY_NORMAL_LEVELS.PRECISION_MEDIUM },
    texcoord: { policy: "QUANTIZE", step: TEST_ONLY_TEXCOORD_STEP.PRECISION_MEDIUM, sets: [0] },
  });
});

void test("CB2: the gate policy is the FULL-coverage policy -- never empty, tier-conditional, REVIEW_REQUIRED on incomplete evidence", () => {
  const built = mustBuild(CATALOG);
  const gatePolicy = (built.parameters.simplify as { preservation: { validation: { gatePolicy: Record<string, unknown> } } }).preservation.validation.gatePolicy;
  assert.notDeepEqual(gatePolicy, {});
  assert.equal(gatePolicy.incompleteEvidenceAction, "REVIEW_REQUIRED");
  assert.deepEqual(findMissingRequiredGateCoverageKinds(gatePolicy as never, { attributeQuantizationRequested: { normal: true, texcoord: true } }), []);
  // The NORMAL / UV-degeneracy conditionals are present only when the attribute is actually quantized.
  const none = mustBuild(CATALOG, { ...DEFAULT_SCENARIO, precisionLevel: "PRECISION_NONE" });
  const noneGate = (none.parameters.simplify as { preservation: { validation: { gatePolicy: Record<string, unknown> } } }).preservation.validation.gatePolicy;
  assert.deepEqual(findMissingRequiredGateCoverageKinds(noneGate as never, { attributeQuantizationRequested: { normal: false, texcoord: false } }), []);
  assert.ok(JSON.stringify(gatePolicy).length > JSON.stringify(noneGate).length, "quantized attributes add gate kinds");
});

void test("CB3: PRECISION_NONE builds a simplification-only tier (no Stage-40 operations)", () => {
  const built = mustBuild(CATALOG, { ...DEFAULT_SCENARIO, precisionLevel: "PRECISION_NONE" });
  assert.equal(built.kind, "SIMPLIFICATION_TIER");
  assert.deepEqual(built.operations.map((operation) => operation.operationType), [SIMPLIFY_MESH_OPERATION_TYPE]);
  assert.equal(built.parameters.position, undefined);
  assert.equal(built.parameters.attributes, undefined);
});

void test("CB4: a tier that needs no reduction becomes a PRECISION-ONLY tier with the preservation anchor, or NO_TRANSFORM_CANDIDATE under PRECISION_NONE", () => {
  const tiny = { ...DEFAULT_SCENARIO, preparedTriangleCount: 1 };
  const built = mustBuild(CATALOG, tiny);
  assert.equal(built.kind, "PRECISION_ONLY_TIER");
  assert.deepEqual(built.operations.map((operation) => operation.operationType), [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE]);
  assert.equal(built.parameters.simplify, undefined);
  const position = built.parameters.position as Record<string, unknown>;
  assert.ok("preservation" in position, "the precision-only anchor lives on the position operation");

  const none = buildOperations(CATALOG, { ...tiny, precisionLevel: "PRECISION_NONE" });
  assert.equal(none.kind, "NO_TRANSFORM_CANDIDATE");
});

void test("CB5: operations round-trip through the REAL recipe parsers (simplification tier, precision binding, precision-only tier)", () => {
  const manifest = buildPolicyFixtureManifest(true);
  const toolchainIdentity = computeToolchainIdentity(manifest);

  const simplification = mustBuild(CATALOG);
  const simplificationRecipe = resolvedRecipeOf(simplification.operations);
  const geometryAnalysisIdentity = policyFixtureGeometryAnalysisIdentity(simplificationRecipe);
  const tierOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: simplificationRecipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity });
  assert.equal(tierOutcome.kind, "PARSED", tierOutcome.kind === "PARSED" ? "" : `${tierOutcome.kind}: ${tierOutcome.reason}`);
  if (tierOutcome.kind === "PARSED") {
    assert.equal(tierOutcome.tierIntent.tier, "Balanced");
    assert.equal(tierOutcome.tierIntent.simplification.targetTriangleCount, 500);
    assert.equal(tierOutcome.tierIntent.simplification.targetError, TEST_ONLY_TARGET_ERROR.Balanced);
    assert.equal(tierOutcome.tierIntent.recipeHash, simplificationRecipe.recipeHash);
    assert.deepEqual(findMissingRequiredGateCoverageKinds(tierOutcome.tierIntent.preservationValidation?.gatePolicy as never, { attributeQuantizationRequested: { normal: true, texcoord: true } }), []);
  }
  const binding = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: simplificationRecipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity });
  assert.equal(binding.kind, "BOUND");

  const precisionOnly = mustBuild(CATALOG, { ...DEFAULT_SCENARIO, preparedTriangleCount: 1 });
  const precisionOnlyRecipe = resolvedRecipeOf(precisionOnly.operations);
  const precisionOnlyOutcome = parsePrecisionOnlyTierIntent({ resolvedRecipe: precisionOnlyRecipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity: policyFixtureGeometryAnalysisIdentity(precisionOnlyRecipe) });
  assert.equal(precisionOnlyOutcome.kind, "PARSED", precisionOnlyOutcome.kind === "PARSED" ? "" : `${precisionOnlyOutcome.kind}: ${"reason" in precisionOnlyOutcome ? precisionOnlyOutcome.reason : ""}`);
  if (precisionOnlyOutcome.kind === "PARSED") {
    assert.equal(precisionOnlyOutcome.tierIntent.precisionTierIntent.positionPolicy.kind, "QUANTIZE");
    assert.deepEqual(findMissingRequiredGateCoverageKinds(precisionOnlyOutcome.tierIntent.preservationValidation.gatePolicy as never, { attributeQuantizationRequested: { normal: true, texcoord: true } }), []);
  }
});

void test("CB6: every role / relevance / tier / precision-level combination builds and parses (no cell is missing, nothing falls back)", () => {
  const manifest = buildPolicyFixtureManifest(true);
  const toolchainIdentity = computeToolchainIdentity(manifest);
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const relevance of RELEVANCES) {
      for (const tier of CANDIDATE_LADDER_TIERS) {
        for (const precisionLevel of ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const) {
          const scenario: Scenario = { role, relevance, precisionLevel, tier, preparedTriangleCount: 1000 };
          const built = mustBuild(CATALOG, scenario);
          const recipe = resolvedRecipeOf(built.operations);
          const outcome = parseCandidateLadderTierIntent({ resolvedRecipe: recipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity: policyFixtureGeometryAnalysisIdentity(recipe) });
          assert.equal(outcome.kind, "PARSED", `${role}/${relevance}/${tier}/${precisionLevel}: ${outcome.kind === "PARSED" ? "" : outcome.reason}`);
        }
      }
    }
  }
});

// ---------------------------------------------------------------------------
// identity discipline
// ---------------------------------------------------------------------------

void test("CB7: the operations carry ONLY absolute numbers -- no catalog id, version, digest, status or provenance reaches a recipe", () => {
  const built = mustBuild(CATALOG);
  const text = JSON.stringify(built.operations) + JSON.stringify(built.parameters);
  for (const forbidden of ["rsp6g.geometry.", GEOMETRY_POLICY_CATALOG_VERSION, GEOMETRY_POLICY_CATALOG_STATUS_LABEL, CATALOG.evidenceDigest, "CALIBRATED", "MEASURED", "TEST-fixture", "digest-", GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION]) {
    assert.equal(text.includes(forbidden), false, `${forbidden} must not appear in a recipe operation`);
  }
});

void test("CB8: equal numbers + different catalog-side metadata -> the same operations and the same RecipeHash", () => {
  const baseline = recipeHashFor(CATALOG);
  const variants: readonly GeometryPolicyCatalog[] = [
    buildCatalog({}, { evidenceDigest: "another-evidence-digest" }),
    buildCatalog({}, { measurementDigest: "another-measurement-digest" }),
    buildCatalog({}, { selectionRule: `${GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION}#another-rule` }),
    buildCatalog({}, { limitation: "a different limitation text" }),
    buildCatalog({}, { fixtureSetId: "fs-other" }),
    buildCatalog({}, { protocolVersion: "another-protocol", gridVersion: "another-grid" }),
    buildCatalog({}, { derivationOverride: "MONOTONICITY_CLOSURE" }),
  ];
  const baselineOperations = JSON.stringify(mustBuild(CATALOG).operations);
  for (const [index, variant] of variants.entries()) {
    assert.equal(recipeHashFor(variant), baseline, `variant ${String(index)}`);
    assert.equal(JSON.stringify(mustBuild(variant).operations), baselineOperations, `variant ${String(index)} operations`);
  }
});

void test("CB9: each emitted number is recipe material -- changing retention, targetError, position step, NORMAL levels, UV step, a gate limit or the raster size changes the RecipeHash", () => {
  const baseline = recipeHashFor(CATALOG);
  const role = "STATIC_PROP";
  const changes: readonly { readonly label: string; readonly values: Readonly<Record<string, GeometryPolicyValue>> }[] = [
    { label: "retention", values: { [pid("retention", role, "Balanced", "MID_VIEW")]: 0.45 } },
    { label: "targetError", values: { [pid("targetError", role, "Balanced", "MID_VIEW")]: 0.06 } },
    { label: "position step", values: { [pid("precision.POSITION", role, "PRECISION_MEDIUM", "MID_VIEW")]: 0.005 } },
    { label: "NORMAL levels", values: { [pid("precision.NORMAL", role, "PRECISION_MEDIUM", "MID_VIEW")]: 24 } },
    { label: "TEXCOORD step", values: { [pid("precision.TEXCOORD", role, "PRECISION_MEDIUM", "MID_VIEW")]: 0.005 } },
    { label: "gate limit (ratio)", values: { [pid("gateLimit.LOST_SILHOUETTE_RATIO", role, "Balanced", "MID_VIEW")]: 0.06 } },
    { label: "gate limit (count rate)", values: { [pid("gateLimit.MISSING_UV_SEAM_EDGES", role, "Balanced", "MID_VIEW")]: 0.006 } },
    { label: "NORMAL deviation limit", values: { [pid("gateLimit.NORMAL_QUANTIZATION_DEVIATION", role, "PRECISION_MEDIUM", "MID_VIEW")]: 0.07 } },
    { label: "raster size", values: { [pid("rasterEdge", "MID_VIEW")]: 48 } },
  ];
  const seen = new Set<string>([baseline]);
  for (const { label, values } of changes) {
    const hash = recipeHashFor(buildCatalog(values));
    assert.notEqual(hash, baseline, label);
    assert.equal(seen.has(hash), false, `${label} must not collide with another change`);
    seen.add(hash);
  }
});

void test("CB10: the RecipeHash is deterministic, and independent of operation-id stems", () => {
  const first = recipeHashFor(CATALOG);
  assert.equal(recipeHashFor(CATALOG), first);
  const otherPrefix = resolvedRecipeOf(mustBuild(CATALOG, DEFAULT_SCENARIO, { operationIdPrefix: "different-stem" }).operations);
  assert.equal(otherPrefix.recipeHash, first);
  assert.deepEqual(JSON.stringify(mustBuild(CATALOG)), JSON.stringify(mustBuild(buildCatalog())));
});

void test("CB11: the tier a recipe is built for matters -- different tiers are different recipes", () => {
  const hashes = CANDIDATE_LADDER_TIERS.map((tier) => recipeHashFor(CATALOG, { ...DEFAULT_SCENARIO, tier }));
  assert.equal(new Set(hashes).size, 3);
});

void test("CB12: an AssetSafeCleanup operation is added in front only on request", () => {
  const withCleanup = mustBuild(CATALOG, DEFAULT_SCENARIO, { includeAssetSafeCleanup: true });
  assert.deepEqual(withCleanup.operations.map((operation) => operation.operationType), [ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE]);
  assert.equal(mustBuild(CATALOG).operations.some((operation) => operation.operationType === ASSET_SAFE_CLEANUP_OPERATION_TYPE), false);
  assert.notEqual(resolvedRecipeOf(withCleanup.operations).recipeHash, recipeHashFor(CATALOG));
});

// ---------------------------------------------------------------------------
// monotonic / UNSPECIFIED consequences visible in the built operations
// ---------------------------------------------------------------------------

void test("CB13: UNSPECIFIED relevance builds the LARGEST explicit raster and never a smaller target than any explicit relevance", () => {
  const unspecified = mustBuild(CATALOG, { ...DEFAULT_SCENARIO, relevance: "UNSPECIFIED" });
  const views = (unspecified.parameters.simplify as { preservation: { validation: { referenceViews: { rasterWidth: number }[] } } }).preservation.validation.referenceViews;
  for (const view of views) assert.equal(view.rasterWidth, Math.max(...EXPLICIT.map((relevance) => TEST_ONLY_RASTER[relevance])));
  const targetOf = (relevance: GeometryRelevanceHint) => (mustBuild(CATALOG, { ...DEFAULT_SCENARIO, relevance }).parameters.simplify as { targetTriangleCount: number }).targetTriangleCount;
  for (const relevance of EXPLICIT) assert.ok(targetOf("UNSPECIFIED") >= targetOf(relevance), relevance);
});

void test("CB14: tier targets are ordered Conservative >= Balanced >= Aggressive and finer relevance keeps more", () => {
  const targetOf = (tier: CandidateLadderTier, relevance: GeometryRelevanceHint) => (mustBuild(CATALOG, { ...DEFAULT_SCENARIO, tier, relevance, precisionLevel: "PRECISION_NONE" }).parameters.simplify as { targetTriangleCount: number }).targetTriangleCount;
  for (const relevance of RELEVANCES) assert.ok(targetOf("Conservative", relevance) >= targetOf("Balanced", relevance) && targetOf("Balanced", relevance) >= targetOf("Aggressive", relevance), relevance);
  for (const tier of CANDIDATE_LADDER_TIERS) assert.ok(targetOf(tier, "CLOSE_VIEW") >= targetOf(tier, "MID_VIEW") && targetOf(tier, "MID_VIEW") >= targetOf(tier, "DISTANT"), tier);
});

// ---------------------------------------------------------------------------
// refusals
// ---------------------------------------------------------------------------

void test("CB15: structured refusals -- a DF-1 record resolved for another tier / relevance / policy, a bad id stem, an over-budget rig", () => {
  const res = resolution(CATALOG, DEFAULT_SCENARIO);
  const record = targetRecord(res, DEFAULT_SCENARIO);
  const base: GeometryCalibratedTierRecipeInput = { resolution: res, tier: "Balanced", targetRecord: record, preparedBounds: PREPARED_BOUNDS, rasterBudget: RASTER_BUDGET, operationIdPrefix: "cb" };

  const wrongTier = buildGeometryCalibratedTierRecipeOperations({ ...base, tier: "Aggressive" });
  assert.equal(wrongTier.kind === "INVALID_INPUT" ? wrongTier.code : wrongTier.kind, "TARGET_RECORD_MISMATCH");
  const wrongRelevance = buildGeometryCalibratedTierRecipeOperations({ ...base, targetRecord: { ...record, relevance: "DISTANT" } });
  assert.equal(wrongRelevance.kind === "INVALID_INPUT" ? wrongRelevance.code : wrongRelevance.kind, "TARGET_RECORD_MISMATCH");
  const wrongPolicy = buildGeometryCalibratedTierRecipeOperations({ ...base, targetRecord: { ...record, policyInputIdentity: "another-policy" } });
  assert.equal(wrongPolicy.kind === "INVALID_INPUT" ? wrongPolicy.code : wrongPolicy.kind, "TARGET_RECORD_MISMATCH");

  for (const prefix of ["", "Upper", "-lead", "trail-", "dou--ble", "has space"]) {
    const outcome = buildGeometryCalibratedTierRecipeOperations({ ...base, operationIdPrefix: prefix });
    assert.equal(outcome.kind === "INVALID_INPUT" ? outcome.code : outcome.kind, "OPERATION_ID_PREFIX_INVALID", JSON.stringify(prefix));
  }

  const tinyBudget = buildGeometryCalibratedTierRecipeOperations({ ...base, rasterBudget: { ...RASTER_BUDGET, maxRasterWidth: 8, maxRasterHeight: 8 } });
  assert.equal(tinyBudget.kind === "INVALID_INPUT" ? tinyBudget.code : tinyBudget.kind, "RIG_REFUSED");
});

void test("CB16: a resolution whose gate constraints lost a kind is refused by the full-coverage builder, never built with a partial gate", () => {
  const res = resolution(CATALOG, DEFAULT_SCENARIO);
  const record = targetRecord(res, DEFAULT_SCENARIO);
  const tierPolicy = res.tiers.Balanced;
  const damaged = { ...res, tiers: { ...res.tiers, Balanced: { ...tierPolicy, gateConstraints: {} } } } as GeometryPolicyResolution;
  const outcome = buildGeometryCalibratedTierRecipeOperations({ resolution: damaged, tier: "Balanced", targetRecord: record, preparedBounds: PREPARED_BOUNDS, rasterBudget: RASTER_BUDGET, operationIdPrefix: "cb" });
  assert.equal(outcome.kind === "INVALID_INPUT" ? outcome.code : outcome.kind, "GATE_POLICY_REFUSED");
});

void test("CB17: a raster (execution) budget is an orchestration input, never recipe material -- any sufficient budget builds the same operations, reference views and RecipeHash; an insufficient one refuses", () => {
  const baselineOperations = JSON.stringify(mustBuild(CATALOG).operations);
  const baselineHash = recipeHashFor(CATALOG);
  const budgets: readonly GeometryCalibratedTierRecipeInput["rasterBudget"][] = [
    { maxReferenceViewCount: 10, maxRasterWidth: 512, maxRasterHeight: 512, maxTotalRasterPixels: 2_621_440 },
    { maxReferenceViewCount: 64, maxRasterWidth: 4096, maxRasterHeight: 4096, maxTotalRasterPixels: 1_000_000_000 },
  ];
  for (const [index, rasterBudget] of budgets.entries()) {
    const built = mustBuild(CATALOG, DEFAULT_SCENARIO, { rasterBudget });
    assert.equal(JSON.stringify(built.operations), baselineOperations, `budget ${String(index)} operations`);
    assert.equal(resolvedRecipeOf(built.operations).recipeHash, baselineHash, `budget ${String(index)} RecipeHash`);
    assert.equal(built.referenceViewCount, 10, `budget ${String(index)} reference view count`);
  }
  // an insufficient budget is a refusal, never a different (smaller) recipe
  const refused = buildOperations(CATALOG, DEFAULT_SCENARIO, { rasterBudget: { maxReferenceViewCount: 10, maxRasterWidth: 8, maxRasterHeight: 8, maxTotalRasterPixels: 640 } });
  assert.equal(refused.kind === "INVALID_INPUT" ? refused.code : refused.kind, "RIG_REFUSED");
});
