/**
 * RSP-6F-D CONTINUATION (2026-09-28), Section 5 (FIRST ACTION) and the
 * subsequent RSP-6F-D three-blocker correction pass (Blocker 1, ORD-FIX
 * tests): proves the real `RegenerateTangents`
 * `ProcessingOperationDefinition` (`tangent-regeneration-operation-definition.ts`)
 * behaves correctly under the REAL `@retrostage-prep/processing-ir`/
 * `@retrostage-prep/translation-core`/`@retrostage-prep/project-domain`
 * machinery -- mirrors `geometry-precision-operation-definition.test.ts`'s
 * own exact structure (unit assertions on the definition's own fields;
 * precondition BLOCKED/SATISFIED; capability UNAVAILABLE/AVAILABLE;
 * registry lookup; a full `resolveRecipe` -> `resolveAssetTranslationPlan`
 * pipeline test), extended with the proofs unique to this operation: that
 * its own corrected `invalidates: []` (previously the wrong `["tangents"]`
 * -- see this operation definition's own doc comment for the full,
 * code-verified reasoning) never causes a recursive/cascading repair
 * re-insertion, AND (Blocker 1 correction) that `resolveAssetTranslationPlan`
 * never claims MORE THAN ONE `RegenerateTangents` repair even when
 * multiple authored operations independently invalidate "tangents" --
 * exercised against the REAL `resolveAssetTranslationPlan` pipeline under
 * the most adversarial realistic trigger available in this repository
 * today: a resolved recipe authoring BOTH `SimplifyMesh` and
 * `QuantizeGeometryPositions`, each of which independently declares
 * `"tangents"` in its OWN `invalidates` set, against a
 * `TechnicalRepairRegistry` that maps `"tangents"` -> `"RegenerateTangents"`.
 *
 * ORD-FIX1 through ORD-FIX4 (RSP-6F-D three-blocker correction, Blocker 1)
 * are the required regression tests proving the corrected final
 * architecture -- `SimplifyMesh -> QuantizeGeometryPositions ->
 * RegenerateTangents -> CandidateValidation` with
 * `count(RegenerateTangents) === 1` -- via real planning/execution
 * behavior, never a static assumption.
 *
 * No test file previously exercised `createRegenerateTangentsOperationDefinition`/
 * `REGENERATE_TANGENTS_OPERATION_TYPE` anywhere in this repository before
 * this file (confirmed by grep) -- this is a new test file, not a
 * modification of an existing one.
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
import {
  createRegenerateTangentsOperationDefinition,
  REGENERATE_TANGENTS_CAPABILITY,
  REGENERATE_TANGENTS_OPERATION_TYPE,
} from "./tangent-regeneration-operation-definition.ts";

const tangentDefinition = createRegenerateTangentsOperationDefinition();
const quantizeDefinition = createQuantizeGeometryPositionsOperationDefinition();
const simplifyDefinition = createSimplifyMeshOperationDefinition();

void test("§5: RegenerateTangents is stage GEOMETRY_ATTRIBUTES, BAKED_ASSET_OPERATION, real capability, LOGICALLY_DETERMINISTIC", () => {
  assert.equal(tangentDefinition.operationType, REGENERATE_TANGENTS_OPERATION_TYPE);
  assert.equal(tangentDefinition.operationType, "RegenerateTangents");
  assert.equal(tangentDefinition.stage, "GEOMETRY_ATTRIBUTES");
  assert.equal(tangentDefinition.semanticClass, "BAKED_ASSET_OPERATION");
  assert.equal(tangentDefinition.implementationCapability, REGENERATE_TANGENTS_CAPABILITY);
  assert.equal(tangentDefinition.implementationCapability, "TANGENT_REGENERATION");
  assert.equal(tangentDefinition.determinismClass, "LOGICALLY_DETERMINISTIC");
});

void test("FIRST ACTION (Section 5): invalidates is the empty set -- a repair operation never self-declares the tag it exists to repair as newly invalid", () => {
  assert.deepEqual([...tangentDefinition.invalidates], []);
});

void test("§14-style: preserves every attribute category, including TANGENT itself (this operation ensures the category is present/correct, never drops it) and every category it never touches", () => {
  for (const feature of [
    "positions",
    "normals",
    "tangents",
    "uvSets",
    "vertexColors",
    "customAttributes",
    "skinJointsWeights",
    "morphTargets",
    "instancing",
  ] as const) {
    assert.ok(tangentDefinition.preserves.includes(feature), `${feature} must be declared preserved`);
  }
});

void test("declares materialResponse as the only possible loss dimension, never geometry/silhouette/uv (this operation reads but never writes positions/UV values)", () => {
  assert.deepEqual([...tangentDefinition.lossDimensions], ["materialResponse"]);
});

void test("the required RSP-6B readiness fact is BLOCKED when absent, SATISFIED when present -- the same fact SimplifyMesh/QuantizeGeometryPositions themselves require, not a second parallel one", () => {
  const noFacts = createPlanningFacts([]);
  assert.equal(evaluateOperationPreconditions(tangentDefinition, noFacts).outcome, "BLOCKED");
  const withFact = createPlanningFacts([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  assert.equal(evaluateOperationPreconditions(tangentDefinition, withFact).outcome, "SATISFIED");
});

void test("an unadmitted TANGENT_REGENERATION capability fails visibly, independent of whether MESH_SIMPLIFICATION/GEOMETRY_POSITION_QUANTIZATION are admitted", () => {
  const emptyManifest: CapabilityManifest = createCapabilityManifest([]);
  assert.equal(resolveOperationCapability(tangentDefinition, emptyManifest).status, "UNAVAILABLE");

  const siblingsOnlyManifest: CapabilityManifest = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(
    resolveOperationCapability(tangentDefinition, siblingsOnlyManifest).status,
    "UNAVAILABLE",
    "admitting MESH_SIMPLIFICATION/GEOMETRY_POSITION_QUANTIZATION must never accidentally admit TANGENT_REGENERATION -- independent capability keys",
  );

  const withTangentManifest: CapabilityManifest = createCapabilityManifest([
    { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "rsp6fd-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(tangentDefinition, withTangentManifest).status, "AVAILABLE");
});

void test("registered in a real OperationDefinitionRegistry and retrievable by requireOperationDefinition", () => {
  const registry = createOperationDefinitionRegistry([tangentDefinition, quantizeDefinition, simplifyDefinition]);
  assert.equal(requireOperationDefinition(registry, REGENERATE_TANGENTS_OPERATION_TYPE).implementationCapability, REGENERATE_TANGENTS_CAPABILITY);
  assert.throws(() => requireOperationDefinition(registry, "SomeOtherUnregisteredOperation"));
});

// ---------------------------------------------------------------------------
// End-to-end (FIRST ACTION's own required regression, corrected by the
// RSP-6F-D three-blocker pass's Blocker 1 fix -- ORD-FIX1): a resolved
// recipe authoring BOTH SimplifyMesh and QuantizeGeometryPositions -- each
// of which independently, and legitimately, declares "tangents" in its OWN
// invalidates set -- against a real TechnicalRepairRegistry mapping
// "tangents" -> "RegenerateTangents". This is the most adversarial
// realistic trigger available in this repository today for a repair
// re-insertion cascade: `resolveRequiredRepairs` is called once per
// AUTHORED step (RSP-4 task S19/asset-translation-plan.ts's own
// documented one-level-deep scope limit), so this fixture deliberately
// causes it to be called TWICE. Each call still resolves to a
// RegenerateTangents repair requirement, but `resolveAssetTranslationPlan`
// now (Blocker 1 fix) deduplicates repair insertion by
// `repairOperationType` across the whole plan, keeping only the repair
// required by the LAST authored operation that needs it. The regression
// this proves: the resulting plan contains EXACTLY the three expected
// steps (two AUTHORED, ONE REPAIR) -- never a fourth (the old, now-wrong
// expectation: claiming the repair once per trigger) and never a fifth
// (what a recursive/cascading re-invalidation defect -- a future change
// that fed a PlannedRepairStep's own `.invalidates` back into
// `resolveRequiredRepairs` -- would produce even from RegenerateTangents's
// own corrected `invalidates: []`). The single surviving repair step's
// `triggeredAfterOperationType` is asserted to be
// QuantizeGeometryPositions -- the LAST tangent-invalidating operation in
// authored/stage order -- matching the required final architecture
// `SimplifyMesh -> QuantizeGeometryPositions -> RegenerateTangents ->
// CandidateValidation`. Its own `.invalidates` is asserted to be the
// empty set -- proving the corrected field value is what genuinely flows
// through the real plan, not merely what the standalone unit test above
// observes in isolation.
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-rsp6fd-first-action-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6fd-first-action-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6fd-first-action-fixture");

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
        contentHash: "sha256:rsp6fd-first-action-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6fd-first-action-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6F-D FIRST ACTION Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6fd-simplify"),
        operationType: SIMPLIFY_MESH_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6fd-quantize"),
        operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([
    [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
    [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
  ]);
  const resolvedRecipe = resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  return { resolvedRecipe, planningFacts: createPlanningFacts(facts) };
}

function buildToolchainIdentity(capabilities: CapabilityManifest, technicalRepairs: ReturnType<typeof createTechnicalRepairRegistry>) {
  return computeToolchainIdentity({
    prepEngineVersion: "prep-engine-rsp6fd-first-action-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs,
  });
}

void test("ORD-FIX1 / FIRST ACTION (Section 5, corrected): SimplifyMesh + QuantizeGeometryPositions both invalidate tangents, but the plan contains exactly ONE RegenerateTangents repair (3 steps total), never one per trigger", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  const operationDefinitions = createOperationDefinitionRegistry([simplifyDefinition, quantizeDefinition, tangentDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "rsp6fd-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const technicalRepairs = createTechnicalRepairRegistry([{ invalidatesTag: "tangents", repairOperationType: REGENERATE_TANGENTS_OPERATION_TYPE }]);

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities, technicalRepairs),
    operationDefinitions,
    capabilities,
    planningFacts,
    technicalRepairs,
  });

  assert.equal(plan.blocked.length, 0, "neither the two authored operations nor the single inserted repair should be blocked in this fixture");

  const authoredSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "AUTHORED" }> => s.kind === "AUTHORED");
  const repairSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "REPAIR" }> => s.kind === "REPAIR");

  assert.equal(authoredSteps.length, 2, "exactly the two authored operations, never more, never fewer");
  assert.equal(
    repairSteps.length,
    1,
    "RSP-6F-D Blocker 1: exactly ONE RegenerateTangents repair, never one per triggering operation -- a plan must never claim a repair is satisfied before a later geometry mutation in the same plan invalidates it again",
  );
  assert.equal(plan.steps.length, 3, "no unexpected fourth step of any kind");

  const repairStep = repairSteps[0];
  assert.ok(repairStep, "exactly one repair step must exist at this point (asserted above)");
  assert.equal(repairStep.repairOperationType, REGENERATE_TANGENTS_OPERATION_TYPE);
  assert.equal(repairStep.triggeredByInvalidatesTag, "tangents");
  assert.equal(
    repairStep.triggeredAfterOperationType,
    QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
    "the single surviving repair must be attributed to the LAST authored operation that invalidated tangents (QuantizeGeometryPositions), matching the required final architecture SimplifyMesh -> QuantizeGeometryPositions -> RegenerateTangents -> CandidateValidation",
  );
  assert.deepEqual(
    [...repairStep.invalidates],
    [],
    "the inserted RegenerateTangents repair step's own invalidates must be the real, corrected empty set (proves the FIRST ACTION fix genuinely flows through the real plan, not merely observed in isolation on the standalone definition)",
  );

  const stepOrder = plan.steps.map((s) => (s.kind === "AUTHORED" ? s.operationType : s.repairOperationType));
  assert.deepEqual(
    stepOrder,
    [SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, REGENERATE_TANGENTS_OPERATION_TYPE],
    "final step order must be SimplifyMesh -> QuantizeGeometryPositions -> RegenerateTangents, the required final architecture",
  );
});

void test("ORD-FIX2: SimplifyMesh authored alone -- RegenerateTangents inserted exactly once, positioned after SimplifyMesh", () => {
  const graph = createSourceResourceGraph({
    sourceGraphId: createSourceGraphId("graph-ord-fix2"),
    rootResourceId: createSourceResourceId("res-root-ord-fix2"),
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: createSourceResourceId("res-root-ord-fix2"),
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId: createSourceAssetId("asset-ord-fix2-glb"),
        contentHash: "sha256:ord-fix2",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-ord-fix2"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "ORD-FIX2 Recipe",
    sourceId: createSourceAssetId("asset-ord-fix2-glb"),
    sourceGraphId: createSourceGraphId("graph-ord-fix2"),
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      createRecipeOperation({
        operationId: createRecipeOperationId("op-ord-fix2-simplify"),
        operationType: SIMPLIFY_MESH_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([
    [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
  ]);
  const resolvedRecipe = resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  const planningFacts = createPlanningFacts([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  const operationDefinitions = createOperationDefinitionRegistry([simplifyDefinition, quantizeDefinition, tangentDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "rsp6fd-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const technicalRepairs = createTechnicalRepairRegistry([{ invalidatesTag: "tangents", repairOperationType: REGENERATE_TANGENTS_OPERATION_TYPE }]);

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities, technicalRepairs),
    operationDefinitions,
    capabilities,
    planningFacts,
    technicalRepairs,
  });

  assert.equal(plan.blocked.length, 0);
  const repairSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "REPAIR" }> => s.kind === "REPAIR");
  assert.equal(repairSteps.length, 1, "RegenerateTangents inserted exactly once when only SimplifyMesh is authored");
  const [ord2RepairStep] = repairSteps;
  assert.ok(ord2RepairStep);
  assert.equal(ord2RepairStep.triggeredAfterOperationType, SIMPLIFY_MESH_OPERATION_TYPE);
  assert.equal(plan.steps.length, 2);
});

void test("ORD-FIX3: QuantizeGeometryPositions authored alone -- RegenerateTangents inserted exactly once, positioned after QuantizeGeometryPositions", () => {
  const graph = createSourceResourceGraph({
    sourceGraphId: createSourceGraphId("graph-ord-fix3"),
    rootResourceId: createSourceResourceId("res-root-ord-fix3"),
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: createSourceResourceId("res-root-ord-fix3"),
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId: createSourceAssetId("asset-ord-fix3-glb"),
        contentHash: "sha256:ord-fix3",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-ord-fix3"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "ORD-FIX3 Recipe",
    sourceId: createSourceAssetId("asset-ord-fix3-glb"),
    sourceGraphId: createSourceGraphId("graph-ord-fix3"),
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      createRecipeOperation({
        operationId: createRecipeOperationId("op-ord-fix3-quantize"),
        operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([
    [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
  ]);
  const resolvedRecipe = resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  const planningFacts = createPlanningFacts([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  const operationDefinitions = createOperationDefinitionRegistry([simplifyDefinition, quantizeDefinition, tangentDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "rsp6fd-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const technicalRepairs = createTechnicalRepairRegistry([{ invalidatesTag: "tangents", repairOperationType: REGENERATE_TANGENTS_OPERATION_TYPE }]);

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities, technicalRepairs),
    operationDefinitions,
    capabilities,
    planningFacts,
    technicalRepairs,
  });

  assert.equal(plan.blocked.length, 0);
  const repairSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "REPAIR" }> => s.kind === "REPAIR");
  assert.equal(repairSteps.length, 1, "RegenerateTangents inserted exactly once when only QuantizeGeometryPositions is authored");
  const [ord3RepairStep] = repairSteps;
  assert.ok(ord3RepairStep);
  assert.equal(ord3RepairStep.triggeredAfterOperationType, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE);
  assert.equal(plan.steps.length, 2);
});

void test("ORD-FIX4: no technical-repair rule registered for \"tangents\" -- SimplifyMesh + QuantizeGeometryPositions authored together, zero RegenerateTangents steps ever inserted", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  const operationDefinitions = createOperationDefinitionRegistry([simplifyDefinition, quantizeDefinition, tangentDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "rsp6fd-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  // No repair rule registered at all -- mirrors a plan built without any
  // tangent-dependent material/repair wiring in scope: nothing should
  // ever require or insert a RegenerateTangents step.
  const technicalRepairs = createTechnicalRepairRegistry([]);

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities, technicalRepairs),
    operationDefinitions,
    capabilities,
    planningFacts,
    technicalRepairs,
  });

  assert.equal(plan.blocked.length, 0);
  const repairSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "REPAIR" }> => s.kind === "REPAIR");
  assert.equal(repairSteps.length, 0, "zero RegenerateTangents steps when no repair rule requires one");
  assert.equal(plan.steps.length, 2, "only the two authored operations, no repair steps at all");
});

void test("without the required fact, all three operations (both authored operations, and RegenerateTangents would need it too if it were ever authored directly) are BLOCKED/absent, never silently dropped or silently allowed -- repairs are simply never reached because their trigger never plans", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([]);
  const operationDefinitions = createOperationDefinitionRegistry([simplifyDefinition, quantizeDefinition, tangentDefinition]);
  const capabilities = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "rsp6c-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: QUANTIZE_GEOMETRY_POSITIONS_CAPABILITY, implementationVersion: "rsp6fb-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: REGENERATE_TANGENTS_CAPABILITY, implementationVersion: "rsp6fd-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const technicalRepairs = createTechnicalRepairRegistry([{ invalidatesTag: "tangents", repairOperationType: REGENERATE_TANGENTS_OPERATION_TYPE }]);

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities, technicalRepairs),
    operationDefinitions,
    capabilities,
    planningFacts,
    technicalRepairs,
  });

  assert.equal(plan.steps.length, 0);
  assert.equal(plan.blocked.length, 2, "both authored operations are blocked; neither ever reaches the point of triggering a repair");
  for (const blockedEntry of plan.blocked) {
    assert.equal(blockedEntry.reason, "PRECONDITION_BLOCKED");
  }
});
