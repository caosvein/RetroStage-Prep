/**
 * RSP-6G-B2 test matrix for the recipe/identity side of
 * `QuantizeGeometryAttributes`: `inspectGeometryAttributeRecipe`
 * (`geometry-attribute-recipe.ts`), its integration into
 * `parseGeometryPrecisionTierIntent`/`parseGeometryPrecisionRecipeBinding`
 * (`geometry-precision-recipe.ts`) and `parseCandidateLadderTierIntent`
 * (`geometry-candidate-ladder-recipe.ts`).
 *
 * Fixture pattern mirrors `asset-safe-cleanup-recipe.test.ts` (which in
 * turn mirrors `geometry-candidate-ladder-recipe.test.ts`): a real
 * `Recipe` -> real `resolveRecipe` -> real `ResolvedRecipe`, one
 * `ToolchainManifest` from which `toolchainIdentity` is computed. The
 * fixture ids/names are DELIBERATELY identical to
 * `asset-safe-cleanup-recipe.test.ts`'s, so the LEGACY_GOLDEN digests
 * below (generated from the pre-RSP-6G-B modules) apply unchanged: they
 * prove a recipe WITHOUT `QuantizeGeometryAttributes` keeps a
 * byte-identical logical-output identity after RSP-6G-B2.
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
  createRecipeHash,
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
import { computeIdentityHash, createOperationClassificationRegistry, resolveRecipe, type ResolvedRecipe } from "@retrostage-prep/translation-core";
import { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "@retrostage-prep/asset-semantics";
import {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  computeLogicalOutputIdentity,
  computeToolchainIdentity,
  createCapabilityManifest,
  createTechnicalRepairRegistry,
  type ToolchainManifest,
} from "@retrostage-prep/processing-ir";
import {
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  type GeometryAnalysisIdentity,
} from "@retrostage-prep/geometry";

import { ATTRIBUTE_DOMAIN_NOT_ADMITTED_REASON_PREFIX, inspectGeometryAttributeRecipe } from "./geometry-attribute-recipe.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { parseCandidateLadderTierIntent, TOPOLOGY_INTERMEDIATE_RECIPE_HASH_FORMAT_TAG } from "./geometry-candidate-ladder-recipe.ts";
import { findBOperationOrderViolation, INVALID_OPERATION_ORDER, STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE } from "./geometry-b-operation-order.ts";
import { parseGeometryPrecisionRecipeBinding, parseGeometryPrecisionTierIntent } from "./geometry-precision-recipe.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";

const sourceGraphId = createSourceGraphId("graph-rsp6gb-recipe-fixture");
const sourceAssetId = createSourceAssetId("asset-rsp6gb-recipe-fixture-glb");
const sourceResourceIdRoot = createSourceResourceId("res-root-rsp6gb-recipe-fixture");

interface OperationSpec {
  readonly type: string;
  readonly parameters: JsonValue;
  readonly enabled?: boolean;
  readonly id?: string;
}

const SIMPLIFY_CONSERVATIVE: JsonValue = { ladderTier: "Conservative", targetTriangleCount: 100, targetError: 0.1 };

function positionParams(intent: string): JsonValue {
  return { geometryPrecisionIntent: intent, position: { policy: "NONE" } };
}

function attributeParams(intent: string, extra: Record<string, JsonValue> = {}): JsonValue {
  return { geometryPrecisionIntent: intent, ...extra };
}

function buildResolvedRecipe(specs: readonly OperationSpec[], attributeClass: OperationSemanticClass = "BAKED_ASSET_OPERATION"): ResolvedRecipe {
  const graph = createSourceResourceGraph({
    sourceGraphId,
    rootResourceId: sourceResourceIdRoot,
    resources: [
      createResolvedResourceEntry({
        sourceResourceId: sourceResourceIdRoot,
        referencePath: "fixture.glb",
        state: "RESOLVED",
        sourceAssetId,
        contentHash: "sha256:rsp6gb-recipe-fixture",
      }),
    ],
  });
  const operations = specs.map((spec, index) =>
    createRecipeOperation({
      operationId: createRecipeOperationId(spec.id ?? `op-rsp6gb-${String(index)}`),
      operationType: spec.type,
      enabled: spec.enabled ?? true,
      parameters: spec.parameters,
    }),
  );
  const recipe = createRecipe({
    recipeId: createRecipeId("recipe-rsp6gb-recipe-fixture"),
    schemaVersion: createSchemaVersion(1, 0, 0),
    name: "RSP-6G-B Recipe Fixture",
    sourceId: sourceAssetId,
    sourceGraphId,
    profileComposition: createProfileComposition({
      aestheticProfileRef: createProfileId("rsp.aesthetic.brutalist-psx-raw"),
      genrePolicyRefs: [],
    }),
    operations,
  });
  return resolveRecipe({
    recipe,
    sourceGraph: graph,
    contentSelector: { kind: "WHOLE_SOURCE" },
    operationClassificationRegistry: createOperationClassificationRegistry([
      [SIMPLIFY_MESH_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, "BAKED_ASSET_OPERATION"],
      [QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, attributeClass],
    ]),
  });
}

const SIMPLIFY: OperationSpec = { type: SIMPLIFY_MESH_OPERATION_TYPE, parameters: SIMPLIFY_CONSERVATIVE };
const QUANTIZE_NONE: OperationSpec = { type: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, parameters: positionParams("PRECISION_MEDIUM") };
const ATTRIBUTES_BOTH: OperationSpec = {
  type: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE,
  parameters: attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 64 }, texcoord: { policy: "QUANTIZE", step: 0.01, sets: [0, 1] } }),
};

function attributesSpec(parameters: JsonValue, extra: Partial<OperationSpec> = {}): OperationSpec {
  return { type: QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, parameters, ...extra };
}

interface ManifestOptions {
  readonly attributeVersion?: string | false;
  readonly quantizer?: boolean;
}

function buildManifest(options: ManifestOptions = {}): ToolchainManifest {
  const capabilities: { capability: string; implementationVersion: string; determinismClass: "LOGICALLY_DETERMINISTIC" }[] = [
    { capability: SIMPLIFY_MESH_CAPABILITY, implementationVersion: "meshoptimizer@1.2.0+rsp6c-adapter-v1", determinismClass: "LOGICALLY_DETERMINISTIC" },
  ];
  if (options.quantizer === true) {
    capabilities.push({ capability: GEOMETRY_POSITION_QUANTIZATION_CAPABILITY, implementationVersion: RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION, determinismClass: "LOGICALLY_DETERMINISTIC" });
  }
  if (options.attributeVersion !== false && options.attributeVersion !== undefined) {
    capabilities.push({ capability: GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY, implementationVersion: options.attributeVersion, determinismClass: "LOGICALLY_DETERMINISTIC" });
  }
  return {
    prepEngineVersion: "prep-engine-rsp6gb-fixture",
    processingPlannerImplementationVersion: ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
    semanticNormalizationVersion: ASSET_SEMANTICS_NORMALIZATION_VERSION,
    capabilities: createCapabilityManifest(capabilities),
    technicalRepairs: createTechnicalRepairRegistry([]),
  };
}

const ATTRIBUTE_OK = RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION;
const FULL_MANIFEST = (): ToolchainManifest => buildManifest({ quantizer: true, attributeVersion: ATTRIBUTE_OK });

function identityFor(resolvedRecipe: ResolvedRecipe): GeometryAnalysisIdentity {
  return {
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    primitiveLocatorValue: "primitive-locator:mesh0/prim0",
    meshLocatorValue: "mesh-locator:mesh0",
    contentSelectionIdentityValue: resolvedRecipe.contentSelectionIdentity,
  };
}

function parsePrecision(resolvedRecipe: ResolvedRecipe, manifest: ToolchainManifest) {
  return parseGeometryPrecisionTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(manifest),
    geometryAnalysisIdentity: identityFor(resolvedRecipe),
    toolchainManifest: manifest,
  });
}

function mustParsePrecision(resolvedRecipe: ResolvedRecipe, manifest: ToolchainManifest) {
  const outcome = parsePrecision(resolvedRecipe, manifest);
  assert.equal(outcome.kind, "PARSED", outcome.kind === "PARSED" ? "" : `expected PARSED but got ${outcome.kind}: ${outcome.reason}`);
  if (outcome.kind !== "PARSED") {
    throw new Error("unreachable");
  }
  return outcome.tierIntent;
}

function mustParseLadder(resolvedRecipe: ResolvedRecipe, manifest: ToolchainManifest) {
  const outcome = parseCandidateLadderTierIntent({
    resolvedRecipe,
    toolchainIdentity: computeToolchainIdentity(manifest),
    toolchainManifest: manifest,
    geometryAnalysisIdentity: identityFor(resolvedRecipe),
  });
  assert.equal(outcome.kind, "PARSED", outcome.kind === "PARSED" ? "" : `expected PARSED but got ${outcome.kind}: ${outcome.reason}`);
  if (outcome.kind !== "PARSED") {
    throw new Error("unreachable");
  }
  return outcome.tierIntent;
}

function inspect(specs: readonly OperationSpec[], manifest: ToolchainManifest = FULL_MANIFEST(), attributeClass: OperationSemanticClass = "BAKED_ASSET_OPERATION") {
  return inspectGeometryAttributeRecipe({ resolvedRecipe: buildResolvedRecipe(specs, attributeClass), toolchainManifest: manifest });
}

function expectInvalid(inspection: ReturnType<typeof inspect>, innerKind: string, reasonPattern?: RegExp): void {
  assert.equal(inspection.kind, "INVALID", JSON.stringify(inspection));
  if (inspection.kind === "INVALID") {
    assert.equal(inspection.innerKind, innerKind, inspection.reason);
    if (reasonPattern !== undefined) {
      assert.match(inspection.reason, reasonPattern);
    }
  }
}

// ---------------------------------------------------------------------------
// R: recipe inspection.
// ---------------------------------------------------------------------------

void test("GA-R1: a recipe with no QuantizeGeometryAttributes operation, or only a DISABLED one, inspects as ABSENT (a disabled operation never even needs the capability)", () => {
  assert.deepEqual(inspect([SIMPLIFY, QUANTIZE_NONE]), { kind: "ABSENT" });
  assert.deepEqual(inspect([SIMPLIFY, QUANTIZE_NONE, { ...ATTRIBUTES_BOTH, enabled: false }]), { kind: "ABSENT" });
  assert.deepEqual(inspect([SIMPLIFY, QUANTIZE_NONE, { ...ATTRIBUTES_BOTH, enabled: false }], buildManifest({ quantizer: true })), { kind: "ABSENT" });
});

void test("GA-R2: valid requests parse into fully-resolved ABSOLUTE policies -- normal-only, texcoord-only, both, explicit NONE/NONE, and absent keys default to the explicit NONE policy (never a hidden numeric default)", () => {
  const both = inspect([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH]);
  assert.equal(both.kind, "REQUESTED");
  if (both.kind === "REQUESTED") {
    assert.equal(both.operation.operationType, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE);
    assert.equal(both.policy.geometryPrecisionIntent, "PRECISION_MEDIUM");
    assert.deepEqual(both.policy.normal, { kind: "QUANTIZE", levels: 64 });
    assert.deepEqual(both.policy.texcoord, { kind: "QUANTIZE", step: 0.01, sets: [0, 1] });
    assert.ok(Object.isFrozen(both.policy) && Object.isFrozen(both.policy.normal) && Object.isFrozen(both.policy.texcoord));
  }

  const normalOnly = inspect([attributesSpec(attributeParams("PRECISION_HIGH", { normal: { policy: "QUANTIZE", levels: 8 } }))]);
  assert.equal(normalOnly.kind, "REQUESTED");
  if (normalOnly.kind === "REQUESTED") {
    assert.deepEqual(normalOnly.policy.normal, { kind: "QUANTIZE", levels: 8 });
    assert.deepEqual(normalOnly.policy.texcoord, { kind: "NONE" }, "an absent texcoord key resolves to the explicit NONE policy");
  }

  const texcoordOnly = inspect([attributesSpec(attributeParams("PRECISION_COARSE", { texcoord: { policy: "QUANTIZE", step: 0.5, sets: [2] } }))]);
  assert.equal(texcoordOnly.kind, "REQUESTED");
  if (texcoordOnly.kind === "REQUESTED") {
    assert.deepEqual(texcoordOnly.policy.normal, { kind: "NONE" });
    assert.deepEqual(texcoordOnly.policy.texcoord, { kind: "QUANTIZE", step: 0.5, sets: [2] });
  }

  for (const parameters of [attributeParams("PRECISION_NONE", { normal: { policy: "NONE" }, texcoord: { policy: "NONE" } }), attributeParams("PRECISION_NONE")]) {
    const none = inspect([attributesSpec(parameters)]);
    assert.equal(none.kind, "REQUESTED", "explicit NONE/NONE (or both keys absent) is a legitimate, accepted no-op request");
    if (none.kind === "REQUESTED") {
      assert.deepEqual(none.policy.normal, { kind: "NONE" });
      assert.deepEqual(none.policy.texcoord, { kind: "NONE" });
    }
  }
});

void test("GA-R3: closed-key parsing -- an unknown top-level, normal or texcoord key is rejected (never silently ignored)", () => {
  expectInvalid(inspect([attributesSpec(attributeParams("PRECISION_MEDIUM", { bogus: 1 }))]), "INVALID_PARAMETERS", /unexpected key/);
  expectInvalid(inspect([attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 8, extra: true } }))]), "INVALID_PARAMETERS", /normal is invalid.*unexpected key/);
  expectInvalid(inspect([attributesSpec(attributeParams("PRECISION_MEDIUM", { texcoord: { policy: "QUANTIZE", step: 0.1, sets: [0], extra: true } }))]), "INVALID_PARAMETERS", /texcoord is invalid.*unexpected key/);
  expectInvalid(inspect([attributesSpec([] as JsonValue)]), "INVALID_PARAMETERS", /plain object/);
  expectInvalid(inspect([attributesSpec("yes")]), "INVALID_PARAMETERS", /plain object/);
});

void test("GA-R4: invalid numbers and shapes fail closed -- levels (0/negative/fractional/over the bound/non-number/missing), step (0/negative/non-number/missing), sets (missing/empty/unsorted/duplicate/negative/fractional/over the bound/non-array), NONE carrying values", () => {
  const badNormals: JsonValue[] = [
    { policy: "QUANTIZE", levels: 0 },
    { policy: "QUANTIZE", levels: -3 },
    { policy: "QUANTIZE", levels: 1.5 },
    { policy: "QUANTIZE", levels: 2_097_152 },
    { policy: "QUANTIZE", levels: "8" },
    { policy: "QUANTIZE", levels: null },
    { policy: "QUANTIZE" },
    { policy: "NONE", levels: 8 },
    { policy: "MAYBE" },
    { levels: 8 },
    "QUANTIZE",
    null,
  ];
  for (const normal of badNormals) {
    expectInvalid(inspect([attributesSpec(attributeParams("PRECISION_MEDIUM", { normal }))]), "INVALID_PARAMETERS", /normal is invalid/);
  }
  const badTexcoords: JsonValue[] = [
    { policy: "QUANTIZE", step: 0, sets: [0] },
    { policy: "QUANTIZE", step: -0.01, sets: [0] },
    { policy: "QUANTIZE", step: "0.01", sets: [0] },
    { policy: "QUANTIZE", sets: [0] },
    { policy: "QUANTIZE", step: 0.01 },
    { policy: "QUANTIZE", step: 0.01, sets: [] },
    { policy: "QUANTIZE", step: 0.01, sets: [1, 0] },
    { policy: "QUANTIZE", step: 0.01, sets: [0, 0] },
    { policy: "QUANTIZE", step: 0.01, sets: [-1] },
    { policy: "QUANTIZE", step: 0.01, sets: [1.5] },
    { policy: "QUANTIZE", step: 0.01, sets: [256] },
    { policy: "QUANTIZE", step: 0.01, sets: "0" },
    { policy: "QUANTIZE", step: 0.01, sets: [true] },
    { policy: "NONE", step: 0.01 },
    { policy: "NONE", sets: [0] },
    { policy: "MAYBE" },
    "QUANTIZE",
  ];
  for (const texcoord of badTexcoords) {
    expectInvalid(inspect([attributesSpec(attributeParams("PRECISION_MEDIUM", { texcoord }))]), "INVALID_PARAMETERS", /texcoord is invalid/);
  }
});

void test("GA-R5: a parameter key that NAMES a blocked attribute domain (position/tangent/color/joints/weights/skin/morph/custom) fails closed with the stable ATTRIBUTE_DOMAIN_NOT_ADMITTED reason prefix -- the domain stays preserved", () => {
  for (const key of ["position", "positions", "tangent", "tangents", "color", "colors", "vertexColor", "vertexColors", "joints", "weights", "skin", "morph", "morphTargets", "custom", "customAttributes"]) {
    const inspection = inspect([attributesSpec(attributeParams("PRECISION_MEDIUM", { [key]: { policy: "QUANTIZE", levels: 8 } }))]);
    expectInvalid(inspection, "INVALID_PARAMETERS");
    if (inspection.kind === "INVALID") {
      assert.ok(inspection.reason.startsWith(ATTRIBUTE_DOMAIN_NOT_ADMITTED_REASON_PREFIX), `${key}: ${inspection.reason}`);
      assert.match(inspection.reason, new RegExp(`"${key}"`));
    }
  }
  assert.equal(ATTRIBUTE_DOMAIN_NOT_ADMITTED_REASON_PREFIX, "ATTRIBUTE_DOMAIN_NOT_ADMITTED:");
});

void test("GA-R6: geometryPrecisionIntent is required and must be a recognized value -- no coercion", () => {
  expectInvalid(inspect([attributesSpec({ normal: { policy: "QUANTIZE", levels: 8 } })]), "INVALID_PARAMETERS", /geometryPrecisionIntent is required/);
  expectInvalid(inspect([attributesSpec(attributeParams("HIGH", { normal: { policy: "QUANTIZE", levels: 8 } }))]), "INVALID_PARAMETERS", /geometryPrecisionIntent must be one of/);
  expectInvalid(inspect([attributesSpec({ geometryPrecisionIntent: 3 })]), "INVALID_PARAMETERS", /geometryPrecisionIntent must be one of/);
});

void test("GA-R7: duplicate enabled operations, a non-BAKED_ASSET_OPERATION classification, and a missing/wrong-version capability each fail closed with their own distinct kind", () => {
  expectInvalid(inspect([ATTRIBUTES_BOTH, { ...ATTRIBUTES_BOTH, id: "op-rsp6gb-attr-2" }]), "DUPLICATE_QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION", /exactly one/);
  for (const semanticClass of ["PREVIEW_ONLY", "DOWNSTREAM_SUGGESTION"] as const) {
    expectInvalid(inspect([ATTRIBUTES_BOTH], FULL_MANIFEST(), semanticClass), "UNSUPPORTED_SEMANTIC_CLASS");
  }
  for (const manifest of [buildManifest({ quantizer: true }), buildManifest({ quantizer: true, attributeVersion: "rsp6g-b2-attribute-quantizer-v0" })]) {
    expectInvalid(inspect([ATTRIBUTES_BOTH], manifest), "MISSING_REQUIRED_CAPABILITY", /GEOMETRY_ATTRIBUTE_QUANTIZATION/);
  }
  // Position-quantizer capability alone never satisfies the attribute capability.
  expectInvalid(inspect([ATTRIBUTES_BOTH], buildManifest({ quantizer: true })), "MISSING_REQUIRED_CAPABILITY");
});

void test("GA-R8: DETERMINISTIC serialization -- the same request authored with a different key order (and separately-built recipes) yields the identical parsed policy and the identical whole-recipe hash", () => {
  const a = attributesSpec({ geometryPrecisionIntent: "PRECISION_MEDIUM", normal: { policy: "QUANTIZE", levels: 64 }, texcoord: { policy: "QUANTIZE", step: 0.01, sets: [0, 1] } });
  const b = attributesSpec({ texcoord: { sets: [0, 1], step: 0.01, policy: "QUANTIZE" }, normal: { levels: 64, policy: "QUANTIZE" }, geometryPrecisionIntent: "PRECISION_MEDIUM" });
  const recipeA = buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, a]);
  const recipeB = buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, b]);
  assert.equal(recipeA.recipeHash, recipeB.recipeHash, "the canonical JSON hashing sorts object keys");
  const inspectionA = inspectGeometryAttributeRecipe({ resolvedRecipe: recipeA, toolchainManifest: FULL_MANIFEST() });
  const inspectionB = inspectGeometryAttributeRecipe({ resolvedRecipe: recipeB, toolchainManifest: FULL_MANIFEST() });
  assert.equal(inspectionA.kind, "REQUESTED");
  assert.equal(inspectionB.kind, "REQUESTED");
  if (inspectionA.kind === "REQUESTED" && inspectionB.kind === "REQUESTED") {
    assert.equal(JSON.stringify(inspectionA.policy), JSON.stringify(inspectionB.policy), "normalized policy serialization is stable across authoring key order");
  }
  // An unsorted `sets` is REJECTED, never silently re-sorted (re-sorting would let two textually different recipes share one behavior).
  expectInvalid(inspect([attributesSpec(attributeParams("PRECISION_MEDIUM", { texcoord: { policy: "QUANTIZE", step: 0.01, sets: [1, 0] } }))]), "INVALID_PARAMETERS", /strictly ascending/);
});

// ---------------------------------------------------------------------------
// P: integration into the Stage-40 (Geometry Precision) tier-intent parser.
// ---------------------------------------------------------------------------

void test("GA-P1: a recipe WITHOUT the attribute operation yields a tier intent with NO attributePolicy key at all (legacy shape)", () => {
  const intent = mustParsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE]), buildManifest({ quantizer: true }));
  assert.equal("attributePolicy" in intent, false);
  const disabled = mustParsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, { ...ATTRIBUTES_BOTH, enabled: false }]), buildManifest({ quantizer: true }));
  assert.equal("attributePolicy" in disabled, false);
});

void test("GA-P2: a recipe WITH valid attributes yields the parsed attributePolicy on the SAME tier intent (one candidate, one identity), agreeing with the position intent", () => {
  const intent = mustParsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH]), FULL_MANIFEST());
  assert.ok(intent.attributePolicy !== undefined);
  assert.equal(intent.attributePolicy.geometryPrecisionIntent, intent.geometryPrecisionIntent);
  assert.deepEqual(intent.attributePolicy.normal, { kind: "QUANTIZE", levels: 64 });
  assert.deepEqual(intent.attributePolicy.texcoord, { kind: "QUANTIZE", step: 0.01, sets: [0, 1] });
  assert.deepEqual(intent.positionPolicy, { kind: "NONE" });
});

void test("GA-P3: position and attribute geometryPrecisionIntent must AGREE -- a disagreement fails the whole parse closed (ambiguous identity)", () => {
  const outcome = parsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, attributesSpec(attributeParams("PRECISION_HIGH", { normal: { policy: "QUANTIZE", levels: 8 } }))]), FULL_MANIFEST());
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") {
    assert.match(outcome.reason, /must agree/);
  }
});

void test("GA-P4: an attribute operation WITHOUT a position operation is a DEFECT (INVALID_PARAMETERS) -- never 'not requested' -- and the binding parse FAILS rather than binding NOT_REQUESTED and silently ignoring an enabled output-changing operation", () => {
  const recipe = buildResolvedRecipe([SIMPLIFY, ATTRIBUTES_BOTH]);
  const manifest = FULL_MANIFEST();
  const outcome = parsePrecision(recipe, manifest);
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") {
    assert.match(outcome.reason, /explicit "QuantizeGeometryPositions" operation/);
  }
  const binding = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: recipe, toolchainIdentity: computeToolchainIdentity(manifest), geometryAnalysisIdentity: identityFor(recipe), toolchainManifest: manifest });
  assert.equal(binding.kind, "PARSE_FAILED");
  // A genuinely legacy recipe (no attribute op, no position op) still binds NOT_REQUESTED.
  const legacy = buildResolvedRecipe([SIMPLIFY]);
  const legacyBinding = parseGeometryPrecisionRecipeBinding({ resolvedRecipe: legacy, toolchainIdentity: computeToolchainIdentity(buildManifest()), geometryAnalysisIdentity: identityFor(legacy), toolchainManifest: buildManifest() });
  assert.equal(legacyBinding.kind, "BOUND");
  if (legacyBinding.kind === "BOUND") {
    assert.equal(legacyBinding.binding.kind, "NOT_REQUESTED");
  }
});

void test("GA-P5: attribute parse failures propagate through the EXISTING outcome vocabulary (INVALID_PARAMETERS / UNSUPPORTED_SEMANTIC_CLASS / MISSING_REQUIRED_CAPABILITY)", () => {
  assert.equal(parsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 0 } }))]), FULL_MANIFEST()).kind, "INVALID_PARAMETERS");
  assert.equal(parsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH], "PREVIEW_ONLY"), FULL_MANIFEST()).kind, "UNSUPPORTED_SEMANTIC_CLASS");
  assert.equal(parsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH]), buildManifest({ quantizer: true })).kind, "MISSING_REQUIRED_CAPABILITY");
  const dup = parsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH, { ...ATTRIBUTES_BOTH, id: "op-rsp6gb-attr-2" }]), FULL_MANIFEST());
  assert.equal(dup.kind, "INVALID_PARAMETERS");
  const blocked = parsePrecision(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, attributesSpec(attributeParams("PRECISION_MEDIUM", { color: {} }))]), FULL_MANIFEST());
  assert.equal(blocked.kind, "INVALID_PARAMETERS");
  if (blocked.kind === "INVALID_PARAMETERS") {
    assert.ok(blocked.reason.startsWith(ATTRIBUTE_DOMAIN_NOT_ADMITTED_REASON_PREFIX));
  }
});

// ---------------------------------------------------------------------------
// O: RSP-6G-B CORR1 Blocker 2 -- Stage-40 SAME-STAGE ORDER truth. The worker
// ALWAYS runs the position half before the attribute half; a recipe authoring
// attributes BEFORE positions is rejected at the trusted precision boundary
// (INVALID_OPERATION_ORDER) -- through BOTH the tier-intent parse and the
// recipe binding -- so it can never obtain a binding and never runs. The
// authored order is never silently rewritten.
// ---------------------------------------------------------------------------

function operationTypesOf(resolvedRecipe: ResolvedRecipe): string[] {
  return resolvedRecipe.operations.map((operation) => operation.operationType);
}

function bindingOf(resolvedRecipe: ResolvedRecipe, manifest: ToolchainManifest) {
  return parseGeometryPrecisionRecipeBinding({ resolvedRecipe, toolchainIdentity: computeToolchainIdentity(manifest), geometryAnalysisIdentity: identityFor(resolvedRecipe), toolchainManifest: manifest });
}

void test("GA-O1: positions -> attributes (the worker's real order) is ACCEPTED -- the tier intent carries the attribute policy and the binding is REQUESTED", () => {
  const recipe = buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH]);
  assert.equal(findBOperationOrderViolation(recipe, STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE), undefined);
  const intent = mustParsePrecision(recipe, FULL_MANIFEST());
  assert.ok(intent.attributePolicy !== undefined);
  const binding = bindingOf(recipe, FULL_MANIFEST());
  assert.equal(binding.kind, "BOUND");
  if (binding.kind === "BOUND") {
    assert.equal(binding.binding.kind, "REQUESTED");
  }
});

void test("GA-O2: attributes -> positions is REJECTED with the stable INVALID_OPERATION_ORDER outcome on the tier-intent parse AND the binding parse (PARSE_FAILED / innerKind) -- no intent, no binding, the authored order untouched", () => {
  const recipe = buildResolvedRecipe([SIMPLIFY, ATTRIBUTES_BOTH, QUANTIZE_NONE]);
  const authoredBefore = operationTypesOf(recipe);
  const manifest = FULL_MANIFEST();

  const outcome = parsePrecision(recipe, manifest);
  assert.equal(outcome.kind, INVALID_OPERATION_ORDER);
  assert.equal(outcome.kind === "INVALID_OPERATION_ORDER" ? "tierIntent" in outcome : false, false, "a rejected order carries no tier intent");
  if (outcome.kind === "INVALID_OPERATION_ORDER") {
    assert.match(outcome.reason, /Stage 40 \(GEOMETRY_ATTRIBUTES\)/);
    assert.match(outcome.reason, new RegExp(`"${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" before "${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}"`));
    assert.match(outcome.reason, /never silently rewritten/);
  }

  const binding = bindingOf(recipe, manifest);
  assert.equal(binding.kind, "PARSE_FAILED");
  if (binding.kind === "PARSE_FAILED") {
    assert.equal(binding.innerKind, INVALID_OPERATION_ORDER);
  }

  assert.deepEqual(operationTypesOf(recipe), authoredBefore, "the resolved recipe's authored order is untouched (fail closed, never reorder)");
  assert.deepEqual(authoredBefore, [SIMPLIFY_MESH_OPERATION_TYPE, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE, QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE]);
});

void test("GA-O3: positions-only is ACCEPTED (no attribute policy, no order rule bound)", () => {
  const recipe = buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE]);
  assert.equal(findBOperationOrderViolation(recipe, STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE), undefined);
  const intent = mustParsePrecision(recipe, buildManifest({ quantizer: true }));
  assert.equal("attributePolicy" in intent, false);
});

void test("GA-O4: a legacy recipe WITHOUT the attribute operation is ACCEPTED and binds exactly as before (NOT_REQUESTED without any Stage-40 operation, REQUESTED with a position operation)", () => {
  const legacy = buildResolvedRecipe([SIMPLIFY]);
  const notRequested = bindingOf(legacy, buildManifest());
  assert.equal(notRequested.kind, "BOUND");
  if (notRequested.kind === "BOUND") {
    assert.equal(notRequested.binding.kind, "NOT_REQUESTED");
  }
  const positionsOnly = buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE]);
  const requested = bindingOf(positionsOnly, buildManifest({ quantizer: true }));
  assert.equal(requested.kind, "BOUND");
  if (requested.kind === "BOUND") {
    assert.equal(requested.binding.kind, "REQUESTED");
  }
});

void test("GA-O5: an explicit position policy NONE followed by attributes is ACCEPTED -- the required shape for an attribute-focused recipe", () => {
  const recipe = buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 32 } }))]);
  const intent = mustParsePrecision(recipe, FULL_MANIFEST());
  assert.deepEqual(intent.positionPolicy, { kind: "NONE" });
  assert.deepEqual(intent.attributePolicy?.normal, { kind: "QUANTIZE", levels: 32 });
});

void test("GA-O6: only ENABLED operations count -- a DISABLED attribute operation authored BEFORE positions expresses no intent (accepted, no attribute policy); an attribute op with a DISABLED position op stays the attribute-without-position defect, never an order defect", () => {
  const disabledAttributesFirst = buildResolvedRecipe([SIMPLIFY, { ...ATTRIBUTES_BOTH, enabled: false }, QUANTIZE_NONE]);
  assert.equal(findBOperationOrderViolation(disabledAttributesFirst, STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE), undefined);
  const intent = mustParsePrecision(disabledAttributesFirst, buildManifest({ quantizer: true }));
  assert.equal("attributePolicy" in intent, false);

  const disabledPositions = buildResolvedRecipe([SIMPLIFY, ATTRIBUTES_BOTH, { ...QUANTIZE_NONE, enabled: false }]);
  assert.equal(findBOperationOrderViolation(disabledPositions, STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE), undefined);
  assert.equal(parsePrecision(disabledPositions, FULL_MANIFEST()).kind, "INVALID_PARAMETERS");
});

void test("GA-O7: cross-stage authoring never masks the Stage-40 rule -- attributes authored before positions is rejected even with simplify authored between them, while an unrelated authored order elsewhere stays accepted", () => {
  const wrong = buildResolvedRecipe([ATTRIBUTES_BOTH, SIMPLIFY, QUANTIZE_NONE]);
  assert.equal(parsePrecision(wrong, FULL_MANIFEST()).kind, INVALID_OPERATION_ORDER);
  const right = buildResolvedRecipe([QUANTIZE_NONE, SIMPLIFY, ATTRIBUTES_BOTH]);
  assert.ok(mustParsePrecision(right, FULL_MANIFEST()).attributePolicy !== undefined);
});

// ---------------------------------------------------------------------------
// I: identity discipline.
// ---------------------------------------------------------------------------

void test("GA-I1: every output-affecting attribute parameter (levels, step, sets, intent, presence) changes the Stage-40 FINAL logical-output identity -- a new enabled operation is always represented in identity", () => {
  const manifest = FULL_MANIFEST();
  const finalIdentity = (attribute: OperationSpec | undefined, positionIntent = "PRECISION_MEDIUM"): string => {
    const specs: OperationSpec[] = [SIMPLIFY, { type: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, parameters: positionParams(positionIntent) }];
    if (attribute !== undefined) {
      specs.push(attribute);
    }
    return String(mustParsePrecision(buildResolvedRecipe(specs), manifest).logicalOutputIdentity);
  };
  const seen = new Map<string, string>();
  const record = (label: string, identity: string): void => {
    for (const [otherLabel, otherIdentity] of seen) {
      assert.notEqual(identity, otherIdentity, `${label} must not share an identity with ${otherLabel}`);
    }
    seen.set(label, identity);
  };
  record("absent", finalIdentity(undefined));
  record("both", finalIdentity(ATTRIBUTES_BOTH));
  record("levels", finalIdentity(attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 65 }, texcoord: { policy: "QUANTIZE", step: 0.01, sets: [0, 1] } }))));
  record("step", finalIdentity(attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 64 }, texcoord: { policy: "QUANTIZE", step: 0.02, sets: [0, 1] } }))));
  record("sets", finalIdentity(attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 64 }, texcoord: { policy: "QUANTIZE", step: 0.01, sets: [0] } }))));
  record("normal-only", finalIdentity(attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 64 } }))));
  record("none-none", finalIdentity(attributesSpec(attributeParams("PRECISION_MEDIUM"))));
  record("intent", finalIdentity(attributesSpec(attributeParams("PRECISION_HIGH", { normal: { policy: "QUANTIZE", levels: 64 }, texcoord: { policy: "QUANTIZE", step: 0.01, sets: [0, 1] } })), "PRECISION_HIGH"));
  // Determinism: the same authored recipe twice -> the same identity.
  assert.equal(finalIdentity(ATTRIBUTES_BOTH), finalIdentity(ATTRIBUTES_BOTH));
});

void test("GA-I2: ToolchainIdentity (and therefore LogicalOutputIdentity) changes when the admitted attribute capability/implementationVersion changes; absent capability differs from admitted; identical manifests are identical", () => {
  const admitted = computeToolchainIdentity(buildManifest({ quantizer: true, attributeVersion: ATTRIBUTE_OK }));
  const notAdmitted = computeToolchainIdentity(buildManifest({ quantizer: true }));
  const otherVersion = computeToolchainIdentity(buildManifest({ quantizer: true, attributeVersion: "rsp6g-b2-attribute-quantizer-v999" }));
  assert.notEqual(admitted, notAdmitted);
  assert.notEqual(admitted, otherVersion);
  assert.equal(admitted, computeToolchainIdentity(buildManifest({ quantizer: true, attributeVersion: ATTRIBUTE_OK })));

  // Real end-to-end: the SAME recipe under two admitted versions (only the wrong one fails the exact-version check).
  const recipe = buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH]);
  const outcome = parsePrecision(recipe, buildManifest({ quantizer: true, attributeVersion: "rsp6g-b2-attribute-quantizer-v999" }));
  assert.equal(outcome.kind, "MISSING_REQUIRED_CAPABILITY", "a manifest built for a different quantizer version can never silently pass");
  assert.notEqual(
    computeLogicalOutputIdentity({ sourceGraphHash: recipe.sourceGraphHash, contentSelectionIdentity: recipe.contentSelectionIdentity, recipeHash: recipe.recipeHash, toolchainIdentity: admitted }),
    computeLogicalOutputIdentity({ sourceGraphHash: recipe.sourceGraphHash, contentSelectionIdentity: recipe.contentSelectionIdentity, recipeHash: recipe.recipeHash, toolchainIdentity: otherVersion }),
  );
});

void test("GA-I3: the Stage-30 topology-INTERMEDIATE identity is independent of every Stage-40 attribute parameter (attribute work is downstream of topology), while an attribute-bearing recipe still counts as Stage 40 material", () => {
  const manifest = FULL_MANIFEST();
  const withoutAttributes = mustParseLadder(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE]), manifest);
  const withAttributes = mustParseLadder(buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, ATTRIBUTES_BOTH]), manifest);
  const withOtherAttributes = mustParseLadder(
    buildResolvedRecipe([SIMPLIFY, QUANTIZE_NONE, attributesSpec(attributeParams("PRECISION_MEDIUM", { normal: { policy: "QUANTIZE", levels: 999 } }))]),
    manifest,
  );
  assert.equal(withAttributes.logicalOutputIdentity, withoutAttributes.logicalOutputIdentity, "the Stage-30 intermediate excludes every Stage-40 operation");
  assert.equal(withOtherAttributes.logicalOutputIdentity, withAttributes.logicalOutputIdentity);

  // An attribute-only (no position op) recipe is still Stage-40 material for the ladder identity: it uses the intermediate hash, NEVER the whole-recipe hash.
  const attributeOnlyRecipe = buildResolvedRecipe([SIMPLIFY, ATTRIBUTES_BOTH]);
  const attributeOnly = mustParseLadder(attributeOnlyRecipe, manifest);
  assert.notEqual(
    attributeOnly.logicalOutputIdentity,
    computeLogicalOutputIdentity({
      sourceGraphHash: attributeOnlyRecipe.sourceGraphHash,
      contentSelectionIdentity: attributeOnlyRecipe.contentSelectionIdentity,
      recipeHash: attributeOnlyRecipe.recipeHash,
      toolchainIdentity: computeToolchainIdentity(manifest),
    }),
    "an enabled attribute operation must NOT let the ladder fall back to the whole-recipe hash as the topology identity",
  );
  // ...and equals the independently reconstructed pre-RSP-6G-B intermediate formula for the simplify operation alone.
  const simplifyOperation = attributeOnlyRecipe.operations.find((operation) => operation.operationType === SIMPLIFY_MESH_OPERATION_TYPE);
  assert.ok(simplifyOperation !== undefined);
  const expectedIntermediate = createRecipeHash(
    computeIdentityHash(TOPOLOGY_INTERMEDIATE_RECIPE_HASH_FORMAT_TAG, {
      sourceGraphHash: attributeOnlyRecipe.sourceGraphHash,
      contentSelectionIdentity: attributeOnlyRecipe.contentSelectionIdentity,
      operation: {
        operationType: simplifyOperation.operationType,
        enabled: simplifyOperation.enabled,
        parameters: simplifyOperation.parameters,
        semanticClass: simplifyOperation.semanticClass,
      },
    }),
  );
  assert.equal(
    attributeOnly.logicalOutputIdentity,
    computeLogicalOutputIdentity({ sourceGraphHash: attributeOnlyRecipe.sourceGraphHash, contentSelectionIdentity: attributeOnlyRecipe.contentSelectionIdentity, recipeHash: expectedIntermediate, toolchainIdentity: computeToolchainIdentity(manifest) }),
  );
});

// ---------------------------------------------------------------------------
// G: legacy golden identities (pinned from the pre-RSP-6G-B modules; the
// same digests `asset-safe-cleanup-recipe.test.ts` CL-G1 pins).
// ---------------------------------------------------------------------------

const LEGACY_GOLDEN = {
  topologyOnlyLogicalOutputIdentity: "rsp4.logicalOutputIdentity.v1:bd42c49cce891085112d64e028effc85a1326d4d150f1d01c09fe28dfe1dae08",
  stage40IntermediateLogicalOutputIdentity: "rsp4.logicalOutputIdentity.v1:f52840fd83166f3647e3c0e0b46e3f2208755a9419379b65374bbe251ed09419",
  stage40FinalLogicalOutputIdentity: "rsp4.logicalOutputIdentity.v1:c0318c4f31999c97c24103710abe6abcce6a56a3a9145115abe8c1db8a82af1f",
} as const;

void test("GA-G1: legacy recipes (NO QuantizeGeometryAttributes) keep BYTE-IDENTICAL logical-output identities to the pre-RSP-6G-B modules -- the absent operation never perturbs identity", () => {
  const topologyOnly = mustParseLadder(buildResolvedRecipe([SIMPLIFY]), buildManifest());
  assert.equal(String(topologyOnly.logicalOutputIdentity), LEGACY_GOLDEN.topologyOnlyLogicalOutputIdentity);

  const stage40Manifest = buildManifest({ quantizer: true });
  // The golden fixture's position parameters are exactly `{ geometryPrecisionIntent: "PRECISION_NONE", position: { policy: "NONE" } }`.
  const stage40Recipe = buildResolvedRecipe([SIMPLIFY, { type: QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE, parameters: positionParams("PRECISION_NONE") }]);
  assert.equal(String(mustParseLadder(stage40Recipe, stage40Manifest).logicalOutputIdentity), LEGACY_GOLDEN.stage40IntermediateLogicalOutputIdentity);
  assert.equal(String(mustParsePrecision(stage40Recipe, stage40Manifest).logicalOutputIdentity), LEGACY_GOLDEN.stage40FinalLogicalOutputIdentity);
});
