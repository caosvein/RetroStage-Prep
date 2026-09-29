/**
 * RSP-6F-B §14/§54 test matrix: proves the real `QuantizeGeometryPositions`
 * `ProcessingOperationDefinition` (`geometry-precision-operation-definition.ts`)
 * behaves correctly under the REAL `@retrostage-prep/processing-ir`/
 * `@retrostage-prep/translation-core`/`@retrostage-prep/project-domain`
 * machinery -- mirrors `geometry-preparation-operation-definition.test.ts`'s
 * own exact structure (unit assertions on the definition's own fields;
 * precondition BLOCKED/SATISFIED; capability UNAVAILABLE/AVAILABLE;
 * registry lookup; a full `resolveRecipe` -> `resolveAssetTranslationPlan`
 * pipeline test), extended with the one proof unique to Stage 40: that
 * the DIFFERENT-stage ordering (`TOPOLOGY` before `GEOMETRY_ATTRIBUTES`)
 * is genuinely planner-enforced -- unlike `SimplifyMesh`/
 * `GeometrySafeTechnicalCleanup`'s own same-stage, author-order-only
 * ordering.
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

const quantizeDefinition = createQuantizeGeometryPositionsOperationDefinition();
const simplifyDefinition = createSimplifyMeshOperationDefinition();

void test("§14: QuantizeGeometryPositions is stage GEOMETRY_ATTRIBUTES, BAKED_ASSET_OPERATION, real capability, LOGICALLY_DETERMINISTIC", () => {
  assert.equal(quantizeDefinition.operationType, "QuantizeGeometryPositions");
  assert.equal(quantizeDefinition.stage, "GEOMETRY_ATTRIBUTES");
  assert.equal(quantizeDefinition.semanticClass, "BAKED_ASSET_OPERATION");
  assert.equal(quantizeDefinition.implementationCapability, QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY);
  assert.equal(quantizeDefinition.implementationCapability, "GEOMETRY_POSITION_QUANTIZATION");
  assert.equal(quantizeDefinition.determinismClass, "LOGICALLY_DETERMINISTIC");
});

void test("§35-43: invalidates position-VALUE-derived caches only, never triangle/vertex count or topology metrics", () => {
  const tags = [...quantizeDefinition.invalidates].sort();
  assert.deepEqual(tags, ["geometryPositionBounds", "geometryPositionMetrics", "geometryPreviewCache", "geometrySilhouetteEvidence", "tangents"].sort());
  assert.ok(!quantizeDefinition.invalidates.includes("geometryTriangleCount"), "position VALUE changes never invalidate triangle count -- this operation never touches indices");
  assert.ok(!quantizeDefinition.invalidates.includes("geometryVertexCount"), "position VALUE changes never invalidate vertex count -- no vertex compaction happens here");
  assert.ok(!quantizeDefinition.invalidates.includes("topologyMetrics"), "topology is entirely untouched by this operation");
});

void test("§30-34: preserves POSITION as a feature (not dropped) plus every other attribute category this operation never touches, including skin/morph", () => {
  assert.ok(quantizeDefinition.preserves.includes("positions"), "the POSITION attribute is never dropped -- only its values change");
  for (const feature of ["normals", "tangents", "uvSets", "vertexColors", "customAttributes", "skinJointsWeights", "morphTargets", "instancing"] as const) {
    assert.ok(quantizeDefinition.preserves.includes(feature), `${feature} must be declared preserved -- this operation is POSITION-only physical scope`);
  }
});

void test("§35-43: declares geometry/silhouette as possible loss dimensions, never claims to measure them, and never claims uv loss (indices/UV values are untouched)", () => {
  assert.deepEqual([...quantizeDefinition.lossDimensions].sort(), ["geometry", "silhouette"].sort());
  assert.ok(!quantizeDefinition.lossDimensions.includes("uv"), "this operation never touches indices or UV values, unlike SimplifyMesh");
});

void test("§14: the required RSP-6B readiness fact is BLOCKED when absent, SATISFIED when present -- the same fact SimplifyMesh itself requires, not a second parallel one", () => {
  const noFacts = createPlanningFacts([]);
  assert.equal(evaluateOperationPreconditions(quantizeDefinition, noFacts).outcome, "BLOCKED");
  const withFact = createPlanningFacts([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  assert.equal(evaluateOperationPreconditions(quantizeDefinition, withFact).outcome, "SATISFIED");
});

void test("§14: an unadmitted GEOMETRY_POSITION_QUANTIZATION capability fails visibly, independent of whether MESH_SIMPLIFICATION is admitted", () => {
  const emptyManifest: CapabilityManifest = createCapabilityManifest([]);
  assert.equal(resolveOperationCapability(quantizeDefinition, emptyManifest).status, "UNAVAILABLE");

  const onlySimplifyManifest: CapabilityManifest = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(quantizeDefinition, onlySimplifyManifest).status, "UNAVAILABLE", "admitting MESH_SIMPLIFICATION must never accidentally admit GEOMETRY_POSITION_QUANTIZATION -- independent capability keys");
  assert.equal(resolveOperationCapability(simplifyDefinition, onlySimplifyManifest).status, "AVAILABLE");
});

void test("§14: registered in a real OperationDefinitionRegistry and retrievable by requireOperationDefinition", () => {
  const registry = createOperationDefinitionRegistry([quantizeDefinition, simplifyDefinition]);
  assert.equal(requireOperationDefinition(registry, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE).implementationCapability, QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY);
  assert.throws(() => requireOperationDefinition(registry, "SomeOtherUnregisteredOperation"));
});

// ---------------------------------------------------------------------------
// End-to-end: SimplifyMesh (TOPOLOGY) authored AFTER QuantizeGeometryPositions
// (GEOMETRY_ATTRIBUTES) in the recipe -- proving the DIFFERENT-stage
// ordering is genuinely planner-enforced regardless of authored order
// (unlike the same-stage SimplifyMesh/GeometrySafeTechnicalCleanup case).
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-rsp6fb-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6fb-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6fb-fixture");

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
        contentHash: "sha256:rsp6fb-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6fb-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6F-B Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      // Authored deliberately out of stage order: QuantizeGeometryPositions
      // (GEOMETRY_ATTRIBUTES, stage 40) is listed FIRST, SimplifyMesh
      // (TOPOLOGY, stage 30) SECOND -- the plan's own numeric stage-order
      // sort, never authored order, must still place TOPOLOGY first.
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6fb-quantize"),
        operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6fb-simplify"),
        operationType: SIMPLIFY_MESH_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([
    [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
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
    prepEngineVersion: "prep-engine-rsp6fb-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  });
}

void test("§14/§54: full pipeline -- TOPOLOGY (SimplifyMesh) is planner-ordered strictly before GEOMETRY_ATTRIBUTES (QuantizeGeometryPositions), even though authored in the opposite order", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  const operationDefinitions = createOperationDefinitionRegistry([quantizeDefinition, simplifyDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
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

  const authoredSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "AUTHORED" }> => s.kind === "AUTHORED");
  assert.equal(authoredSteps.length, 2);
  const simplifyStep = authoredSteps.find((s) => s.operationType === SIMPLIFY_MESH_OPERATION_TYPE);
  const quantizeStep = authoredSteps.find((s) => s.operationType === QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE);
  assert.ok(simplifyStep !== undefined && quantizeStep !== undefined);
  assert.equal(simplifyStep.stage, "TOPOLOGY");
  assert.equal(quantizeStep.stage, "GEOMETRY_ATTRIBUTES");

  const simplifyIndex = plan.steps.indexOf(simplifyStep);
  const quantizeIndex = plan.steps.indexOf(quantizeStep);
  assert.ok(
    simplifyIndex < quantizeIndex,
    `SimplifyMesh (TOPOLOGY, stage 30) must be ordered strictly before QuantizeGeometryPositions (GEOMETRY_ATTRIBUTES, stage 40) in the resolved plan, even though authored second (simplifyIndex=${String(simplifyIndex)}, quantizeIndex=${String(quantizeIndex)})`,
  );
});

void test("§14: full pipeline -- without the required fact, both operations are BLOCKED, never silently dropped or silently allowed", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([]);
  const operationDefinitions = createOperationDefinitionRegistry([quantizeDefinition, simplifyDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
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
  for (const blocked of plan.blocked) {
    assert.equal(blocked.reason, "PRECONDITION_BLOCKED");
  }
});
