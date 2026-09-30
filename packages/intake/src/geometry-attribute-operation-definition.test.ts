/**
 * RSP-6G-B2 test matrix: proves the real `QuantizeGeometryAttributes`
 * `ProcessingOperationDefinition` (`geometry-attribute-operation-definition.ts`)
 * behaves correctly under the REAL `@retrostage-prep/processing-ir`/
 * `@retrostage-prep/translation-core`/`@retrostage-prep/project-domain`
 * machinery -- mirrors `geometry-precision-operation-definition.test.ts`
 * and `asset-safe-cleanup-operation-definition.test.ts`: definition-field
 * assertions; precondition/capability behavior; registry lookup; and a
 * full `resolveRecipe` -> `resolveAssetTranslationPlan` pipeline that
 * pins the required Stage-40 ORDER:
 *
 *   existing cleanup (Stage 30) -> simplify/topology (Stage 30)
 *     -> QuantizeGeometryPositions -> QuantizeGeometryAttributes
 *     -> planner-inserted RegenerateTangents (exactly ONE, after the LAST
 *        authored tangent invalidator) -> Stage-100 validation.
 *
 * SAME-STAGE ORDER (RSP-6G-B CORR1): the GENERIC planner orders
 * operations of the SAME stage by author order only (unchanged; AD-7b/AD-8
 * pin that generic behavior). The worker's real B orders are fixed --
 * Stage 30 cleanup-before-simplify, Stage 40 positions-before-attributes --
 * so a B recipe authoring the opposite order is REJECTED BEFORE EXECUTION at
 * the trusted recipe boundary with `INVALID_OPERATION_ORDER`
 * (`geometry-b-operation-order.ts`; tests CL-O* and GA-O*), never silently
 * reordered. A recipe that reaches this planner therefore already agrees
 * with the worker; `geometry-attribute-candidate.test.ts` OR1 proves that
 * the resolved recipe order, the plan order and the real worker's execution
 * order are one order.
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
  createProcessingOperationDefinition,
  createTechnicalRepairRegistry,
  evaluateOperationPreconditions,
  requireOperationDefinition,
  resolveAssetTranslationPlan,
  resolveOperationCapability,
  type CapabilityManifest,
  type PlannedStep,
} from "@retrostage-prep/processing-ir";
import { GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY, RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION } from "@retrostage-prep/geometry";

import { ASSET_SAFE_CLEANUP_OPERATION_TYPE, createAssetSafeCleanupOperationDefinition, ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY } from "./asset-safe-cleanup-operation-definition.ts";
import {
  createQuantizeGeometryAttributesOperationDefinition,
  QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY,
  QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
} from "./geometry-attribute-operation-definition.ts";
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
import {
  createRegenerateTangentsOperationDefinition,
  REGENERATE_TANGENTS_CAPABILITY,
  REGENERATE_TANGENTS_OPERATION_TYPE,
} from "./tangent-regeneration-operation-definition.ts";

const attributeDefinition = createQuantizeGeometryAttributesOperationDefinition();
const positionDefinition = createQuantizeGeometryPositionsOperationDefinition();
const simplifyDefinition = createSimplifyMeshOperationDefinition();
const cleanupDefinition = createAssetSafeCleanupOperationDefinition();
const tangentDefinition = createRegenerateTangentsOperationDefinition();

/** A TEST-LOCAL Stage-100 operation (no production intake op-definition exists for CANDIDATE_VALIDATION): proves the planner places a later-stage step strictly after everything at Stage 40. */
const TEST_VALIDATION_OPERATION_TYPE = "Rsp6gbTestCandidateValidation";
const TEST_VALIDATION_CAPABILITY = "RSP6GB_TEST_CANDIDATE_VALIDATION";
const validationDefinition = createProcessingOperationDefinition({
  operationType: TEST_VALIDATION_OPERATION_TYPE,
  stage: "CANDIDATE_VALIDATION",
  semanticClass: "BAKED_ASSET_OPERATION",
  preconditions: [],
  onUnsatisfiedPrecondition: "BLOCK",
  invalidates: [],
  preserves: [],
  lossDimensions: [],
  determinismClass: "LOGICALLY_DETERMINISTIC",
  implementationCapability: TEST_VALIDATION_CAPABILITY,
});

void test("AD-1: QuantizeGeometryAttributes is stage GEOMETRY_ATTRIBUTES, BAKED_ASSET_OPERATION, LOGICALLY_DETERMINISTIC, with its OWN real capability", () => {
  assert.equal(attributeDefinition.operationType, "QuantizeGeometryAttributes");
  assert.equal(attributeDefinition.operationType, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE);
  assert.equal(attributeDefinition.stage, "GEOMETRY_ATTRIBUTES");
  assert.equal(attributeDefinition.semanticClass, "BAKED_ASSET_OPERATION");
  assert.equal(attributeDefinition.determinismClass, "LOGICALLY_DETERMINISTIC");
  assert.equal(attributeDefinition.implementationCapability, "GEOMETRY_ATTRIBUTE_QUANTIZATION");
  assert.equal(attributeDefinition.implementationCapability, GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY);
  assert.equal(QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY, GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY);
  assert.notEqual(attributeDefinition.implementationCapability, positionDefinition.implementationCapability, "attribute quantization must NOT share the position quantizer's capability -- the two implementations version independently");
});

void test("AD-2: invalidates EXACTLY tangents (quantized NORMAL/effective-UV values make a stored tangent's correctness stale) and no unrelated cache tag", () => {
  assert.deepEqual([...attributeDefinition.invalidates], ["tangents"]);
  for (const tag of ["geometryPositionBounds", "geometrySilhouetteEvidence", "geometryPreviewCache", "geometryPositionMetrics", "geometryTriangleCount", "geometryVertexCount", "topologyMetrics"]) {
    assert.ok(!attributeDefinition.invalidates.includes(tag), `${tag} must not be invalidated -- attribute quantization never touches positions, indices or counts`);
  }
  // Attribute quantization is NOT hidden inside the position operation.
  assert.deepEqual([...positionDefinition.invalidates].sort(), ["geometryPositionBounds", "geometryPositionMetrics", "geometryPreviewCache", "geometrySilhouetteEvidence", "tangents"].sort(), "QuantizeGeometryPositions's own declaration is unchanged by RSP-6G-B");
});

void test("AD-3: preserves every attribute feature as a FEATURE (values may change but nothing is dropped) and declares the honest possible-loss dimensions without claiming to measure them", () => {
  for (const feature of ["positions", "normals", "tangents", "uvSets", "vertexColors", "customAttributes", "skinJointsWeights", "morphTargets", "instancing"] as const) {
    assert.ok(attributeDefinition.preserves.includes(feature), `${feature} must be declared preserved`);
  }
  assert.deepEqual([...attributeDefinition.lossDimensions].sort(), ["materialResponse", "uv"].sort());
});

void test("AD-4: the RSP-6B readiness fact is BLOCKED when absent, SATISFIED when present -- the SAME fact SimplifyMesh requires, not a second parallel one", () => {
  assert.equal(evaluateOperationPreconditions(attributeDefinition, createPlanningFacts([])).outcome, "BLOCKED");
  assert.equal(evaluateOperationPreconditions(attributeDefinition, createPlanningFacts([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT])).outcome, "SATISFIED");
  assert.equal(attributeDefinition.onUnsatisfiedPrecondition, "BLOCK");
});

void test("AD-5: an unadmitted GEOMETRY_ATTRIBUTE_QUANTIZATION capability fails visibly, independent of the position/simplify/cleanup capabilities (both directions)", () => {
  assert.equal(resolveOperationCapability(attributeDefinition, createCapabilityManifest([])).status, "UNAVAILABLE");
  const others: CapabilityManifest = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, implementationVersion: "cleanup-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(attributeDefinition, others).status, "UNAVAILABLE", "admitting the position/simplify/cleanup capabilities must never accidentally admit attribute quantization");
  const admitted: CapabilityManifest = createCapabilityManifest([
    { capability: QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY, implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(attributeDefinition, admitted).status, "AVAILABLE");
  assert.equal(resolveOperationCapability(positionDefinition, admitted).status, "UNAVAILABLE", "admitting attribute quantization must never accidentally admit position quantization");
});

void test("AD-6: registered in a real OperationDefinitionRegistry and retrievable by requireOperationDefinition", () => {
  const registry = createOperationDefinitionRegistry([attributeDefinition, positionDefinition, simplifyDefinition]);
  assert.equal(requireOperationDefinition(registry, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE).implementationCapability, QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY);
  assert.throws(() => requireOperationDefinition(registry, "SomeOtherUnregisteredOperation"));
});

// ---------------------------------------------------------------------------
// End-to-end planner pipeline.
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-rsp6gb2-ad-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6gb2-ad-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gb2-ad-fixture");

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
        contentHash: "sha256:rsp6gb2-ad-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6gb2-ad-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6G-B2 AD Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: operationTypes.map((operationType, index) =>
      createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6gb2-ad-${String(index)}`), operationType, enabled: true, parameters: {} }),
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
      [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [TEST_VALIDATION_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    ]),
  });
}

const ALL_CAPABILITIES: CapabilityManifest = createCapabilityManifest([
  { capability: ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, implementationVersion: "cleanup-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY, implementationVersion: RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "rsp6fd-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  { capability: TEST_VALIDATION_CAPABILITY, implementationVersion: "test-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
]);

const TANGENT_REPAIRS = createTechnicalRepairRegistry([{ invalidatesTag: "tangents", repairOperationType: REGENERATE_TANGENTS_OPERATION_TYPE }]);

function plan(operationTypes: readonly string[], capabilities: CapabilityManifest, facts: readonly string[], repairs: ReturnType<typeof createTechnicalRepairRegistry> = TANGENT_REPAIRS) {
  return resolveAssetTranslationPlan({
    resolvedRecipe: buildResolvedRecipeFixture(operationTypes),
    toolchainIdentity: computeToolchainIdentity({
      prepEngineVersion: "prep-engine-rsp6gb2-ad-fixture",
      processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
      semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
      capabilities,
      technicalRepairs: repairs,
    }),
    operationDefinitions: createOperationDefinitionRegistry([cleanupDefinition, simplifyDefinition, positionDefinition, attributeDefinition, tangentDefinition, validationDefinition]),
    capabilities,
    planningFacts: createPlanningFacts(facts),
    technicalRepairs: repairs,
  });
}

function stepTypes(steps: readonly PlannedStep[]): string[] {
  return steps.map((step) => (step.kind === "AUTHORED" ? step.operationType : step.repairOperationType));
}

const READY = [GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT];

void test("AD-7: full Stage-40 order -- cleanup -> simplify -> positions -> attributes -> exactly ONE RegenerateTangents (attributed to the LAST authored invalidator) -> Stage-100 validation", () => {
  const result = plan(
    [ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, TEST_VALIDATION_OPERATION_TYPE],
    ALL_CAPABILITIES,
    READY,
  );
  assert.equal(result.blocked.length, 0, JSON.stringify(result.blocked));
  assert.deepEqual(stepTypes(result.steps), [
    ASSET_SAFE_CLEANUP_OPERATION_TYPE,
    SIMPLIFY_MESH_OPERATION_TYPE,
    QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
    QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
    REGENERATE_TANGENTS_OPERATION_TYPE,
    TEST_VALIDATION_OPERATION_TYPE,
  ]);

  const repairSteps = result.steps.filter((step): step is Extract<PlannedStep, { readonly kind: "REPAIR" }> => step.kind === "REPAIR");
  assert.equal(repairSteps.length, 1, "exactly ONE RegenerateTangents repair -- never one per invalidator");
  const [repair] = repairSteps;
  assert.ok(repair !== undefined);
  assert.equal(repair.repairOperationType, REGENERATE_TANGENTS_OPERATION_TYPE);
  assert.equal(repair.triggeredByInvalidatesTag, "tangents");
  assert.equal(repair.triggeredAfterOperationType, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, "the single repair is attributed to the LAST authored tangent invalidator");
  assert.deepEqual([...repair.invalidates], []);
});

void test("AD-7b: authored deliberately OUT of order across stages, the PLAN POSITION of every step is still stage-determined (positions/attributes after simplify/cleanup, ONE repair after Stage 40, validation last); only the repair's ATTRIBUTION follows the last AUTHORED invalidator", () => {
  const result = plan(
    [TEST_VALIDATION_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE, ASSET_SAFE_CLEANUP_OPERATION_TYPE],
    ALL_CAPABILITIES,
    READY,
  );
  assert.equal(result.blocked.length, 0, JSON.stringify(result.blocked));
  const order = stepTypes(result.steps);
  // GENERIC planner behavior (unchanged by CORR1): the stage-level order is strict, while two operations of the SAME
  // stage (30) keep their authored order. A B recipe authoring simplify BEFORE cleanup never reaches this planner --
  // it is rejected at the trusted recipe boundary with INVALID_OPERATION_ORDER (asset-safe-cleanup-recipe.test.ts CL-O*).
  assert.deepEqual(order.slice(2), [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, REGENERATE_TANGENTS_OPERATION_TYPE, TEST_VALIDATION_OPERATION_TYPE]);
  assert.deepEqual([...order.slice(0, 2)].sort(), [ASSET_SAFE_CLEANUP_OPERATION_TYPE, SIMPLIFY_MESH_OPERATION_TYPE].sort());
  const repairSteps = result.steps.filter((step) => step.kind === "REPAIR");
  assert.equal(repairSteps.length, 1);
});

void test("AD-8: the GENERIC planner keeps two same-stage operations (positions vs attributes, both Stage 40) in authored order (planner unchanged); a B recipe authoring attributes BEFORE positions is rejected before execution at the trusted boundary with INVALID_OPERATION_ORDER (geometry-attribute-recipe.test.ts GA-O*)", () => {
  const attributesFirst = plan([QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE], ALL_CAPABILITIES, READY);
  assert.deepEqual(stepTypes(attributesFirst.steps), [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, REGENERATE_TANGENTS_OPERATION_TYPE], "the generic planner (unchanged) keeps authored order within one stage -- the B boundary, not the planner, refuses this recipe");
  const repair = attributesFirst.steps.find((step): step is Extract<PlannedStep, { readonly kind: "REPAIR" }> => step.kind === "REPAIR");
  assert.equal(repair?.triggeredAfterOperationType, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "the repair follows the LAST authored invalidator (still exactly one repair)");
  const positionsFirst = plan([QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE], ALL_CAPABILITIES, READY);
  assert.deepEqual(stepTypes(positionsFirst.steps), [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, REGENERATE_TANGENTS_OPERATION_TYPE]);
});

void test("AD-9: an attributes-only plan still gets exactly ONE RegenerateTangents repair after it, and with NO tangent repair rule registered none is ever inserted (legacy shape)", () => {
  const result = plan([QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE], ALL_CAPABILITIES, READY);
  assert.deepEqual(stepTypes(result.steps), [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, REGENERATE_TANGENTS_OPERATION_TYPE]);
  const noRepairs = plan([QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE], ALL_CAPABILITIES, READY, createTechnicalRepairRegistry([]));
  assert.deepEqual(stepTypes(noRepairs.steps), [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE]);
});

void test("AD-10: an unadmitted attribute capability BLOCKS visibly (CAPABILITY_UNAVAILABLE) and a missing readiness fact BLOCKS visibly (PRECONDITION_BLOCKED) -- never silently dropped", () => {
  const withoutCapability = createCapabilityManifest([
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const blockedCapability = plan([QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE], withoutCapability, READY);
  assert.equal(blockedCapability.steps.length, 0);
  assert.equal(blockedCapability.blocked.length, 1);
  assert.equal(blockedCapability.blocked[0]?.reason, "CAPABILITY_UNAVAILABLE");

  const blockedPrecondition = plan([QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE], ALL_CAPABILITIES, []);
  assert.equal(blockedPrecondition.steps.length, 0);
  assert.equal(blockedPrecondition.blocked.length, 1);
  assert.equal(blockedPrecondition.blocked[0]?.reason, "PRECONDITION_BLOCKED");
});

void test("AD-11: a legacy recipe WITHOUT the attribute operation plans byte-identically to before -- the new definition adds nothing when unauthored", () => {
  const legacy = plan([SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE], ALL_CAPABILITIES, READY);
  assert.deepEqual(stepTypes(legacy.steps), [SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, REGENERATE_TANGENTS_OPERATION_TYPE]);
  assert.ok(!stepTypes(legacy.steps).includes(QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE));
});
