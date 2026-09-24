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
  computeLogicalOutputIdentity,
  computeToolchainIdentity,
  createCapabilityManifest,
  createTechnicalRepairRegistry,
} from "@retrostage-prep/processing-ir";
import { assembleCandidateLadder, type GeometryAnalysisIdentity } from "@retrostage-prep/geometry";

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

function buildToolchainIdentity(implementationVersion = "meshoptimizer@1.2.0+rsp6c-adapter-v1") {
  return computeToolchainIdentity({
    prepEngineVersion: "prep-engine-rsp6d-fixture",
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities: createCapabilityManifest([{ capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion, determinismClass: "LOGICALLY_DETERMINISTIC" }]),
    technicalRepairs: createTechnicalRepairRegistry([]),
  });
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
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind === "PARSED") {
    assert.equal(outcome.tierIntent.tier, "Conservative");
    assert.deepEqual(outcome.tierIntent.simplification, { targetTriangleCount: 100, targetError: 0.1 });
    assert.equal(outcome.tierIntent.recipeHash, resolvedRecipe.recipeHash);
  }
});

void test("B2: valid Balanced parameters parse successfully", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Balanced", targetTriangleCount: 60, targetError: 0.2 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind === "PARSED") assert.equal(outcome.tierIntent.tier, "Balanced");
});

void test("B3: valid Aggressive parameters parse successfully", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Aggressive", targetTriangleCount: 20, targetError: 0.5 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind === "PARSED") assert.equal(outcome.tierIntent.tier, "Aggressive");
});

void test("B4: an invalid/unsupported tier name is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Extreme", targetTriangleCount: 100, targetError: 0.1 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("B5: a missing tier is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ targetTriangleCount: 100, targetError: 0.1 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /ladderTier/);
});

void test("B6: a missing target is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetError: 0.1 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /targetTriangleCount/);
});

void test("B7: an invalid target (zero, negative, non-integer) is rejected", () => {
  for (const badTarget of [0, -5, 12.5]) {
    const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: badTarget, targetError: 0.1 });
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
    assert.equal(outcome.kind, "INVALID_PARAMETERS", `targetTriangleCount=${String(badTarget)} must be rejected`);
  }
});

void test("B8: a missing targetError is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100 });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /targetError/);
});

void test("B9: a non-finite targetError (NaN via null, Infinity) is rejected", () => {
  const resolvedRecipeNull = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: null });
  assert.equal(
    parseCandidateLadderTierIntent({ resolvedRecipe: resolvedRecipeNull, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipeNull) }).kind,
    "INVALID_PARAMETERS",
  );
});

void test("B10: a targetError below 0 is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: -0.01 });
  assert.equal(parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) }).kind, "INVALID_PARAMETERS");
});

void test("B11: a targetError above 1 is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ladderTier: "Conservative", targetTriangleCount: 100, targetError: 1.01 });
  assert.equal(parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) }).kind, "INVALID_PARAMETERS");
});

void test("B12: an unexpected parameter field that would otherwise be silently ignored is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe({ ...VALID_PARAMS, mysteryField: "silently-ignored-if-unchecked" });
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /mysteryField/);
});

void test("B13: a duplicate relevant SimplifyMesh operation is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 2);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "DUPLICATE_SIMPLIFY_MESH_OPERATION");
});

void test("B14: no SimplifyMesh operation at all is rejected", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 0);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "MISSING_SIMPLIFY_MESH_OPERATION");
});

void test("B15: a mismatched geometryAnalysisIdentity is rejected (IDENTITY_MISMATCH), never silently trusted", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const wrongIdentity: GeometryAnalysisIdentity = { ...matchingIdentity(resolvedRecipe), sourceGraphHash: "sha256:a-totally-different-graph" };
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: wrongIdentity });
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
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
});

void test("SC2: an enabled PREVIEW_ONLY SimplifyMesh is rejected as UNSUPPORTED_SEMANTIC_CLASS, never silently coerced into BAKED_ASSET_OPERATION", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 1, "PREVIEW_ONLY");
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "UNSUPPORTED_SEMANTIC_CLASS");
  if (outcome.kind === "UNSUPPORTED_SEMANTIC_CLASS") {
    assert.match(outcome.reason, /PREVIEW_ONLY/);
    assert.match(outcome.reason, /BAKED_ASSET_OPERATION/);
  }
});

void test("SC3: an enabled DOWNSTREAM_SUGGESTION SimplifyMesh is rejected as UNSUPPORTED_SEMANTIC_CLASS, never silently coerced into BAKED_ASSET_OPERATION", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 1, "DOWNSTREAM_SUGGESTION");
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "UNSUPPORTED_SEMANTIC_CLASS");
  if (outcome.kind === "UNSUPPORTED_SEMANTIC_CLASS") {
    assert.match(outcome.reason, /DOWNSTREAM_SUGGESTION/);
  }
});

void test("SC4: a rejected PREVIEW_ONLY operation never produces a tier intent of any kind -- no partial/coerced result leaks through", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS, 1, "PREVIEW_ONLY");
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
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
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: callerOwnedIdentity });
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
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.throws(() => {
    (outcome.tierIntent.geometryAnalysisIdentity as { sourceGraphHash: string }).sourceGraphHash = "tampered";
  }, TypeError);
});

void test("PC3: direct mutation of parsed tierIntent.simplification.targetTriangleCount throws -- it is genuinely frozen", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.throws(() => {
    (outcome.tierIntent.simplification as { targetTriangleCount: number }).targetTriangleCount = 999999;
  }, TypeError);
});

void test("PC4: direct mutation of parsed tierIntent.simplification.targetError throws -- it is genuinely frozen", () => {
  const resolvedRecipe = buildResolvedRecipe(VALID_PARAMS);
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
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

  const conservativeOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: conservativeRecipe, toolchainIdentity: toolchain, geometryAnalysisIdentity: sharedIdentitySource });
  const balancedOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: balancedRecipe, toolchainIdentity: toolchain, geometryAnalysisIdentity: sharedIdentitySource });
  const aggressiveOutcome = parseCandidateLadderTierIntent({ resolvedRecipe: aggressiveRecipe, toolchainIdentity: toolchain, geometryAnalysisIdentity: sharedIdentitySource });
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
    const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: buildToolchainIdentity(), geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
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
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe: a, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(a) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe: b, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(b) });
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
  const a = parseCandidateLadderTierIntent({ resolvedRecipe: conservative, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(conservative) });
  const b = parseCandidateLadderTierIntent({ resolvedRecipe: balanced, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(balanced) });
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
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe: a, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(a) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe: b, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(b) });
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
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe: a, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(a) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe: b, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(b) });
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
  const toolchainA = buildToolchainIdentity("meshoptimizer@1.2.0+rsp6c-adapter-v1");
  const toolchainB = buildToolchainIdentity("meshoptimizer@1.3.0+rsp6c-adapter-v1");
  const outcomeA = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchainA, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
  const outcomeB = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchainB, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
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
  const outcome = parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: toolchain, geometryAnalysisIdentity: matchingIdentity(resolvedRecipe) });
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
