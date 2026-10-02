/**
 * Test category: RSP-6G-D integration of the SHIPPED Geometry Policy Catalog V1 with the product recipe stack.
 *
 * `geometry-calibrated-recipe-builder.test.ts` proves the builder's mechanics over a TEST_ONLY synthetic catalog. This file runs the REAL calibrated catalog
 * (`GEOMETRY_POLICY_CATALOG_V1`, generated from the committed calibration evidence) through the same path -- resolver -> DF-1 target -> full-coverage builder ->
 * `createRecipeOperation` -> the existing closed-key recipe parsers -- for EVERY role / relevance / tier / precision-level cell, and checks that
 *
 *   - no cell is missing and nothing falls back to a default (every cell builds AND parses);
 *   - what reaches a recipe is only absolute numbers (no catalog id, status, digest or provenance), so labels never move a RecipeHash while every emitted number
 *     does;
 *   - the execution and admission values the catalog calibrates agree with the product constants that enforce them (one number, one place), and the admission
 *     vocabulary evaluates sensibly over the shipped bounds.
 *
 * No number is asserted here as "the right value": the values are the evidence's, checked elsewhere against the corpus. These tests prove the plumbing and the
 * invariants a calibrated number must keep.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  GEOMETRY_INFORMATION_BUDGET_VERSION,
  GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
  GEOMETRY_POLICY_CATALOG_V1,
  GEOMETRY_RELEVANCE_HINTS,
  buildGeometryInformationBudgetRecord,
  buildMeshLocalPrecisionScaleEvidence,
  findGeometryPolicyCatalogInvalidity,
  findGeometryPolicyProvenance,
  geometryPolicyParameterId as pid,
  resolveGeometryPolicy,
  resolveGeometryTopologyTarget,
  type CandidateLadderTier,
  type GeometryAssetRole,
  type GeometryOccurrenceTransform,
  type GeometryPolicyCatalog,
  type GeometryPolicyResolution,
  type GeometryPrecisionIntent,
  type GeometryRelevanceHint,
  type GeometryTargetResolutionRecord,
} from "@retrostage-prep/geometry";

import { ASSET_SAFE_CLEANUP_OPERATION_TYPE } from "./asset-safe-cleanup-operation-definition.ts";
import { buildGeometryCalibratedTierRecipeOperations, type GeometryCalibratedTierRecipeOutcome } from "./geometry-calibrated-recipe-builder.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import {
  evaluateGeometryAdmission,
  GEOMETRY_ADMISSION_BOUND_NAMES,
  GEOMETRY_ADMISSION_VERSION,
  geometryAdmissionBoundParameterId,
  resolveGeometryAdmissionBoundsFromCatalog,
} from "./geometry-admission-policy.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import { DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS } from "./geometry-candidate-job.ts";
import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { buildPolicyFixtureManifest, policyFixtureGeometryAnalysisIdentity } from "./geometry-policy-mechanics-ladder-fixture.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import { parsePrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";
import { parseGeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";
import { DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS } from "./geometry-preparation-job.ts";
import {
  DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE,
  DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET,
  DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS,
} from "./gltf-transform-job.ts";

const CATALOG: GeometryPolicyCatalog = GEOMETRY_POLICY_CATALOG_V1;
const RELEVANCES: readonly GeometryRelevanceHint[] = GEOMETRY_RELEVANCE_HINTS;
const PRECISION_LEVELS: readonly GeometryPrecisionIntent[] = ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"];

const PREPARED_BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const;

function catalogNumber(parameterId: string): number {
  const provenance = findGeometryPolicyProvenance(CATALOG, parameterId);
  assert.ok(provenance !== undefined, `the catalog has ${parameterId}`);
  assert.equal(typeof provenance.value, "number", `${parameterId} is a number`);
  return provenance.value as number;
}

/** The raster budget the catalog calibrates for the Reference View Rig (the execution values the product enforces). */
const RASTER_BUDGET = {
  maxReferenceViewCount: catalogNumber(pid("execution.preservationRaster.maxReferenceViewCount")),
  maxRasterWidth: catalogNumber(pid("execution.preservationRaster.maxEdge")),
  maxRasterHeight: catalogNumber(pid("execution.preservationRaster.maxEdge")),
  maxTotalRasterPixels: catalogNumber(pid("execution.preservationRaster.maxTotalPixels")),
} as const;

const sourceGraphId = createSourceGraphId("graph-rsp6gd-catalog-integration");
const sourceAssetId = createSourceAssetId("asset-rsp6gd-catalog-integration-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gd-catalog-integration");

interface Scenario {
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  readonly precisionLevel: GeometryPrecisionIntent;
  readonly tier: CandidateLadderTier;
  readonly preparedTriangleCount: number;
  readonly attributePresence?: { readonly normal: boolean; readonly texcoordSet0: boolean };
}

function resolution(catalog: GeometryPolicyCatalog, scenario: Scenario): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy(
    {
      role: scenario.role,
      relevance: scenario.relevance,
      precisionLevel: scenario.precisionLevel,
      preparedBounds: PREPARED_BOUNDS,
      preparedTriangleCount: scenario.preparedTriangleCount,
      attributePresence: scenario.attributePresence ?? { normal: true, texcoordSet0: true },
    },
    catalog,
  );
  assert.equal(outcome.kind, "RESOLVED", outcome.kind === "INVALID_REQUEST" ? `${outcome.code}: ${outcome.reason}` : "");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

function targetRecord(res: GeometryPolicyResolution, scenario: Scenario): GeometryTargetResolutionRecord {
  const outcome = resolveGeometryTopologyTarget({
    basis: { identity: { sourceGraphHash: "sha256:ci", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" }, preparedTriangleCount: scenario.preparedTriangleCount, preparationEvidenceIdentity: "evidence:ci" },
    tier: scenario.tier,
    role: scenario.role,
    relevance: scenario.relevance,
    policy: res.targetResolutionPolicy,
  });
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.record;
}

function build(catalog: GeometryPolicyCatalog, scenario: Scenario): GeometryCalibratedTierRecipeOutcome {
  const res = resolution(catalog, scenario);
  return buildGeometryCalibratedTierRecipeOperations({ resolution: res, tier: scenario.tier, targetRecord: targetRecord(res, scenario), preparedBounds: PREPARED_BOUNDS, rasterBudget: RASTER_BUDGET, operationIdPrefix: "ci" });
}

function mustBuild(catalog: GeometryPolicyCatalog, scenario: Scenario) {
  const outcome = build(catalog, scenario);
  assert.ok(outcome.kind === "SIMPLIFICATION_TIER" || outcome.kind === "PRECISION_ONLY_TIER", `${JSON.stringify(scenario)}: ${outcome.kind === "INVALID_INPUT" ? `${outcome.code}: ${outcome.reason}` : outcome.kind}`);
  if (outcome.kind !== "SIMPLIFICATION_TIER" && outcome.kind !== "PRECISION_ONLY_TIER") throw new Error("unreachable");
  return outcome;
}

function resolvedRecipeOf(operations: readonly RecipeOperation[]): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [createResolvedResourceEntry({ sourceResourceId: sourceResourceIdRoot, referencePath: "fixture.glb", state: "RESOLVED", sourceAssetId, contentHash: "sha256:rsp6gd-catalog-integration" })],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6gd-catalog-integration"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6G-D Catalog Integration",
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

const DEFAULT_SCENARIO: Scenario = { role: "STATIC_PROP", relevance: "MID_VIEW", precisionLevel: "PRECISION_MEDIUM", tier: "Balanced", preparedTriangleCount: 2000 };

function recipeHashFor(catalog: GeometryPolicyCatalog, scenario: Scenario = DEFAULT_SCENARIO): string {
  return resolvedRecipeOf(mustBuild(catalog, scenario).operations).recipeHash;
}

// ---------------------------------------------------------------------------
// the shipped catalog builds and parses in every cell
// ---------------------------------------------------------------------------

void test("CI1: the shipped catalog is structurally valid", () => {
  assert.equal(findGeometryPolicyCatalogInvalidity(CATALOG), undefined);
});

void test("CI2: EVERY role x relevance x tier x precision-level x attribute-presence cell builds and parses through the real recipe parsers, for a reducible source and for one that needs no reduction", () => {
  const manifest = buildPolicyFixtureManifest(true);
  const toolchainIdentity = computeToolchainIdentity(manifest);
  const presences = [
    { normal: true, texcoordSet0: true },
    { normal: false, texcoordSet0: false },
  ] as const;
  let simplification = 0;
  let precisionOnly = 0;
  let noCandidate = 0;
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const relevance of RELEVANCES) {
      for (const tier of CANDIDATE_LADDER_TIERS) {
        for (const precisionLevel of PRECISION_LEVELS) {
          for (const attributePresence of presences) {
            for (const preparedTriangleCount of [2000, 1]) {
              const scenario: Scenario = { role, relevance, precisionLevel, tier, preparedTriangleCount, attributePresence };
              const label = `${role}/${relevance}/${tier}/${precisionLevel}/n=${String(preparedTriangleCount)}/attrs=${String(attributePresence.normal)}`;
              const outcome = build(CATALOG, scenario);
              if (outcome.kind === "NO_TRANSFORM_CANDIDATE") {
                // Only a source that needs no reduction AND a precision level that resolves to no quantization at this cell has no candidate.
                assert.equal(preparedTriangleCount, 1, label);
                noCandidate += 1;
                continue;
              }
              assert.ok(outcome.kind === "SIMPLIFICATION_TIER" || outcome.kind === "PRECISION_ONLY_TIER", `${label}: ${outcome.kind === "INVALID_INPUT" ? `${outcome.code}: ${outcome.reason}` : outcome.kind}`);
              if (outcome.kind !== "SIMPLIFICATION_TIER" && outcome.kind !== "PRECISION_ONLY_TIER") continue;
              const recipe = resolvedRecipeOf(outcome.operations);
              const geometryAnalysisIdentity = policyFixtureGeometryAnalysisIdentity(recipe);
              if (outcome.kind === "SIMPLIFICATION_TIER") {
                const parsed = parseCandidateLadderTierIntent({ resolvedRecipe: recipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity });
                assert.equal(parsed.kind, "PARSED", `${label}: ${parsed.kind === "PARSED" ? "" : parsed.reason}`);
                simplification += 1;
              } else {
                const parsed = parsePrecisionOnlyTierIntent({ resolvedRecipe: recipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity });
                assert.equal(parsed.kind, "PARSED", `${label}: ${parsed.kind === "PARSED" ? "" : "reason" in parsed ? parsed.reason : "not parsed"}`);
                precisionOnly += 1;
              }
              // A simplification tier's precision binding parses: REQUESTED when the recipe carries a position operation, NOT_REQUESTED when it carries none. A
              // PARSE_FAILED is never "no request". (A precision-only tier carries its own preservation anchor on the position operation and is parsed by its
              // own parser above.)
              if (outcome.kind === "SIMPLIFICATION_TIER") {
                const binding = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: recipe, toolchainIdentity, toolchainManifest: manifest, geometryAnalysisIdentity });
                assert.equal(binding.kind, "BOUND", `${label}: ${binding.kind === "PARSE_FAILED" ? `${binding.innerKind}: ${binding.reason}` : ""}`);
                if (binding.kind === "BOUND") {
                  const carriesPosition = outcome.operations.some((operation) => operation.operationType === QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE);
                  assert.equal(binding.binding.kind, carriesPosition ? "REQUESTED" : "NOT_REQUESTED", label);
                }
              }
            }
          }
        }
      }
    }
  }
  assert.ok(simplification > 0 && precisionOnly > 0, "both tier shapes were exercised");
  assert.ok(noCandidate > 0, "the no-candidate case was exercised");
});

void test("CI3: a role whose evidence found no safe POSITION step (NONE) still builds a quantizing tier -- the position operation says NONE, never another role's step", () => {
  const positionCell = (role: GeometryAssetRole, level: GeometryPrecisionIntent) => findGeometryPolicyProvenance(CATALOG, pid("precision.POSITION", role, level, "MID_VIEW"));
  const noneRoles = GEOMETRY_ASSET_ROLES.filter((role) => positionCell(role, "PRECISION_MEDIUM")?.value === null);
  // A NONE cell is whatever the evidence says; this test is about HOW it is carried, so it only runs over the cells that are NONE.
  for (const role of noneRoles) {
    const built = mustBuild(CATALOG, { ...DEFAULT_SCENARIO, role });
    const position = built.parameters.position as { position: { policy: string } } | undefined;
    const attributes = built.parameters.attributes;
    if (position !== undefined) assert.deepEqual(position.position, { policy: "NONE" }, `${role}: a NONE catalog cell is carried as policy NONE`);
    assert.ok(position !== undefined || attributes !== undefined || built.kind === "SIMPLIFICATION_TIER", `${role}: the tier is still a real candidate`);
  }
  // UNSPECIFIED never quantizes position where any measured role's evidence found no step.
  if (noneRoles.length > 0) assert.equal(positionCell("UNSPECIFIED", "PRECISION_MEDIUM")?.value, null, "UNSPECIFIED inherits a measured NONE");
});

// ---------------------------------------------------------------------------
// identity discipline with the real catalog
// ---------------------------------------------------------------------------

void test("CI4: no catalog id, version, status, digest or provenance text reaches any recipe operation of the shipped catalog", () => {
  const forbidden = ["rsp6g.geometry.", CATALOG.catalogVersion, CATALOG.statusLabel, CATALOG.evidenceDigest, CATALOG.selectionRuleVersion, CATALOG.protocolVersion, CATALOG.gridVersion, "UNSPECIFIED_MOST_CONSERVATIVE", "BORROWED_FROM_MEASURED_ROLE", "INSUFFICIENT_EVIDENCE", "fixtures."];
  for (const role of GEOMETRY_ASSET_ROLES) {
    for (const precisionLevel of PRECISION_LEVELS) {
      const built = mustBuild(CATALOG, { ...DEFAULT_SCENARIO, role, precisionLevel });
      const text = JSON.stringify(built.operations) + JSON.stringify(built.parameters);
      for (const label of forbidden) assert.equal(text.includes(label), false, `${role}/${precisionLevel}: ${label} must not appear in a recipe operation`);
    }
  }
});

void test("CI5: relabelling the shipped catalog (digests, limitations, fixture sets, derivations, statuses) does not change a RecipeHash; changing an emitted number does", () => {
  const baseline = recipeHashFor(CATALOG);
  const relabelled: GeometryPolicyCatalog = {
    ...CATALOG,
    evidenceDigest: "another-evidence-digest",
    families: CATALOG.families.map((family) => ({
      ...family,
      selectionRule: `${family.selectionRule}#relabelled`,
      measurementDigest: `relabelled-${family.measurementDigest}`,
      entries: family.entries.map((entry) => ({ ...entry, limitation: "relabelled", derivation: entry.derivation === "MEASURED" ? "DIRECT" : entry.derivation, bindingFixtureSetId: null })),
    })),
  };
  assert.equal(recipeHashFor(relabelled), baseline, "labels are not recipe material");

  const retentionId = pid("retention", "STATIC_PROP", "Balanced", "MID_VIEW");
  const retention = catalogNumber(retentionId);
  const changed = (id: string, value: number): GeometryPolicyCatalog => ({
    ...CATALOG,
    families: CATALOG.families.map((family) => ({ ...family, entries: family.entries.map((entry) => (entry.parameterId === id ? { ...entry, value, selectedCandidate: value } : entry)) })),
  });
  assert.notEqual(recipeHashFor(changed(retentionId, Math.max(0.01, retention - 0.07))), baseline, "an emitted number is recipe material");
  assert.equal(recipeHashFor(CATALOG), baseline, "deterministic");
});

void test("CI6: the RecipeHash is independent of catalog-side provenance order and of operation-id stems, and different tiers / roles / precision levels with different numbers differ", () => {
  const first = recipeHashFor(CATALOG);
  const reversed: GeometryPolicyCatalog = { ...CATALOG, families: [...CATALOG.families].reverse().map((family) => ({ ...family, entries: [...family.entries].reverse() })) };
  assert.equal(recipeHashFor(reversed), first, "catalog entry order is not recipe material");
  const hashes = CANDIDATE_LADDER_TIERS.map((tier) => recipeHashFor(CATALOG, { ...DEFAULT_SCENARIO, tier }));
  assert.equal(new Set(hashes).size, 3, "the three tiers are three different recipes");
});

// ---------------------------------------------------------------------------
// execution / admission parity with the product constants
// ---------------------------------------------------------------------------

void test("CI7: the catalog's execution values equal the product constants that enforce them (one number, one place)", () => {
  assert.equal(catalogNumber(pid("execution.deepAnalysisTrianglesPerPrimitive")), DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET);
  assert.equal(catalogNumber(pid("execution.deepAnalysisCumulativeTrianglesPerSource")), DEFAULT_GEOMETRY_DEEP_ANALYSIS_CUMULATIVE_TRIANGLE_BUDGET_PER_SOURCE);
  assert.equal(catalogNumber(pid("execution.jobTimeoutMs.inspection")), DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS);
  assert.equal(catalogNumber(pid("execution.jobTimeoutMs.preparation")), DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS);
  assert.equal(catalogNumber(pid("execution.jobTimeoutMs.candidate")), DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS);
  assert.equal(catalogNumber(pid("execution.preservationRaster.maxTotalPixels")), RASTER_BUDGET.maxReferenceViewCount * RASTER_BUDGET.maxRasterWidth * RASTER_BUDGET.maxRasterHeight);
});

void test("CI8: the shipped admission bounds resolve, are mutually consistent, and never exceed what the product's deep-analysis budget can actually analyse", () => {
  const outcome = resolveGeometryAdmissionBoundsFromCatalog(CATALOG);
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") return;
  for (const name of GEOMETRY_ADMISSION_BOUND_NAMES) {
    assert.equal(outcome.bounds[name], catalogNumber(geometryAdmissionBoundParameterId(name)), name);
  }
  const { bounds } = outcome;
  assert.ok(bounds.fullEvidenceMaxPrimitiveTriangles !== null && bounds.fullEvidenceMaxPrimitiveTriangles <= DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET, "a primitive the per-primitive deep budget refuses is never admitted for full evidence");
  assert.ok(bounds.reducedEvidenceMaxPrimitiveTriangles !== null && bounds.reducedEvidenceMaxPrimitiveTriangles <= DEFAULT_GEOMETRY_DEEP_ANALYSIS_TRIANGLE_BUDGET, "nor for reduced evidence");
  assert.ok((bounds.reducedEvidenceMaxSourceTriangles ?? 0) >= (bounds.fullEvidenceMaxSourceTriangles ?? Infinity));
});

void test("CI9: the admission vocabulary over the shipped bounds -- PROCESS, PROCESS_REDUCED_EVIDENCE, DEFER_TO_SUBSET, REJECT_WITH_DIAGNOSTIC (no ranking, no candidate disposition)", () => {
  const outcome = resolveGeometryAdmissionBoundsFromCatalog(CATALOG);
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") return;
  const { bounds } = outcome;
  const fullPrimitive = bounds.fullEvidenceMaxPrimitiveTriangles as number;
  const fullSource = bounds.fullEvidenceMaxSourceTriangles as number;
  const reducedSource = bounds.reducedEvidenceMaxSourceTriangles as number;
  const maxBytes = bounds.maxSourceBytes as number;

  assert.equal(evaluateGeometryAdmission({ sourceBytes: 1_000, primitiveTriangleCounts: [1000, 2000] }, bounds).outcome, "PROCESS");
  const manyPrimitivesAboveFull = Array.from({ length: Math.floor(fullSource / fullPrimitive) + 2 }, () => fullPrimitive);
  assert.ok(manyPrimitivesAboveFull.reduce((a, b) => a + b, 0) > fullSource && manyPrimitivesAboveFull.reduce((a, b) => a + b, 0) <= reducedSource);
  assert.equal(evaluateGeometryAdmission({ sourceBytes: 1_000, primitiveTriangleCounts: manyPrimitivesAboveFull }, bounds).outcome, "PROCESS_REDUCED_EVIDENCE");
  assert.equal(evaluateGeometryAdmission({ sourceBytes: 1_000, primitiveTriangleCounts: [100, fullPrimitive * 3] }, bounds).outcome, "DEFER_TO_SUBSET", "one primitive above every bound, another within: a strict subset exists");
  assert.equal(evaluateGeometryAdmission({ sourceBytes: 1_000, primitiveTriangleCounts: [fullPrimitive * 3] }, bounds).outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.equal(evaluateGeometryAdmission({ sourceBytes: maxBytes + 1, primitiveTriangleCounts: [10] }, bounds).outcome, "REJECT_WITH_DIAGNOSTIC");
  assert.equal(evaluateGeometryAdmission({ sourceBytes: maxBytes, primitiveTriangleCounts: [10] }, bounds).outcome, "PROCESS", "the bound itself is admitted (the bound is the largest observed OK)");

  // CORR1: maxSourceBytes is a FULL-SOURCE bound -- exceeding it never admits the whole source, but it does not outrank a valid strict-subset continuation.
  assert.equal(evaluateGeometryAdmission({ sourceBytes: maxBytes + 1, primitiveTriangleCounts: [10, 20] }, bounds).outcome, "DEFER_TO_SUBSET", "bytes above the bound, two primitives, a strict subset within the full-evidence bounds");
  assert.equal(evaluateGeometryAdmission({ sourceBytes: maxBytes + 1, primitiveTriangleCounts: [fullPrimitive * 3, fullPrimitive * 4] }, bounds).outcome, "REJECT_WITH_DIAGNOSTIC", "bytes above the bound and no strict subset within the full-evidence bounds");
  // Aggregate above even the reduced-evidence source bound while every primitive individually fits the primitive bound: a strict subset still fits.
  const aggregateAboveReduced = Array.from({ length: Math.floor(reducedSource / fullPrimitive) + 1 }, () => fullPrimitive);
  assert.ok(aggregateAboveReduced.reduce((a, b) => a + b, 0) > reducedSource && aggregateAboveReduced.every((count) => count <= fullPrimitive));
  const aggregateDecision = evaluateGeometryAdmission({ sourceBytes: 1_000, primitiveTriangleCounts: aggregateAboveReduced }, bounds);
  assert.equal(aggregateDecision.outcome, "DEFER_TO_SUBSET");
  assert.equal(aggregateDecision.reasons.some((reason) => reason.code === "PRIMITIVE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"), false);
});

// ---------------------------------------------------------------------------
// CORR1: scale-risk / information-budget / admission diagnostics are NOT identity material
// ---------------------------------------------------------------------------

const IDENTITY_4X4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;

function scaledOccurrence(occurrenceId: string, scale: readonly [number, number, number]): GeometryOccurrenceTransform {
  const [sx, sy, sz] = scale;
  return { occurrenceId, localMatrix: IDENTITY_4X4, worldMatrix: [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1] };
}

function allTierTargetRecords(res: GeometryPolicyResolution, scenario: Scenario): Record<CandidateLadderTier, GeometryTargetResolutionRecord> {
  return {
    Conservative: targetRecord(res, { ...scenario, tier: "Conservative" }),
    Balanced: targetRecord(res, { ...scenario, tier: "Balanced" }),
    Aggressive: targetRecord(res, { ...scenario, tier: "Aggressive" }),
  };
}

void test("CI10: scale-risk evidence, the information-budget record and admission diagnostics are NOT recipe or toolchain material -- RecipeHash, recipe text and ToolchainIdentity are identical with and without them", () => {
  const manifest = buildPolicyFixtureManifest(true);
  const toolchainBefore = JSON.stringify(computeToolchainIdentity(manifest));
  const admissionBounds = resolveGeometryAdmissionBoundsFromCatalog(CATALOG);
  assert.equal(admissionBounds.kind, "RESOLVED");
  if (admissionBounds.kind !== "RESOLVED") return;

  const scenarios: readonly Scenario[] = [
    DEFAULT_SCENARIO,
    { ...DEFAULT_SCENARIO, role: "UNSPECIFIED", precisionLevel: "PRECISION_HIGH", tier: "Conservative" },
    { ...DEFAULT_SCENARIO, relevance: "CLOSE_VIEW", precisionLevel: "PRECISION_COARSE", tier: "Aggressive" },
  ];
  const scaleStates: readonly (readonly GeometryOccurrenceTransform[] | undefined)[] = [
    undefined,
    [],
    [scaledOccurrence("a", [1, 1, 1])],
    [scaledOccurrence("a", [8, 8, 8])],
    [scaledOccurrence("a", [0.125, 0.125, 0.125])],
    [scaledOccurrence("a", [1, 4, 0.25])],
    [scaledOccurrence("a", [1, 1, 1]), scaledOccurrence("b", [8, 8, 8]), scaledOccurrence("c", [1, 4, 0.25])],
  ];

  for (const scenario of scenarios) {
    const built = mustBuild(CATALOG, scenario);
    const hashBefore = resolvedRecipeOf(built.operations).recipeHash;
    const textBefore = JSON.stringify(built.operations) + JSON.stringify(built.parameters);
    const res = resolution(CATALOG, scenario);
    const records = allTierTargetRecords(res, scenario);
    for (const occurrences of scaleStates) {
      const scaleRiskEvidence = buildMeshLocalPrecisionScaleEvidence({ position: res.precision.position, occurrences });
      const record = buildGeometryInformationBudgetRecord({
        resolution: res,
        preparedBounds: PREPARED_BOUNDS,
        preparedTriangleCount: scenario.preparedTriangleCount,
        targetRecordsByTier: records,
        silhouetteEvidence: { availability: "NOT_MEASURED", reason: "CI10_NOT_SUPPLIED" },
        materialComplexityEvidence: { availability: "NOT_APPLICABLE", reason: "CI10_NOT_APPLICABLE" },
        scaleRiskEvidence,
      });
      assert.equal(record.scaleRiskEvidence.status, scaleRiskEvidence.status);
      for (const sourceBytes of [1_000, admissionBounds.bounds.maxSourceBytes ?? 0, (admissionBounds.bounds.maxSourceBytes ?? 0) + 1]) {
        evaluateGeometryAdmission({ sourceBytes, primitiveTriangleCounts: [10, 20] }, admissionBounds.bounds);
      }
      const after = mustBuild(CATALOG, scenario);
      assert.equal(resolvedRecipeOf(after.operations).recipeHash, hashBefore, `${JSON.stringify(scenario)}: the RecipeHash is independent of the diagnostics`);
      assert.equal(JSON.stringify(after.operations) + JSON.stringify(after.parameters), textBefore, "and so is every recipe operation and parameter");
    }
    // the recipe text carries none of the diagnostic vocabulary
    for (const label of [
      "MESH_LOCAL_PRECISION_SCALE",
      "meshLocalPrecisionScaleEvidence",
      "scaleRisk",
      "silhouetteEvidence",
      "materialComplexityEvidence",
      "evidenceCoverage",
      "geometryInformationBudget",
      "heavySourceAdmission",
      GEOMETRY_ADMISSION_VERSION,
      GEOMETRY_INFORMATION_BUDGET_VERSION,
      GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
    ]) {
      assert.equal(textBefore.includes(label), false, `${label} must not appear in a recipe operation`);
    }
  }

  assert.equal(JSON.stringify(computeToolchainIdentity(manifest)), toolchainBefore, "ToolchainIdentity is a function of the manifest alone");
  for (const marker of [GEOMETRY_ADMISSION_VERSION, GEOMETRY_INFORMATION_BUDGET_VERSION, GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION, CATALOG.catalogVersion]) {
    assert.equal(toolchainBefore.includes(marker), false, `${marker} is not ToolchainIdentity material`);
    assert.equal(JSON.stringify(manifest).includes(marker), false, `${marker} is not in the toolchain manifest`);
  }
});

void test("CI11: the recipe builder, the recipe parsers and the admission module do not import the diagnostic modules (no recipe or identity input exists for them)", () => {
  const importsOf = (file: string): readonly string[] => [...readFileSync(new URL(file, import.meta.url), "utf8").matchAll(/from "([^"]+)"/g)].map((match) => match[1] ?? "");
  for (const file of ["./geometry-calibrated-recipe-builder.ts", "./geometry-precision-recipe.ts", "./geometry-candidate-ladder-recipe.ts", "./geometry-precision-only-recipe.ts"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.equal(/InformationBudget|MeshLocalPrecisionScale|geometry-precision-scale-risk|evaluateGeometryAdmission|GeometryAdmissionDecision/.test(source), false, `${file} does not read the budget / scale / admission diagnostics`);
  }
  // admission is a pure decision over numbers: it imports no recipe, identity or catalog-resolution module.
  assert.deepEqual(
    importsOf("./geometry-admission-policy.ts").filter((specifier) => /recipe|toolchain|identity|processing-ir|translation-core|project-domain/i.test(specifier)),
    [],
  );
});
