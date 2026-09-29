/**
 * RSP-6B prompt §20 test matrix item S ("processing-ir integration: stage
 * assignment correct; preconditions enforced; invalidations explicit;
 * unavailable capability fails visibly; technical repair evidence
 * visible; no aesthetic operation secretly inserted"), corrected by
 * RSP-6B CORR1 blocker 3 (Source 18 stage ownership) to prove the split
 * two-operation declaration (`GeometryNormalizeCoordinates` at
 * `NORMALIZE`, `GeometrySafeTechnicalCleanup` at `TOPOLOGY`), exercised
 * against the REAL `@retrostage-prep/processing-ir`/
 * `@retrostage-prep/translation-core`/`@retrostage-prep/project-domain`
 * machinery -- the same `resolveRecipe` -> `resolveAssetTranslationPlan`
 * pipeline `packages/processing-ir/src/processing-ir.test.ts` already
 * exercises for its own fixture operations, reused here rather than
 * re-invented.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createProfileId,
  createRecipeId,
  createRecipeOperationId,
  createSchemaVersion,
  createSourceAssetId,
  createSourceGraphId,
  createSourceResourceId,
} from "@retrostage-prep/contracts";
import {
  createProfileComposition,
  createRecipe,
  createRecipeOperation,
  createResolvedResourceEntry,
  createSourceResourceGraph,
} from "@retrostage-prep/project-domain";
import { createOperationClassificationRegistry, resolveRecipe } from "@retrostage-prep/translation-core";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeToolchainIdentity,
  createCapabilityManifest,
  createOperationDefinitionRegistry,
  createPlanningFacts,
  createTechnicalRepairRegistry,
  evaluateOperationPreconditions,
  requireOperationDefinition,
  resolveAssetTranslationPlan,
  resolveOperationCapability,
  type CapabilityManifest,
} from "@retrostage-prep/processing-ir";

import {
  createGeometryNormalizeCoordinatesOperationDefinition,
  createGeometrySafeTechnicalCleanupOperationDefinition,
  GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY,
  GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE,
  GEOMETRY_PREPARATION_REQUIRED_FACT,
  GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY,
  GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE,
} from "./geometry-preparation-operation-definition.ts";

const normalizeDefinition = createGeometryNormalizeCoordinatesOperationDefinition();
const cleanupDefinition = createGeometrySafeTechnicalCleanupOperationDefinition();

void test("S/CORR1-3: GeometryNormalizeCoordinates is stage NORMALIZE, invalidates only geometryCoordinateBasis, and never claims to touch vertex/triangle counts", () => {
  assert.equal(normalizeDefinition.stage, "NORMALIZE");
  assert.equal(normalizeDefinition.semanticClass, "BAKED_ASSET_OPERATION");
  assert.deepEqual([...normalizeDefinition.invalidates], ["geometryCoordinateBasis"]);
  assert.deepEqual(normalizeDefinition.lossDimensions, [], "no lossy dimension -- RSP-6B repairs are provably lossless technical cleanup, not simplification");
  assert.ok(normalizeDefinition.preserves.includes("positions"));
  assert.ok(!normalizeDefinition.preserves.includes("skinJointsWeights"), "this operation never claims to safely transform skin data");
});

void test("S/CORR1-3: GeometrySafeTechnicalCleanup is stage TOPOLOGY, invalidates only vertex/triangle counts, and never claims to touch the coordinate basis", () => {
  assert.equal(cleanupDefinition.stage, "TOPOLOGY");
  assert.equal(cleanupDefinition.semanticClass, "BAKED_ASSET_OPERATION");
  assert.deepEqual([...cleanupDefinition.invalidates].sort(), ["geometryTriangleCount", "geometryVertexCount"]);
  assert.ok(!cleanupDefinition.invalidates.includes("geometryCoordinateBasis"), "cleanup never claims to touch the coordinate basis -- that is GeometryNormalizeCoordinates's own concern");
  assert.deepEqual(cleanupDefinition.lossDimensions, []);
  assert.ok(cleanupDefinition.preserves.includes("uvSets"));
  assert.ok(!cleanupDefinition.preserves.includes("skinJointsWeights"));
});

void test("S: preconditions are enforced on both operations -- the required fact is BLOCKED when absent, SATISFIED when present", () => {
  const noFacts = createPlanningFacts([]);
  assert.equal(evaluateOperationPreconditions(normalizeDefinition, noFacts).outcome, "BLOCKED");
  assert.equal(evaluateOperationPreconditions(cleanupDefinition, noFacts).outcome, "BLOCKED");

  const withFact = createPlanningFacts([GEOMETRY_PREPARATION_REQUIRED_FACT]);
  assert.equal(evaluateOperationPreconditions(normalizeDefinition, withFact).outcome, "SATISFIED");
  assert.equal(evaluateOperationPreconditions(cleanupDefinition, withFact).outcome, "SATISFIED");
});

void test("S: an unadmitted capability fails visibly (CAPABILITY_UNAVAILABLE), never silently, for either operation independently", () => {
  const emptyManifest: CapabilityManifest = createCapabilityManifest([]);
  assert.equal(resolveOperationCapability(normalizeDefinition, emptyManifest).status, "UNAVAILABLE");
  assert.equal(resolveOperationCapability(cleanupDefinition, emptyManifest).status, "UNAVAILABLE");

  // Admitting only ONE of the two capabilities must not accidentally
  // admit the other -- they are genuinely independent capability keys.
  const onlyNormalizeManifest: CapabilityManifest = createCapabilityManifest([
    { capability: GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(normalizeDefinition, onlyNormalizeManifest).status, "AVAILABLE");
  assert.equal(resolveOperationCapability(cleanupDefinition, onlyNormalizeManifest).status, "UNAVAILABLE");
});

void test("S: both registered in a real OperationDefinitionRegistry and retrievable by requireOperationDefinition (fail-closed lookup)", () => {
  const registry = createOperationDefinitionRegistry([normalizeDefinition, cleanupDefinition]);
  assert.equal(requireOperationDefinition(registry, GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE).implementationCapability, GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY);
  assert.equal(requireOperationDefinition(registry, GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE).implementationCapability, GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY);
  assert.throws(() => requireOperationDefinition(registry, "SomeOtherUnregisteredOperation"));
});

// ---------------------------------------------------------------------------
// End-to-end: a real Recipe (both operations authored together) ->
// resolveRecipe -> resolveAssetTranslationPlan, exactly mirroring
// processing-ir's own test fixture-construction pattern.
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-rsp6b-corr1-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6b-corr1-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6b-corr1-fixture");

function buildResolvedRecipeFixture(facts: readonly string[]) {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6b-corr1-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6b-corr1-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6B CORR1 Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      // Authored deliberately out of stage order (cleanup listed first) --
      // the plan's own stage-order sort, not authored order, must be what
      // actually determines execution order (this is exactly what proves
      // NORMALIZE really precedes TOPOLOGY at the planning level, rather
      // than merely by coincidence of authoring order).
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6b-cleanup"),
        operationType: GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6b-normalize"),
        operationType: GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([
    [GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    [GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
  ]);
  const resolvedRecipe = resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  return { resolvedRecipe, planningFacts: createPlanningFacts(facts) };
}

function buildToolchainIdentity(capabilities: CapabilityManifest) {
  return computeToolchainIdentity({
    prepEngineVersion: "prep-engine-rsp6b-corr1-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  });
}

void test("S/CORR1-3: full pipeline -- both operations reach the plan, NORMALIZE strictly before TOPOLOGY regardless of authored order, and nothing else is secretly inserted", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([GEOMETRY_PREPARATION_REQUIRED_FACT]);
  const operationDefinitions = createOperationDefinitionRegistry([normalizeDefinition, cleanupDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities),
    operationDefinitions,
    capabilities,
    planningFacts,
  });

  assert.equal(plan.blocked.length, 0);
  assert.equal(plan.steps.length, 2, "no aesthetic or unrelated operation is secretly inserted alongside the two authored operations");

  // Both plan steps are authored (never planner-inserted REPAIR steps --
  // this fixture registers no TechnicalRepairRegistry entries), so this
  // narrows PlannedStep -> PlannedOperationStep before reading
  // operationType (only PlannedOperationStep carries that field).
  const authoredSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "AUTHORED" }> => s.kind === "AUTHORED");
  assert.equal(authoredSteps.length, 2, "both steps must be AUTHORED, never a planner-inserted REPAIR step");
  const normalizeStep = authoredSteps.find((s) => s.operationType === GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE);
  const cleanupStep = authoredSteps.find((s) => s.operationType === GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE);
  assert.ok(normalizeStep !== undefined && cleanupStep !== undefined);
  assert.equal(normalizeStep.stage, "NORMALIZE");
  assert.equal(cleanupStep.stage, "TOPOLOGY");

  const normalizeIndex = plan.steps.indexOf(normalizeStep);
  const cleanupIndex = plan.steps.indexOf(cleanupStep);
  assert.ok(
    normalizeIndex < cleanupIndex,
    `GeometryNormalizeCoordinates (NORMALIZE) must be ordered strictly before GeometrySafeTechnicalCleanup (TOPOLOGY) in the resolved plan, even though it was authored second in the recipe (normalizeIndex=${String(normalizeIndex)}, cleanupIndex=${String(cleanupIndex)})`,
  );
});

void test("S: full pipeline -- without the required fact, both operations are BLOCKED in the plan, never silently dropped or silently allowed", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([]); // no facts
  const operationDefinitions = createOperationDefinitionRegistry([normalizeDefinition, cleanupDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities),
    operationDefinitions,
    capabilities,
    planningFacts,
  });

  assert.equal(plan.steps.length, 0);
  assert.equal(plan.blocked.length, 2);
  const blockedTypes = plan.blocked.map((b) => b.operationType).sort();
  assert.deepEqual(blockedTypes, [GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE, GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE].sort());
  for (const blocked of plan.blocked) {
    assert.equal(blocked.reason, "PRECONDITION_BLOCKED");
  }
});
