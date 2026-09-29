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
  type Recipe,
  type SourceResourceGraph,
} from "@retrostage-prep/project-domain";
import {
  computeIdentityHash,
  createOperationClassificationRegistry,
  resolveRecipe,
  type ResolvedRecipe,
} from "@retrostage-prep/translation-core";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";

import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  compareProcessingStages,
  computeLogicalOutputIdentity,
  computeToolchainIdentity,
  createCapabilityDescriptor,
  createCapabilityManifest,
  createInvalidationTags,
  createOperationDefinitionRegistry,
  createPlanningFacts,
  createPreconditionRequirement,
  createProcessingOperationDefinition,
  createTechnicalRepairRegistry,
  createTechnicalRepairRule,
  evaluatePreconditions,
  isProcessingStageName,
  PROCESSING_STAGES,
  resolveAssetTranslationPlan,
  resolveCapability,
  resolveDownstreamSuggestionSet,
  resolvePreviewPlan,
  resolveRequiredRepairs,
} from "./index.ts";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-chair-2");
const sourceAssetIdChair = createSourceAssetId("asset-chair-gltf-2");
const sourceAssetIdAlbedo = createSourceAssetId("asset-chair-albedo-2");
const sourceResourceIdRoot = createSourceResourceId("res-root-chair-2");
const sourceResourceIdAlbedo = createSourceResourceId("res-albedo-2");

function buildGraph(albedoContentHash: string): SourceResourceGraph {
  return createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "chair.gltf",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdChair,
        contentHash: "sha256:root-ccc",
      }),
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdAlbedo,
        referencePath: "albedo.png",
        state: "RESOLVED",
        sourceAssetId: sourceAssetIdAlbedo,
        contentHash: albedoContentHash,
      }),
    ],
  });
}

const baseGraph = buildGraph("sha256:albedo-plan-v1");

const recipeId = createRecipeId("recipe-plan-1");
const opIdSimplify = createRecipeOperationId("op-plan-simplify");
const opIdPreview = createRecipeOperationId("op-plan-preview-ao");
const opIdSuggestion = createRecipeOperationId("op-plan-suggest-lod");
const opIdResize = createRecipeOperationId("op-plan-resize-texture");
const opIdBakeAo = createRecipeOperationId("op-plan-bake-ao");
const opIdUnknown = createRecipeOperationId("op-plan-unknown-future");

function buildRecipe(overrides: { readonly simplifyRatio?: number } = {}): Recipe {
  return createRecipe({
    recipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Plan Fixture Recipe",
    sourceId: sourceAssetIdChair,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      createRecipeOperation({
        operationId: opIdSimplify,
        operationType: "SimplifyMesh",
        enabled: true,
        parameters: { ratio: overrides.simplifyRatio ?? 0.5 },
      }),
      createRecipeOperation({
        operationId: opIdPreview,
        operationType: "PreviewAmbientOcclusion",
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: opIdSuggestion,
        operationType: "SuggestLodGeneration",
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: opIdResize,
        operationType: "ResizeTexture",
        enabled: true,
        parameters: { maxDimension: 64 },
      }),
      createRecipeOperation({
        operationId: opIdBakeAo,
        operationType: "BakeAmbientOcclusion",
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: opIdUnknown,
        operationType: "UnknownFutureOp",
        enabled: true,
        parameters: {},
      }),
    ],
  });
}

const classificationRegistry = createOperationClassificationRegistry([
  ["SimplifyMesh", "BAKED_ASSET_OPERATION"],
  ["RegenerateTangents", "BAKED_ASSET_OPERATION"],
  ["PreviewAmbientOcclusion", "PREVIEW_ONLY"],
  ["SuggestLodGeneration", "DOWNSTREAM_SUGGESTION"],
  ["ResizeTexture", "BAKED_ASSET_OPERATION"],
  ["BakeAmbientOcclusion", "BAKED_ASSET_OPERATION"],
  ["UnknownFutureOp", "BAKED_ASSET_OPERATION"],
]);

function buildResolvedRecipe(overrides: { readonly simplifyRatio?: number } = {}): ResolvedRecipe {
  return resolveRecipe({
    recipe: buildRecipe(overrides),
    sourceGraph: baseGraph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
}

const simplifyMeshDefinition = createProcessingOperationDefinition({
  operationType: "SimplifyMesh",
  stage: "TOPOLOGY",
  semanticClass: "BAKED_ASSET_OPERATION",
  preconditions: [],
  onUnsatisfiedPrecondition: "BLOCK",
  invalidates: ["tangents"],
  preserves: ["positions"],
  lossDimensions: ["geometry"],
  determinismClass: "LOGICALLY_DETERMINISTIC",
  implementationCapability: "MESH_SIMPLIFICATION",
});

const regenerateTangentsDefinition = createProcessingOperationDefinition({
  operationType: "RegenerateTangents",
  stage: "GEOMETRY_ATTRIBUTES",
  semanticClass: "BAKED_ASSET_OPERATION",
  preconditions: [],
  onUnsatisfiedPrecondition: "BLOCK",
  invalidates: [],
  preserves: ["tangents"],
  lossDimensions: [],
  determinismClass: "BITWISE_DETERMINISTIC",
  implementationCapability: "TANGENT_REGENERATION",
});

const resizeTextureDefinition = createProcessingOperationDefinition({
  operationType: "ResizeTexture",
  stage: "TEXTURE_SPATIAL",
  semanticClass: "BAKED_ASSET_OPERATION",
  preconditions: [],
  onUnsatisfiedPrecondition: "BLOCK",
  invalidates: ["encodedTexture"],
  preserves: [],
  lossDimensions: ["textureDetail"],
  determinismClass: "TOLERANCE_BOUNDED",
  implementationCapability: "TEXTURE_RESIZE",
});

const bakeAmbientOcclusionDefinition = createProcessingOperationDefinition({
  operationType: "BakeAmbientOcclusion",
  stage: "APPEARANCE_TRANSFER",
  semanticClass: "BAKED_ASSET_OPERATION",
  preconditions: [createPreconditionRequirement("LIGHTMAP_UV_PRESENT")],
  onUnsatisfiedPrecondition: "BLOCK",
  invalidates: [],
  preserves: [],
  lossDimensions: ["materialResponse"],
  determinismClass: "TOLERANCE_BOUNDED",
  implementationCapability: "AO_BAKE",
});

// Deliberately NO definition is registered for "UnknownFutureOp" -- proves
// the planner fails closed on an unregistered baked operation type
// (RSP-4 task S19 point 11 / S35).
const operationDefinitions = createOperationDefinitionRegistry([
  simplifyMeshDefinition,
  regenerateTangentsDefinition,
  resizeTextureDefinition,
  bakeAmbientOcclusionDefinition,
]);

// Deliberately admits only the two capabilities SimplifyMesh/RegenerateTangents
// need -- "TEXTURE_RESIZE" and "AO_BAKE" are NOT admitted, proving
// CAPABILITY_UNAVAILABLE fails closed rather than silently succeeding.
const capabilityManifest = createCapabilityManifest([
  createCapabilityDescriptor({
    capability: "MESH_SIMPLIFICATION",
    implementationVersion: "1.0.0",
    determinismClass: "LOGICALLY_DETERMINISTIC",
  }),
  createCapabilityDescriptor({
    capability: "TANGENT_REGENERATION",
    implementationVersion: "1.0.0",
    determinismClass: "BITWISE_DETERMINISTIC",
  }),
]);

// No planning facts are supplied, so BakeAmbientOcclusion's
// "LIGHTMAP_UV_PRESENT" precondition is deliberately never satisfied.
const planningFacts = createPlanningFacts([]);

const technicalRepairs = createTechnicalRepairRegistry([
  createTechnicalRepairRule({ invalidatesTag: "tangents", repairOperationType: "RegenerateTangents" }),
]);

const toolchainManifestA = {
  prepEngineVersion: "prep-engine-0.1.0",
  semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
  capabilities: capabilityManifest,
  // CORR1: required -- see toolchain-identity.ts's doc comment.
  technicalRepairs,
  // RSP-6F-D three-blocker correction (PLAN-ID): required -- see toolchain-identity.ts's doc comment.
  processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
};
const toolchainIdentityA = computeToolchainIdentity(toolchainManifestA);

// ---------------------------------------------------------------------------
// stages.ts
// ---------------------------------------------------------------------------

void test("RSP-4 processing stages: exact Source-18 vocabulary, in canonical ascending order", () => {
  assert.deepEqual(
    PROCESSING_STAGES.map((stage) => `${stage.id} ${stage.name}`),
    [
      "0 INGEST",
      "10 NORMALIZE",
      "20 ANALYZE",
      "30 TOPOLOGY",
      "40 GEOMETRY_ATTRIBUTES",
      "50 APPEARANCE_TRANSFER",
      "60 TEXTURE_SPATIAL",
      "70 COLOR_PALETTE",
      "80 MATERIAL_FINALIZATION",
      "90 ANIMATION",
      "100 CANDIDATE_VALIDATION",
      "110 ENCODE_ASSEMBLE",
      "120 FINAL_ARTIFACT_VALIDATION",
      "130 PUBLISH_EXPORT",
    ],
  );
});

void test("RSP-4 compareProcessingStages: sorts by canonical stage order regardless of input order", () => {
  const shuffled: readonly ("TEXTURE_SPATIAL" | "INGEST" | "ANIMATION" | "TOPOLOGY")[] = [
    "TEXTURE_SPATIAL",
    "INGEST",
    "ANIMATION",
    "TOPOLOGY",
  ];
  const sorted = [...shuffled].sort(compareProcessingStages);
  assert.deepEqual(sorted, ["INGEST", "TOPOLOGY", "TEXTURE_SPATIAL", "ANIMATION"]);
});

void test("RSP-4 isProcessingStageName: rejects an unknown stage name", () => {
  assert.equal(isProcessingStageName("NOT_A_REAL_STAGE"), false);
  assert.equal(isProcessingStageName("TOPOLOGY"), true);
});

// ---------------------------------------------------------------------------
// preconditions.ts / capability.ts -- unit-level fail-closed proofs
// ---------------------------------------------------------------------------

void test("RSP-4 evaluatePreconditions: SATISFIED, BLOCK, SKIP, and FALLBACK outcomes are all explicit (no silent success)", () => {
  const requirement = createPreconditionRequirement("TRIANGULATED_MESH");

  const satisfied = evaluatePreconditions([requirement], createPlanningFacts(["TRIANGULATED_MESH"]), "BLOCK");
  assert.deepEqual(satisfied, { outcome: "SATISFIED" });

  const blocked = evaluatePreconditions([requirement], createPlanningFacts([]), "BLOCK");
  assert.equal(blocked.outcome, "BLOCKED");
  if (blocked.outcome === "BLOCKED") {
    assert.deepEqual(blocked.missingFacts, ["TRIANGULATED_MESH"]);
  }

  const skipped = evaluatePreconditions([requirement], createPlanningFacts([]), "SKIP");
  assert.equal(skipped.outcome, "SKIPPED");

  const fallback = evaluatePreconditions(
    [requirement],
    createPlanningFacts([]),
    "FALLBACK",
    "PassthroughNoOp",
  );
  assert.equal(fallback.outcome, "FALLBACK");
  if (fallback.outcome === "FALLBACK") {
    assert.equal(fallback.fallbackOperationType, "PassthroughNoOp");
  }

  assert.throws(
    () => evaluatePreconditions([requirement], createPlanningFacts([]), "FALLBACK"),
    TypeError,
    "FALLBACK without a fallbackOperationType must fail closed, not silently pick one",
  );
});

void test("RSP-4 resolveCapability: AVAILABLE for an admitted capability, UNAVAILABLE for an unknown one (never guessed)", () => {
  const available = resolveCapability(capabilityManifest, "MESH_SIMPLIFICATION");
  assert.equal(available.status, "AVAILABLE");

  const unavailable = resolveCapability(capabilityManifest, "SOME_FUTURE_CAPABILITY");
  assert.deepEqual(unavailable, { status: "UNAVAILABLE", capability: "SOME_FUTURE_CAPABILITY" });
});

// ---------------------------------------------------------------------------
// invalidation.ts / technical-repair.ts
// ---------------------------------------------------------------------------

void test("RSP-4 createInvalidationTags: canonically sorts an unordered tag set and rejects duplicates/empties", () => {
  assert.deepEqual(createInvalidationTags(["topologyMetrics", "tangents"]), ["tangents", "topologyMetrics"]);
  assert.throws(() => createInvalidationTags(["tangents", "tangents"]), TypeError);
  assert.throws(() => createInvalidationTags([""]), TypeError);
});

void test("RSP-4 resolveRequiredRepairs: returns [] when no invalidation tag matches, and deterministic repairs when they do", () => {
  const none = resolveRequiredRepairs("SomeOp", ["unrelatedTag"], technicalRepairs);
  assert.deepEqual(none, []);

  const some = resolveRequiredRepairs("SimplifyMesh", ["tangents"], technicalRepairs);
  assert.deepEqual(some, [
    {
      plannerInserted: true,
      repairOperationType: "RegenerateTangents",
      triggeredByInvalidatesTag: "tangents",
      triggeredAfterOperationType: "SimplifyMesh",
    },
  ]);
});

// ---------------------------------------------------------------------------
// toolchain-identity.ts
// ---------------------------------------------------------------------------

void test("RSP-4 ToolchainIdentity: same admitted engine/normalization/capability material -> same identity, regardless of capability insertion order", () => {
  const manifestReversedOrder = {
    prepEngineVersion: "prep-engine-0.1.0",
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    capabilities: createCapabilityManifest([
      createCapabilityDescriptor({
        capability: "TANGENT_REGENERATION",
        implementationVersion: "1.0.0",
        determinismClass: "BITWISE_DETERMINISTIC",
      }),
      createCapabilityDescriptor({
        capability: "MESH_SIMPLIFICATION",
        implementationVersion: "1.0.0",
        determinismClass: "LOGICALLY_DETERMINISTIC",
      }),
    ]),
    technicalRepairs,
  };
  assert.equal(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(manifestReversedOrder));
});

void test("RSP-4 ToolchainIdentity: a capability implementationVersion change changes the identity", () => {
  const bumped = {
    ...toolchainManifestA,
    capabilities: createCapabilityManifest([
      createCapabilityDescriptor({
        capability: "MESH_SIMPLIFICATION",
        implementationVersion: "1.1.0",
        determinismClass: "LOGICALLY_DETERMINISTIC",
      }),
      createCapabilityDescriptor({
        capability: "TANGENT_REGENERATION",
        implementationVersion: "1.0.0",
        determinismClass: "BITWISE_DETERMINISTIC",
      }),
    ]),
  };
  assert.notEqual(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(bumped));
});

void test("RSP-4 ToolchainIdentity: a capability determinismClass change changes the identity", () => {
  const changedClass = {
    ...toolchainManifestA,
    capabilities: createCapabilityManifest([
      createCapabilityDescriptor({
        capability: "MESH_SIMPLIFICATION",
        implementationVersion: "1.0.0",
        determinismClass: "BITWISE_DETERMINISTIC",
      }),
      createCapabilityDescriptor({
        capability: "TANGENT_REGENERATION",
        implementationVersion: "1.0.0",
        determinismClass: "BITWISE_DETERMINISTIC",
      }),
    ]),
  };
  assert.notEqual(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(changedClass));
});

void test("RSP-4 ToolchainIdentity: prepEngineVersion and semanticNormalizationVersion both participate in identity", () => {
  const bumpedEngine = { ...toolchainManifestA, prepEngineVersion: "prep-engine-0.2.0" };
  assert.notEqual(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(bumpedEngine));

  // Proves the field participates in the hash material -- not a claim that
  // a second normalization version is valid in practice.
  const bumpedNormalization = { ...toolchainManifestA, semanticNormalizationVersion: "rsp16.normalization.v999-test-only" };
  assert.notEqual(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(bumpedNormalization));
});

void test("RSP-4 CORR1 ToolchainIdentity: technicalRepairs content participates in the identity -- a materially different repair-insertion rule set (or an explicitly empty one) changes the identity", () => {
  const differentRepairTarget = {
    ...toolchainManifestA,
    technicalRepairs: createTechnicalRepairRegistry([
      createTechnicalRepairRule({ invalidatesTag: "tangents", repairOperationType: "SomeOtherRepairOp" }),
    ]),
  };
  assert.notEqual(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(differentRepairTarget));

  const noRepairsAdmitted = {
    ...toolchainManifestA,
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
  assert.notEqual(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(noRepairsAdmitted));
});

// ---------------------------------------------------------------------------
// RSP-6F-D three-blocker correction, identity-binding continuation:
// generic (non-tangent) repair-dedup proof (Sec 14) + PLAN-ID1-4
// (planner-implementation-version identity, Sec 9-13)
// ---------------------------------------------------------------------------

// Local, self-contained fixture -- deliberately independent of this file's
// shared SimplifyMesh/RegenerateTangents fixtures above, to prove the
// Blocker 1 dedup-by-repairOperationType mechanism is generic (never
// coupled to any specific tag/operation-type name, tangents included).
const genericRecipeId = createRecipeId("recipe-plan-generic-dedup");

function buildGenericDedupResolvedRecipe(operationTypes: readonly string[]): ResolvedRecipe {
  const recipe = createRecipe({
    recipeId: genericRecipeId,
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "Generic Dedup Fixture Recipe",
    sourceId: sourceAssetIdChair,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: operationTypes.map((operationType, index) =>
      createRecipeOperation({
        operationId: createRecipeOperationId(`op-generic-${operationType}-${index}`),
        operationType,
        enabled: true,
        parameters: {},
      }),
    ),
  });
  return resolveRecipe({
    recipe,
    sourceGraph: baseGraph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      ["GenericOpAlpha", "BAKED_ASSET_OPERATION"],
      ["GenericOpBeta", "BAKED_ASSET_OPERATION"],
      ["GenericOpGamma", "BAKED_ASSET_OPERATION"],
      ["GenericOpSingle", "BAKED_ASSET_OPERATION"],
    ]),
  });
}

const genericOperationDefinitions = createOperationDefinitionRegistry([
  createProcessingOperationDefinition({
    operationType: "GenericOpAlpha",
    stage: "TOPOLOGY",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: ["genericTag"],
    preserves: [],
    lossDimensions: [],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: "GENERIC_ALPHA",
  }),
  createProcessingOperationDefinition({
    operationType: "GenericOpBeta",
    stage: "GEOMETRY_ATTRIBUTES",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: ["genericTag"],
    preserves: [],
    lossDimensions: [],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: "GENERIC_BETA",
  }),
  createProcessingOperationDefinition({
    operationType: "GenericOpGamma",
    stage: "TEXTURE_SPATIAL",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: ["otherTag"],
    preserves: [],
    lossDimensions: [],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: "GENERIC_GAMMA",
  }),
  createProcessingOperationDefinition({
    operationType: "GenericOpSingle",
    stage: "TOPOLOGY",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: ["genericTag"],
    preserves: [],
    lossDimensions: [],
    determinismClass: "LOGICALLY_DETERMINISTIC",
    implementationCapability: "GENERIC_ALPHA",
  }),
  createProcessingOperationDefinition({
    operationType: "RepairGeneric",
    stage: "GEOMETRY_ATTRIBUTES",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: [],
    preserves: [],
    lossDimensions: [],
    determinismClass: "BITWISE_DETERMINISTIC",
    implementationCapability: "REPAIR_GENERIC",
  }),
  createProcessingOperationDefinition({
    operationType: "RepairOther",
    stage: "APPEARANCE_TRANSFER",
    semanticClass: "BAKED_ASSET_OPERATION",
    preconditions: [],
    onUnsatisfiedPrecondition: "BLOCK",
    invalidates: [],
    preserves: [],
    lossDimensions: [],
    determinismClass: "BITWISE_DETERMINISTIC",
    implementationCapability: "REPAIR_OTHER",
  }),
]);

const genericCapabilities = createCapabilityManifest([
  createCapabilityDescriptor({ capability: "GENERIC_ALPHA", implementationVersion: "1.0.0", determinismClass: "LOGICALLY_DETERMINISTIC" }),
  createCapabilityDescriptor({ capability: "GENERIC_BETA", implementationVersion: "1.0.0", determinismClass: "LOGICALLY_DETERMINISTIC" }),
  createCapabilityDescriptor({ capability: "GENERIC_GAMMA", implementationVersion: "1.0.0", determinismClass: "LOGICALLY_DETERMINISTIC" }),
  createCapabilityDescriptor({ capability: "REPAIR_GENERIC", implementationVersion: "1.0.0", determinismClass: "BITWISE_DETERMINISTIC" }),
  createCapabilityDescriptor({ capability: "REPAIR_OTHER", implementationVersion: "1.0.0", determinismClass: "BITWISE_DETERMINISTIC" }),
]);

const genericTechnicalRepairs = createTechnicalRepairRegistry([
  createTechnicalRepairRule({ invalidatesTag: "genericTag", repairOperationType: "RepairGeneric" }),
  createTechnicalRepairRule({ invalidatesTag: "otherTag", repairOperationType: "RepairOther" }),
]);

void test("RSP-6F-D generic dedup: same repair type triggered by TWO different, non-tangent-named authored operations -> exactly one repair, placed after the LAST authored trigger", () => {
  const resolved = buildGenericDedupResolvedRecipe(["GenericOpAlpha", "GenericOpBeta"]);
  const plan = resolveAssetTranslationPlan({
    resolvedRecipe: resolved,
    toolchainIdentity: toolchainIdentityA,
    operationDefinitions: genericOperationDefinitions,
    capabilities: genericCapabilities,
    planningFacts,
    technicalRepairs: genericTechnicalRepairs,
  });
  const repairSteps = plan.steps.filter((step) => step.kind === "REPAIR" && step.repairOperationType === "RepairGeneric");
  assert.equal(repairSteps.length, 1, "exactly one RepairGeneric step, regardless of how many operations independently invalidate genericTag");
  const repairStep = repairSteps[0];
  assert.ok(repairStep !== undefined && repairStep.kind === "REPAIR");
  if (repairStep !== undefined && repairStep.kind === "REPAIR") {
    assert.equal(repairStep.triggeredAfterOperationType, "GenericOpBeta", "the LAST authored operation (GenericOpBeta) must win, not GenericOpAlpha");
  }
});

void test("RSP-6F-D generic dedup: two DIFFERENT repair operation types, each triggered once, both remain present (dedup never collapses unrelated repairs)", () => {
  const resolved = buildGenericDedupResolvedRecipe(["GenericOpAlpha", "GenericOpGamma"]);
  const plan = resolveAssetTranslationPlan({
    resolvedRecipe: resolved,
    toolchainIdentity: toolchainIdentityA,
    operationDefinitions: genericOperationDefinitions,
    capabilities: genericCapabilities,
    planningFacts,
    technicalRepairs: genericTechnicalRepairs,
  });
  const repairTypes = plan.steps
    .filter((step) => step.kind === "REPAIR")
    .map((step) => (step.kind === "REPAIR" ? step.repairOperationType : ""));
  assert.deepEqual(new Set(repairTypes), new Set(["RepairGeneric", "RepairOther"]), "both distinct repair types must survive, one each");
});

void test("RSP-6F-D generic dedup: same repair type triggered by exactly ONE authored operation -> normal (pre-Blocker-1) behavior unchanged", () => {
  const resolved = buildGenericDedupResolvedRecipe(["GenericOpSingle"]);
  const plan = resolveAssetTranslationPlan({
    resolvedRecipe: resolved,
    toolchainIdentity: toolchainIdentityA,
    operationDefinitions: genericOperationDefinitions,
    capabilities: genericCapabilities,
    planningFacts,
    technicalRepairs: genericTechnicalRepairs,
  });
  const repairSteps = plan.steps.filter((step) => step.kind === "REPAIR");
  assert.equal(repairSteps.length, 1);
  const onlyRepair = repairSteps[0];
  assert.ok(onlyRepair !== undefined && onlyRepair.kind === "REPAIR");
  if (onlyRepair !== undefined && onlyRepair.kind === "REPAIR") {
    assert.equal(onlyRepair.repairOperationType, "RepairGeneric");
    assert.equal(onlyRepair.triggeredAfterOperationType, "GenericOpSingle");
  }
});

void test("PLAN-ID1: same recipe, same TechnicalRepairRegistry, same planner implementation version -> stable ToolchainIdentity", () => {
  const manifestA = { ...toolchainManifestA };
  const manifestB = { ...toolchainManifestA };
  assert.equal(computeToolchainIdentity(manifestA), computeToolchainIdentity(manifestB));
});

void test("PLAN-ID2: same recipe, same TechnicalRepairRegistry, DIFFERENT planner implementation version -> different ToolchainIdentity", () => {
  const bumpedPlannerVersion = {
    ...toolchainManifestA,
    processingPlannerImplementationVersion: "rsp6fd.asset-translation-plan.v1-one-repair-per-trigger-PRE-CORRECTION-test-only",
  };
  assert.notEqual(computeToolchainIdentity(toolchainManifestA), computeToolchainIdentity(bumpedPlannerVersion));
});

void test("PLAN-ID3: a ToolchainIdentity difference (from a planner-version change alone) propagates to a different LogicalOutputIdentity", () => {
  const resolved = buildResolvedRecipe();
  const bumpedPlannerVersion = {
    ...toolchainManifestA,
    processingPlannerImplementationVersion: "rsp6fd.asset-translation-plan.v1-one-repair-per-trigger-PRE-CORRECTION-test-only",
  };
  const toolchainIdentityBumped = computeToolchainIdentity(bumpedPlannerVersion);
  assert.notEqual(toolchainIdentityA, toolchainIdentityBumped);

  const baseline = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });
  const bumped = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityBumped,
  });
  assert.notEqual(baseline, bumped);
});

void test("PLAN-ID4: no tangent-specific parallel identity mechanism exists -- the SAME processingPlannerImplementationVersion/ToolchainIdentity/LogicalOutputIdentity machinery governs a wholly tangent-unrelated repair type (genericTag/RepairGeneric) exactly as it governs tangents/RegenerateTangents, with no second hash and no tangent-only branch", () => {
  const genericManifest = {
    prepEngineVersion: "prep-engine-generic-dedup-fixture",
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities: genericCapabilities,
    technicalRepairs: genericTechnicalRepairs,
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  };
  const genericManifestDifferentRepairTarget = {
    ...genericManifest,
    technicalRepairs: createTechnicalRepairRegistry([
      createTechnicalRepairRule({ invalidatesTag: "genericTag", repairOperationType: "SomeOtherGenericRepairOp" }),
    ]),
  };
  assert.notEqual(computeToolchainIdentity(genericManifest), computeToolchainIdentity(genericManifestDifferentRepairTarget));

  const genericManifestBumpedPlannerVersion = {
    ...genericManifest,
    processingPlannerImplementationVersion: "rsp6fd.asset-translation-plan.v1-one-repair-per-trigger-PRE-CORRECTION-test-only",
  };
  assert.notEqual(computeToolchainIdentity(genericManifest), computeToolchainIdentity(genericManifestBumpedPlannerVersion));
});

// ---------------------------------------------------------------------------
// output-identity.ts
// ---------------------------------------------------------------------------

void test("RSP-4 LogicalOutputIdentity: same four inputs -> same identity", () => {
  const resolved = buildResolvedRecipe();
  const a = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });
  const b = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });
  assert.equal(a, b);
});

void test("RSP-4 LogicalOutputIdentity: changing sourceGraphHash, recipeHash, or toolchainIdentity each change the identity", () => {
  const resolvedBase = buildResolvedRecipe();
  const resolvedOtherGraph = resolveRecipe({
    recipe: buildRecipe(),
    sourceGraph: buildGraph("sha256:albedo-plan-v2"),
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
  const resolvedOtherRecipe = buildResolvedRecipe({ simplifyRatio: 0.9 });
  const otherToolchainIdentity = computeToolchainIdentity({ ...toolchainManifestA, prepEngineVersion: "prep-engine-9.9.9" });

  const baseline = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedBase.sourceGraphHash,
    contentSelectionIdentity: resolvedBase.contentSelectionIdentity,
    recipeHash: resolvedBase.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });

  const differentGraph = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedOtherGraph.sourceGraphHash,
    contentSelectionIdentity: resolvedBase.contentSelectionIdentity,
    recipeHash: resolvedBase.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });
  const differentRecipe = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedBase.sourceGraphHash,
    contentSelectionIdentity: resolvedBase.contentSelectionIdentity,
    recipeHash: resolvedOtherRecipe.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });
  const differentToolchain = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedBase.sourceGraphHash,
    contentSelectionIdentity: resolvedBase.contentSelectionIdentity,
    recipeHash: resolvedBase.recipeHash,
    toolchainIdentity: otherToolchainIdentity,
  });

  assert.notEqual(baseline, differentGraph);
  assert.notEqual(baseline, differentRecipe);
  assert.notEqual(baseline, differentToolchain);
});

void test("RSP-4 LogicalOutputIdentity: outputFormatEncodingIdentity participates explicitly when supplied", () => {
  const resolved = buildResolvedRecipe();
  const withoutEncoding = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });
  const withEncodingA = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityA,
    outputFormatEncodingIdentity: "rsp5.gltf.v1",
  });
  const withEncodingB = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityA,
    outputFormatEncodingIdentity: "rsp5.glb.v1",
  });
  assert.notEqual(withoutEncoding, withEncodingA);
  assert.notEqual(withEncodingA, withEncodingB);
});

void test("RSP-4 CORR1 LogicalOutputIdentity: an incompatible repair/planner technicalRepairs identity cannot reuse the same output/cache identity, holding sourceGraphHash/contentSelectionIdentity/recipeHash fixed", () => {
  const resolved = buildResolvedRecipe();
  const toolchainIdentityDifferentRepairs = computeToolchainIdentity({
    ...toolchainManifestA,
    technicalRepairs: createTechnicalRepairRegistry([
      createTechnicalRepairRule({ invalidatesTag: "tangents", repairOperationType: "SomeOtherRepairOp" }),
    ]),
  });
  assert.notEqual(toolchainIdentityA, toolchainIdentityDifferentRepairs);

  const baseline = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityA,
  });
  const withDifferentRepairs = computeLogicalOutputIdentity({
    sourceGraphHash: resolved.sourceGraphHash,
    contentSelectionIdentity: resolved.contentSelectionIdentity,
    recipeHash: resolved.recipeHash,
    toolchainIdentity: toolchainIdentityDifferentRepairs,
  });
  assert.notEqual(baseline, withDifferentRepairs);
});

// ---------------------------------------------------------------------------
// asset-translation-plan.ts / preview-downstream.ts
// ---------------------------------------------------------------------------

void test("RSP-4 resolveAssetTranslationPlan: only BAKED_ASSET_OPERATION steps are planned; PREVIEW_ONLY/DOWNSTREAM_SUGGESTION never leak in; unavailable capability, unmet precondition, and unregistered operation type all fail closed as explicit blocked entries; a required technical repair is inserted deterministically", () => {
  const resolved = buildResolvedRecipe();
  const plan = resolveAssetTranslationPlan({
    resolvedRecipe: resolved,
    toolchainIdentity: toolchainIdentityA,
    operationDefinitions,
    capabilities: capabilityManifest,
    planningFacts,
    technicalRepairs,
  });

  assert.equal(plan.recipeId, resolved.recipeId);
  assert.equal(plan.recipeHash, resolved.recipeHash);
  assert.equal(plan.toolchainIdentity, toolchainIdentityA);

  assert.equal(plan.steps.length, 2);
  assert.equal(plan.steps[0]?.kind, "AUTHORED");
  if (plan.steps[0]?.kind === "AUTHORED") {
    assert.equal(plan.steps[0].operationType, "SimplifyMesh");
    assert.equal(plan.steps[0].stage, "TOPOLOGY");
  }
  assert.equal(plan.steps[1]?.kind, "REPAIR");
  if (plan.steps[1]?.kind === "REPAIR") {
    assert.equal(plan.steps[1].repairOperationType, "RegenerateTangents");
    assert.equal(plan.steps[1].triggeredByInvalidatesTag, "tangents");
    assert.equal(plan.steps[1].triggeredAfterOperationType, "SimplifyMesh");
    assert.equal(plan.steps[1].stage, "GEOMETRY_ATTRIBUTES");
  }

  const plannedOperationTypes = plan.steps.map((step) =>
    step.kind === "AUTHORED" ? step.operationType : step.repairOperationType,
  );
  assert.ok(!plannedOperationTypes.includes("PreviewAmbientOcclusion"), "PREVIEW_ONLY must never enter the baked plan");
  assert.ok(!plannedOperationTypes.includes("SuggestLodGeneration"), "DOWNSTREAM_SUGGESTION must never enter the baked plan");

  assert.equal(plan.blocked.length, 3);
  assert.deepEqual(
    plan.blocked.map((entry) => [entry.operationType, entry.reason]),
    [
      ["ResizeTexture", "CAPABILITY_UNAVAILABLE"],
      ["BakeAmbientOcclusion", "PRECONDITION_BLOCKED"],
      ["UnknownFutureOp", "UNKNOWN_OPERATION_TYPE"],
    ],
  );

  const previewPlan = resolvePreviewPlan(resolved);
  assert.equal(previewPlan.recipeId, resolved.recipeId);
  assert.deepEqual(previewPlan.steps.map((step) => step.operationType), ["PreviewAmbientOcclusion"]);

  const suggestionSet = resolveDownstreamSuggestionSet(resolved);
  assert.equal(suggestionSet.recipeId, resolved.recipeId);
  assert.deepEqual(suggestionSet.suggestions.map((s) => s.operationType), ["SuggestLodGeneration"]);
});

void test("RSP-4 resolveAssetTranslationPlan: equivalent resolved inputs produce a deterministic, equivalent plan", () => {
  const resolvedA = buildResolvedRecipe();
  const resolvedB = buildResolvedRecipe();

  const planA = resolveAssetTranslationPlan({
    resolvedRecipe: resolvedA,
    toolchainIdentity: toolchainIdentityA,
    operationDefinitions,
    capabilities: capabilityManifest,
    planningFacts,
    technicalRepairs,
  });
  const planB = resolveAssetTranslationPlan({
    resolvedRecipe: resolvedB,
    toolchainIdentity: toolchainIdentityA,
    operationDefinitions,
    capabilities: capabilityManifest,
    planningFacts,
    technicalRepairs,
  });

  assert.deepEqual(planA.steps, planB.steps);
  assert.deepEqual(planA.blocked, planB.blocked);
  assert.equal(planA.recipeHash, planB.recipeHash);
});

// ---------------------------------------------------------------------------
// workspace-storage compatibility (structural proof only -- RSP-4 task S25:
// "Avoid creating a package dependency cycle solely for an integration
// test." No dependency on @retrostage-prep/workspace-storage is added;
// this only proves RSP-4's produced identities are plain non-empty
// strings, matching every required field of that package's
// CacheIdentityMaterialInput shape by structural inspection.)
// ---------------------------------------------------------------------------

void test("RSP-4 / workspace-storage compatibility: produced identities are plain non-empty strings fit for CacheIdentityMaterialInput's required fields", () => {
  const resolved = buildResolvedRecipe();
  const candidateCacheIdentityMaterialInput = {
    cacheValueKind: "rsp4.assetTranslationPlan.step",
    sourceGraphHash: resolved.sourceGraphHash,
    resolvedRecipeOrOperationIdentity: resolved.recipeHash,
    toolchainFingerprint: toolchainIdentityA,
    algorithmVersionIdentity: "MESH_SIMPLIFICATION@1.0.0",
    operationParametersIdentity: computeIdentityHash("rsp4.test.operationParameters.v1", { ratio: 0.5 }),
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
  };
  for (const [key, value] of Object.entries(candidateCacheIdentityMaterialInput)) {
    assert.equal(typeof value, "string", `${key} must be a plain string`);
    assert.ok(value.length > 0, `${key} must be non-empty`);
  }
});
