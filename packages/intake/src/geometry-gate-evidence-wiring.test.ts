/**
 * RSP-6G-C (C2) test group GW: the intake-side wiring of the additive
 * preservation-gate evidence -- recipe parsing of the four new gate keys,
 * semantic rejection of a NORMAL / UV constraint whose quantization was
 * never requested, the pure B2-metrics -> evaluator-evidence projection,
 * the real worker/job path carrying real NORMAL-quantization metrics into
 * the evaluation (and onto the gate). The worker-protocol shape guard for the
 * new required evaluation fields is covered in `geometry-candidate-job.test.ts`
 * next to its existing wire-shape guard tests.
 *
 * Real recipes -> real recipe parsers -> real `startCandidateLadderJob`
 * worker/job trio (see `geometry-policy-mechanics-ladder-fixture.ts`);
 * nothing mocked. Every gate limit below is a TEST_ONLY value a single test
 * names -- no production threshold is defined or implied.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import type { JsonValue } from "@retrostage-prep/project-domain";
import { computeLogicalOutputIdentity, computeToolchainIdentity, createCapabilityManifest, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import {
  createGeometryAttributeCandidate,
  GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  type GeometryAnalysisIdentity,
  type GeometryAttributeCandidate,
  type GeometryCandidatePreservationEvaluation,
} from "@retrostage-prep/geometry";
import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";

import { buildAttributeQuantizationEvidenceInput } from "./geometry-candidate-preservation-adapter.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import {
  buildPolicyFixtureLadder,
  buildPolicyFixtureManifest,
  buildPolicyFixtureTierRecipe,
  POLICY_FIXTURE_ATTRIBUTE_BUDGET,
  policyFixtureCandidateOutcomeOf,
  policyFixtureSameSpec,
  runPolicyFixtureLadder,
  type PolicyFixtureTierSpec,
} from "./geometry-policy-mechanics-ladder-fixture.ts";
import type { CandidateLadderRunResult } from "./geometry-candidate-ladder-job.ts";

function normalGate(limit: number, onViolation: "BLOCKED" | "REVIEW_REQUIRED" | "WARN" = "BLOCKED"): JsonValue {
  return { maximumNormalQuantizationAngularDeviationRadians: { limit, onViolation }, incompleteEvidenceAction: "REVIEW_REQUIRED" };
}

function parseTier(spec: PolicyFixtureTierSpec) {
  const resolvedRecipe = buildPolicyFixtureTierRecipe("Balanced", spec, true);
  const toolchainManifest = buildPolicyFixtureManifest(true);
  const geometryAnalysisIdentity: GeometryAnalysisIdentity = buildPolicyFixtureLadder(policyFixtureSameSpec({ position: true }), { preservation: true }).geometryAnalysisIdentity;
  return { resolvedRecipe, outcome: parseCandidateLadderTierIntent({ resolvedRecipe, toolchainIdentity: computeToolchainIdentity(toolchainManifest), toolchainManifest, geometryAnalysisIdentity }) };
}

function evaluationOf(result: CandidateLadderRunResult, tier: "Conservative" | "Balanced" | "Aggressive"): GeometryCandidatePreservationEvaluation {
  const outcome = policyFixtureCandidateOutcomeOf(result, tier);
  const evaluation = outcome.preservationEvaluation;
  assert.ok(evaluation !== undefined, `${tier} produced no preservation evaluation`);
  assert.equal(evaluation.kind, "EVALUATED", `${tier} evaluation was not EVALUATED`);
  if (evaluation.kind !== "EVALUATED") throw new Error("unreachable");
  return evaluation.evaluation;
}

// ---------------------------------------------------------------------------
// GW1-GW4: recipe parsing.
// ---------------------------------------------------------------------------

void test("GW1: the four new gate keys parse through the real closed-key recipe parser when their quantization is requested (NORMAL constraint + NORMAL quantization op)", () => {
  const { outcome } = parseTier({ position: true, normalLevels: 8, gatePolicy: normalGate(0.5) });
  assert.equal(outcome.kind, "PARSED", outcome.kind === "PARSED" ? "" : outcome.reason);
  if (outcome.kind !== "PARSED") return;
  const gate = outcome.tierIntent.preservationValidation?.gatePolicy;
  assert.deepEqual(gate?.maximumNormalQuantizationAngularDeviationRadians, { limit: 0.5, onViolation: "BLOCKED" });
  assert.equal(gate?.incompleteEvidenceAction, "REVIEW_REQUIRED");
});

void test("GW2: a NORMAL-deviation constraint on a tier that never requested NORMAL quantization is rejected as INVALID_PARAMETERS -- the constraint could never gather its evidence", () => {
  const { outcome } = parseTier({ position: true, gatePolicy: normalGate(0.5) });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
  if (outcome.kind === "INVALID_PARAMETERS") assert.match(outcome.reason, /NORMAL|normal/);
});

void test("GW3: a UV-degeneracy constraint on a tier that never requested TEXCOORD quantization is rejected as INVALID_PARAMETERS", () => {
  const { outcome } = parseTier({
    position: true,
    normalLevels: 8,
    gatePolicy: { maximumIntroducedUvDegenerateTriangles: { limit: 0, onViolation: "BLOCKED" }, incompleteEvidenceAction: "REVIEW_REQUIRED" },
  });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("GW4: the gate-policy parser stays CLOSED-KEY -- an unknown gate key is rejected, never silently ignored, even alongside the new valid keys", () => {
  const { outcome } = parseTier({
    position: true,
    normalLevels: 8,
    gatePolicy: { maximumNormalQuantizationAngularDeviationRadians: { limit: 0.5, onViolation: "BLOCKED" }, incompleteEvidenceAction: "REVIEW_REQUIRED", maximumFooBar: { limit: 1, onViolation: "BLOCKED" } },
  });
  assert.equal(outcome.kind, "INVALID_PARAMETERS");
});

void test("GW5: the two constraint families that never need attribute quantization (introduced degeneracy, collapsed retained protected edges) parse without any attribute op, and an out-of-range radian limit is rejected", () => {
  const ok = parseTier({
    position: true,
    gatePolicy: {
      maximumIntroducedDegeneracy: { limit: 0, onViolation: "BLOCKED" },
      maximumCollapsedRetainedProtectedEdges: { limit: 0, onViolation: "REVIEW_REQUIRED" },
      incompleteEvidenceAction: "REVIEW_REQUIRED",
    },
  });
  assert.equal(ok.outcome.kind, "PARSED", ok.outcome.kind === "PARSED" ? "" : ok.outcome.reason);
  const badRadians = parseTier({ position: true, normalLevels: 8, gatePolicy: normalGate(4) });
  assert.equal(badRadians.outcome.kind, "INVALID_PARAMETERS", "a radian limit above PI is invalid");
});

// ---------------------------------------------------------------------------
// GW6-GW8: the pure B2-metrics -> evaluator-evidence projection.
// ---------------------------------------------------------------------------

function realAttributeCandidate(): GeometryAttributeCandidate {
  const outcome = createGeometryAttributeCandidate({
    identity: { sourceGraphHash: "sha256:gw", primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
    logicalOutputIdentity: createLogicalOutputIdentity("logical-output:gw-attribute-projection"),
    vertexCount: 3,
    indices: new Uint32Array([0, 1, 2]),
    normals: new Float32Array([0.3, 0.5, 0.81, -0.2, 0.9, 0.39, 0.6, -0.4, 0.69]),
    texcoordSets: [{ set: 0, values: new Float32Array([0.11, 0.13, 0.52, 0.17, 0.33, 0.91]) }],
    parameters: {
      parametersVersion: GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
      intent: "PRECISION_MEDIUM",
      normal: { kind: "QUANTIZE", levels: 4 },
      texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0] },
    },
    resourceBudget: POLICY_FIXTURE_ATTRIBUTE_BUDGET,
  });
  assert.equal(outcome.kind, "GENERATED");
  if (outcome.kind !== "GENERATED") throw new Error("unreachable");
  return outcome.candidate;
}

void test("GW6: buildAttributeQuantizationEvidenceInput -- no attribute half -> undefined; NONE/NONE -> NOT_APPLICABLE both; QUANTIZE without a candidate -> UNAVAILABLE (never read as no deviation)", () => {
  assert.equal(buildAttributeQuantizationEvidenceInput(undefined, undefined), undefined);
  assert.deepEqual(
    buildAttributeQuantizationEvidenceInput({ normal: { kind: "NONE" }, texcoord: { kind: "NONE" } }, undefined),
    {
      normal: { kind: "NOT_APPLICABLE", reason: "NORMAL quantization was not requested (policy NONE)" },
      texcoord: { kind: "NOT_APPLICABLE", reason: "TEXCOORD quantization was not requested (policy NONE)" },
    },
  );
  const unavailable = buildAttributeQuantizationEvidenceInput({ normal: { kind: "QUANTIZE", levels: 4 }, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0] } }, undefined);
  assert.equal(unavailable?.normal.kind, "UNAVAILABLE");
  assert.equal(unavailable?.texcoord.kind, "UNAVAILABLE");
});

void test("GW7: buildAttributeQuantizationEvidenceInput -- a real GENERATED attribute candidate's B2 metrics are forwarded VERBATIM (same objects, never recomputed)", () => {
  const candidate = realAttributeCandidate();
  const evidence = buildAttributeQuantizationEvidenceInput({ normal: { kind: "QUANTIZE", levels: 4 }, texcoord: { kind: "QUANTIZE", step: 0.25, sets: [0] } }, candidate);
  assert.ok(evidence !== undefined);
  assert.equal(evidence.normal.kind, "MEASURED");
  assert.equal(evidence.texcoord.kind, "MEASURED");
  if (evidence.normal.kind === "MEASURED") assert.equal(evidence.normal.metrics, candidate.normal?.metrics);
  if (evidence.texcoord.kind === "MEASURED") {
    assert.equal(evidence.texcoord.sets.length, 1);
    assert.equal(evidence.texcoord.sets[0], candidate.texcoordSets[0]?.metrics);
  }
});

void test("GW8: buildAttributeQuantizationEvidenceInput -- each channel is projected independently (NORMAL requested, TEXCOORD NONE -> MEASURED + NOT_APPLICABLE)", () => {
  const candidate = realAttributeCandidate();
  const evidence = buildAttributeQuantizationEvidenceInput({ normal: { kind: "QUANTIZE", levels: 4 }, texcoord: { kind: "NONE" } }, candidate);
  assert.equal(evidence?.normal.kind, "MEASURED");
  assert.equal(evidence?.texcoord.kind, "NOT_APPLICABLE");
});

// ---------------------------------------------------------------------------
// GW9-GW11: the REAL worker/job path.
// ---------------------------------------------------------------------------

void test("GW9: real worker -- NORMAL quantization metrics reach the evaluation as MEASURED evidence, the NORMAL constraint is reported as configured+evaluated, and a loose limit leaves the gate READY", async () => {
  const fixture = buildPolicyFixtureLadder(
    {
      Conservative: { position: true, normalLevels: 8, gatePolicy: normalGate(Math.PI) },
      Balanced: { position: true, normalLevels: 8, gatePolicy: normalGate(Math.PI) },
      Aggressive: { position: true, normalLevels: 8, gatePolicy: normalGate(Math.PI) },
    },
    { preservation: true },
  );
  const { result } = await runPolicyFixtureLadder(fixture);
  assert.equal(result.terminatedEarly, false);
  const evaluation = evaluationOf(result, "Balanced");
  assert.equal(evaluation.attributeQuantization.normal.completeness, "MEASURED");
  if (evaluation.attributeQuantization.normal.completeness === "MEASURED") {
    assert.ok(evaluation.attributeQuantization.normal.value.maxAngularDeviationRadians > 0, "8 levels must change a generic sphere normal");
    assert.equal(evaluation.attributeQuantization.normal.value.levels, 8);
  }
  assert.equal(evaluation.attributeQuantization.texcoord.completeness, "NOT_APPLICABLE");
  assert.deepEqual(evaluation.gateCoverage.configuredKinds, ["NORMAL_QUANTIZATION_DEVIATION"]);
  assert.deepEqual(evaluation.gateCoverage.evaluatedKinds, ["NORMAL_QUANTIZATION_DEVIATION"]);
  assert.deepEqual(evaluation.gateCoverage.unmeasuredKinds, []);
  assert.equal(evaluation.overallStatus, "READY");
  assert.equal(evaluation.evaluator.implementationVersion, "geometry-preservation-evaluator-v3");
});

void test("GW10: real worker -- a zero NORMAL-deviation limit is VIOLATED by real 8-level quantization and the gate reports the new reason at the configured disposition", async () => {
  const fixture = buildPolicyFixtureLadder(policyFixtureSameSpec({ position: true, normalLevels: 8, gatePolicy: normalGate(0, "BLOCKED") }), { preservation: true });
  const { result } = await runPolicyFixtureLadder(fixture);
  const evaluation = evaluationOf(result, "Balanced");
  assert.equal(evaluation.overallStatus, "BLOCKED");
  assert.ok(evaluation.diagnostics.some((reason) => reason.code === "NORMAL_QUANTIZATION_DEVIATION_EXCEEDED" && reason.disposition === "BLOCKED"));
  assert.deepEqual(evaluation.gateCoverage.evaluatedKinds, ["NORMAL_QUANTIZATION_DEVIATION"]);
});

void test("GW11: real worker -- a legacy gate policy (no new keys) reports an EMPTY gateCoverage yet still carries the required new evidence fields (NOT_APPLICABLE when attribute quantization is absent)", async () => {
  const fixture = buildPolicyFixtureLadder(policyFixtureSameSpec({ position: true, gatePolicy: {} }), { preservation: true });
  const { result } = await runPolicyFixtureLadder(fixture);
  const evaluation = evaluationOf(result, "Balanced");
  assert.equal(evaluation.gateCoverage.isEmpty, true);
  assert.deepEqual(evaluation.gateCoverage.configuredKinds, []);
  assert.equal(evaluation.attributeQuantization.normal.completeness, "NOT_APPLICABLE");
  assert.equal(evaluation.attributeQuantization.texcoord.completeness, "NOT_APPLICABLE");
  assert.equal(evaluation.overallStatus, "READY", "no constraint configured -> the gate can only report READY, exactly as before RSP-6G-C");
});

// ---------------------------------------------------------------------------
// GW12: the evaluator version transition (v2 -> v3) in the identity chain.
// ---------------------------------------------------------------------------

function withEvaluatorImplementationVersion(manifest: ToolchainManifest, implementationVersion: string): ToolchainManifest {
  return {
    ...manifest,
    capabilities: createCapabilityManifest(
      [...manifest.capabilities.values()].map((descriptor) => (descriptor.capability === GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY ? { ...descriptor, implementationVersion } : descriptor)),
    ),
  };
}

void test("GW12: the evaluator v2 -> v3 transition moves ToolchainIdentity and LogicalOutputIdentity INTENTIONALLY and never RecipeHash; a manifest that does not admit the evaluator carries no evaluator version at all", () => {
  const spec: PolicyFixtureTierSpec = { position: true, gatePolicy: {} };
  const recipe = buildPolicyFixtureTierRecipe("Balanced", spec, true);
  const currentManifest = buildPolicyFixtureManifest(true);
  const previousManifest = withEvaluatorImplementationVersion(currentManifest, "geometry-preservation-evaluator-v2");
  const logicalOutputIdentityFor = (manifest: ToolchainManifest) =>
    computeLogicalOutputIdentity({
      sourceGraphHash: recipe.sourceGraphHash,
      contentSelectionIdentity: recipe.contentSelectionIdentity,
      recipeHash: recipe.recipeHash,
      toolchainIdentity: computeToolchainIdentity(manifest),
    });
  assert.notEqual(computeToolchainIdentity(previousManifest), computeToolchainIdentity(currentManifest), "the evaluator implementation version is ToolchainIdentity material");
  assert.notEqual(logicalOutputIdentityFor(previousManifest), logicalOutputIdentityFor(currentManifest), "...and therefore moves LogicalOutputIdentity (intentional, prompt section 24)");
  assert.equal(buildPolicyFixtureTierRecipe("Balanced", spec, true).recipeHash, recipe.recipeHash, "RecipeHash is recipe-only: re-authoring the same legacy JSON yields the same hash regardless of any toolchain manifest");
  assert.equal(currentManifest.capabilities.get(GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY)?.implementationVersion, "geometry-preservation-evaluator-v3");
  assert.equal(buildPolicyFixtureManifest(false).capabilities.has(GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY), false, "a tier without preservation evaluation admits no evaluator capability, so its identity chain does not contain the evaluator version");
});
