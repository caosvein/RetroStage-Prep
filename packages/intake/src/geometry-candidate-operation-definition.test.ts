/**
 * RSP-6C §33/§39-43 test matrix items AF-AR: proves the real `SimplifyMesh`
 * `ProcessingOperationDefinition` (`geometry-candidate-operation-definition.ts`)
 * behaves correctly under the REAL `@retrostage-prep/processing-ir`/
 * `@retrostage-prep/translation-core`/`@retrostage-prep/project-domain`
 * machinery, mirroring `geometry-preparation-operation-definition.test.ts`'s
 * own exact structure and discipline (unit assertions on the definition's
 * own fields; precondition BLOCKED/SATISFIED; capability UNAVAILABLE/
 * AVAILABLE; registry lookup; a full `resolveRecipe` ->
 * `resolveAssetTranslationPlan` pipeline test), extended with the
 * RSP-4-exit-equation identity-propagation proofs RSP-6C additionally
 * requires: that `SimplifyMesh`'s own request parameters
 * (`targetTriangleCount`, `targetError`) genuinely participate in
 * `RecipeHash` via the EXISTING, generic `operations[].parameters`
 * mechanism `recipe-identity.ts`'s own module doc comment documents --
 * not a parallel, RSP-6C-specific identity path -- and that a toolchain's
 * admitted `MESH_SIMPLIFICATION` implementation version genuinely
 * participates in `ToolchainIdentity`, and both flow through to a
 * changed `LogicalOutputIdentity` via the unmodified, reused RSP-4
 * `computeLogicalOutputIdentity` exit equation.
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
  type JsonValue,
} from "@retrostage-prep/project-domain";
import { createOperationClassificationRegistry, resolveRecipe } from "@retrostage-prep/translation-core";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeLogicalOutputIdentity,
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
  GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY,
  GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE,
  GEOMETRY_PREPARATION_REQUIRED_FACT,
  GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY,
  GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE,
  createGeometryNormalizeCoordinatesOperationDefinition,
  createGeometrySafeTechnicalCleanupOperationDefinition,
} from "./geometry-preparation-operation-definition.ts";
import {
  createSimplifyMeshOperationDefinition,
  GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT,
  SIMPLIFY_MESH_CAPABILITY,
  SIMPLIFY_MESH_OPERATION_TYPE,
} from "./geometry-candidate-operation-definition.ts";

const simplifyMeshDefinition = createSimplifyMeshOperationDefinition();

// ---------------------------------------------------------------------------
// AF-AK: the definition's own fields, in isolation.
// ---------------------------------------------------------------------------

void test("AF: SimplifyMesh is operationType 'SimplifyMesh' (reused Source-18 vocabulary, not an invented near-duplicate name) at stage TOPOLOGY", () => {
  assert.equal(simplifyMeshDefinition.operationType, "SimplifyMesh");
  assert.equal(simplifyMeshDefinition.stage, "TOPOLOGY");
});

void test("AG: SimplifyMesh is classified BAKED_ASSET_OPERATION and declares the real MESH_SIMPLIFICATION implementation capability", () => {
  assert.equal(simplifyMeshDefinition.semanticClass, "BAKED_ASSET_OPERATION");
  assert.equal(simplifyMeshDefinition.implementationCapability, SIMPLIFY_MESH_CAPABILITY);
  assert.equal(simplifyMeshDefinition.implementationCapability, "MESH_SIMPLIFICATION");
});

void test("AH (CORR3 item 4): SimplifyMesh invalidates exactly geometryTriangleCount, tangents, and topologyMetrics -- never a stray/unrelated tag, never the stored vertex count (RSP-6C §4/§21: index-only, no vertex compaction)", () => {
  // CORR3 item 3 (BLOCKER fix): the narrow geometryTriangleCount tag
  // alone is not a substitute for the broader canonical topologyMetrics
  // tag (`invalidation.ts`'s own Source 18 S9 representative-example
  // list) -- cache invalidation matches by EXACT tag membership, so both
  // must be declared.
  assert.deepEqual([...simplifyMeshDefinition.invalidates].sort(), ["geometryTriangleCount", "tangents", "topologyMetrics"]);
  assert.ok(!simplifyMeshDefinition.invalidates.includes("geometryVertexCount"), "the STORED vertex count never changes under RSP-6C -- only GeometrySafeTechnicalCleanup legitimately invalidates it");
});

void test("AI: SimplifyMesh preserves the structural feature categories it never drops, and correctly excludes categories it has no opinion on", () => {
  assert.deepEqual(
    [...simplifyMeshDefinition.preserves].sort(),
    ["customAttributes", "instancing", "normals", "positions", "tangents", "uvSets", "vertexColors"].sort(),
  );
  assert.ok(!simplifyMeshDefinition.preserves.includes("skinJointsWeights"), "RSP-6C is a static-geometry-only slice -- it never claims anything about skinned data");
  assert.ok(!simplifyMeshDefinition.preserves.includes("morphTargets"), "RSP-6C never claims anything about morph targets");
  // "tangents" in `preserves` (raw attribute values remain byte-identical
  // in the unchanged vertex domain) and "tangents" in `invalidates`
  // (cached tangent-BASIS-derived data is stale once topology changes)
  // are complementary, not contradictory -- see this file's own header
  // doc comment and `geometry-candidate-operation-definition.ts`'s.
  assert.ok(simplifyMeshDefinition.preserves.includes("tangents") && simplifyMeshDefinition.invalidates.includes("tangents"));
});

void test("AJ: SimplifyMesh declares real, non-empty loss dimensions -- never claims zero loss (RSP-6C §34)", () => {
  assert.deepEqual([...simplifyMeshDefinition.lossDimensions].sort(), ["geometry", "silhouette", "uv"].sort());
  assert.ok(!simplifyMeshDefinition.lossDimensions.includes("textureDetail"), "RSP-6C touches no texture data");
  assert.ok(!simplifyMeshDefinition.lossDimensions.includes("skinDeformation"), "RSP-6C touches no skin data");
});

void test("AK: SimplifyMesh's determinism class is LOGICALLY_DETERMINISTIC, never BITWISE_DETERMINISTIC (RSP-6C §19/§37)", () => {
  assert.equal(simplifyMeshDefinition.determinismClass, "LOGICALLY_DETERMINISTIC");
});

// ---------------------------------------------------------------------------
// AL-AM: preconditions.
// ---------------------------------------------------------------------------

void test("AL: without the RSP-6B readiness fact, SimplifyMesh's precondition is BLOCKED (fail-closed)", () => {
  const noFacts = createPlanningFacts([]);
  const result = evaluateOperationPreconditions(simplifyMeshDefinition, noFacts);
  assert.equal(result.outcome, "BLOCKED");
});

void test("AM: with the exact RSP-6B readiness fact present, SimplifyMesh's precondition is SATISFIED", () => {
  const withFact = createPlanningFacts([GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT]);
  assert.equal(evaluateOperationPreconditions(simplifyMeshDefinition, withFact).outcome, "SATISFIED");

  // A DIFFERENT fact string (e.g. RSP-6B's own upstream RSP-6A-analysis
  // fact) must NOT accidentally satisfy this precondition -- they are
  // deliberately distinct facts (see this operation's own doc comment).
  const wrongFact = createPlanningFacts([GEOMETRY_PREPARATION_REQUIRED_FACT]);
  assert.equal(evaluateOperationPreconditions(simplifyMeshDefinition, wrongFact).outcome, "BLOCKED");
});

// ---------------------------------------------------------------------------
// AN-AO: capability resolution.
// ---------------------------------------------------------------------------

void test("AN: an unadmitted MESH_SIMPLIFICATION capability fails visibly (UNAVAILABLE), never silently", () => {
  const emptyManifest: CapabilityManifest = createCapabilityManifest([]);
  assert.equal(resolveOperationCapability(simplifyMeshDefinition, emptyManifest).status, "UNAVAILABLE");

  // Admitting an unrelated capability must not accidentally admit this one.
  const unrelatedManifest: CapabilityManifest = createCapabilityManifest([
    { capability: GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  assert.equal(resolveOperationCapability(simplifyMeshDefinition, unrelatedManifest).status, "UNAVAILABLE");
});

void test("AO: with the real meshoptimizer@1.2.0+rsp6c-adapter-v1 implementation version admitted, the capability resolves AVAILABLE", () => {
  const manifest: CapabilityManifest = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const resolution = resolveOperationCapability(simplifyMeshDefinition, manifest);
  assert.equal(resolution.status, "AVAILABLE");
});

// ---------------------------------------------------------------------------
// AP: registry lookup.
// ---------------------------------------------------------------------------

void test("AP: SimplifyMesh is registered in a real OperationDefinitionRegistry and retrievable by requireOperationDefinition (fail-closed lookup)", () => {
  const registry = createOperationDefinitionRegistry([simplifyMeshDefinition]);
  assert.equal(requireOperationDefinition(registry, SIMPLIFY_MESH_OPERATION_TYPE).implementationCapability, SIMPLIFY_MESH_CAPABILITY);
  assert.throws(() => requireOperationDefinition(registry, "SomeOtherUnregisteredOperation"));
});

// ---------------------------------------------------------------------------
// AQ-AR + identity propagation: a real Recipe carrying all three
// operations (RSP-6B's two plus RSP-6C's SimplifyMesh), authored
// deliberately out of stage order, resolved through the real
// resolveRecipe -> resolveAssetTranslationPlan pipeline -- exactly
// mirroring geometry-preparation-operation-definition.test.ts's own
// fixture-construction pattern, extended with a second SimplifyMesh
// parameter set to prove RecipeHash/ToolchainIdentity/LogicalOutputIdentity
// genuinely change under the EXISTING generic RSP-4 mechanisms.
// ---------------------------------------------------------------------------

const sourceGraphId = createSourceGraphId("graph-rsp6c-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6c-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6c-fixture");

function buildResolvedRecipeFixture(facts: readonly string[], simplifyParameters: JsonValue) {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6c-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6c-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6C Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations: [
      // Authored deliberately out of STAGE order (TOPOLOGY-stage cleanup
      // listed before the NORMALIZE-stage operation) to prove the plan's
      // own stage-order sort -- not authored order -- is what actually
      // separates NORMALIZE from TOPOLOGY. WITHIN the shared TOPOLOGY
      // stage, however, `resolveAssetTranslationPlan`'s sort is a STABLE
      // sort by stage number only: it does NOT reorder same-stage
      // operations relative to each other (confirmed empirically -- an
      // earlier draft of this fixture authored SimplifyMesh before
      // GeometrySafeTechnicalCleanup and observed the plan preserve that
      // exact relative order, proving the planner does not know or
      // enforce RSP-6C §25's "run RSP-6B preparation THEN RSP-6C
      // simplification" sequencing on its own). Getting cleanup before
      // simplify at the TOPOLOGY stage is therefore this fixture's own
      // responsibility, as it would be a real recipe author's -- the
      // worker's own internal call sequence
      // (`geometry-candidate-worker.ts`: RSP-6B stage, then RSP-6C stage)
      // is what actually enforces the real dependency at execution time,
      // not the planner.
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6b-cleanup"),
        operationType: GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE,
        enabled: true,
        parameters: {},
      }),
      createRecipeOperation({
        operationId: createRecipeOperationId("op-rsp6c-simplify"),
        operationType: SIMPLIFY_MESH_OPERATION_TYPE,
        enabled: true,
        parameters: simplifyParameters,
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
    prepEngineVersion: "prep-engine-rsp6c-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  });
}

const allThreeOperationDefinitions = createOperationDefinitionRegistry([
  createGeometryNormalizeCoordinatesOperationDefinition(),
  createGeometrySafeTechnicalCleanupOperationDefinition(),
  simplifyMeshDefinition,
]);

function buildFullCapabilityManifest(simplifyImplementationVersion: string): CapabilityManifest {
  return createCapabilityManifest([
    { capability: GEOMETRY_NORMALIZE_COORDINATES_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_SAFE_TECHNICAL_CLEANUP_CAPABILITY, implementationVersion: "rsp6b-corr1-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: simplifyImplementationVersion, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
}

const ALL_READY_FACTS = [GEOMETRY_PREPARATION_REQUIRED_FACT, GEOMETRY_CANDIDATE_READY_FOR_SIMPLIFICATION_FACT];

void test("AQ: full pipeline -- all three operations reach the plan; SimplifyMesh lands at TOPOLOGY strictly after the NORMALIZE-stage operation (even though NORMALIZE was authored last), and after its correctly-authored same-stage GeometrySafeTechnicalCleanup predecessor; nothing is secretly inserted", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 100, targetError: 0.1 });
  const capabilities = buildFullCapabilityManifest("meshoptimizer@1.2.0+rsp6c-adapter-v1");

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities),
    operationDefinitions: allThreeOperationDefinitions,
    capabilities,
    planningFacts,
  });

  assert.equal(plan.blocked.length, 0);
  assert.equal(plan.steps.length, 3, "no aesthetic or unrelated operation is secretly inserted alongside the three authored operations");

  const authoredSteps = plan.steps.filter((s): s is Extract<(typeof plan.steps)[number], { readonly kind: "AUTHORED" }> => s.kind === "AUTHORED");
  assert.equal(authoredSteps.length, 3, "all three steps must be AUTHORED, never a planner-inserted REPAIR step (this fixture registers no TechnicalRepairRegistry entries)");

  const normalizeStep = authoredSteps.find((s) => s.operationType === GEOMETRY_NORMALIZE_COORDINATES_OPERATION_TYPE);
  const cleanupStep = authoredSteps.find((s) => s.operationType === GEOMETRY_SAFE_TECHNICAL_CLEANUP_OPERATION_TYPE);
  const simplifyStep = authoredSteps.find((s) => s.operationType === SIMPLIFY_MESH_OPERATION_TYPE);
  assert.ok(normalizeStep !== undefined && cleanupStep !== undefined && simplifyStep !== undefined);
  assert.equal(normalizeStep.stage, "NORMALIZE");
  assert.equal(cleanupStep.stage, "TOPOLOGY");
  assert.equal(simplifyStep.stage, "TOPOLOGY");

  const normalizeIndex = plan.steps.indexOf(normalizeStep);
  const cleanupIndex = plan.steps.indexOf(cleanupStep);
  const simplifyIndex = plan.steps.indexOf(simplifyStep);
  assert.ok(
    normalizeIndex < cleanupIndex && normalizeIndex < simplifyIndex,
    `the NORMALIZE-stage operation must precede both TOPOLOGY-stage operations regardless of scrambled authored order (normalizeIndex=${String(normalizeIndex)}, cleanupIndex=${String(cleanupIndex)}, simplifyIndex=${String(simplifyIndex)})`,
  );
  assert.ok(
    cleanupIndex < simplifyIndex,
    `within the shared TOPOLOGY stage, the plan preserves AUTHORED relative order (a stable sort by stage number only, not a same-stage reorder) -- GeometrySafeTechnicalCleanup was deliberately authored before SimplifyMesh in this fixture, matching RSP-6C §25's own required execution sequence, and that relative order must survive into the resolved plan (cleanupIndex=${String(cleanupIndex)}, simplifyIndex=${String(simplifyIndex)})`,
  );
});

void test("AR: full pipeline -- without the RSP-6B readiness fact, SimplifyMesh is BLOCKED in the plan (never silently dropped, never silently allowed), while the other two operations may still proceed independently", () => {
  const { resolvedRecipe, planningFacts } = buildResolvedRecipeFixture([GEOMETRY_PREPARATION_REQUIRED_FACT], { targetTriangleCount: 100, targetError: 0.1 }); // RSP-6B fact present, RSP-6C readiness fact absent
  const capabilities = buildFullCapabilityManifest("meshoptimizer@1.2.0+rsp6c-adapter-v1");

  const plan = resolveAssetTranslationPlan({
    resolvedRecipe,
    toolchainIdentity: buildToolchainIdentity(capabilities),
    operationDefinitions: allThreeOperationDefinitions,
    capabilities,
    planningFacts,
  });

  assert.equal(plan.steps.length, 2, "GeometryNormalizeCoordinates and GeometrySafeTechnicalCleanup still proceed independently");
  assert.equal(plan.blocked.length, 1);
  assert.equal(plan.blocked[0]?.operationType, SIMPLIFY_MESH_OPERATION_TYPE);
  assert.equal(plan.blocked[0]?.reason, "PRECONDITION_BLOCKED");
});

// ---------------------------------------------------------------------------
// Identity propagation (RSP-4 exit equation, exercised through the
// EXISTING generic mechanism -- no RSP-6C-specific identity path):
// SimplifyMesh's own request parameters change RecipeHash via
// `operations[].parameters`; the admitted MESH_SIMPLIFICATION
// implementation version changes ToolchainIdentity; both changes flow
// through to a changed LogicalOutputIdentity via the unmodified
// computeLogicalOutputIdentity exit equation.
// ---------------------------------------------------------------------------

void test("identity: changing SimplifyMesh's targetTriangleCount changes ResolvedRecipe.recipeHash (via the existing generic operations[].parameters material), while sourceGraphHash/contentSelectionIdentity stay equal", () => {
  const a = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 100, targetError: 0.1 }).resolvedRecipe;
  const b = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 200, targetError: 0.1 }).resolvedRecipe;
  assert.notEqual(a.recipeHash, b.recipeHash);
  assert.equal(a.sourceGraphHash, b.sourceGraphHash, "changing only an operation parameter must not disturb the resolved-source identity");
  assert.equal(a.contentSelectionIdentity, b.contentSelectionIdentity);
});

void test("identity: changing SimplifyMesh's targetError likewise changes ResolvedRecipe.recipeHash", () => {
  const a = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 100, targetError: 0.1 }).resolvedRecipe;
  const b = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 100, targetError: 0.05 }).resolvedRecipe;
  assert.notEqual(a.recipeHash, b.recipeHash);
});

void test("identity: two resolutions with IDENTICAL SimplifyMesh parameters produce an EQUAL recipeHash (the hash is deterministic, not merely 'always different')", () => {
  const a = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 100, targetError: 0.1 }).resolvedRecipe;
  const b = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 100, targetError: 0.1 }).resolvedRecipe;
  assert.equal(a.recipeHash, b.recipeHash);
});

void test("identity: the admitted MESH_SIMPLIFICATION implementation version participates in ToolchainIdentity -- a different meshoptimizer/adapter version yields a different ToolchainIdentity", () => {
  const toolchainA = buildToolchainIdentity(buildFullCapabilityManifest("meshoptimizer@1.2.0+rsp6c-adapter-v1"));
  const toolchainB = buildToolchainIdentity(buildFullCapabilityManifest("meshoptimizer@1.3.0+rsp6c-adapter-v1"));
  assert.notEqual(toolchainA, toolchainB);
});

void test("identity: both a RecipeHash change and a ToolchainIdentity change independently flow through the unmodified, reused RSP-4 computeLogicalOutputIdentity exit equation into a changed LogicalOutputIdentity", () => {
  const baseline = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 100, targetError: 0.1 }).resolvedRecipe;
  const differentTarget = buildResolvedRecipeFixture(ALL_READY_FACTS, { targetTriangleCount: 200, targetError: 0.1 }).resolvedRecipe;

  const toolchainA = buildToolchainIdentity(buildFullCapabilityManifest("meshoptimizer@1.2.0+rsp6c-adapter-v1"));
  const toolchainB = buildToolchainIdentity(buildFullCapabilityManifest("meshoptimizer@1.3.0+rsp6c-adapter-v1"));

  const identityBaseline = computeLogicalOutputIdentity({
    sourceGraphHash: baseline.sourceGraphHash,
    contentSelectionIdentity: baseline.contentSelectionIdentity,
    recipeHash: baseline.recipeHash,
    toolchainIdentity: toolchainA,
  });
  const identityRecipeChanged = computeLogicalOutputIdentity({
    sourceGraphHash: differentTarget.sourceGraphHash,
    contentSelectionIdentity: differentTarget.contentSelectionIdentity,
    recipeHash: differentTarget.recipeHash,
    toolchainIdentity: toolchainA,
  });
  const identityToolchainChanged = computeLogicalOutputIdentity({
    sourceGraphHash: baseline.sourceGraphHash,
    contentSelectionIdentity: baseline.contentSelectionIdentity,
    recipeHash: baseline.recipeHash,
    toolchainIdentity: toolchainB,
  });
  const identityRepeat = computeLogicalOutputIdentity({
    sourceGraphHash: baseline.sourceGraphHash,
    contentSelectionIdentity: baseline.contentSelectionIdentity,
    recipeHash: baseline.recipeHash,
    toolchainIdentity: toolchainA,
  });

  assert.notEqual(identityBaseline, identityRecipeChanged, "a SimplifyMesh parameter change (via RecipeHash) must change LogicalOutputIdentity");
  assert.notEqual(identityBaseline, identityToolchainChanged, "an admitted implementation-version change (via ToolchainIdentity) must change LogicalOutputIdentity");
  assert.equal(identityBaseline, identityRepeat, "identical inputs must reproduce an identical LogicalOutputIdentity (the RSP-4 exit equation's own determinism guarantee)");
});
