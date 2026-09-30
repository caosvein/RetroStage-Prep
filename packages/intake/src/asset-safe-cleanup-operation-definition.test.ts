/**
 * RSP-6G-B1 test matrix: proves the real `AssetSafeCleanup`
 * `ProcessingOperationDefinition` (`asset-safe-cleanup-operation-definition.ts`)
 * behaves correctly under the REAL `@retrostage-prep/processing-ir`/
 * `@retrostage-prep/translation-core`/`@retrostage-prep/project-domain`
 * machinery -- mirrors `geometry-precision-operation-definition.test.ts`'s
 * structure (definition-field assertions; precondition/capability
 * behavior; registry lookup; a full `resolveRecipe` ->
 * `resolveAssetTranslationPlan` pipeline).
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
import { ASSET_SEMANTICS_NORMALIZATION_VERSION, PRESERVATION_FEATURES } from "@retrostage-prep/asset-semantics";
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
  type PlannedStep,
} from "@retrostage-prep/processing-ir";
import { ASSET_SAFE_CLEANUP_CAPABILITY, RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION } from "@retrostage-prep/geometry";

import {
  ASSET_PAYLOAD_BYTES_INVALIDATION_TAG,
  ASSET_RESOURCE_INVENTORY_INVALIDATION_TAG,
  ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY,
  ASSET_SAFE_CLEANUP_OPERATION_TYPE,
  createAssetSafeCleanupOperationDefinition,
} from "./asset-safe-cleanup-operation-definition.ts";
import {
  createSimplifyMeshOperationDefinition,
  GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT,
  SIMPLIFY_MESH_CAPABILITY,
  SIMPLIFY_MESH_OPERATION_TYPE,
} from "./geometry-candidate-operation-definition.ts";
import {
  createQuantizeGeometryPositionsOperationDefinition,
  QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY,
  QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
} from "./geometry-precision-operation-definition.ts";

const cleanupDefinition = createAssetSafeCleanupOperationDefinition();
const simplifyDefinition = createSimplifyMeshOperationDefinition();
const quantizeDefinition = createQuantizeGeometryPositionsOperationDefinition();

void test("CD-1: AssetSafeCleanup is stage TOPOLOGY, BAKED_ASSET_OPERATION, LOGICALLY_DETERMINISTIC, with the real ASSET_SAFE_CLEANUP capability", () => {
  assert.equal(cleanupDefinition.operationType, "AssetSafeCleanup");
  assert.equal(cleanupDefinition.operationType, ASSET_SAFE_CLEANUP_OPERATION_TYPE);
  assert.equal(cleanupDefinition.stage, "TOPOLOGY");
  assert.equal(cleanupDefinition.semanticClass, "BAKED_ASSET_OPERATION");
  assert.equal(cleanupDefinition.determinismClass, "LOGICALLY_DETERMINISTIC");
  assert.equal(cleanupDefinition.implementationCapability, "ASSET_SAFE_CLEANUP");
  assert.equal(cleanupDefinition.implementationCapability, ASSET_SAFE_CLEANUP_CAPABILITY);
  assert.equal(ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, ASSET_SAFE_CLEANUP_CAPABILITY);
  assert.equal(cleanupDefinition.preconditions.length, 0, "cleanup needs no upstream readiness fact -- it is what runs first");
});

void test("CD-2: invalidates the asset payload/resource inventory ONLY -- never a geometry-value, topology-count or tangent tag", () => {
  assert.deepEqual([...cleanupDefinition.invalidates].sort(), [ASSET_PAYLOAD_BYTES_INVALIDATION_TAG, ASSET_RESOURCE_INVENTORY_INVALIDATION_TAG].sort());
  for (const tag of ["tangents", "geometryPositionBounds", "geometrySilhouetteEvidence", "geometryPreviewCache", "geometryPositionMetrics", "geometryTriangleCount", "geometryVertexCount", "topologyMetrics"]) {
    assert.ok(!cleanupDefinition.invalidates.includes(tag), `${tag} must not be invalidated -- cleanup never alters a primitive's vertex values, indices or counts`);
  }
});

void test("CD-3: preserves EVERY governed PreservationFeature (nothing semantic is ever dropped) and declares exactly the metadata/extension loss dimension", () => {
  assert.deepEqual([...cleanupDefinition.preserves].sort(), [...PRESERVATION_FEATURES].sort());
  assert.deepEqual([...cleanupDefinition.lossDimensions], ["metadataExtensionInformation"]);
});

void test("CD-4: no precondition fact is required -- SATISFIED with an empty planning-fact set", () => {
  assert.equal(evaluateOperationPreconditions(cleanupDefinition, createPlanningFacts([])).outcome, "SATISFIED");
});

void test("CD-5: an unadmitted ASSET_SAFE_CLEANUP capability is UNAVAILABLE, independent of every other capability", () => {
  assert.equal(resolveOperationCapability(cleanupDefinition, createCapabilityManifest([])).status, "UNAVAILABLE");
  const others: CapabilityManifest = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(cleanupDefinition, others).status, "UNAVAILABLE");
  const admitted: CapabilityManifest = createCapabilityManifest([
    { capability: ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, implementationVersion: RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(cleanupDefinition, admitted).status, "AVAILABLE");
  assert.equal(resolveOperationCapability(simplifyDefinition, admitted).status, "UNAVAILABLE", "admitting cleanup must never accidentally admit simplification");
});

void test("CD-6: registered in a real OperationDefinitionRegistry and retrievable by requireOperationDefinition", () => {
  const registry = createOperationDefinitionRegistry([cleanupDefinition, simplifyDefinition, quantizeDefinition]);
  assert.equal(requireOperationDefinition(registry, ASSET_SAFE_CLEANUP_OPERATION_TYPE).implementationCapability, ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY);
  assert.throws(() => requireOperationDefinition(registry, "SomeOtherUnregisteredOperation"));
});

// ---------------------------------------------------------------------------
// End-to-end planner pipeline.
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-rsp6gb-od-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6gb-od-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gb-od-fixture");

function buildResolvedRecipeFixture(operationTypes: readonly string[]) {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6gb-od-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6gb-od-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6G-B OD Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: operationTypes.map((operationType, index) =>
      createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gb-od-${String(index)}`), operationType, enabled: true, parameters: {} }),
    ),
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      [ASSET_SAFE_CLEANUP_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

const ALL_CAPABILITIES: CapabilityManifest = createCapabilityManifest([
  { capability: ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, implementationVersion: RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
]);

function plan(operationTypes: readonly string[], capabilities: CapabilityManifest, facts: readonly string[]) {
  return resolveAssetTranslationPlan({
    resolvedRecipe: buildResolvedRecipeFixture(operationTypes),
    toolchainIdentity: computeToolchainIdentity({
      prepEngineVersion: "prep-engine-rsp6gb-od-fixture",
      processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
      semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
      capabilities,
      technicalRepairs: createTechnicalRepairRegistry([]),
    }),
    operationDefinitions: createOperationDefinitionRegistry([cleanupDefinition, simplifyDefinition, quantizeDefinition]),
    capabilities,
    planningFacts: createPlanningFacts(facts),
  });
}

function authoredTypes(steps: readonly PlannedStep[]): string[] {
  return steps.filter((step): step is Extract<PlannedStep, { readonly kind: "AUTHORED" }> => step.kind === "AUTHORED").map((step) => step.operationType);
}

void test("CD-7: a cleanup-only recipe plans exactly ONE authored step (no facts needed), with the declared invalidation/preservation/loss metadata and no inserted repair", () => {
  const result = plan([ASSET_SAFE_CLEANUP_OPERATION_TYPE], ALL_CAPABILITIES, []);
  assert.equal(result.blocked.length, 0);
  assert.equal(result.steps.length, 1, "no repair or unrelated operation is secretly inserted");
  const [step] = result.steps;
  assert.ok(step !== undefined && step.kind === "AUTHORED");
  assert.equal(step.stage, "TOPOLOGY");
  assert.equal(step.implementationCapability, ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY);
  assert.deepEqual([...step.invalidates].sort(), [ASSET_PAYLOAD_BYTES_INVALIDATION_TAG, ASSET_RESOURCE_INVENTORY_INVALIDATION_TAG].sort());
  assert.deepEqual([...step.lossDimensions], ["metadataExtensionInformation"]);
});

void test("CD-8: an unadmitted capability BLOCKS the operation visibly (CAPABILITY_UNAVAILABLE), never silently dropping it", () => {
  const result = plan([ASSET_SAFE_CLEANUP_OPERATION_TYPE], createCapabilityManifest([]), []);
  assert.equal(result.steps.length, 0);
  assert.equal(result.blocked.length, 1);
  assert.equal(result.blocked[0]?.reason, "CAPABILITY_UNAVAILABLE");
});

void test("CD-9: cleanup (TOPOLOGY) is planner-ordered strictly before QuantizeGeometryPositions (GEOMETRY_ATTRIBUTES) regardless of authoring order", () => {
  const result = plan([QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE], ALL_CAPABILITIES, [GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  assert.equal(result.blocked.length, 0);
  const order = authoredTypes(result.steps);
  assert.equal(order.length, 3);
  assert.ok(order.indexOf(ASSET_SAFE_CLEANUP_OPERATION_TYPE) < order.indexOf(QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE));
  assert.ok(order.indexOf(SIMPLIFY_MESH_OPERATION_TYPE) < order.indexOf(QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE));
});

void test("CD-10: the GENERIC planner keeps SAME-stage order against SimplifyMesh as authored (planner unchanged); a B recipe authoring simplify BEFORE cleanup is rejected before execution at the trusted boundary with INVALID_OPERATION_ORDER (asset-safe-cleanup-recipe.test.ts CL-O2)", () => {
  const cleanupFirst = authoredTypes(plan([ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE], ALL_CAPABILITIES, [GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]).steps);
  assert.deepEqual(cleanupFirst, [ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE]);
  // Generic planner behavior only: this order never reaches the planner for a B recipe (the boundary rejects it first).
  const simplifyFirst = authoredTypes(plan([SIMPLIFY_MESH_OPERATION_TYPE, ASSET_SAFE_CLEANUP_OPERATION_TYPE], ALL_CAPABILITIES, [GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]).steps);
  assert.deepEqual(simplifyFirst, [SIMPLIFY_MESH_OPERATION_TYPE, ASSET_SAFE_CLEANUP_OPERATION_TYPE]);
});
