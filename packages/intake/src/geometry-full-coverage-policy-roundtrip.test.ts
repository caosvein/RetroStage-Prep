/**
 * RSP-6G-C (C3) test group RT: the intake-side proof that the explicit
 * FULL-COVERAGE gate-policy builder's output is ordinary recipe material.
 *
 *  - RT1: builder output, placed into a real recipe, parses through the
 *    EXISTING closed-key recipe parser to an identical policy (no second
 *    parser, no relaxed parser).
 *  - RT2: the parser stays closed-key next to a builder-shaped policy.
 *  - RT3: RecipeHash behaviour -- deterministic for equal builder inputs,
 *    independent of JSON key authoring order (canonical serialization), and
 *    sensitive to any limit change.
 *  - RT4: the existing parser still admits a PARTIAL (legacy-style) policy, so
 *    the builder -- not the parser -- is what enforces full coverage; the
 *    coverage helper names exactly what a partial policy lacks.
 *  - RT5/RT6: a real-worker end-to-end run (real recipes -> real parsers ->
 *    real `startCandidateLadderJob` worker/job trio) proving the evaluation's
 *    `gateCoverage.configuredKinds` equals the required kinds for the tier,
 *    with the evaluated/unmeasured split reported honestly.
 *
 * Every limit, raster size and thin-part value below is a TEST_ONLY value
 * naming a single test's need -- no production threshold is defined or implied
 * (RSP-6G-D owns calibrated numbers).
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { JsonValue } from "@retrostage-prep/project-domain";
import { computeToolchainIdentity } from "@retrostage-prep/processing-ir";
import {
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  buildFullCoverageGatePolicy,
  buildGeometryReferenceRig,
  findMissingRequiredGateCoverageKinds,
  findRequiredGateCoverageKinds,
  type FullCoverageConstraintValues,
  type FullCoverageTierShape,
  type GeometryAnalysisIdentity,
  type GeometryCandidatePreservationEvaluation,
  type GeometryPreservationGateCoverageKind,
  type GeometryPreservationGatePolicy,
  type GeometryReferenceRig,
} from "@retrostage-prep/geometry";

import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import {
  buildPolicyFixtureLadder,
  buildPolicyFixtureManifest,
  buildPolicyFixtureTierRecipe,
  policyFixtureCandidateOutcomeOf,
  policyFixtureSameSpec,
  runPolicyFixtureLadder,
  type PolicyFixtureTierSpec,
} from "./geometry-policy-mechanics-ladder-fixture.ts";

/** TEST_ONLY thin-part policy -- NOT a product value. */
const TEST_ONLY_THIN_PART_POLICY: JsonValue = { thinRegionMaxDistancePixels: 2, minimumLostThinPixelsToFlag: 4 };
/** TEST_ONLY rig raster policy -- NOT a product value. The fixture's preservation budget caps a raster at 64 x 64 and 16 views. */
const TEST_ONLY_RASTER_POLICY = { closeView: { width: 48, height: 48 }, midView: { width: 32, height: 32 }, distant: { width: 16, height: 16 } } as const;
const TEST_ONLY_RASTER_BUDGET = { maxReferenceViewCount: 16, maxRasterWidth: 64, maxRasterHeight: 64, maxTotalRasterPixels: 200_000 } as const;
/** The fixture sphere has radius 2 (see `buildPolicyFixtureSphere`), so its prepared bounds are the cube [-2, 2]^3. */
const FIXTURE_BOUNDS = { min: [-2, -2, -2], max: [2, 2, 2] } as const;

function builtRig(): GeometryReferenceRig {
  const outcome = buildGeometryReferenceRig({
    bounds: FIXTURE_BOUNDS,
    rasterPolicy: TEST_ONLY_RASTER_POLICY,
    relevance: "MID_VIEW",
    role: "STATIC_PROP",
    rasterBudget: TEST_ONLY_RASTER_BUDGET,
  });
  assert.equal(outcome.kind, "BUILT");
  if (outcome.kind !== "BUILT") throw new Error("unreachable");
  return outcome.rig;
}

function toJson(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

/** TEST_ONLY generous limits, one per coverage kind. Permissive on purpose: these tests prove wiring and coverage, never a pass/fail calibration. */
const TEST_ONLY_CONSTRAINTS: Required<FullCoverageConstraintValues> = {
  SILHOUETTE_XOR_OVER_UNION: { limit: 1, onViolation: "REVIEW_REQUIRED" },
  LOST_SILHOUETTE_RATIO: { limit: 1, onViolation: "REVIEW_REQUIRED" },
  THIN_REGION_COMPONENTS: { limit: 1000, onViolation: "REVIEW_REQUIRED" },
  MISSING_UV_SEAM_EDGES: { limit: 1000, onViolation: "BLOCKED" },
  MISSING_MATERIAL_BOUNDARY_EDGES: { limit: 1000, onViolation: "BLOCKED" },
  INTRODUCED_DEGENERACY: { limit: 1000, onViolation: "BLOCKED" },
  COLLAPSED_PROTECTED_EDGES: { limit: 1000, onViolation: "REVIEW_REQUIRED" },
  NORMAL_QUANTIZATION_DEVIATION: { limit: Math.PI, onViolation: "REVIEW_REQUIRED" },
  INTRODUCED_UV_DEGENERACY: { limit: 1000, onViolation: "BLOCKED" },
};

function tierShape(rig: GeometryReferenceRig, attributeQuantizationRequested: { normal: boolean; texcoord: boolean }): FullCoverageTierShape {
  return { protectUvSeams: true, referenceViewCount: rig.views.length, thinPartPolicyPresent: true, attributeQuantizationRequested };
}

function buildPolicy(tier: FullCoverageTierShape): GeometryPreservationGatePolicy {
  // `TEST_ONLY_CONSTRAINTS` names every kind; a tier that does not require NORMAL/UV refuses the extras (by design), so narrow the map to the required kinds.
  const narrowed: FullCoverageConstraintValues = Object.fromEntries(findRequiredGateCoverageKinds(tier).map((kind) => [kind, TEST_ONLY_CONSTRAINTS[kind]]));
  const outcome = buildFullCoverageGatePolicy({ tier, constraints: narrowed, incompleteEvidenceAction: "REVIEW_REQUIRED" });
  assert.equal(outcome.kind, "BUILT", outcome.kind === "INVALID" ? outcome.reason : "");
  if (outcome.kind !== "BUILT") throw new Error("unreachable");
  return outcome.gatePolicy;
}

function specFor(rig: GeometryReferenceRig, tier: FullCoverageTierShape, gatePolicy: JsonValue): PolicyFixtureTierSpec {
  return {
    position: true,
    protectUvSeams: tier.protectUvSeams,
    thinPartPolicy: TEST_ONLY_THIN_PART_POLICY,
    referenceViews: toJson(rig.views),
    ...(tier.attributeQuantizationRequested.normal ? { normalLevels: 64 } : {}),
    ...(tier.attributeQuantizationRequested.texcoord ? { texcoordStep: 0.01 } : {}),
    gatePolicy,
  };
}

function parseTier(spec: PolicyFixtureTierSpec) {
  const resolvedRecipe = buildPolicyFixtureTierRecipe("Balanced", spec, true);
  const toolchainManifest = buildPolicyFixtureManifest(true);
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = buildPolicyFixtureLadder(policyFixtureSameSpec({ position: true }), { preservation: true }).geometryAnalysisIdentity;
  return { resolvedRecipe, outcome: parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: computeToolchainIdentity(toolchainManifest), toolchainManifest, geometryAnalysisIdentity }) };
}

const FULL_SHAPE_ATTRIBUTES = { normal: true, texcoord: true } as const;

// ---------------------------------------------------------------------------
// RT1-RT4: recipe round-trip, closed-key, RecipeHash, partial-policy honesty.
// ---------------------------------------------------------------------------

void test("RT1: a full-coverage policy built by the builder round-trips through the real closed-key recipe parser to an identical policy that names every required kind", () => {
  const rig = builtRig();
  const tier = tierShape(rig, FULL_SHAPE_ATTRIBUTES);
  const built = buildPolicy(tier);
  const { outcome } = parseTier(specFor(rig, tier, toJson(built)));
  assert.equal(outcome.kind, "PARSED", outcome.kind === "PARSED" ? "" : outcome.reason);
  if (outcome.kind !== "PARSED") return;
  const parsed = outcome.tierIntent.preservationValidation?.gatePolicy;
  assert.deepEqual(parsed, built, "the parsed policy is exactly the builder's output");
  assert.ok(parsed !== undefined);
  assert.deepEqual(findMissingRequiredGateCoverageKinds(parsed, tier), [], "the parsed policy has full coverage for the tier");
  assert.deepEqual(outcome.tierIntent.preservationValidation?.referenceViews.length, rig.views.length, "the rig views survive the parser unchanged in number");
});

void test("RT2: the recipe parser stays CLOSED-KEY next to a builder-shaped policy -- an unknown key is rejected, never ignored", () => {
  const rig = builtRig();
  const tier = tierShape(rig, FULL_SHAPE_ATTRIBUTES);
  const built = toJson(buildPolicy(tier));
  assert.ok(built !== null && typeof built === "object" && !Array.isArray(built));
  const withUnknown: JsonValue = { ...built, maximumFooBar: { limit: 1, onViolation: "BLOCKED" } };
  const { outcome } = parseTier(specFor(rig, tier, withUnknown));
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("RT3: RecipeHash -- equal builder inputs give an identical hash, JSON key authoring order does not matter, and any limit change changes it", () => {
  const rig = builtRig();
  const tier = tierShape(rig, FULL_SHAPE_ATTRIBUTES);
  const built = buildPolicy(tier);
  const first = parseTier(specFor(rig, tier, toJson(built))).resolvedRecipe.recipeHash;
  const second = parseTier(specFor(rig, tier, toJson(buildPolicy(tier)))).resolvedRecipe.recipeHash;
  assert.equal(first, second, "two builds of the same request hash identically");

  const entries = Object.entries(toJson(built) as Record<string, JsonValue>);
  const reversed: JsonValue = Object.fromEntries([...entries].reverse());
  const reversedHash = parseTier(specFor(rig, tier, reversed)).resolvedRecipe.recipeHash;
  assert.equal(reversedHash, first, "RecipeHash canonicalizes JSON key order (canonicalStringify), so authoring order is identity-neutral");

  const loosened = buildFullCoverageGatePolicy({
    tier,
    constraints: { ...TEST_ONLY_CONSTRAINTS, INTRODUCED_DEGENERACY: { limit: 999, onViolation: "BLOCKED" } },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  });
  assert.equal(loosened.kind, "BUILT");
  if (loosened.kind !== "BUILT") return;
  const changedHash = parseTier(specFor(rig, tier, toJson(loosened.gatePolicy))).resolvedRecipe.recipeHash;
  assert.notEqual(changedHash, first, "a different limit is a different recipe");
});

void test("RT4: the existing parser still admits a PARTIAL policy (legacy behaviour is unchanged) -- the builder, not the parser, enforces full coverage, and the coverage helper names exactly what is missing", () => {
  const rig = builtRig();
  const tier = tierShape(rig, FULL_SHAPE_ATTRIBUTES);
  const built = toJson(buildPolicy(tier)) as Record<string, JsonValue>;
  const { maximumIntroducedDegeneracy: dropped, ...partial } = built;
  assert.ok(dropped !== undefined, "the builder emitted the key this test drops");
  const { outcome } = parseTier(specFor(rig, tier, partial));
  assert.equal(outcome.kind, "PARSED", "a partial policy is a legal legacy-style recipe");
  if (outcome.kind !== "PARSED") return;
  const parsed = outcome.tierIntent.preservationValidation?.gatePolicy;
  assert.ok(parsed !== undefined);
  assert.deepEqual(findMissingRequiredGateCoverageKinds(parsed, tier), ["INTRODUCED_DEGENERACY"]);

  const refused = buildFullCoverageGatePolicy({ tier, constraints: Object.fromEntries(Object.entries(TEST_ONLY_CONSTRAINTS).filter(([kind]) => kind !== "INTRODUCED_DEGENERACY")), incompleteEvidenceAction: "REVIEW_REQUIRED" });
  assert.equal(refused.kind, "INVALID");
  if (refused.kind === "INVALID") assert.equal(refused.code, "MISSING_REQUIRED_CONSTRAINT");
});

// ---------------------------------------------------------------------------
// RT5-RT6: real-worker end-to-end full-coverage runs.
// ---------------------------------------------------------------------------

function evaluationOf(result: Awaited<ReturnType<typeof runPolicyFixtureLadder>>["result"], tierName: "Conservative" | "Balanced" | "Aggressive"): GeometryCandidatePreservationEvaluation {
  const outcome = policyFixtureCandidateOutcomeOf(result, tierName);
  const evaluation = outcome.preservationEvaluation;
  assert.ok(evaluation !== undefined, `${tierName} produced no preservation evaluation`);
  assert.equal(evaluation.kind, "EVALUATED", `${tierName} evaluation was not EVALUATED`);
  if (evaluation.kind !== "EVALUATED") throw new Error("unreachable");
  return evaluation.evaluation;
}

function assertCoverageConsistent(evaluation: GeometryCandidatePreservationEvaluation, required: readonly GeometryPreservationGateCoverageKind[]): void {
  const { configuredKinds, evaluatedKinds, unmeasuredKinds, isEmpty } = evaluation.gateCoverage;
  assert.deepEqual(configuredKinds, required, "configuredKinds is exactly the tier's required kinds, in canonical order");
  assert.equal(isEmpty, false);
  assert.equal(evaluatedKinds.filter((kind) => unmeasuredKinds.includes(kind)).length, 0, "evaluated and unmeasured are disjoint");
  assert.deepEqual(
    GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => evaluatedKinds.includes(kind) || unmeasuredKinds.includes(kind)),
    required,
    "evaluated + unmeasured together equal configured",
  );
}

void test("RT5: real worker -- a full-coverage tier that quantizes NORMAL and TEXCOORD, with the built rig's views, reports configuredKinds == all nine required kinds and gate status READY under TEST_ONLY permissive limits", async () => {
  const rig = builtRig();
  const tier = tierShape(rig, FULL_SHAPE_ATTRIBUTES);
  const required = findRequiredGateCoverageKinds(tier);
  assert.equal(required.length, GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.length, "NORMAL + TEXCOORD quantization requires all nine kinds");
  const spec = specFor(rig, tier, toJson(buildPolicy(tier)));
  const fixture = buildPolicyFixtureLadder(policyFixtureSameSpec(spec), { preservation: true, uv: true });
  const { result } = await runPolicyFixtureLadder(fixture);
  const evaluation = evaluationOf(result, "Balanced");
  assertCoverageConsistent(evaluation, required);
  // Recorded fact of this real run (an observation, not a requirement on every asset): with the rig's views, a thinPartPolicy, UV + protectUvSeams and both attribute
  // quantizations, every one of the nine configured kinds had complete evidence -- nothing was left unmeasured.
  assert.deepEqual(evaluation.gateCoverage.evaluatedKinds, required);
  assert.deepEqual(evaluation.gateCoverage.unmeasuredKinds, []);
  assert.equal(evaluation.overallStatus, "READY", JSON.stringify(evaluation.gateCoverage));
});

void test("RT6: real worker -- a full-coverage tier that quantizes NO attributes requires (and reports) exactly the seven base kinds", async () => {
  const rig = builtRig();
  const tier = tierShape(rig, { normal: false, texcoord: false });
  const required = findRequiredGateCoverageKinds(tier);
  assert.deepEqual(required, GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => kind !== "NORMAL_QUANTIZATION_DEVIATION" && kind !== "INTRODUCED_UV_DEGENERACY"));
  const spec = specFor(rig, tier, toJson(buildPolicy(tier)));
  const fixture = buildPolicyFixtureLadder(policyFixtureSameSpec(spec), { preservation: true, uv: true });
  const { result } = await runPolicyFixtureLadder(fixture);
  const evaluation = evaluationOf(result, "Conservative");
  assertCoverageConsistent(evaluation, required);
});
