/**
 * RSP-2E — tests for the asset-semantics package's public export surface.
 *
 * These are plain data/pure-function tests: no filesystem, network, GPU,
 * parser, or Worker is required, matching this package's headless,
 * deterministic, zero-dependency nature.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ASSET_SEMANTICS_NORMALIZATION_VERSION,
  NEUTRAL_GEOMETRY_CONVENTION,
  NEUTRAL_LENGTH_UNIT,
  NEUTRAL_UP_AXIS,
  NEUTRAL_HANDEDNESS,
  MESH_FORWARD_AXIS_CONVENTION,
  COORDINATE_CONVERSION_IMPACTED_SEMANTICS,
  isCoordinateConversionImpactedSemantic,
  TEXTURE_SEMANTIC_CLASSES,
  classifyTextureRole,
  ALPHA_SEMANTIC_MODES,
  isAlphaSemanticMode,
  PRESERVATION_FEATURES,
  getPreservationFeaturePolicy,
  listPreservationFeaturePolicies,
  isSilentDropPermitted,
  ANIMATION_PRESERVATION_ASPECTS,
  ANIMATION_INTERPOLATION_TYPES,
  EXTENSION_SUPPORT_CLASSES,
  classifyExtensionSupport,
  COMPRESSED_SOURCE_FEATURES,
  ADMITTED_SOURCE_DECODERS,
  COMPRESSED_SOURCE_POLICY_SCOPE,
  resolveSourceFeatureCompatibility,
  LOSS_DIMENSIONS,
} from "./index.ts";

// --- (RSP-2E #1) semantic-normalization version --------------------------
void test("(RSP-2E #1) semantic-normalization version is a stable, explicit string constant", () => {
  assert.equal(ASSET_SEMANTICS_NORMALIZATION_VERSION, "asset-semantics-v1");
  assert.equal(typeof ASSET_SEMANTICS_NORMALIZATION_VERSION, "string");
});

// --- (RSP-2E #2) neutral geometry convention ------------------------------
void test("(RSP-2E #2) neutral geometry convention is exactly meter / +Y / right-handed", () => {
  assert.equal(NEUTRAL_LENGTH_UNIT, "meter");
  assert.equal(NEUTRAL_UP_AXIS, "+Y");
  assert.equal(NEUTRAL_HANDEDNESS, "right-handed");
  assert.deepEqual(NEUTRAL_GEOMETRY_CONVENTION, {
    lengthUnit: "meter",
    upAxis: "+Y",
    handedness: "right-handed",
  });
});

// --- (RSP-2E #3) no universal mesh-forward axis ---------------------------
void test("(RSP-2E #3) no universal arbitrary mesh-forward axis is asserted", () => {
  assert.equal(MESH_FORWARD_AXIS_CONVENTION, "no-universal-mesh-forward-axis");
  const forbidden: readonly string[] = ["+Z", "-Z", "+X", "-X", "+Y", "-Y"];
  assert.equal(forbidden.includes(MESH_FORWARD_AXIS_CONVENTION), false);
});

// --- (RSP-2E #4-11) texture role classification ---------------------------
void test("(RSP-2E #4) base color classifies as COLOR", () => {
  assert.equal(classifyTextureRole("baseColor"), "COLOR");
});

void test("(RSP-2E #5) emissive classifies as COLOR", () => {
  assert.equal(classifyTextureRole("emissive"), "COLOR");
});

void test("(RSP-2E #6) normal classifies as DATA", () => {
  assert.equal(classifyTextureRole("normal"), "DATA");
});

void test("(RSP-2E #7) metallic classifies as DATA", () => {
  assert.equal(classifyTextureRole("metallic"), "DATA");
});

void test("(RSP-2E #8) roughness classifies as DATA", () => {
  assert.equal(classifyTextureRole("roughness"), "DATA");
});

void test("(RSP-2E #9) occlusion classifies as DATA", () => {
  assert.equal(classifyTextureRole("occlusion"), "DATA");
});

void test("(RSP-2E #10) mask classifies as DATA", () => {
  assert.equal(classifyTextureRole("mask"), "DATA");
});

void test("(RSP-2E #11) an unknown texture role does not silently classify as COLOR", () => {
  assert.equal(classifyTextureRole("someFutureRoleNobodyRegisteredYet"), "UNCLASSIFIED");
  assert.equal(classifyTextureRole(""), "UNCLASSIFIED");
  assert.notEqual(classifyTextureRole("someFutureRoleNobodyRegisteredYet"), "COLOR");
});

// --- (RSP-2E #12) alpha semantic vocabulary -------------------------------
void test("(RSP-2E #12) alpha semantic vocabulary includes opaque/mask/blend/unknown", () => {
  assert.deepEqual(
    [...ALPHA_SEMANTIC_MODES].sort(),
    ["BLEND", "MASK_CUTOUT", "OPAQUE", "UNCLASSIFIED"].sort(),
  );
  assert.equal(isAlphaSemanticMode("OPAQUE"), true);
  assert.equal(isAlphaSemanticMode("MASK_CUTOUT"), true);
  assert.equal(isAlphaSemanticMode("BLEND"), true);
  assert.equal(isAlphaSemanticMode("UNCLASSIFIED"), true);
  assert.equal(isAlphaSemanticMode("TRANSLUCENT"), false);
});

// --- (RSP-2E #13) preservation baseline feature coverage ------------------
void test("(RSP-2E #13) preservation baseline contains every governed Source-16 feature exactly once", () => {
  const expected = [
    "positions",
    "normals",
    "tangents",
    "uvSets",
    "vertexColors",
    "customAttributes",
    "skinJointsWeights",
    "morphTargets",
    "animations",
    "cameras",
    "lights",
    "instancing",
    "knownExtensions",
    "unknownExtensions",
    "extrasMetadata",
  ];
  assert.deepEqual([...PRESERVATION_FEATURES], expected);
  assert.equal(new Set(PRESERVATION_FEATURES).size, PRESERVATION_FEATURES.length);
  assert.equal(listPreservationFeaturePolicies().length, expected.length);
});

// --- (RSP-2E #14) every governed feature forbids silent drop --------------
void test("(RSP-2E #14) every governed preservation feature forbids silent drop", () => {
  for (const feature of PRESERVATION_FEATURES) {
    assert.equal(isSilentDropPermitted(feature), false, `expected ${feature} to forbid silent drop`);
    assert.equal(getPreservationFeaturePolicy(feature).silentDropAllowed, false);
  }
});

// --- (RSP-2E #15/#16) skin/morph dedicated-proof requirement --------------
void test("(RSP-2E #15) skin/joints/weights requires dedicated preservation proof for destructive transformation", () => {
  const policy = getPreservationFeaturePolicy("skinJointsWeights");
  assert.equal(policy.requiresDedicatedProofForDestructiveTransform, true);
  assert.equal(policy.transformPolicy, "DEDICATED_PROOF_REQUIRED_FOR_DESTRUCTIVE_TRANSFORM");
});

void test("(RSP-2E #16) morph targets require dedicated preservation proof for destructive transformation", () => {
  const policy = getPreservationFeaturePolicy("morphTargets");
  assert.equal(policy.requiresDedicatedProofForDestructiveTransform, true);
  assert.equal(policy.transformPolicy, "DEDICATED_PROOF_REQUIRED_FOR_DESTRUCTIVE_TRANSFORM");
});

void test("(RSP-2E #16b) only skin and morph targets require dedicated destructive-transform proof", () => {
  const requiring = PRESERVATION_FEATURES.filter(
    (feature) => getPreservationFeaturePolicy(feature).requiresDedicatedProofForDestructiveTransform,
  );
  assert.deepEqual([...requiring].sort(), ["morphTargets", "skinJointsWeights"].sort());
});

// --- (RSP-2E #17-22) extension support classification ----------------------
void test("(RSP-2E #17) an unknown extension (no facts proven) does not default to SUPPORTED", () => {
  const result = classifyExtensionSupport({
    semanticsUnderstood: false,
    opaquePreservationProven: false,
    explicitDropPolicyAvailable: false,
  });
  assert.notEqual(result, "SUPPORTED");
});

void test("(RSP-2E #18) an understood extension capability resolves to SUPPORTED", () => {
  const result = classifyExtensionSupport({
    semanticsUnderstood: true,
    opaquePreservationProven: false,
    explicitDropPolicyAvailable: false,
  });
  assert.equal(result, "SUPPORTED");
});

void test("(RSP-2E #19) a provably opaque-preservable extension resolves to PRESERVE_OPAQUE", () => {
  const result = classifyExtensionSupport({
    semanticsUnderstood: false,
    opaquePreservationProven: true,
    explicitDropPolicyAvailable: false,
  });
  assert.equal(result, "PRESERVE_OPAQUE");
});

void test("(RSP-2E #20) an explicit-drop-capable unsupported extension resolves to EXPLICIT_DROP_ALLOWED only when explicitly indicated", () => {
  const withDropPolicy = classifyExtensionSupport({
    semanticsUnderstood: false,
    opaquePreservationProven: false,
    explicitDropPolicyAvailable: true,
  });
  assert.equal(withDropPolicy, "EXPLICIT_DROP_ALLOWED");

  const withoutDropPolicy = classifyExtensionSupport({
    semanticsUnderstood: false,
    opaquePreservationProven: false,
    explicitDropPolicyAvailable: false,
  });
  assert.notEqual(withoutDropPolicy, "EXPLICIT_DROP_ALLOWED");
});

void test("(RSP-2E #21) an otherwise-unsupported extension resolves to UNSUPPORTED_BLOCKING", () => {
  const result = classifyExtensionSupport({
    semanticsUnderstood: false,
    opaquePreservationProven: false,
    explicitDropPolicyAvailable: false,
  });
  assert.equal(result, "UNSUPPORTED_BLOCKING");
});

void test("(RSP-2E #22) an unknown/unclassified extension cannot silently drop", () => {
  const result = classifyExtensionSupport({
    semanticsUnderstood: false,
    opaquePreservationProven: false,
    explicitDropPolicyAvailable: false,
  });
  assert.notEqual(result, "EXPLICIT_DROP_ALLOWED");
  assert.equal(EXTENSION_SUPPORT_CLASSES.includes(result), true);
});

// --- (RSP-2E #23-26) compressed-source feature policy -----------------------
void test("(RSP-2E #23) Draco source feature requires a separately admitted decoder capability", () => {
  assert.equal(ADMITTED_SOURCE_DECODERS.includes("KHR_draco_mesh_compression"), false);
  assert.equal(
    resolveSourceFeatureCompatibility("KHR_draco_mesh_compression"),
    "UNSUPPORTED_SOURCE_FEATURE",
  );
});

void test("(RSP-2E #24) KTX2/Basis source feature requires a separately admitted decoder capability", () => {
  assert.equal(ADMITTED_SOURCE_DECODERS.includes("KHR_texture_basisu"), false);
  assert.equal(resolveSourceFeatureCompatibility("KHR_texture_basisu"), "UNSUPPORTED_SOURCE_FEATURE");
});

void test("(RSP-2E #25) an absent decoder produces UNSUPPORTED_SOURCE_FEATURE for every compressed source feature", () => {
  for (const feature of COMPRESSED_SOURCE_FEATURES) {
    assert.equal(resolveSourceFeatureCompatibility(feature), "UNSUPPORTED_SOURCE_FEATURE");
  }
  assert.equal(
    resolveSourceFeatureCompatibility("KHR_draco_mesh_compression", ["KHR_draco_mesh_compression"]),
    "SUPPORTED_SOURCE_FEATURE",
  );
});

void test("(RSP-2E #26) compressed source decode policy does not imply output encoding/cooking admission", () => {
  assert.equal(COMPRESSED_SOURCE_POLICY_SCOPE, "source-decode-only");
});

// --- (RSP-2E #27) loss dimensions --------------------------------------------
void test("(RSP-2E #27) all Source-16 loss dimensions are represented", () => {
  const expected = [
    "geometry",
    "silhouette",
    "uv",
    "textureDetail",
    "color",
    "materialResponse",
    "animationTemporalDetail",
    "skinDeformation",
    "metadataExtensionInformation",
  ];
  assert.deepEqual([...LOSS_DIMENSIONS], expected);
  assert.equal(new Set(LOSS_DIMENSIONS).size, LOSS_DIMENSIONS.length);
});

// --- (RSP-2E #28) coordinate-conversion impact scope -------------------------
void test("(RSP-2E #28) coordinate-conversion impact includes geometry, skin, morph, animation, and camera/light dependent semantics, not positions alone", () => {
  assert.ok(COORDINATE_CONVERSION_IMPACTED_SEMANTICS.length > 1);
  const requiredlyRepresented = [
    "positions",
    "normals",
    "tangents",
    "winding",
    "nodeTransforms",
    "skinInverseBindMatrices",
    "animationTranslationsRotations",
    "morphTargetDeltas",
    "cameraTransforms",
    "lightTransforms",
  ] as const;
  for (const semantic of requiredlyRepresented) {
    assert.equal(
      isCoordinateConversionImpactedSemantic(semantic),
      true,
      `expected ${semantic} to be represented`,
    );
  }
});

// --- (RSP-2E #29) animation preservation vocabulary --------------------------
void test("(RSP-2E #29) animation preservation vocabulary includes target, ordering, interpolation, duration, and transform meaning", () => {
  assert.deepEqual(
    [...ANIMATION_PRESERVATION_ASPECTS],
    ["targetIdentity", "keyframeOrdering", "interpolationType", "duration", "transformMeaning"],
  );
  assert.deepEqual([...ANIMATION_INTERPOLATION_TYPES], ["STEP", "LINEAR", "CUBIC_SPLINE"]);
});

// --- (RSP-2E #30) plain headless data, no framework/native objects ----------
void test("(RSP-2E #30) package outputs/contracts are plain headless data with no Electron/React/Babylon/native objects", () => {
  const samples: readonly unknown[] = [
    NEUTRAL_GEOMETRY_CONVENTION,
    [...COORDINATE_CONVERSION_IMPACTED_SEMANTICS],
    [...TEXTURE_SEMANTIC_CLASSES],
    [...ALPHA_SEMANTIC_MODES],
    listPreservationFeaturePolicies(),
    [...EXTENSION_SUPPORT_CLASSES],
    [...LOSS_DIMENSIONS],
  ];
  for (const sample of samples) {
    const roundTripped: unknown = JSON.parse(JSON.stringify(sample));
    assert.deepEqual(roundTripped, sample);
  }
});
