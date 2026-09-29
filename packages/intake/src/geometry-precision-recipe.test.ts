/**
 * RSP-6F-B §15-18/§53/§54 test matrix: proves `geometry-precision-recipe.ts`'s
 * `parseGeometryPrecisionTierIntent` behaves correctly under the REAL
 * `@retrostage-prep/processing-ir`/`@retrostage-prep/translation-core`/
 * `@retrostage-prep/project-domain` machinery. This is the identity-
 * critical suite for the whole milestone (§13's own primary STOP-
 * condition candidate): proves changing ONLY `geometryPrecisionIntent` or
 * ONLY the position `step` independently changes the parser's own real
 * `LogicalOutputIdentity` output (via the EXISTING, reused RecipeHash
 * mechanism -- no new hashing anywhere in this module), and proves the
 * admitted quantizer/basis-resolver implementation versions independently
 * participate in `ToolchainIdentity` (mirrors
 * `geometry-candidate-operation-definition.test.ts`'s own identity-
 * propagation proof pattern for `MESH_SIMPLIFICATION`).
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
import { createOperationClassificationRegistry, resolveRecipe, type ResolvedRecipe } from "@retrostage-prep/translation-core";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import { ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION, computeToolchainIdentity, createCapabilityManifest, createTechnicalRepairRegistry, type CapabilityDescriptor, type CapabilityManifest, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import { GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, type GeometryAnalysisIdentity } from "@retrostage-prep/geometry";

import { GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION } from "./geometry-precision-adapter.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import {
  isTrustedGeometryPrecisionRecipeBinding,
  parseGeometryPrecisionRecipeBinding,
  parseGeometryPrecisionTierIntent,
  type GeometryPrecisionRecipeBinding,
} from "./geometry-precision-recipe.ts";

const sourceGraphId = createSourceGraphId("graph-rsp6fb-recipe-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6fb-recipe-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6fb-recipe-fixture");

function buildResolvedRecipe(parameters: JsonValue, semanticClass: "BAKED_ASSET_OPERATION" | "PREVIEW_ONLY" = "BAKED_ASSET_OPERATION", extraOperations: readonly { readonly operationType: string; readonly enabled: boolean; readonly parameters: JsonValue }[] = []): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6fb-recipe-fixture",
      }),
    ],
  });
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6fb-recipe-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6F-B Recipe Parser Fixture",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({ aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"), genrePolicyRefs: [] }),
    operations: [
      createRecipeOperation({ operationId: createRecipeOperationId("op-rsp6fb-quantize"), operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, enabled: true, parameters }),
      ...extraOperations.map((op, i) => createRecipeOperation({ operationId: createRecipeOperationId(`op-rsp6fb-extra-${String(i)}`), operationType: op.operationType, enabled: op.enabled, parameters: op.parameters })),
    ],
  });
  const classificationRegistry = createOperationClassificationRegistry([
    [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, semanticClass],
    ...extraOperations.map((op): readonly [string, "BAKED_ASSET_OPERATION"] => [op.operationType, "BAKED_ASSET_OPERATION"]),
  ]);
  return resolveRecipe({ recipe, sourceGraph: graph, contentSelector: { kind: "WHOLE_SOURCE" }, operationClassificationRegistry: classificationRegistry });
}

function buildCapabilityManifest(options?: { readonly quantizerVersion?: string; readonly includeBasisResolver?: boolean; readonly basisResolverVersion?: string }): CapabilityManifest {
  const entries: CapabilityDescriptor[] = [
    { capability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: options?.quantizerVersion ?? RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" as const },
  ];
  if (options?.includeBasisResolver !== false) {
    entries.push({ capability: GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, implementationVersion: options?.basisResolverVersion ?? GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" as const });
  }
  return createCapabilityManifest(entries);
}

function buildToolchainManifest(capabilities: CapabilityManifest): ToolchainManifest {
  return { prepEngineVersion: "prep-engine-rsp6fb-recipe-fixture", semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION, capabilities, technicalRepairs: createTechnicalRepairRegistry([]), processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION };
}

const validGeometryAnalysisIdentity = (resolvedRecipe: ResolvedRecipe): GeometryAnalysisIdentity => ({
  sourceGraphHash: resolvedRecipe.sourceGraphHash,
  primitiveLocatorValue: "prim-0",
  meshLocatorValue: "mesh-0",
  contentSelectionIdentityValue: resolvedRecipe.contentSelectionIdentity,
});

function parseNone() {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  return parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
}

void test("§17: a valid NONE-policy tier parses cleanly and carries an explicit, distinct positionPolicy.kind of NONE", () => {
  const outcome = parseNone();
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.equal(outcome.tierIntent.positionPolicy.kind, "NONE");
  assert.equal(outcome.tierIntent.geometryPrecisionIntent, "PRECISION_NONE");
});

void test("§15/§16: a valid QUANTIZE-policy tier parses cleanly, carries the explicit step, and PRECISION_HIGH does NOT implicitly resolve to NONE", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.001 } });
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const outcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "PARSED");
  if (outcome.kind !== "PARSED") return;
  assert.deepEqual(outcome.tierIntent.positionPolicy, { kind: "QUANTIZE", step: 0.001 });
  assert.equal(outcome.tierIntent.geometryPrecisionIntent, "PRECISION_HIGH", "PRECISION_HIGH combined with a real QUANTIZE policy must be representable -- no implicit High->NONE coercion");
});

void test("§16: every combination of geometryPrecisionIntent and position.policy is independently representable (no hidden coupling)", () => {
  const combos: readonly [string, JsonValue][] = [
    ["PRECISION_NONE+NONE", { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } }],
    ["PRECISION_NONE+QUANTIZE", { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "QUANTIZE", step: 0.5 } }],
    ["PRECISION_HIGH+NONE", { geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "NONE" } }],
    ["PRECISION_HIGH+QUANTIZE", { geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.0001 } }],
    ["PRECISION_COARSE+NONE", { geometryPrecisionIntent: "PRECISION_COARSE", position: { policy: "NONE" } }],
    ["PRECISION_COARSE+QUANTIZE", { geometryPrecisionIntent: "PRECISION_COARSE", position: { policy: "QUANTIZE", step: 2 } }],
  ];
  for (const [label, parameters] of combos) {
    const resolvedRecipe = buildResolvedRecipe(parameters);
    const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
    const outcome = parseGeometryPrecisionTierIntent({
      resolvedRecipe,
      toolchainIdentity: computeToolchainIdentity(toolchainManifest),
      geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
      toolchainManifest,
    });
    assert.equal(outcome.kind, "PARSED", `combination ${label} must parse successfully`);
  }
});

void test("§20/§21: MISSING when no enabled QuantizeGeometryPositions operation exists", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const disabledRecipe: ResolvedRecipe = { ...resolvedRecipe, operations: resolvedRecipe.operations.map((op) => ({ ...op, enabled: false })) };
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const outcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe: disabledRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION");
});

void test("§21: DUPLICATE when two enabled QuantizeGeometryPositions operations exist", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } }, "BAKED_ASSET_OPERATION", [
    { operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, enabled: true, parameters: { geometryPrecisionIntent: "PRECISION_COARSE", position: { policy: "NONE" } } },
  ]);
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const outcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "DUPLICATE_QUANTIZE_GEOMETRY_POSITIONS_OPERATION");
});

void test("CORR1-analog: UNSUPPORTED_SEMANTIC_CLASS when the operation is classified PREVIEW_ONLY", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } }, "PREVIEW_ONLY");
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const outcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "UNSUPPORTED_SEMANTIC_CLASS");
});

void test("§15-18: INVALID_PARAMETERS for an unexpected top-level key, a missing/invalid geometryPrecisionIntent, and a missing/malformed position", () => {
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const cases: readonly JsonValue[] = [
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" }, unexpectedKey: 1 },
    { position: { policy: "NONE" } },
    { geometryPrecisionIntent: "NOT_A_REAL_INTENT", position: { policy: "NONE" } },
    { geometryPrecisionIntent: "PRECISION_NONE" },
    { geometryPrecisionIntent: "PRECISION_NONE", position: "not-an-object" },
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE", step: 1 } },
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "QUANTIZE" } },
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "QUANTIZE", step: 0 } },
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "QUANTIZE", step: -1 } },
    // CORR1 Blocker E fix: `Number.NaN` is not a valid JsonValue --
    // `createRecipeOperation()` (`@retrostage-prep/project-domain`)
    // itself throws on a non-JsonValue `parameters` value, at the
    // RecipeOperation CONTRACT boundary, before this fixture could ever
    // reach the Geometry Precision parser under test. A JSON-valid
    // WRONG-TYPE `step` (a string, never a number) reaches Layer 2 (the
    // parser) and is rejected there by its own `isPositiveFiniteNumber`
    // check, exactly like the malformed-value fixture immediately above.
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "QUANTIZE", step: "1" } },
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "UNKNOWN" } },
    { geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE", extra: 1 } },
  ];
  for (const parameters of cases) {
    const resolvedRecipe = buildResolvedRecipe(parameters);
    const outcome = parseGeometryPrecisionTierIntent({
      resolvedRecipe,
      toolchainIdentity: computeToolchainIdentity(toolchainManifest),
      geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
      toolchainManifest,
    });
    assert.equal(outcome.kind, "INVALID_PARAMETERS", `parameters ${JSON.stringify(parameters)} must be rejected as INVALID_PARAMETERS, got ${outcome.kind}`);
  }
});

void test("§24: MISSING_REQUIRED_CAPABILITY when the quantizer capability is absent or at the wrong version, for both NONE and QUANTIZE policies", () => {
  const noQuantizerManifest = createCapabilityManifest([{ capability: GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, implementationVersion: GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" }]);
  const wrongQuantizerVersionManifest = buildCapabilityManifest({ quantizerVersion: "some-other-version" });

  for (const manifest of [noQuantizerManifest, wrongQuantizerVersionManifest]) {
    const toolchainManifest = buildToolchainManifest(manifest);
    const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
    const outcome = parseGeometryPrecisionTierIntent({
      resolvedRecipe,
      toolchainIdentity: computeToolchainIdentity(toolchainManifest),
      geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
      toolchainManifest,
    });
    assert.equal(outcome.kind, "MISSING_REQUIRED_CAPABILITY", "the quantizer capability is required even under an explicit NONE policy, since the real quantizer core still runs and stamps evidence for a NONE-policy candidate");
  }
});

void test("§24: the basis-resolution capability is required ONLY for a QUANTIZE policy, never for an explicit NONE policy", () => {
  const noBasisResolverManifest = buildCapabilityManifest({ includeBasisResolver: false });
  const toolchainManifestNoBasis = buildToolchainManifest(noBasisResolverManifest);

  const noneRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const noneOutcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe: noneRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifestNoBasis),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(noneRecipe),
    toolchainManifest: toolchainManifestNoBasis,
  });
  assert.equal(noneOutcome.kind, "PARSED", "an explicit NONE policy must succeed even when no basis-resolution capability is admitted at all");

  const quantizeRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.01 } });
  const quantizeOutcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe: quantizeRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifestNoBasis),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(quantizeRecipe),
    toolchainManifest: toolchainManifestNoBasis,
  });
  assert.equal(quantizeOutcome.kind, "MISSING_REQUIRED_CAPABILITY", "a QUANTIZE policy must require the basis-resolution capability to be admitted");
});

void test("CORR3-analog: TOOLCHAIN_IDENTITY_MISMATCH when the supplied toolchainIdentity was not actually computed from the supplied toolchainManifest", () => {
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const staleToolchainIdentity = computeToolchainIdentity(buildToolchainManifest(buildCapabilityManifest({ quantizerVersion: "some-other-stale-version" })));
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const outcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: staleToolchainIdentity,
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "TOOLCHAIN_IDENTITY_MISMATCH");
});

void test("§22: IDENTITY_MISMATCH when geometryAnalysisIdentity does not genuinely belong to the resolved recipe", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const wrongSourceGraph = parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: { ...validGeometryAnalysisIdentity(resolvedRecipe), sourceGraphHash: "wrong-source-graph-hash" },
    toolchainManifest,
  });
  assert.equal(wrongSourceGraph.kind, "IDENTITY_MISMATCH");

  const wrongContentSelection = parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: { ...validGeometryAnalysisIdentity(resolvedRecipe), contentSelectionIdentityValue: "wrong-content-selection-identity" },
    toolchainManifest,
  });
  assert.equal(wrongContentSelection.kind, "IDENTITY_MISMATCH");
});

// ---------------------------------------------------------------------------
// §13/§54: identity propagation -- the primary STOP-condition concern this
// whole milestone exists to prove is NOT an architecture blocker.
// ---------------------------------------------------------------------------

void test("§54: changing ONLY geometryPrecisionIntent (same position policy) changes the parser's own real LogicalOutputIdentity", () => {
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const recipeA = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "QUANTIZE", step: 0.1 } });
  const recipeB = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_COARSE", position: { policy: "QUANTIZE", step: 0.1 } });
  const outcomeA = parseGeometryPrecisionTierIntent({ resolvedRecipe: recipeA, toolchainIdentity: computeToolchainIdentity(toolchainManifest), geometryAnalysisIdentity: validGeometryAnalysisIdentity(recipeA), toolchainManifest });
  const outcomeB = parseGeometryPrecisionTierIntent({ resolvedRecipe: recipeB, toolchainIdentity: computeToolchainIdentity(toolchainManifest), geometryAnalysisIdentity: validGeometryAnalysisIdentity(recipeB), toolchainManifest });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind !== "PARSED" || outcomeB.kind !== "PARSED") return;
  assert.notEqual(recipeA.recipeHash, recipeB.recipeHash, "changing geometryPrecisionIntent must change RecipeHash via the existing operations[].parameters mechanism");
  assert.notEqual(outcomeA.tierIntent.logicalOutputIdentity, outcomeB.tierIntent.logicalOutputIdentity);
});

void test("§54: changing ONLY the position step (same geometryPrecisionIntent) changes the parser's own real LogicalOutputIdentity", () => {
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const recipeA = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.001 } });
  const recipeB = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.002 } });
  const outcomeA = parseGeometryPrecisionTierIntent({ resolvedRecipe: recipeA, toolchainIdentity: computeToolchainIdentity(toolchainManifest), geometryAnalysisIdentity: validGeometryAnalysisIdentity(recipeA), toolchainManifest });
  const outcomeB = parseGeometryPrecisionTierIntent({ resolvedRecipe: recipeB, toolchainIdentity: computeToolchainIdentity(toolchainManifest), geometryAnalysisIdentity: validGeometryAnalysisIdentity(recipeB), toolchainManifest });
  assert.equal(outcomeA.kind, "PARSED");
  assert.equal(outcomeB.kind, "PARSED");
  if (outcomeA.kind !== "PARSED" || outcomeB.kind !== "PARSED") return;
  assert.notEqual(recipeA.recipeHash, recipeB.recipeHash, "changing position.step must change RecipeHash via the existing operations[].parameters mechanism");
  assert.notEqual(outcomeA.tierIntent.logicalOutputIdentity, outcomeB.tierIntent.logicalOutputIdentity);
});

void test("§54: identical inputs reproduce an identical LogicalOutputIdentity (determinism, no hidden randomness/time)", () => {
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const recipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_MEDIUM", position: { policy: "QUANTIZE", step: 0.05 } });
  const outcomeOne = parseGeometryPrecisionTierIntent({ resolvedRecipe: recipe, toolchainIdentity: computeToolchainIdentity(toolchainManifest), geometryAnalysisIdentity: validGeometryAnalysisIdentity(recipe), toolchainManifest });
  const outcomeTwo = parseGeometryPrecisionTierIntent({ resolvedRecipe: recipe, toolchainIdentity: computeToolchainIdentity(toolchainManifest), geometryAnalysisIdentity: validGeometryAnalysisIdentity(recipe), toolchainManifest });
  assert.equal(outcomeOne.kind, "PARSED");
  assert.equal(outcomeTwo.kind, "PARSED");
  if (outcomeOne.kind !== "PARSED" || outcomeTwo.kind !== "PARSED") return;
  assert.equal(outcomeOne.tierIntent.logicalOutputIdentity, outcomeTwo.tierIntent.logicalOutputIdentity);
});

void test("RSP-6F-A+B CORR1 source-review checkpoint: recipeHash independently reflects BOTH the ladder-tier operation and the geometry-precision operation when both are present in the same resolved recipe -- no accidental collision merges the two axes (Conservative+Coarse != Balanced+Coarse; Balanced+High != Balanced+Coarse)", () => {
  function buildCombinedRecipe(ladderTier: string, geometryPrecisionIntent: string): ResolvedRecipe {
    return buildResolvedRecipe({ geometryPrecisionIntent, position: { policy: "NONE" } }, "BAKED_ASSET_OPERATION", [
      { operationType: SIMPLIFY_MESH_OPERATION_TYPE, enabled: true, parameters: { ladderTier, targetTriangleCount: 100, targetError: 0.1 } },
    ]);
  }

  const conservativeCoarse = buildCombinedRecipe("Conservative", "PRECISION_COARSE");
  const balancedCoarse = buildCombinedRecipe("Balanced", "PRECISION_COARSE");
  const balancedHigh = buildCombinedRecipe("Balanced", "PRECISION_HIGH");

  assert.notEqual(
    conservativeCoarse.recipeHash,
    balancedCoarse.recipeHash,
    "Conservative+Coarse must differ from Balanced+Coarse -- varying ONLY the ladder-tier operation's own parameters, with the geometry-precision operation held fixed, must still change the overall recipeHash",
  );
  assert.notEqual(
    balancedHigh.recipeHash,
    balancedCoarse.recipeHash,
    "Balanced+High must differ from Balanced+Coarse -- varying ONLY the geometry-precision operation's own parameters, with the ladder-tier operation held fixed, must still change the overall recipeHash",
  );

  // Sanity: a foreign (ladder-tier) operation sharing the recipe does not
  // break this parser's own "exactly one enabled QuantizeGeometryPositions
  // operation" lookup -- it still PARSES normally.
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const outcome = parseGeometryPrecisionTierIntent({
    resolvedRecipe: balancedCoarse,
    toolchainIdentity: computeToolchainIdentity(toolchainManifest),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(balancedCoarse),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "PARSED");
});

void test("§54: the admitted quantizer implementation version independently participates in ToolchainIdentity (direct RSP-4 mechanism proof, mirrors MESH_SIMPLIFICATION precedent)", () => {
  const toolchainA = computeToolchainIdentity(buildToolchainManifest(buildCapabilityManifest({ quantizerVersion: "quantizer-v1" })));
  const toolchainB = computeToolchainIdentity(buildToolchainManifest(buildCapabilityManifest({ quantizerVersion: "quantizer-v2" })));
  assert.notEqual(toolchainA, toolchainB);
});

void test("§54: the admitted basis-resolver implementation version independently participates in ToolchainIdentity", () => {
  const toolchainA = computeToolchainIdentity(buildToolchainManifest(buildCapabilityManifest({ basisResolverVersion: "basis-v1" })));
  const toolchainB = computeToolchainIdentity(buildToolchainManifest(buildCapabilityManifest({ basisResolverVersion: "basis-v2" })));
  assert.notEqual(toolchainA, toolchainB);
});

// ---------------------------------------------------------------------------
// RSP-6F-A+B CORR3 Blocker 2: EX1/EX2/EX4 -- dedicated coverage for
// `parseGeometryPrecisionRecipeBinding` itself (the discriminated-union,
// fail-closed wrapper), distinct from every test above, which exercises
// only the lower-level `parseGeometryPrecisionTierIntent`. Case A (legacy
// recipe -> NOT_REQUESTED) and Case B (combined recipe -> REQUESTED) are
// EX1/EX2 below; Case C (an execution binding map omitting a tier
// entirely) and Case D (a stale/misassigned binding) are covered as EX3/
// EX5 and the pre-existing "stale/misassembled IDENTITY_MISMATCH" test,
// both in geometry-candidate-ladder-job.test.ts, where a real ladder
// execution -- not just this parser in isolation -- is the correct place
// to prove them.
// ---------------------------------------------------------------------------

void test("CORR3 Blocker 2 EX1 (Case A): a legacy, topology-only recipe with no enabled QuantizeGeometryPositions operation at all parses to a valid BOUND/NOT_REQUESTED binding, carrying evidence that genuinely matches the resolved recipe -- never a MISSING/error outcome forcing a caller to treat 'no request' as a defect", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const disabledRecipe: ResolvedRecipe = { ...resolvedRecipe, operations: resolvedRecipe.operations.map((op) => ({ ...op, enabled: false })) };
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const geometryAnalysisIdentity = validGeometryAnalysisIdentity(resolvedRecipe);

  const outcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: disabledRecipe, toolchainIdentity, geometryAnalysisIdentity, toolchainManifest });
  assert.equal(outcome.kind, "BOUND");
  if (outcome.kind !== "BOUND") return;
  assert.equal(outcome.binding.kind, "NOT_REQUESTED");
  if (outcome.binding.kind !== "NOT_REQUESTED") return;
  assert.equal(outcome.binding.recipeHash, disabledRecipe.recipeHash);
  assert.equal(outcome.binding.toolchainIdentity, toolchainIdentity);
  assert.deepEqual(outcome.binding.geometryAnalysisIdentity, geometryAnalysisIdentity);
});

void test("CORR3 Blocker 2 EX2 (Case B): a combined recipe carrying a valid, enabled QuantizeGeometryPositions operation parses to a BOUND/REQUESTED binding whose intent is exactly the same GeometryPrecisionTierIntent parseGeometryPrecisionTierIntent itself would have produced -- proving the binding-level wrapper never silently drops or diverges from the lower-level parse", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.01 } });
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const geometryAnalysisIdentity = validGeometryAnalysisIdentity(resolvedRecipe);

  const directOutcome = parseGeometryPrecisionTierIntent({ resolvedRecipe, toolchainIdentity, geometryAnalysisIdentity, toolchainManifest });
  assert.equal(directOutcome.kind, "PARSED");
  if (directOutcome.kind !== "PARSED") return;

  const bindingOutcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity, geometryAnalysisIdentity, toolchainManifest });
  assert.equal(bindingOutcome.kind, "BOUND");
  if (bindingOutcome.kind !== "BOUND") return;
  assert.equal(bindingOutcome.binding.kind, "REQUESTED");
  if (bindingOutcome.binding.kind !== "REQUESTED") return;
  assert.deepEqual(bindingOutcome.binding.intent, directOutcome.tierIntent);
});

void test("CORR3 Blocker 2 EX4: every parseGeometryPrecisionTierIntent failure OTHER than 'no such operation' fails closed as PARSE_FAILED -- a DUPLICATE/INVALID_PARAMETERS/UNSUPPORTED_SEMANTIC_CLASS/IDENTITY_MISMATCH/TOOLCHAIN_IDENTITY_MISMATCH/MISSING_REQUIRED_CAPABILITY defect is never silently reinterpreted as a legitimate NOT_REQUESTED absence", () => {
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);

  const duplicateRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } }, "BAKED_ASSET_OPERATION", [
    { operationType: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, enabled: true, parameters: { geometryPrecisionIntent: "PRECISION_COARSE", position: { policy: "NONE" } } },
  ]);
  const duplicateOutcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: duplicateRecipe, toolchainIdentity, geometryAnalysisIdentity: validGeometryAnalysisIdentity(duplicateRecipe), toolchainManifest });
  assert.equal(duplicateOutcome.kind, "PARSE_FAILED");
  if (duplicateOutcome.kind === "PARSE_FAILED") assert.equal(duplicateOutcome.innerKind, "DUPLICATE_QUANTIZE_GEOMETRY_POSITIONS_OPERATION");

  const invalidParamsRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "NOT_A_REAL_INTENT", position: { policy: "NONE" } });
  const invalidParamsOutcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: invalidParamsRecipe, toolchainIdentity, geometryAnalysisIdentity: validGeometryAnalysisIdentity(invalidParamsRecipe), toolchainManifest });
  assert.equal(invalidParamsOutcome.kind, "PARSE_FAILED");
  if (invalidParamsOutcome.kind === "PARSE_FAILED") assert.equal(invalidParamsOutcome.innerKind, "INVALID_PARAMETERS");

  const previewOnlyRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } }, "PREVIEW_ONLY");
  const previewOnlyOutcome = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: previewOnlyRecipe, toolchainIdentity, geometryAnalysisIdentity: validGeometryAnalysisIdentity(previewOnlyRecipe), toolchainManifest });
  assert.equal(previewOnlyOutcome.kind, "PARSE_FAILED");
  if (previewOnlyOutcome.kind === "PARSE_FAILED") assert.equal(previewOnlyOutcome.innerKind, "UNSUPPORTED_SEMANTIC_CLASS");

  const identityMismatchRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const identityMismatchOutcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe: identityMismatchRecipe,
    toolchainIdentity,
    geometryAnalysisIdentity: { ...validGeometryAnalysisIdentity(identityMismatchRecipe), sourceGraphHash: "wrong-source-graph-hash" },
    toolchainManifest,
  });
  assert.equal(identityMismatchOutcome.kind, "PARSE_FAILED");
  if (identityMismatchOutcome.kind === "PARSE_FAILED") assert.equal(identityMismatchOutcome.innerKind, "IDENTITY_MISMATCH");

  const staleToolchainIdentity = computeToolchainIdentity(buildToolchainManifest(buildCapabilityManifest({ quantizerVersion: "some-other-stale-version" })));
  const toolchainMismatchRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const toolchainMismatchOutcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe: toolchainMismatchRecipe,
    toolchainIdentity: staleToolchainIdentity,
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(toolchainMismatchRecipe),
    toolchainManifest,
  });
  assert.equal(toolchainMismatchOutcome.kind, "PARSE_FAILED");
  if (toolchainMismatchOutcome.kind === "PARSE_FAILED") assert.equal(toolchainMismatchOutcome.innerKind, "TOOLCHAIN_IDENTITY_MISMATCH");

  const noQuantizerManifest = createCapabilityManifest([
    { capability: GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, implementationVersion: GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" },
  ]);
  const noQuantizerToolchainManifest = buildToolchainManifest(noQuantizerManifest);
  const missingCapabilityRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const missingCapabilityOutcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe: missingCapabilityRecipe,
    toolchainIdentity: computeToolchainIdentity(noQuantizerToolchainManifest),
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(missingCapabilityRecipe),
    toolchainManifest: noQuantizerToolchainManifest,
  });
  assert.equal(missingCapabilityOutcome.kind, "PARSE_FAILED");
  if (missingCapabilityOutcome.kind === "PARSE_FAILED") assert.equal(missingCapabilityOutcome.innerKind, "MISSING_REQUIRED_CAPABILITY");
});

// ---------------------------------------------------------------------------
// RSP-6F-A+B CORR4 §4-18: TRUST3/TRUST4/TRUST5/TRUST6 -- dedicated,
// parser-level coverage for the compile-time brand + runtime WeakSet
// provenance registry `parseGeometryPrecisionRecipeBinding` now applies
// to every binding it mints. TRUST1/TRUST2 (which require a real
// startCandidateLadderJob dispatch to prove "fails closed BEFORE any
// worker runs") live in geometry-candidate-ladder-job.test.ts instead.
// ---------------------------------------------------------------------------

void test("CORR4 TRUST3: a structurally-identical COPY of a genuine, trusted binding -- {...trusted} as unknown as GeometryPrecisionRecipeBinding -- is never itself trusted, even though every field matches byte-for-byte; only the exact object identity minted by parseGeometryPrecisionRecipeBinding is trusted, never a replica", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.01 } });
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe,
    toolchainIdentity,
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "BOUND");
  if (outcome.kind !== "BOUND") return;
  assert.ok(isTrustedGeometryPrecisionRecipeBinding(outcome.binding), "fixture sanity: the genuine binding itself must be trusted");

  // TypeScript's own spread-type inference preserves the brand's TYPE
  // through `{...outcome.binding}` (a purely static-type fact -- no
  // runtime property for a `declare const ... unique symbol` brand is
  // ever actually created), so no assertion is even needed here for
  // this to type-check as `GeometryPrecisionRecipeBinding`. That is
  // exactly the point: the brand alone is trivially satisfied by a
  // structural copy; only the runtime WeakSet check below is the real
  // trust boundary.
  const forgedCopy: GeometryPrecisionRecipeBinding = { ...outcome.binding };
  assert.deepEqual(forgedCopy, outcome.binding, "fixture sanity: the copy must be structurally identical, field-for-field");
  assert.ok(
    !isTrustedGeometryPrecisionRecipeBinding(forgedCopy),
    "a structurally-identical copy must never be trusted -- only the exact object identity the trusted parser minted is trusted",
  );
});

void test("CORR4 TRUST4: a genuine, trusted-parser-produced REQUESTED binding is recognized as trusted, and its own kind/intent behave exactly as before CORR4 -- no regression", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.01 } });
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe,
    toolchainIdentity,
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "BOUND");
  if (outcome.kind !== "BOUND") return;
  assert.equal(outcome.binding.kind, "REQUESTED");
  assert.ok(isTrustedGeometryPrecisionRecipeBinding(outcome.binding), "a genuine, trusted-parser-produced REQUESTED binding must be recognized as trusted");
});

void test("CORR4 TRUST5: a genuine, trusted-parser-produced NOT_REQUESTED binding is recognized as trusted, and its own kind/evidence fields behave exactly as before CORR4 -- no regression", () => {
  const resolvedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const disabledRecipe: ResolvedRecipe = { ...resolvedRecipe, operations: resolvedRecipe.operations.map((op) => ({ ...op, enabled: false })) };
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const outcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe: disabledRecipe,
    toolchainIdentity,
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(resolvedRecipe),
    toolchainManifest,
  });
  assert.equal(outcome.kind, "BOUND");
  if (outcome.kind !== "BOUND") return;
  assert.equal(outcome.binding.kind, "NOT_REQUESTED");
  assert.ok(isTrustedGeometryPrecisionRecipeBinding(outcome.binding), "a genuine, trusted-parser-produced NOT_REQUESTED binding must be recognized as trusted");
});

void test("CORR4 TRUST6: every binding parseGeometryPrecisionRecipeBinding produces is frozen (Object.isFrozen === true) -- REQUESTED and NOT_REQUESTED alike -- and a REQUESTED binding's own nested intent remains frozen too (unchanged from its own pre-CORR4 parseGeometryPrecisionTierIntent freeze)", () => {
  const requestedRecipe = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_HIGH", position: { policy: "QUANTIZE", step: 0.01 } });
  const toolchainManifest = buildToolchainManifest(buildCapabilityManifest());
  const toolchainIdentity = computeToolchainIdentity(toolchainManifest);
  const requestedOutcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe: requestedRecipe,
    toolchainIdentity,
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(requestedRecipe),
    toolchainManifest,
  });
  assert.equal(requestedOutcome.kind, "BOUND");
  if (requestedOutcome.kind !== "BOUND") return;
  assert.ok(Object.isFrozen(requestedOutcome.binding), "a REQUESTED binding must be frozen");
  assert.equal(requestedOutcome.binding.kind, "REQUESTED");
  if (requestedOutcome.binding.kind === "REQUESTED") {
    assert.ok(Object.isFrozen(requestedOutcome.binding.intent), "a REQUESTED binding's own nested intent must also remain frozen");
  }

  const notRequestedRecipeBase = buildResolvedRecipe({ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } });
  const notRequestedRecipe: ResolvedRecipe = { ...notRequestedRecipeBase, operations: notRequestedRecipeBase.operations.map((op) => ({ ...op, enabled: false })) };
  const notRequestedOutcome = parseGeometryPrecisionRecipeBinding({
    resolvedRecipe: notRequestedRecipe,
    toolchainIdentity,
    geometryAnalysisIdentity: validGeometryAnalysisIdentity(notRequestedRecipeBase),
    toolchainManifest,
  });
  assert.equal(notRequestedOutcome.kind, "BOUND");
  if (notRequestedOutcome.kind !== "BOUND") return;
  assert.ok(Object.isFrozen(notRequestedOutcome.binding), "a NOT_REQUESTED binding must be frozen");
});
