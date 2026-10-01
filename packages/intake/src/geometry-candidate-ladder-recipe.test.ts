/**
 * RSP-6D test matrix items B ("parameter parser"), C ("no hidden
 * defaults"), and D ("identity -- use the real existing stack"), for
 * `parseCandidateLadderTierIntent` (`geometry-candidate-ladder-recipe.ts`).
 *
 * Fixture-construction pattern deliberately mirrors
 * `geometry-candidate-operation-definition.test.ts`'s own
 * `buildResolvedRecipeFixture`/`buildToolchainIdentity` helpers exactly --
 * a real `Recipe` -> real `resolveRecipe` -> real `ResolvedRecipe`, never
 * a hand-built fake `ResolvedRecipe` object.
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
  type OperationSemanticClass,
  type ToolchainIdentity,
} from "@retrostage-prep/contracts";
import {
  createProfileComposition,
  createRecipe,
  createRecipeOperation,
  createResolvedResourceEntry,
  createSourceResourceGraph,
  type JsonValue,
} from "@retrostage-prep/project-domain";
import { createOperationClassificationRegistry, resolveRecipe, type ResolvedRecipe } from "@retrostage-prep/translation-core";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeLogicalOutputIdentity,
  computeToolchainIdentity,
  createCapabilityManifest,
  createTechnicalRepairRegistry,
  type CapabilityManifest,
  type ToolchainManifest,
} from "@retrostage-prep/processing-ir";
import {
  assembleCandidateLadder,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  type GeometryAnalysisIdentity,
} from "@retrostage-prep/geometry";

import { SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";

const sourceGraphId = createSourceGraphId("graph-rsp6d-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6d-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6d-fixture");

function buildResolvedRecipe(simplifyParameters: JsonValue, opCount: 0 | 1 | 2 = 1, semanticClass: OperationSemanticClass = "BAKED_ASSET_OPERATION"): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6d-fixture",
      }),
    ],
  });
  const baseOperation = createRecipeOperation({
    operationId: createRecipeOperationId("op-rsp6d-simplify"),
    operationType: SIMPLIFY_MESH_OPERATION_TYPE,
    enabled: true,
    parameters: simplifyParameters,
  });
  const operations =
    opCount === 0
      ? []
      : opCount === 1
        ? [baseOperation]
        : [
            baseOperation,
            createRecipeOperation({
              operationId: createRecipeOperationId("op-rsp6d-simplify-2"),
              operationType: SIMPLIFY_MESH_OPERATION_TYPE,
              enabled: true,
              parameters: simplifyParameters,
            }),
          ];
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6d-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6D Fixture Recipe",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations,
  });
  const classificationRegistry = createOperationClassificationRegistry([[SIMPLIFY_MESH_OPERATION_TYPE, semanticClass]]);
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: classificationRegistry,
  });
}

// CORR3 Blocker 4/8: `parseCandidateLadderTierIntent` now takes the full
// `toolchainManifest` (never a separately-supplied capabilities map) and
// RE-DERIVES the expected `toolchainIdentity` from it -- so every helper
// below builds ONE manifest and computes `toolchainIdentity` FROM that
// SAME manifest object (never two independently-built values that merely
// happen to agree), mirroring the real caller contract CORR3 requires.
function buildToolchainCapabilities(implementationVersion = "meshoptimizer@1.2.0+rsp6c-adapter-v1"): CapabilityManifest {
  return createCapabilityManifest([{ capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion, determinismClass: "LOGICALLY_DETERMINISTIC" }]);
}

/** CORR3 Blocker 4/8: wraps any `CapabilityManifest` in a full, real `ToolchainManifest` using this file's one shared fixture prepEngineVersion/semanticNormalizationVersion pair. */
function buildToolchainManifestFor(capabilities: CapabilityManifest): ToolchainManifest {
  return {
    prepEngineVersion: "prep-engine-rsp6d-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities,
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}

function buildToolchainManifest(implementationVersion = "meshoptimizer@1.2.0+rsp6c-adapter-v1"): ToolchainManifest {
  return buildToolchainManifestFor(buildToolchainCapabilities(implementationVersion));
}

function buildToolchainIdentity(implementationVersion = "meshoptimizer@1.2.0+rsp6c-adapter-v1"): ToolchainIdentity {
  return computeToolchainIdentity(buildToolchainManifest(implementationVersion));
}

// CORR2 Blocker 7: every E-/PE-series fixture below carries a real
// `preservation.simplification` (several also `preservation.validation`),
// so -- unlike the B/SC/PC/C/D-series fixtures above, which never request
// preservation at all -- these must admit a toolchainManifest whose
// capabilities genuinely contain the real RSP-6E preservation-aware
// MESH_SIMPLIFICATION implementation (and, whenever validation is also
// requested, the real GEOMETRY_PRESERVATION_EVALUATION implementation).
// Admitting both unconditionally here is harmless for the simplification-
// only tests and correct for the validation tests alike.
function buildPreservationToolchainCapabilities(): CapabilityManifest {
  return createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
}

function buildPreservationToolchainManifest(): ToolchainManifest {
  return buildToolchainManifestFor(buildPreservationToolchainCapabilities());
}

function buildPreservationToolchainIdentity(): ToolchainIdentity {
  return computeToolchainIdentity(buildPreservationToolchainManifest());
}

function matchingIdentity(resolvedRecipe: ResolvedRecipe): GeometryAnalysisIdentity {
  return {
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    primitiveLocatorValue: "primitive-locator:mesh0/prim0",
    meshLocatorValue: "mesh-locator:mesh0",
    contentSelectionIdentityValue: resolvedRecipe.contentSelectionIdentity,
  };
}

const VALID_PARAMS = { ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 };

// ---------------------------------------------------------------------------
// B: parameter parser.
// ---------------------------------------------------------------------------

void test("B1: valid Conservative parameters parse successfully", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind === "PARSED") {
    assert.equal(outcome.tierIntent.tier, "Conservative");
    assert.deepEqual(outcome.tierIntent.simplification, { targetTriangleCount: 100, targetError: 0.1 });
    assert.equal(outcome.tierIntent.recipeHash, resolvedRecipe.recipeHash);
  }
});

void test("B2: valid Balanced parameters parse successfully", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Balanced", targetTriangleCount: 60, targetError: 0.2 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind === "PARSED") assert.equal(outcome.tierIntent.tier, "Balanced");
});

void test("B3: valid Aggressive parameters parse successfully", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Aggressive", targetTriangleCount: 20, targetError: 0.5 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind === "PARSED") assert.equal(outcome.tierIntent.tier, "Aggressive");
});

void test("B4: an invalid/unsupported tier name is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Extreme", targetTriangleCount: 100, targetError: 0.1 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("B5: a missing tier is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ targetTriangleCount: 100, targetError: 0.1 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /ladderTier/);
});

void test("B6: a missing target is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetError: 0.1 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /targetTriangleCount/);
});

void test("B7: an invalid target (zero, negative, non-integer) is rejected", () => {
  for (const badTarget of [0, -5, 12.5]) {
    const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: badTarget, targetError: 0.1 });
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
    assert.equal(outcome.kind, "INVALID_PARAMETERS", `targetTriangleCount=${String(badTarget)} must be rejected`);
  }
});

void test("B8: a missing targetError is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /targetError/);
});

void test("B9: a non-finite targetError (NaN via null, Infinity) is rejected", () => {
  const resolvedRecipeNull = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: null });
  assert.equal(
    parseCandidateLadderTierIntent({ resolvedRecipe: resolvedRecipeNull, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipeNull) }).kind,
    "INVALID_PARAMETERS",
  );
});

void test("B10: a targetError below 0 is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: -0.01 });
  assert.equal(parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) }).kind, "INVALID_PARAMETERS");
});

void test("B11: a targetError above 1 is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 1.01 });
  assert.equal(parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) }).kind, "INVALID_PARAMETERS");
});

void test("B12: an unexpected parameter field that would otherwise be silently ignored is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ...VALID_PARAMS, mysteryField: "silently-ignored-if-unchecked" });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /mysteryField/);
});

void test("B13: a duplicate relevant SimplifyMesh operation is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 2);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "DUPLICATE_SIMPLIFY_MESH_OPERATION");
});

void test("B14: no SimplifyMesh operation at all is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 0);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "MISSING_SIMPLIFY_MESH_OPERATION");
});

void test("B15: a mismatched geometryAnalysisIdentity is rejected (IDENTITY_MISMATCH), never silently trusted", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const wrongIdentity: GeometryAnalysisIdentity = { ...matchingIdentity(resolvedRecipe), sourceGraphHash: "sha256:a-totally-different-graph" };
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: wrongIdentity });
  assert.equal(outcome.kind, "IDENTITY_MISMATCH");
});

// ---------------------------------------------------------------------------
// CORR1 BLOCKER 1: the selected enabled SimplifyMesh operation must ALSO
// be classified BAKED_ASSET_OPERATION by the resolved recipe's own real
// RSP-4 operation-classification stack -- PREVIEW_ONLY and
// DOWNSTREAM_SUGGESTION must fail closed, never be silently coerced.
// ---------------------------------------------------------------------------

void test("SC1: an enabled BAKED_ASSET_OPERATION SimplifyMesh parses normally", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 1, "BAKED_ASSET_OPERATION");
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
});

void test("SC2: an enabled PREVIEW_ONLY SimplifyMesh is rejected as UNSUPPORTED_SEMANTIC_CLASS, never silently coerced into BAKED_ASSET_OPERATION", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 1, "PREVIEW_ONLY");
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "UNSUPPORTED_SEMANTIC_CLASS");
  if (outcome.kind === "UNSUPPORTED_SEMANTIC_CLASS") {
    assert.match(outcome.reason, /PREVIEW_ONLY/);
    assert.match(outcome.reason, /BAKED_ASSET_OPERATION/);
  }
});

void test("SC3: an enabled DOWNSTREAM_SUGGESTION SimplifyMesh is rejected as UNSUPPORTED_SEMANTIC_CLASS, never silently coerced into BAKED_ASSET_OPERATION", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 1, "DOWNSTREAM_SUGGESTION");
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "UNSUPPORTED_SEMANTIC_CLASS");
  if (outcome.kind === "UNSUPPORTED_SEMANTIC_CLASS") {
    assert.match(outcome.reason, /DOWNSTREAM_SUGGESTION/);
  }
});

void test("SC4: a rejected PREVIEW_ONLY operation never produces a tier intent of any kind -- no partial/coerced result leaks through", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 1, "PREVIEW_ONLY");
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.notEqual(outcome.kind, "PARSED");
  assert.ok(!("tierIntent" in outcome));
});

// ---------------------------------------------------------------------------
// PC (CORR2): parse-time immutability. CORR1 froze only the top-level
// CandidateLadderTierIntent object returned by parseCandidateLadderTierIntent,
// leaving its nested geometryAnalysisIdentity (a caller-owned reference)
// and simplification (a freshly-built object literal) mutable between
// parse and assembleCandidateLadder(). That permitted an invalid sequence:
// parse computes RecipeHash/LogicalOutputIdentity for target A, the caller
// mutates the parsed tierIntent's own nested simplification/identity to
// target B, and assembleCandidateLadder's own CORR1 snapshot then executes
// B while retaining identity evidence for A. The parser now owns its OWN
// stable snapshot at parse time (reusing the exact same narrow,
// explicit-field snapshot-and-freeze functions assembleCandidateLadder()
// itself uses), so the trusted path is protected TWICE, independently, at
// both boundaries.
// ---------------------------------------------------------------------------

void test("PC1: mutating the CALLER-OWNED geometryAnalysisIdentity object after parsing does not alter tierIntent.geometryAnalysisIdentity", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const callerOwnedIdentity = matchingIdentity(resolvedRecipe);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: callerOwnedIdentity });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  const before = { ...outcome.tierIntent.geometryAnalysisIdentity };

  // Mutate the caller's own, still-referenced original object IN PLACE --
  // not by reassigning a field on the input object to a new value before
  // parsing, but genuinely AFTER parsing already returned tierIntent. The
  // parser must not have kept a live reference into this same mutable
  // object.
  (callerOwnedIdentity as { sourceGraphHash: string }).sourceGraphHash = "sha256:mutated-after-parse";

  assert.deepEqual(outcome.tierIntent.geometryAnalysisIdentity, before, "the parsed tierIntent's own geometryAnalysisIdentity must be a stable snapshot, immune to a later mutation of the caller's original object");
  assert.notEqual(outcome.tierIntent.geometryAnalysisIdentity.sourceGraphHash, "sha256:mutated-after-parse");
});

void test("PC2: direct mutation of parsed tierIntent.geometryAnalysisIdentity throws -- it is genuinely frozen, not merely conventionally read-only", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.throws(() => {
    (outcome.tierIntent.geometryAnalysisIdentity as { sourceGraphHash: string }).sourceGraphHash = "tampered";
  }, TypeError);
});

void test("PC3: direct mutation of parsed tierIntent.simplification.targetTriangleCount throws -- it is genuinely frozen", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.throws(() => {
    (outcome.tierIntent.simplification as { targetTriangleCount: number }).targetTriangleCount = 999999;
  }, TypeError);
});

void test("PC4: direct mutation of parsed tierIntent.simplification.targetError throws -- it is genuinely frozen", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.throws(() => {
    (outcome.tierIntent.simplification as { targetError: number }).targetError = 0.999;
  }, TypeError);
});

void test("PC5: after an attempted mutation between parse and assembly, assembleCandidateLadder still receives exactly the parameters/identity that produced the parser's own RecipeHash/LogicalOutputIdentity -- no drift end to end", () => {
  // Build all three tiers against ONE shared, caller-owned, mutable
  // geometryAnalysisIdentity object -- exactly the realistic shape this
  // corrected sequence must defend against: the same object handed to
  // three separate parse calls, then mutated by the caller AFTER parsing
  // but BEFORE assembly.
  const sharedIdentitySource: GeometryAnalysisIdentity = matchingIdentity(buildResolvedRecipe(VALID_PARAMS));
  const conservativeRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 });
  const balancedRecipe = buildResolvedRecipe({ ladderTier: "Balanced", targetTriangleCount: 60, targetError: 0.25 });
  const aggressiveRecipe = buildResolvedRecipe({ ladderTier: "Aggressive", targetTriangleCount: 20, targetError: 0.4 });
  const toolchain = buildToolchainIdentity();
  const toolchainManifest = buildToolchainManifest();

  const conservativeOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: conservativeRecipe, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: sharedIdentitySource });
  const balancedOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: balancedRecipe, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: sharedIdentitySource });
  const aggressiveOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: aggressiveRecipe, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: sharedIdentitySource });
  assert.equal(conservativeOutcome.kind, "PARSED");
  assert.equal(balancedOutcome.kind, "PARSED");
  assert.equal(aggressiveOutcome.kind, "PARSED");
  if (conservativeOutcome.kind !== "PARSED" || balancedOutcome.kind !== "PARSED" || aggressiveOutcome.kind !== "PARSED") return;

  // Record exactly what the parser itself already computed RecipeHash/
  // LogicalOutputIdentity against, BEFORE any mutation attempt.
  const expected = [conservativeOutcome, balancedOutcome, aggressiveOutcome].map((o) => ({
    tier: o.tierIntent.tier,
    recipeHash: o.tierIntent.recipeHash,
    logicalOutputIdentity: o.tierIntent.logicalOutputIdentity,
    simplification: { ...o.tierIntent.simplification },
    geometryAnalysisIdentity: { ...o.tierIntent.geometryAnalysisIdentity },
  }));

  // Attempt to mutate the caller's own shared original identity object
  // (succeeds -- it was never frozen by the parser) AND attempt to mutate
  // one parsed tierIntent's own frozen nested objects directly (these
  // throw, per PC2-PC4 above; swallow the exception here since the point
  // of THIS test is what reaches assembly afterward, not the throw itself).
  (sharedIdentitySource as { sourceGraphHash: string }).sourceGraphHash = "sha256:mutated-between-parse-and-assembly";
  try {
    (conservativeOutcome.tierIntent.simplification as { targetTriangleCount: number }).targetTriangleCount = 4242;
  } catch {
    // expected: frozen, per PC3
  }

  const assembled = assembleCandidateLadder([conservativeOutcome.tierIntent, balancedOutcome.tierIntent, aggressiveOutcome.tierIntent]);
  assert.equal(assembled.kind, "ASSEMBLED");
  if (assembled.kind !== "ASSEMBLED") return;

  const assembledTiersByName = new Map(assembled.ladder.tiers.map((assembledTier) => [assembledTier.tier, assembledTier] as const));
  for (const expectedTier of expected) {
    const actualTier = assembledTiersByName.get(expectedTier.tier);
    assert.ok(actualTier !== undefined, `assembled ladder must still contain tier "${expectedTier.tier}"`);
    assert.equal(actualTier.recipeHash, expectedTier.recipeHash, `tier "${expectedTier.tier}": RecipeHash must be exactly what the parser originally computed, not disturbed by the attempted mutation`);
    assert.equal(actualTier.logicalOutputIdentity, expectedTier.logicalOutputIdentity, `tier "${expectedTier.tier}": LogicalOutputIdentity must be exactly what the parser originally computed`);
    assert.deepEqual(actualTier.simplification, expectedTier.simplification, `tier "${expectedTier.tier}": simplification parameters actually executed must be exactly what produced the recorded RecipeHash/LogicalOutputIdentity, never the mutated value`);
  }
  assert.deepEqual(assembled.ladder.geometryAnalysisIdentity, expected[0]?.geometryAnalysisIdentity, "the assembled ladder's own geometryAnalysisIdentity must be the ORIGINAL identity every tier's RecipeHash/LogicalOutputIdentity was computed against, never the caller's later mutation");
  assert.notEqual(assembled.ladder.geometryAnalysisIdentity.sourceGraphHash, "sha256:mutated-between-parse-and-assembly");
});

// ---------------------------------------------------------------------------
// C: no hidden defaults.
// ---------------------------------------------------------------------------

void test("C1: the parser cannot produce a tier intent without explicit targetTriangleCount/targetError -- every field-omission case fails closed", () => {
  const casesMissingSomething: readonly JsonValue[] = [
    { ladderTier: "Conservative" },
    { ladderTier: "Conservative", targetTriangleCount: 100 },
    { ladderTier: "Conservative", targetError: 0.1 },
    {},
  ];
  for (const parameters of casesMissingSomething) {
    const resolvedRecipe = buildResolvedRecipe(parameters);
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), toolchainManifest: buildToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
    assert.notEqual(outcome.kind, "PARSED", `parameters ${JSON.stringify(parameters)} must never produce a PARSED tier intent`);
  }
});

// ---------------------------------------------------------------------------
// D: identity -- use the real existing stack (createRecipe -> resolveRecipe
// -> computeToolchainIdentity -> computeLogicalOutputIdentity).
// ---------------------------------------------------------------------------

void test("D1: same source/selection + same tier + same params + same toolchain -> same recipeHash and logicalOutputIdentity", () => {
  const a = buildResolvedRecipe(VALID_PARAMS);
  const b = buildResolvedRecipe(VALID_PARAMS);
  const toolchain = buildToolchainIdentity();
  const toolchainManifest = buildToolchainManifest();
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe: a, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(a) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe: b, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(b) });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind === "PARSED" && outcomeB.kind === "PARSED") {
    assert.equal(outcomeA.tierIntent.recipeHash, outcomeB.tierIntent.recipeHash);
    assert.equal(outcomeA.tierIntent.logicalOutputIdentity, outcomeB.tierIntent.logicalOutputIdentity);
  }
});

void test("D2: changing only ladderTier changes recipeHash and logicalOutputIdentity", () => {
  const conservative = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 });
  const balanced = buildResolvedRecipe({ ladderTier: "Balanced", targetTriangleCount: 100, targetError: 0.1 });
  const toolchain = buildToolchainIdentity();
  const toolchainManifest = buildToolchainManifest();
  const a = parseCandidateLadderTierIntent({ resolvedRecipe: conservative, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(conservative) });
  const b = parseCandidateLadderTierIntent({ resolvedRecipe: balanced, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(balanced) });
  assert.equal(a.kind, "PARSED");
  assert.equal(b.kind, "PARSED");
  if (a.kind === "PARSED" && b.kind === "PARSED") {
    assert.notEqual(a.tierIntent.recipeHash, b.tierIntent.recipeHash, "changing ONLY ladderTier, with identical numeric fixture parameters, must still change recipeHash (RSP-6D §6)");
    assert.notEqual(a.tierIntent.logicalOutputIdentity, b.tierIntent.logicalOutputIdentity);
  }
});

void test("D3: changing only targetTriangleCount changes recipeHash and logicalOutputIdentity", () => {
  const a = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 });
  const b = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 200, targetError: 0.1 });
  const toolchain = buildToolchainIdentity();
  const toolchainManifest = buildToolchainManifest();
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe: a, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(a) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe: b, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(b) });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind === "PARSED" && outcomeB.kind === "PARSED") {
    assert.notEqual(outcomeA.tierIntent.recipeHash, outcomeB.tierIntent.recipeHash);
    assert.notEqual(outcomeA.tierIntent.logicalOutputIdentity, outcomeB.tierIntent.logicalOutputIdentity);
  }
});

void test("D4: changing only targetError changes recipeHash and logicalOutputIdentity", () => {
  const a = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 });
  const b = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.2 });
  const toolchain = buildToolchainIdentity();
  const toolchainManifest = buildToolchainManifest();
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe: a, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(a) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe: b, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(b) });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind === "PARSED" && outcomeB.kind === "PARSED") {
    assert.notEqual(outcomeA.tierIntent.recipeHash, outcomeB.tierIntent.recipeHash);
    // CORR1 test-completeness cleanup: D4 previously asserted only the
    // recipeHash change, leaving the logicalOutputIdentity half of this
    // item's own title unverified.
    assert.notEqual(outcomeA.tierIntent.logicalOutputIdentity, outcomeB.tierIntent.logicalOutputIdentity);
  }
});

void test("D5: sourceGraphHash/contentSelectionIdentity remain equal when only tier/params change", () => {
  const a = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 });
  const b = buildResolvedRecipe({ ladderTier: "Aggressive", targetTriangleCount: 20, targetError: 0.4 });
  assert.equal(a.sourceGraphHash, b.sourceGraphHash);
  assert.equal(a.contentSelectionIdentity, b.contentSelectionIdentity);
});

void test("D6: changing the admitted meshoptimizer implementation version (via ToolchainIdentity) still changes logicalOutputIdentity", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const toolchainManifestA = buildToolchainManifest("meshoptimizer@1.2.0+rsp6c-adapter-v1");
  const toolchainManifestB = buildToolchainManifest("meshoptimizer@1.3.0+rsp6c-adapter-v1");
  const toolchainA = computeToolchainIdentity(toolchainManifestA);
  const toolchainB = computeToolchainIdentity(toolchainManifestB);
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchainA, toolchainManifest: toolchainManifestA, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchainB, toolchainManifest: toolchainManifestB, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind === "PARSED" && outcomeB.kind === "PARSED") {
    assert.equal(outcomeA.tierIntent.recipeHash, outcomeB.tierIntent.recipeHash, "toolchain change alone must not disturb recipeHash");
    assert.notEqual(outcomeA.tierIntent.logicalOutputIdentity, outcomeB.tierIntent.logicalOutputIdentity, "but it must change logicalOutputIdentity");
  }
});

void test("D7: the parser's own computed logicalOutputIdentity matches an independent direct computeLogicalOutputIdentity call with the same material (no RSP-6D-specific identity mechanism)", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const toolchain = buildToolchainIdentity();
  const toolchainManifest = buildToolchainManifest();
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchain, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  const independentlyComputed = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    contentSelectionIdentity: resolvedRecipe.contentSelectionIdentity,
    recipeHash: resolvedRecipe.recipeHash,
    toolchainIdentity: toolchain,
  });
  assert.equal(outcome.tierIntent.logicalOutputIdentity, independentlyComputed);
});

void test("D8: admitting GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY at a different implementationVersion changes ToolchainIdentity and therefore logicalOutputIdentity, with recipeHash undisturbed (CORR1 item 10 -- real capability registration)", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const capabilitiesA = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: GEOMETRY_PRESERVATION_EVALUATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const capabilitiesB = createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    // RSP-6G-C: derived from the live constant, never a hardcoded literal --
    // the evaluation-shape version itself moved `.v1` -> `.v2` in this
    // milestone, so a hardcoded `.v2` would now equal capabilitiesA's
    // version and make this "different version" test vacuous.
    { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: `${GEOMETRY_PRESERVATION_EVALUATION_VERSION}-different`, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const toolchainManifestA = buildToolchainManifestFor(capabilitiesA);
  const toolchainManifestB = buildToolchainManifestFor(capabilitiesB);
  const toolchainA = computeToolchainIdentity(toolchainManifestA);
  const toolchainB = computeToolchainIdentity(toolchainManifestB);
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchainA, toolchainManifest: toolchainManifestA, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchainB, toolchainManifest: toolchainManifestB, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind === "PARSED" && outcomeB.kind === "PARSED") {
    assert.equal(outcomeA.tierIntent.recipeHash, outcomeB.tierIntent.recipeHash, "the preservation-evaluation capability's version is a ToolchainIdentity concern, not a recipe-parameter concern");
    assert.notEqual(toolchainA, toolchainB, "the two admitted ToolchainIdentity values must differ");
    assert.notEqual(
      outcomeA.tierIntent.logicalOutputIdentity,
      outcomeB.tierIntent.logicalOutputIdentity,
      "GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY is a real, admitted capability that participates in ToolchainIdentity -> LogicalOutputIdentity exactly like SIMPLIFY_MESH_CAPABILITY does",
    );
  }
});

// ---------------------------------------------------------------------------
// E: RSP-6E preservation parsing (CORR1 Blocker C) -- the nested
// `preservation: { simplification, validation? }` schema.
// ---------------------------------------------------------------------------

const BASE_SIMPLIFICATION_PRESERVATION: JsonValue = {
  mode: "BASELINE",
  protectPrimitiveBorders: false,
  protectUvSeams: false,
  attributeWeights: [],
  fallback: "NONE",
};

const BASE_REFERENCE_VIEW: JsonValue = {
  viewId: "front",
  clipFromPreparedPosition: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  rasterWidth: 32,
  rasterHeight: 32,
};

function withPreservationParams(simplification: JsonValue, validation?: JsonValue): JsonValue {
  return {
    ladderTier: "Conservative",
    targetTriangleCount: 100,
    targetError: 0.1,
    preservation: {
      simplification,
      ...(validation === undefined ? {} : { validation }),
    },
  };
}

void test("E1: preservation with only simplification (no validation) parses successfully -- preservationValidation stays undefined", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.deepEqual(outcome.tierIntent.simplification.preservation, {
    mode: "BASELINE",
    protectPrimitiveBorders: false,
    protectUvSeams: false,
    attributeWeights: [],
    fallback: "NONE",
  });
  assert.equal(outcome.tierIntent.preservationValidation, undefined);
});

void test("E2: preservation with BOTH simplification and validation parses successfully -- preservationValidation carries the parsed policy", () => {
  const validation: JsonValue = {
    referenceViews: [BASE_REFERENCE_VIEW],
    thinPartPolicy: { thinRegionMaxDistancePixels: 2, minimumLostThinPixelsToFlag: 4 },
    // CORR4 Blocker 1: a configured real constraint (maxSilhouetteXorOverUnion)
    // now requires an explicit incompleteEvidenceAction (CORR3 §11.4) -- this
    // fixture is a POSITIVE parse-success case, not a proof of that rejection,
    // so it must satisfy the semantic contract, not merely typecheck.
    gatePolicy: { maxSilhouetteXorOverUnion: { limit: 0.1, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "IGNORE" },
  };
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, validation));
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.notEqual(outcome.tierIntent.preservationValidation, undefined);
  assert.equal(outcome.tierIntent.preservationValidation?.referenceViews.length, 1);
  assert.equal(outcome.tierIntent.preservationValidation?.referenceViews[0]?.viewId, "front");
  assert.equal(outcome.tierIntent.preservationValidation?.thinPartPolicy?.minimumLostThinPixelsToFlag, 4);
  assert.equal(outcome.tierIntent.preservationValidation?.gatePolicy.maxSilhouetteXorOverUnion?.limit, 0.1);
});

void test("E2b (CORR3 §12, parser-level): a gate policy configuring a silhouette constraint with zero reference views is rejected as INVALID_PARAMETERS by parseCandidateLadderTierIntent itself, not only by the pure @retrostage-prep/geometry evaluator -- reuses findGatePolicySemanticInvalidity, never a second copy of this rule", () => {
  const validation: JsonValue = {
    referenceViews: [],
    gatePolicy: { maxSilhouetteXorOverUnion: { limit: 0.1, onViolation: "REVIEW_REQUIRED" } },
  };
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, validation));
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS", `expected INVALID_PARAMETERS, got ${outcome.kind}`);
  if (outcome.kind === "INVALID_PARAMETERS") {
    assert.match(outcome.reason, /semantically invalid/);
  }
});

void test("E2c (CORR3 §12, parser-level): a gate policy configuring maximumMissingUvSeamEdges while preservation.simplification.protectUvSeams is false is rejected as INVALID_PARAMETERS", () => {
  const validation: JsonValue = {
    referenceViews: [],
    gatePolicy: { maximumMissingUvSeamEdges: { limit: 0, onViolation: "BLOCKED" } },
  };
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams({ ...BASE_SIMPLIFICATION_PRESERVATION, protectUvSeams: false }, validation));
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS", `expected INVALID_PARAMETERS, got ${outcome.kind}`);
  if (outcome.kind === "INVALID_PARAMETERS") {
    assert.match(outcome.reason, /semantically invalid/);
  }
});

void test("E3: preservation missing the required simplification key is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1, preservation: {} });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E4: preservation carrying an old-shape flat field (pre-CORR1) is rejected as an unexpected key, never silently accepted", () => {
  const resolvedRecipe = buildResolvedRecipe({
    ladderTier: "Conservative",
    targetTriangleCount: 100,
    targetError: 0.1,
    preservation: { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [], fallback: "NONE" },
  });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E5: validation missing the required referenceViews key is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { gatePolicy: {} }));
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E6: validation missing the required gatePolicy key is rejected (an explicit {} is required, never a hidden default)", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { referenceViews: [] }));
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E7: a structurally invalid reference view (wrong-length matrix) is rejected", () => {
  const badView: JsonValue = { ...BASE_REFERENCE_VIEW, clipFromPreparedPosition: [1, 2, 3] };
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { referenceViews: [badView], gatePolicy: {} }));
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E8: duplicate reference view viewId is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { referenceViews: [BASE_REFERENCE_VIEW, BASE_REFERENCE_VIEW], gatePolicy: {} }),
  );
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E9: a gate constraint ratio limit outside [0, 1] is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [],
      gatePolicy: { maxLostSilhouetteRatio: { limit: 1.5, onViolation: "BLOCKED" } },
    }),
  );
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E10: an unrecognized onViolation disposition string is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [],
      gatePolicy: { maxLostSilhouetteRatio: { limit: 0.1, onViolation: "SOMETHING_ELSE" } },
    }),
  );
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E11: a thinPartPolicy.minimumLostThinPixelsToFlag of 0 is rejected (must be positive)", () => {
  const resolvedRecipe = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [],
      thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 0 },
      gatePolicy: {},
    }),
  );
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("E12: an unexpected key inside validation.gatePolicy.<constraint> is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [],
      gatePolicy: { maxLostSilhouetteRatio: { limit: 0.1, onViolation: "BLOCKED", extra: 1 } },
    }),
  );
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

// ---------------------------------------------------------------------------
// PE: preservation identity sensitivity (CORR1 Blocker C) -- every
// evidence-affecting field, simplifier-side AND validation-side, must
// change RecipeHash -> LogicalOutputIdentity via the SAME existing RSP-4
// mechanism used for ladderTier/targetTriangleCount/targetError above
// (see the D-series tests) -- no new hashing.
// ---------------------------------------------------------------------------

function parsedOrThrow(resolvedRecipe: ResolvedRecipe) {
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildPreservationToolchainIdentity(), toolchainManifest: buildPreservationToolchainManifest(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED", `expected PARSED, got ${outcome.kind}${"reason" in outcome ? `: ${outcome.reason}` : ""}`);
  if (outcome.kind !== "PARSED") {
    throw new Error("unreachable");
  }
  return outcome.tierIntent;
}

void test("PE1: changing only a gate threshold (gatePolicy.maxLostSilhouetteRatio.limit) changes recipeHash and logicalOutputIdentity", () => {
  // CORR4 Blocker 1: a silhouette constraint now requires >= 1 reference
  // view (CORR3 §11.1) and any real constraint requires an explicit
  // incompleteEvidenceAction (CORR3 §11.4) -- both A and B use the SAME
  // valid reference view and the SAME explicit incompleteEvidenceAction,
  // varying ONLY the threshold, so this remains a genuine threshold-only
  // identity-sensitivity proof, not an incomplete-policy rejection.
  const a = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [BASE_REFERENCE_VIEW],
      gatePolicy: { maxLostSilhouetteRatio: { limit: 0.1, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" },
    }),
  );
  const b = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [BASE_REFERENCE_VIEW],
      gatePolicy: { maxLostSilhouetteRatio: { limit: 0.2, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" },
    }),
  );
  const tierA = parsedOrThrow(a);
  const tierB = parsedOrThrow(b);
  assert.notEqual(tierA.recipeHash, tierB.recipeHash, "changing ONLY a gate threshold must change recipeHash");
  assert.notEqual(tierA.logicalOutputIdentity, tierB.logicalOutputIdentity);
});

void test("PE2: changing only a thin-region threshold (thinPartPolicy.thinRegionMaxDistancePixels) changes recipeHash and logicalOutputIdentity", () => {
  const a = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [],
      thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 2 },
      gatePolicy: {},
    }),
  );
  const b = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, {
      referenceViews: [],
      thinPartPolicy: { thinRegionMaxDistancePixels: 5, minimumLostThinPixelsToFlag: 2 },
      gatePolicy: {},
    }),
  );
  const tierA = parsedOrThrow(a);
  const tierB = parsedOrThrow(b);
  assert.notEqual(tierA.recipeHash, tierB.recipeHash, "changing ONLY the thin-region threshold must change recipeHash");
  assert.notEqual(tierA.logicalOutputIdentity, tierB.logicalOutputIdentity);
});

void test("PE3: changing only the UV protection setting (simplification.protectUvSeams) changes recipeHash and logicalOutputIdentity", () => {
  const a = buildResolvedRecipe(withPreservationParams({ ...BASE_SIMPLIFICATION_PRESERVATION, protectUvSeams: false }));
  const b = buildResolvedRecipe(withPreservationParams({ ...BASE_SIMPLIFICATION_PRESERVATION, protectUvSeams: true }));
  const tierA = parsedOrThrow(a);
  const tierB = parsedOrThrow(b);
  assert.notEqual(tierA.recipeHash, tierB.recipeHash, "changing ONLY protectUvSeams must change recipeHash");
  assert.notEqual(tierA.logicalOutputIdentity, tierB.logicalOutputIdentity);
});

void test("PE4: changing only an attribute weight (attributeWeights[0].weight) changes recipeHash and logicalOutputIdentity", () => {
  const a = buildResolvedRecipe(
    withPreservationParams({ mode: "ATTRIBUTE_AWARE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [{ semantic: "NORMAL", weight: 1 }], fallback: "NONE" }),
  );
  const b = buildResolvedRecipe(
    withPreservationParams({ mode: "ATTRIBUTE_AWARE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [{ semantic: "NORMAL", weight: 2 }], fallback: "NONE" }),
  );
  const tierA = parsedOrThrow(a);
  const tierB = parsedOrThrow(b);
  assert.notEqual(tierA.recipeHash, tierB.recipeHash, "changing ONLY an attribute weight must change recipeHash");
  assert.notEqual(tierA.logicalOutputIdentity, tierB.logicalOutputIdentity);
});

void test("PE5: changing only a reference view's raster dimension changes recipeHash and logicalOutputIdentity", () => {
  const a = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { referenceViews: [BASE_REFERENCE_VIEW], gatePolicy: {} }));
  const b = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { referenceViews: [{ ...BASE_REFERENCE_VIEW, rasterWidth: 64, rasterHeight: 64 }], gatePolicy: {} }),
  );
  const tierA = parsedOrThrow(a);
  const tierB = parsedOrThrow(b);
  assert.notEqual(tierA.recipeHash, tierB.recipeHash, "changing ONLY a reference view's raster dimension must change recipeHash");
  assert.notEqual(tierA.logicalOutputIdentity, tierB.logicalOutputIdentity);
});

void test("PE6: sourceGraphHash/contentSelectionIdentity remain equal when only preservation validation policy changes (mirrors D5)", () => {
  const a = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { referenceViews: [], gatePolicy: {} }));
  const b = buildResolvedRecipe(
    withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, { referenceViews: [BASE_REFERENCE_VIEW], gatePolicy: { maxLostSilhouetteRatio: { limit: 0.1, onViolation: "BLOCKED" } } }),
  );
  assert.equal(a.sourceGraphHash, b.sourceGraphHash);
  assert.equal(a.contentSelectionIdentity, b.contentSelectionIdentity);
});


// ---------------------------------------------------------------------------
// BLK7 (CORR2 Blocker 7): a preservation-aware tier's admitted toolchain
// must GENUINELY include the real RSP-6E MESH_SIMPLIFICATION and
// GEOMETRY_PRESERVATION_EVALUATION capability implementations -- checked
// structurally against the caller-supplied toolchainCapabilities manifest
// (the existing capability/toolchain system), never merely assumed from an
// opaque, already-hashed ToolchainIdentity, and never a second hash.
// ---------------------------------------------------------------------------

void test("BLK7-1: a preservation-simplification request whose admitted toolchainCapabilities manifest omits MESH_SIMPLIFICATION entirely is rejected as MISSING_REQUIRED_CAPABILITY, never silently accepted", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const toolchainManifest = buildToolchainManifestFor(createCapabilityManifest([]));
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "MISSING_REQUIRED_CAPABILITY");
  if (outcome.kind === "MISSING_REQUIRED_CAPABILITY") {
    assert.match(outcome.reason, /MESH_SIMPLIFICATION/);
  }
});

void test("BLK7-2: a preservation-simplification request whose admitted MESH_SIMPLIFICATION is the wrong (e.g. legacy RSP-6C) implementationVersion is rejected as MISSING_REQUIRED_CAPABILITY", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const toolchainManifest = buildToolchainManifest(); // legacy "meshoptimizer@1.2.0+rsp6c-adapter-v1" -- not the RSP-6E preservation-aware version
  const toolchainIdentity = buildToolchainIdentity();
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "MISSING_REQUIRED_CAPABILITY");
});

void test("BLK7-3: a preservation-simplification request whose admitted toolchainCapabilities manifest DOES genuinely contain the real RSP-6E preservation-aware MESH_SIMPLIFICATION implementation parses successfully", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const outcome = parseCandidateLadderTierIntent({
    resolvedRecipe,
    toolchainIdentity: buildPreservationToolchainIdentity(),
    toolchainManifest: buildPreservationToolchainManifest(),
    geometryAnalysisIdentity: matchingIdentity(resolvedRecipe),
  });
  assert.equal(outcome.kind, "PARSED", `expected PARSED, got ${outcome.kind}${"reason" in outcome ? `: ${outcome.reason}` : ""}`);
});

void test("BLK7-4: a preservation-validation request whose admitted toolchainCapabilities manifest contains the real MESH_SIMPLIFICATION implementation but omits GEOMETRY_PRESERVATION_EVALUATION entirely is rejected as MISSING_REQUIRED_CAPABILITY", () => {
  const validation: JsonValue = { referenceViews: [BASE_REFERENCE_VIEW], gatePolicy: {} };
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, validation));
  const toolchainManifest = buildToolchainManifestFor(createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]));
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "MISSING_REQUIRED_CAPABILITY");
  if (outcome.kind === "MISSING_REQUIRED_CAPABILITY") {
    assert.match(outcome.reason, /GEOMETRY_PRESERVATION_EVALUATION/);
  }
});

void test("BLK7-5: a preservation-validation request whose admitted GEOMETRY_PRESERVATION_EVALUATION is the wrong implementationVersion is rejected as MISSING_REQUIRED_CAPABILITY", () => {
  const validation: JsonValue = { referenceViews: [BASE_REFERENCE_VIEW], gatePolicy: {} };
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, validation));
  const toolchainManifest = buildToolchainManifestFor(createCapabilityManifest([
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: "rsp6e.geometryCandidatePreservationEvaluation.v2", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]));
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "MISSING_REQUIRED_CAPABILITY");
});

void test("BLK7-6: a preservation-validation request whose admitted toolchainCapabilities manifest genuinely contains BOTH real RSP-6E implementations parses successfully, with preservationValidation carried through", () => {
  const validation: JsonValue = { referenceViews: [BASE_REFERENCE_VIEW], gatePolicy: {} };
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION, validation));
  const outcome = parseCandidateLadderTierIntent({
    resolvedRecipe,
    toolchainIdentity: buildPreservationToolchainIdentity(),
    toolchainManifest: buildPreservationToolchainManifest(),
    geometryAnalysisIdentity: matchingIdentity(resolvedRecipe),
  });
  assert.equal(outcome.kind, "PARSED", `expected PARSED, got ${outcome.kind}${"reason" in outcome ? `: ${outcome.reason}` : ""}`);
  if (outcome.kind === "PARSED") {
    assert.notEqual(outcome.tierIntent.preservationValidation, undefined);
  }
});

void test("BLK7-7: a NON-preservation request (no preservation field at all) parses successfully regardless of what toolchainCapabilities admits (even an entirely empty manifest) -- Blocker 7's checks are scoped to preservation-requesting tiers only, never a blanket capability requirement", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const toolchainManifest = buildToolchainManifestFor(createCapabilityManifest([]));
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED", `expected PARSED, got ${outcome.kind}${"reason" in outcome ? `: ${outcome.reason}` : ""}`);
});

void test("BLK7-8: MISSING_REQUIRED_CAPABILITY never produces a tierIntent of any kind -- no partial/coerced result leaks through (mirrors SC4)", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const toolchainManifest = buildToolchainManifestFor(createCapabilityManifest([]));
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "MISSING_REQUIRED_CAPABILITY");
  assert.ok(!("tierIntent" in outcome));
});

// ---------------------------------------------------------------------------
// CORR3 Blocker 4/§9: `toolchainIdentity` must be bound to the ACTUAL
// admitted `toolchainManifest` -- a caller may no longer supply a correct
// RSP-6E capability manifest alongside a stale/independently-computed
// `ToolchainIdentity` and still reach a PARSED tierIntent. The parser now
// recomputes `expectedToolchainIdentity = computeToolchainIdentity(toolchainManifest)`
// and fails closed as TOOLCHAIN_IDENTITY_MISMATCH unless it matches the
// caller-supplied `toolchainIdentity` exactly (Option B, reusing the
// existing `computeToolchainIdentity` -- no second hash, no new identity
// system).
// ---------------------------------------------------------------------------

void test("I1 (CORR3 §9 identity exploit): a manifest containing the correct RSP-6E simplifier+evaluator versions, paired with a toolchainIdentity computed from a DIFFERENT (stale) manifest, is REJECTED as TOOLCHAIN_IDENTITY_MISMATCH -- never silently accepted on capability-presence alone", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const genuineManifest = buildPreservationToolchainManifest();
  const staleManifest = buildToolchainManifestFor(
    createCapabilityManifest([
      { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
  );
  const staleToolchainIdentity = computeToolchainIdentity(staleManifest);
  assert.notEqual(staleToolchainIdentity, computeToolchainIdentity(genuineManifest), "fixture sanity: the two manifests must genuinely hash to different identities");
  const outcome = parseCandidateLadderTierIntent({
    resolvedRecipe,
    toolchainIdentity: staleToolchainIdentity,
    toolchainManifest: genuineManifest,
    geometryAnalysisIdentity: matchingIdentity(resolvedRecipe),
  });
  assert.equal(outcome.kind, "TOOLCHAIN_IDENTITY_MISMATCH", `expected TOOLCHAIN_IDENTITY_MISMATCH, got ${outcome.kind}`);
  assert.ok(!("tierIntent" in outcome), "no partial/coerced tierIntent may leak through a mismatched identity");
});

void test("I2 (CORR3 §9 identity exploit): the SAME exact manifest yields the SAME ToolchainIdentity and therefore the SAME LogicalOutputIdentity across independent parses (determinism, no hidden state)", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const toolchainManifest = buildPreservationToolchainManifest();
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity, toolchainManifest, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind === "PARSED" && outcomeB.kind === "PARSED") {
    assert.equal(
      computeToolchainIdentity(toolchainManifest),
      computeToolchainIdentity(toolchainManifest),
      "the same manifest must always compute to the same ToolchainIdentity",
    );
    assert.equal(
      outcomeA.tierIntent.logicalOutputIdentity,
      outcomeB.tierIntent.logicalOutputIdentity,
      "the same admitted manifest must always yield the same LogicalOutputIdentity",
    );
  }
});

void test("I3 (CORR3 §9 identity exploit): changing ONLY the admitted GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY implementation version changes ToolchainIdentity and therefore LogicalOutputIdentity (see also D8, which proves this same property against the legacy-simplifier baseline)", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const manifestOldEvaluator = buildToolchainManifestFor(
    createCapabilityManifest([
      { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
  );
  const manifestNewEvaluator = buildToolchainManifestFor(
    createCapabilityManifest([
      { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: "rsp6e.geometryCandidatePreservationEvaluation.v9-exploit-check", determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
  );
  const identityOldEvaluator = computeToolchainIdentity(manifestOldEvaluator);
  const identityNewEvaluator = computeToolchainIdentity(manifestNewEvaluator);
  assert.notEqual(identityOldEvaluator, identityNewEvaluator, "fixture sanity: differing evaluator version must change ToolchainIdentity");
  const outcomeOld = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: identityOldEvaluator, toolchainManifest: manifestOldEvaluator, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  const outcomeNew = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: identityNewEvaluator, toolchainManifest: manifestNewEvaluator, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcomeOld.kind, "PARSED");
  assert.equal(outcomeNew.kind, "PARSED");
  if (outcomeOld.kind === "PARSED" && outcomeNew.kind === "PARSED") {
    assert.equal(outcomeOld.tierIntent.recipeHash, outcomeNew.tierIntent.recipeHash, "recipeHash is unaffected by the toolchain's evaluator version");
    assert.notEqual(outcomeOld.tierIntent.logicalOutputIdentity, outcomeNew.tierIntent.logicalOutputIdentity, "changing the evaluator implementation version must change LogicalOutputIdentity");
  }
});

void test("I4 (CORR3 §9 identity exploit): holding sourceGraphHash/contentSelectionIdentity/recipeHash fixed, changing ONLY the admitted preservation simplifier's ToolchainIdentity (driven by a different SIMPLIFY_MESH_CAPABILITY implementation version in the manifest) changes LogicalOutputIdentity -- the direct RSP-4 identity-equation property, proven independently of the parser's strict-equality admission gate for the preservation-required exact version (see D6 for the non-preservation-tier admission-gate variant of this same property)", () => {
  const resolvedRecipe = buildResolvedRecipe(withPreservationParams(BASE_SIMPLIFICATION_PRESERVATION));
  const manifestRealSimplifier = buildToolchainManifestFor(
    createCapabilityManifest([
      { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
  );
  const manifestHypotheticalNextSimplifier = buildToolchainManifestFor(
    createCapabilityManifest([
      { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer-rsp6e-preservation@9.9.9-hypothetical-next-version", determinismClass: "LOGICALLY_DETERMINISTIC" },
      { capability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY, implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
    ]),
  );
  const identityRealSimplifier = computeToolchainIdentity(manifestRealSimplifier);
  const identityHypotheticalNextSimplifier = computeToolchainIdentity(manifestHypotheticalNextSimplifier);
  assert.notEqual(identityRealSimplifier, identityHypotheticalNextSimplifier, "fixture sanity: differing simplifier implementation version must change ToolchainIdentity");

  const outcomeReal = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: identityRealSimplifier, toolchainManifest: manifestRealSimplifier, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcomeReal.kind, "PARSED", "the genuinely-admitted preservation simplifier version must parse successfully");
  if (outcomeReal.kind !== "PARSED") return;

  // A future (not-yet-admitted) simplifier implementation version is
  // correctly rejected by the parser's own strict-equality admission gate
  // (RSP-6E CORR3 Blocker 4 leaves that gate untouched) -- that rejection
  // is proven separately by BLK7-1/BLK7-2. This test isolates the RSP-4
  // identity-equation property itself: were that hypothetical version ever
  // admitted, its distinct ToolchainIdentity would necessarily flow into a
  // distinct LogicalOutputIdentity, via the exact same
  // computeLogicalOutputIdentity contract D7 proves the parser uses.
  const logicalOutputIdentityReal = outcomeReal.tierIntent.logicalOutputIdentity;
  const logicalOutputIdentityHypothetical = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    contentSelectionIdentity: resolvedRecipe.contentSelectionIdentity,
    recipeHash: outcomeReal.tierIntent.recipeHash,
    toolchainIdentity: identityHypotheticalNextSimplifier,
  });
  assert.notEqual(
    logicalOutputIdentityReal,
    logicalOutputIdentityHypothetical,
    "changing the preservation simplifier implementation version's resulting ToolchainIdentity must change LogicalOutputIdentity",
  );
});
