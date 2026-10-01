/**
 * RSP-6G-C (C2): the preservation-gate extension -- four additive gate
 * constraints (introduced geometry degeneracy, retained-but-collapsed
 * protected edges, NORMAL quantization deviation, introduced UV degeneracy),
 * the pure derived `gateCoverage` record, and the single evaluator v2 -> v3
 * transition.
 *
 * Every numeric limit below is a `TEST_ONLY_*` value: RSP-6G-C defines no
 * product threshold, and none of these constants is exported or reused
 * outside this file.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { measured, notApplicable, skippedResourceLimit, unavailable } from "./analysis-completeness.ts";
import { snapshotFrozenPreservationValidationPolicy } from "./candidate-ladder.ts";
import type { NormalQuantizationMetrics, TexcoordQuantizationMetrics } from "./geometry-attribute-quantization-types.ts";
import type { GeometryFinalIntegrityMeasurement } from "./geometry-final-integrity.ts";
import {
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS,
  deriveGeometryPreservationGateCoverage,
} from "./geometry-preservation-gate-coverage.ts";
import { aggregateEvidenceCompleteness, evaluatePreservationGate, gateEvidenceCompletenessByKind } from "./geometry-preservation-gate.ts";
import type { EvaluatePreservationGateInput } from "./geometry-preservation-gate.ts";
import { evaluateGeometryCandidatePreservation } from "./geometry-preservation-evaluation.ts";
import {
  GOLDEN_EVALUATION_CASES,
  GOLDEN_FULL_INDICES,
  GOLDEN_POSITIONS,
  GOLDEN_PROVEN_EDGES,
  GOLDEN_SEAM_INTENT,
  GOLDEN_VIEW_FRONT,
  GOLDEN_VIEW_UNRENDERABLE,
  evaluateGoldenCase,
  goldenBaseInput,
} from "./geometry-preservation-golden-fixtures.ts";
import type { GeometryPreservationGatePolicy } from "./geometry-preservation-types.ts";
import type {
  GeometryCandidatePreservationEvaluation,
  GeometryCandidatePreservationEvaluationInput,
  GeometryPreservationAttributeQuantizationEvidenceInput,
} from "./geometry-preservation-types.ts";
import { GEOMETRY_PRESERVATION_GATE_STATUSES } from "./geometry-preservation-types.ts";
import {
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
} from "./geometry-preservation-version.ts";
import { findAttributeQuantizationEvidenceInvalidity, findGatePolicyInvalidity, findGatePolicySemanticInvalidity } from "./geometry-preservation-validation.ts";

// ---------------------------------------------------------------------------
// TEST_ONLY limits and shared builders.
// ---------------------------------------------------------------------------

const TEST_ONLY_ZERO_LIMIT = 0;
const TEST_ONLY_COUNT_LIMIT_ONE = 1;
const TEST_ONLY_RATIO_LIMIT = 0.5;
const TEST_ONLY_NORMAL_LIMIT_RADIANS = 0.02;

/** All seven base kinds a RSP-6G-C full-coverage policy configures for a topology + position tier (no attribute quantization). */
const TEST_ONLY_FULL_BASE_POLICY: GeometryPreservationGatePolicy = {
  maxSilhouetteXorOverUnion: { limit: TEST_ONLY_RATIO_LIMIT, onViolation: "REVIEW_REQUIRED" },
  maxLostSilhouetteRatio: { limit: TEST_ONLY_RATIO_LIMIT, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" },
  maxFlaggedThinRegionComponentCount: { limit: 5, onViolation: "REVIEW_REQUIRED" },
  maximumMissingUvSeamEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" },
  maximumMissingMaterialBoundaryEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" },
  maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" },
  maximumCollapsedRetainedProtectedEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" },
  incompleteEvidenceAction: "REVIEW_REQUIRED",
};

function normalMetrics(maxAngularDeviationRadians: number): NormalQuantizationMetrics {
  return {
    inputVertexCount: 9,
    changedVertexCount: 9,
    unchangedVertexCount: 0,
    maxAngularDeviationRadians,
    meanAngularDeviationRadians: maxAngularDeviationRadians / 2,
    zeroNormalCount: 0,
    levels: 64,
  };
}

function texcoordMetrics(set: number, introducedUvDegenerateTriangleCount: number): TexcoordQuantizationMetrics {
  return {
    set,
    inputVertexCount: 9,
    changedVertexCount: 9,
    changedCoordinateCount: 18,
    maxUvDisplacement: 0.01,
    meanUvDisplacement: 0.005,
    triangleCount: 8,
    sourceUvDegenerateTriangleCount: 0,
    introducedUvDegenerateTriangleCount,
    step: 0.01,
  };
}

const NORMAL_NOT_REQUESTED = { kind: "NOT_APPLICABLE", reason: "test: no NORMAL quantization" } as const;
const TEXCOORD_NOT_REQUESTED = { kind: "NOT_APPLICABLE", reason: "test: no TEXCOORD quantization" } as const;

function attributeEvidence(
  normal: GeometryPreservationAttributeQuantizationEvidenceInput["normal"],
  texcoord: GeometryPreservationAttributeQuantizationEvidenceInput["texcoord"],
): GeometryPreservationAttributeQuantizationEvidenceInput {
  return { normal, texcoord };
}

function evaluate(input: GeometryCandidatePreservationEvaluationInput): GeometryCandidatePreservationEvaluation {
  const outcome = evaluateGeometryCandidatePreservation(input);
  if (outcome.kind !== "EVALUATED") {
    assert.fail(`expected an EVALUATED outcome, got ${outcome.kind}: ${outcome.reason}`);
  }
  return outcome.evaluation;
}

function invalidReason(input: GeometryCandidatePreservationEvaluationInput): string {
  const outcome = evaluateGeometryCandidatePreservation(input);
  if (outcome.kind !== "INVALID_REQUEST") {
    assert.fail(`expected INVALID_REQUEST, got ${outcome.kind}`);
  }
  return outcome.reason;
}

/**
 * The flat grid with vertex 1 collapsed onto vertex 0 by a Stage-40-style
 * `candidatePositions` buffer while the FULL topology is kept: the edge 0-1 is
 * still present in the candidate's index-derived topology (retained) but its
 * endpoints coincide (collapsed). UV-seam edges PROVEN = 0-1, 0-3, 1-4, 2-5,
 * 4-5; material-boundary edges PROVEN = 0-1, 0-3, 1-4.
 */
function collapsedInput(overrides: Partial<GeometryCandidatePreservationEvaluationInput> = {}): GeometryCandidatePreservationEvaluationInput {
  const collapsed = Float32Array.from(GOLDEN_POSITIONS);
  collapsed.set([0, 0, 0], 3);
  return goldenBaseInput({
    preservationIntent: GOLDEN_SEAM_INTENT,
    candidateIndices: GOLDEN_FULL_INDICES,
    candidatePositions: collapsed,
    uvSeamInput: { kind: "PROVEN", edges: GOLDEN_PROVEN_EDGES },
    materialBoundaryInput: { kind: "PROVEN", edges: GOLDEN_PROVEN_EDGES.slice(0, 3) },
    thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 1 },
    ...overrides,
  });
}

/** The same grid, no collapse: positions unchanged, full topology. */
function intactInput(overrides: Partial<GeometryCandidatePreservationEvaluationInput> = {}): GeometryCandidatePreservationEvaluationInput {
  return goldenBaseInput({
    preservationIntent: GOLDEN_SEAM_INTENT,
    candidateIndices: GOLDEN_FULL_INDICES,
    uvSeamInput: { kind: "PROVEN", edges: GOLDEN_PROVEN_EDGES },
    materialBoundaryInput: { kind: "PROVEN", edges: GOLDEN_PROVEN_EDGES.slice(0, 3) },
    thinPartPolicy: { thinRegionMaxDistancePixels: 1, minimumLostThinPixelsToFlag: 1 },
    ...overrides,
  });
}

function codes(evaluation: GeometryCandidatePreservationEvaluation): readonly string[] {
  return evaluation.diagnostics.map((reason) => reason.code);
}

function measurement(introducedZeroAreaTriangleCount: number, introducedCollapsedEdgeCount: number): GeometryFinalIntegrityMeasurement {
  return {
    candidateTriangleCount: 8,
    preStage40ZeroAreaTriangleCount: 0,
    finalZeroAreaTriangleCount: introducedZeroAreaTriangleCount,
    introducedZeroAreaTriangleCount,
    introducedZeroAreaTriangleLocations: [],
    preStage40CollapsedEdgeCount: 0,
    finalCollapsedEdgeCount: introducedCollapsedEdgeCount,
    introducedCollapsedEdgeCount,
    introducedCollapsedEdgeLocations: [],
  };
}

/** A gate input with every legacy evidence category genuinely not applicable -- only the additive evidence a test supplies can act. */
function gateInput(gatePolicy: GeometryPreservationGatePolicy, additive: Partial<EvaluatePreservationGateInput> = {}): EvaluatePreservationGateInput {
  return {
    silhouette: { perView: [], worstMeasuredView: undefined, meanXorOverUnionOfMeasuredViews: undefined },
    thinParts: [],
    uvSeamsMissingCount: notApplicable("test"),
    materialBoundariesMissingCount: notApplicable("test"),
    gatePolicy,
    ...additive,
  };
}

// ---------------------------------------------------------------------------
// GX1-GX3: the v2 -> v3 transition, vocabulary, constants.
// ---------------------------------------------------------------------------

interface GoldenFile {
  readonly capturedFromEvaluator: string;
  readonly capturedFromEvaluationVersion: string;
  readonly cases: Readonly<Record<string, { readonly description: string; readonly projected: unknown }>>;
}
const GOLDEN = JSON.parse(readFileSync(fileURLToPath(new URL("./geometry-preservation-evaluator-v2.golden.json", import.meta.url)), "utf8")) as GoldenFile;

void test("GX1: the v3 evaluator reproduces every measured value, diagnostic and gate status the v2 evaluator produced for the same legacy-policy recipes (structured differential, no string matching)", () => {
  assert.equal(GOLDEN.capturedFromEvaluator, "geometry-preservation-evaluator-v2", "the golden must have been captured from the pre-RSP-6G-C evaluator");
  assert.equal(GOLDEN.capturedFromEvaluationVersion, "rsp6e.geometryCandidatePreservationEvaluation.v1");
  assert.deepEqual(Object.keys(GOLDEN.cases).sort(), GOLDEN_EVALUATION_CASES.map((goldenCase) => goldenCase.id).sort(), "every fixture has a captured golden entry and vice versa");
  for (const goldenCase of GOLDEN_EVALUATION_CASES) {
    assert.deepEqual(evaluateGoldenCase(goldenCase), GOLDEN.cases[goldenCase.id]?.projected, `${goldenCase.id} (${goldenCase.description}) must be unchanged under v3`);
  }
});

void test("GX2: the golden covers the gate outcomes the extension must not disturb (READY, READY_WITH_WARNINGS, REVIEW_REQUIRED, UNSAFE_TO_AUTO_TRANSLATE, BLOCKED)", () => {
  const statuses = new Set(
    GOLDEN_EVALUATION_CASES.map((goldenCase) => (evaluateGoldenCase(goldenCase) as { readonly evaluation: { readonly overallStatus: string } }).evaluation.overallStatus),
  );
  for (const status of GEOMETRY_PRESERVATION_GATE_STATUSES) {
    assert.ok(statuses.has(status), `the golden differential must exercise ${status}`);
  }
});

void test("GX3: the evaluator/evaluation-shape versions moved exactly once (v2 -> v3, .v1 -> .v2) and the gate-status vocabulary is unchanged", () => {
  assert.equal(RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, "geometry-preservation-evaluator-v3");
  assert.equal(GEOMETRY_PRESERVATION_EVALUATION_VERSION, "rsp6e.geometryCandidatePreservationEvaluation.v2");
  assert.deepEqual([...GEOMETRY_PRESERVATION_GATE_STATUSES], ["READY", "READY_WITH_WARNINGS", "REVIEW_REQUIRED", "UNSAFE_TO_AUTO_TRANSLATE", "BLOCKED"]);
  const evaluation = evaluate(goldenBaseInput());
  assert.equal(evaluation.version, GEOMETRY_PRESERVATION_EVALUATION_VERSION);
  assert.equal(evaluation.evaluator.implementationVersion, RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION);
});

void test("GX4: coverage kinds are a closed canonical list with exactly one distinct gate-policy key per kind", () => {
  assert.deepEqual(
    [...GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS],
    [
      "SILHOUETTE_XOR_OVER_UNION",
      "LOST_SILHOUETTE_RATIO",
      "THIN_REGION_COMPONENTS",
      "MISSING_UV_SEAM_EDGES",
      "MISSING_MATERIAL_BOUNDARY_EDGES",
      "INTRODUCED_DEGENERACY",
      "COLLAPSED_PROTECTED_EDGES",
      "NORMAL_QUANTIZATION_DEVIATION",
      "INTRODUCED_UV_DEGENERACY",
    ],
  );
  const keys = GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.map((kind) => GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind]);
  assert.equal(new Set(keys).size, GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.length, "one key per kind, no key shared");
  assert.ok(!(keys as readonly string[]).includes("incompleteEvidenceAction"));
});

// ---------------------------------------------------------------------------
// GX5-GX7: policy validation of the four additive keys.
// ---------------------------------------------------------------------------

void test("GX5: findGatePolicyInvalidity accepts well-formed additive constraints and rejects malformed limits/dispositions with no coercion", () => {
  assert.equal(
    findGatePolicyInvalidity({
      maximumIntroducedDegeneracy: { limit: 0, onViolation: "REVIEW_REQUIRED" },
      maximumCollapsedRetainedProtectedEdges: { limit: 3, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" },
      maximumNormalQuantizationAngularDeviationRadians: { limit: Math.PI, onViolation: "WARN" },
      maximumIntroducedUvDegenerateTriangles: { limit: 0, onViolation: "BLOCKED" },
      incompleteEvidenceAction: "REVIEW_REQUIRED",
    }),
    undefined,
  );
  for (const key of ["maximumIntroducedDegeneracy", "maximumCollapsedRetainedProtectedEdges", "maximumIntroducedUvDegenerateTriangles"] as const) {
    assert.notEqual(findGatePolicyInvalidity({ [key]: { limit: -1, onViolation: "BLOCKED" } }), undefined, `${key}: negative limit`);
    assert.notEqual(findGatePolicyInvalidity({ [key]: { limit: 1.5, onViolation: "BLOCKED" } }), undefined, `${key}: fractional limit`);
    assert.notEqual(findGatePolicyInvalidity({ [key]: { limit: Number.NaN, onViolation: "BLOCKED" } }), undefined, `${key}: NaN limit`);
    assert.notEqual(findGatePolicyInvalidity({ [key]: { limit: 0, onViolation: "NOT_A_DISPOSITION" } }), undefined, `${key}: unknown disposition`);
  }
  for (const badLimit of [-0.001, Math.PI + 0.001, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.notEqual(
      findGatePolicyInvalidity({ maximumNormalQuantizationAngularDeviationRadians: { limit: badLimit, onViolation: "BLOCKED" } }),
      undefined,
      `NORMAL deviation limit ${String(badLimit)} must be rejected`,
    );
  }
});

void test("GX6: NORMAL-deviation and UV-degeneracy constraints are semantically invalid unless the matching quantization was requested; the legacy four-argument call means 'none requested'", () => {
  const normalPolicy: GeometryPreservationGatePolicy = {
    maximumNormalQuantizationAngularDeviationRadians: { limit: TEST_ONLY_NORMAL_LIMIT_RADIANS, onViolation: "REVIEW_REQUIRED" },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  };
  const uvPolicy: GeometryPreservationGatePolicy = {
    maximumIntroducedUvDegenerateTriangles: { limit: 0, onViolation: "REVIEW_REQUIRED" },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  };
  assert.notEqual(findGatePolicySemanticInvalidity(normalPolicy, 1, false, false), undefined, "legacy four-argument call: NORMAL not requested");
  assert.notEqual(findGatePolicySemanticInvalidity(normalPolicy, 1, false, false, { normal: false, texcoord: true }), undefined);
  assert.equal(findGatePolicySemanticInvalidity(normalPolicy, 1, false, false, { normal: true, texcoord: false }), undefined);
  assert.notEqual(findGatePolicySemanticInvalidity(uvPolicy, 1, false, false), undefined, "legacy four-argument call: TEXCOORD not requested");
  assert.notEqual(findGatePolicySemanticInvalidity(uvPolicy, 1, false, false, { normal: true, texcoord: false }), undefined);
  assert.equal(findGatePolicySemanticInvalidity(uvPolicy, 1, false, false, { normal: false, texcoord: true }), undefined);
  // The degeneracy and collapsed-edge constraints have no precondition beyond the incompleteEvidenceAction rule.
  assert.equal(
    findGatePolicySemanticInvalidity({ maximumIntroducedDegeneracy: { limit: 0, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" }, 0, false, false),
    undefined,
  );
  assert.equal(
    findGatePolicySemanticInvalidity({ maximumCollapsedRetainedProtectedEdges: { limit: 0, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" }, 0, false, false),
    undefined,
  );
});

void test("GX7: every additive constraint, like every legacy one, requires an explicit incompleteEvidenceAction (omission never silently means IGNORE)", () => {
  const requested = { normal: true, texcoord: true } as const;
  for (const policy of [
    { maximumIntroducedDegeneracy: { limit: 0, onViolation: "BLOCKED" } },
    { maximumCollapsedRetainedProtectedEdges: { limit: 0, onViolation: "BLOCKED" } },
    { maximumNormalQuantizationAngularDeviationRadians: { limit: 0.1, onViolation: "BLOCKED" } },
    { maximumIntroducedUvDegenerateTriangles: { limit: 0, onViolation: "BLOCKED" } },
  ] as readonly GeometryPreservationGatePolicy[]) {
    assert.notEqual(findGatePolicySemanticInvalidity(policy, 1, true, true, requested), undefined, JSON.stringify(policy));
    assert.equal(findGatePolicySemanticInvalidity({ ...policy, incompleteEvidenceAction: "IGNORE" }, 1, true, true, requested), undefined);
  }
  assert.equal(findGatePolicySemanticInvalidity({}, 0, false, false), undefined, "an unconstrained {} policy stays valid without the action (legacy)");
});

// ---------------------------------------------------------------------------
// GX8-GX13: the four additive constraints.
// ---------------------------------------------------------------------------

const NOT_APPLICABLE_EDGES_INPUT = { kind: "NOT_APPLICABLE", reason: "test: nothing to prove" } as const;

void test("GX8: introduced-degeneracy constraint -- absent key changes nothing, at/below limit passes, above limit fires both counts in order, pre-existing degeneracy is never counted", () => {
  const withoutConstraint = evaluate(collapsedInput({ gatePolicy: {} }));
  assert.equal(withoutConstraint.overallStatus, "READY", "an absent key keeps the legacy reading: introduced degeneracy is measured but unconstrained");
  assert.equal(withoutConstraint.finalGeometryDegeneracy.completeness, "MEASURED");
  assert.deepEqual(codes(withoutConstraint), []);

  const zeroLimit = evaluate(collapsedInput({ gatePolicy: { maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "IGNORE" } }));
  assert.equal(zeroLimit.overallStatus, "REVIEW_REQUIRED");
  assert.deepEqual(codes(zeroLimit), ["INTRODUCED_ZERO_AREA_TRIANGLES_EXCEEDED", "INTRODUCED_COLLAPSED_EDGES_EXCEEDED"]);

  const atLimit = evaluate(collapsedInput({ gatePolicy: { maximumIntroducedDegeneracy: { limit: TEST_ONLY_COUNT_LIMIT_ONE, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "IGNORE" } }));
  assert.equal(atLimit.overallStatus, "READY", "exactly at the limit is not a violation (1 zero-area triangle, 1 collapsed edge)");
  assert.deepEqual(codes(atLimit), []);

  const blocked = evaluate(collapsedInput({ gatePolicy: { maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" } }));
  assert.equal(blocked.overallStatus, "BLOCKED", "the resolved onViolation disposition is used verbatim");

  const intact = evaluate(intactInput({ gatePolicy: { maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" } }));
  assert.equal(intact.overallStatus, "READY", "no introduced degeneracy without a position change");

  const preexisting = Float32Array.from(GOLDEN_POSITIONS);
  preexisting.set([0, 0, 0], 3);
  const notIntroduced = evaluate(
    intactInput({
      preparedPositions: preexisting,
      candidatePositions: Float32Array.from(preexisting),
      gatePolicy: { maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" },
    }),
  );
  assert.equal(notIntroduced.overallStatus, "READY", "degeneracy the prepared/Stage-30 geometry already had is never charged to Stage 40");
  const evidence = notIntroduced.finalGeometryDegeneracy;
  assert.equal(evidence.completeness, "MEASURED");
  if (evidence.completeness === "MEASURED") {
    assert.equal(evidence.value.finalZeroAreaTriangleCount, 1);
    assert.equal(evidence.value.introducedZeroAreaTriangleCount, 0);
  }
});

void test("GX9: introduced-degeneracy evidence that is not measured follows incompleteEvidenceAction -- never a silent pass (absent evidence reads UNAVAILABLE)", () => {
  const policy = (action: NonNullable<GeometryPreservationGatePolicy["incompleteEvidenceAction"]>): GeometryPreservationGatePolicy => ({
    maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" },
    incompleteEvidenceAction: action,
  });
  const skipped = evaluatePreservationGate(gateInput(policy("UNSAFE_TO_AUTO_TRANSLATE"), { finalGeometryDegeneracy: skippedResourceLimit("test: over the triangle budget") }));
  assert.equal(skipped.overallStatus, "UNSAFE_TO_AUTO_TRANSLATE");
  assert.deepEqual(skipped.reasons.map((reason) => reason.code), ["INTRODUCED_DEGENERACY_EVIDENCE_INCOMPLETE"]);

  const absent = evaluatePreservationGate(gateInput(policy("REVIEW_REQUIRED")));
  assert.equal(absent.overallStatus, "REVIEW_REQUIRED", "evidence the caller never supplied is UNAVAILABLE, not zero");
  assert.deepEqual(absent.reasons.map((reason) => reason.code), ["INTRODUCED_DEGENERACY_EVIDENCE_INCOMPLETE"]);

  const ignored = evaluatePreservationGate(gateInput(policy("IGNORE"), { finalGeometryDegeneracy: skippedResourceLimit("test") }));
  assert.equal(ignored.overallStatus, "READY");
  assert.deepEqual(ignored.reasons, []);

  const measuredClean = evaluatePreservationGate(gateInput(policy("REVIEW_REQUIRED"), { finalGeometryDegeneracy: measured(measurement(0, 0)) }));
  assert.equal(measuredClean.overallStatus, "READY");
  const measuredOnlyEdges = evaluatePreservationGate(gateInput(policy("REVIEW_REQUIRED"), { finalGeometryDegeneracy: measured(measurement(0, 2)) }));
  assert.deepEqual(measuredOnlyEdges.reasons.map((reason) => reason.code), ["INTRODUCED_COLLAPSED_EDGES_EXCEEDED"], "each count is checked independently against the one limit");
});

void test("GX10: retained-but-collapsed protected edges are distinct from missing ones -- summed across UV-seam and material-boundary, at/below limit passes, unmeasured category is incomplete", () => {
  const constraint = (limit: number): GeometryPreservationGatePolicy => ({
    maximumMissingUvSeamEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" },
    maximumMissingMaterialBoundaryEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" },
    maximumCollapsedRetainedProtectedEdges: { limit, onViolation: "REVIEW_REQUIRED" },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  });
  const collapsed = evaluate(collapsedInput({ gatePolicy: constraint(TEST_ONLY_ZERO_LIMIT) }));
  assert.equal(collapsed.overallStatus, "REVIEW_REQUIRED", "the missing-edge constraints (BLOCKED) do not fire: the edge is retained, not missing");
  assert.deepEqual(codes(collapsed), ["COLLAPSED_RETAINED_PROTECTED_EDGES_EXCEEDED"]);
  assert.equal(collapsed.uvSeams.completeness, "MEASURED");
  if (collapsed.uvSeams.completeness === "MEASURED") {
    assert.equal(collapsed.uvSeams.value.candidateMissingProtectedEdgeCount, 0);
    assert.equal(collapsed.uvSeams.value.candidateGeometricallyCollapsedRetainedEdgeCount, 1);
  }

  assert.deepEqual(codes(evaluate(collapsedInput({ gatePolicy: constraint(1) }))), ["COLLAPSED_RETAINED_PROTECTED_EDGES_EXCEEDED"], "1 UV-seam + 1 material-boundary = 2 exceeds a limit of 1");
  assert.deepEqual(codes(evaluate(collapsedInput({ gatePolicy: constraint(2) }))), [], "exactly at the limit (2) is not a violation");

  const uvOnly = evaluate(collapsedInput({ materialBoundaryInput: NOT_APPLICABLE_EDGES_INPUT, gatePolicy: constraint(TEST_ONLY_ZERO_LIMIT) }));
  assert.deepEqual(codes(uvOnly), ["COLLAPSED_RETAINED_PROTECTED_EDGES_EXCEEDED"], "one applicable category is enough");

  const notHarmed = evaluate(intactInput({ gatePolicy: constraint(TEST_ONLY_ZERO_LIMIT) }));
  assert.equal(notHarmed.overallStatus, "READY");

  const partiallyUnmeasured = evaluate(
    collapsedInput({
      uvSeamInput: { kind: "UNAVAILABLE", reason: "test: no usable UV channel" },
      gatePolicy: { maximumCollapsedRetainedProtectedEdges: { limit: 5, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "UNSAFE_TO_AUTO_TRANSLATE" },
    }),
  );
  assert.equal(partiallyUnmeasured.overallStatus, "UNSAFE_TO_AUTO_TRANSLATE", "a measured material category never hides the unmeasured UV-seam category");
  assert.deepEqual(codes(partiallyUnmeasured), ["COLLAPSED_PROTECTED_EDGE_EVIDENCE_INCOMPLETE"]);
});

void test("GX11: with no protected category applicable the collapsed-edge constraint reads complete (NOT_APPLICABLE), never as missing evidence", () => {
  const evaluation = evaluate(
    collapsedInput({
      preservationIntent: { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: false, attributeWeights: [], fallback: "NONE" },
      uvSeamInput: NOT_APPLICABLE_EDGES_INPUT,
      materialBoundaryInput: NOT_APPLICABLE_EDGES_INPUT,
      gatePolicy: { maximumCollapsedRetainedProtectedEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" }, incompleteEvidenceAction: "BLOCKED" },
    }),
  );
  assert.equal(evaluation.overallStatus, "READY");
  assert.deepEqual(evaluation.gateCoverage, {
    configuredKinds: ["COLLAPSED_PROTECTED_EDGES"],
    evaluatedKinds: ["COLLAPSED_PROTECTED_EDGES"],
    unmeasuredKinds: [],
    isEmpty: false,
  });
});

void test("GX12: NORMAL-quantization deviation constraint -- needs a requested NORMAL quantization, at/below limit passes, above fires, UNAVAILABLE follows the action, metrics pass through unchanged", () => {
  const policy = (onViolation: "REVIEW_REQUIRED" | "BLOCKED" = "REVIEW_REQUIRED"): GeometryPreservationGatePolicy => ({
    maximumNormalQuantizationAngularDeviationRadians: { limit: TEST_ONLY_NORMAL_LIMIT_RADIANS, onViolation },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  });
  invalidReason(intactInput({ gatePolicy: policy() }));
  invalidReason(intactInput({ gatePolicy: policy(), attributeQuantizationEvidence: attributeEvidence(NORMAL_NOT_REQUESTED, TEXCOORD_NOT_REQUESTED) }));

  const over = normalMetrics(0.03);
  const exceeded = evaluate(intactInput({ gatePolicy: policy("BLOCKED"), attributeQuantizationEvidence: attributeEvidence({ kind: "MEASURED", metrics: over }, TEXCOORD_NOT_REQUESTED) }));
  assert.equal(exceeded.overallStatus, "BLOCKED");
  assert.deepEqual(codes(exceeded), ["NORMAL_QUANTIZATION_DEVIATION_EXCEEDED"]);
  assert.deepEqual(exceeded.attributeQuantization.normal, measured(over), "the B2 metrics are reported unchanged");
  assert.equal(exceeded.attributeQuantization.texcoord.completeness, "NOT_APPLICABLE");

  const atLimit = evaluate(
    intactInput({ gatePolicy: policy(), attributeQuantizationEvidence: attributeEvidence({ kind: "MEASURED", metrics: normalMetrics(TEST_ONLY_NORMAL_LIMIT_RADIANS) }, TEXCOORD_NOT_REQUESTED) }),
  );
  assert.equal(atLimit.overallStatus, "READY", "exactly at the limit is not a violation");
  assert.deepEqual(atLimit.gateCoverage.evaluatedKinds, ["NORMAL_QUANTIZATION_DEVIATION"]);

  const unavailableNormal = evaluate(
    intactInput({ gatePolicy: policy(), attributeQuantizationEvidence: attributeEvidence({ kind: "UNAVAILABLE", reason: "test: attribute stage not generated" }, TEXCOORD_NOT_REQUESTED) }),
  );
  assert.equal(unavailableNormal.overallStatus, "REVIEW_REQUIRED");
  assert.deepEqual(codes(unavailableNormal), ["NORMAL_QUANTIZATION_EVIDENCE_INCOMPLETE"]);
  assert.deepEqual(unavailableNormal.gateCoverage.unmeasuredKinds, ["NORMAL_QUANTIZATION_DEVIATION"]);
  assert.equal(unavailableNormal.attributeQuantization.normal.completeness, "UNAVAILABLE");
});

void test("GX13: introduced-UV-degeneracy constraint -- summed over quantized sets, needs a requested TEXCOORD quantization, at/below limit passes, UNAVAILABLE follows the action", () => {
  const policy: GeometryPreservationGatePolicy = {
    maximumIntroducedUvDegenerateTriangles: { limit: 2, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  };
  invalidReason(intactInput({ gatePolicy: policy }));
  invalidReason(intactInput({ gatePolicy: policy, attributeQuantizationEvidence: attributeEvidence({ kind: "MEASURED", metrics: normalMetrics(0) }, TEXCOORD_NOT_REQUESTED) }));

  const sets = [texcoordMetrics(0, 2), texcoordMetrics(1, 1)];
  const exceeded = evaluate(intactInput({ gatePolicy: policy, attributeQuantizationEvidence: attributeEvidence(NORMAL_NOT_REQUESTED, { kind: "MEASURED", sets }) }));
  assert.equal(exceeded.overallStatus, "UNSAFE_TO_AUTO_TRANSLATE", "2 + 1 introduced UV-degenerate triangles exceed the limit of 2");
  assert.deepEqual(codes(exceeded), ["INTRODUCED_UV_DEGENERACY_EXCEEDED"]);
  assert.deepEqual(exceeded.attributeQuantization.texcoord, measured(sets));

  const atLimit = evaluate(
    intactInput({ gatePolicy: policy, attributeQuantizationEvidence: attributeEvidence(NORMAL_NOT_REQUESTED, { kind: "MEASURED", sets: [texcoordMetrics(0, 1), texcoordMetrics(1, 1)] }) }),
  );
  assert.equal(atLimit.overallStatus, "READY", "exactly at the limit (1 + 1) is not a violation");

  const noSets = evaluate(intactInput({ gatePolicy: policy, attributeQuantizationEvidence: attributeEvidence(NORMAL_NOT_REQUESTED, { kind: "MEASURED", sets: [] }) }));
  assert.equal(noSets.overallStatus, "READY");

  const unavailableUv = evaluate(
    intactInput({ gatePolicy: policy, attributeQuantizationEvidence: attributeEvidence(NORMAL_NOT_REQUESTED, { kind: "UNAVAILABLE", reason: "test: attribute stage not generated" }) }),
  );
  assert.equal(unavailableUv.overallStatus, "REVIEW_REQUIRED");
  assert.deepEqual(codes(unavailableUv), ["UV_QUANTIZATION_EVIDENCE_INCOMPLETE"]);
  assert.deepEqual(unavailableUv.gateCoverage.unmeasuredKinds, ["INTRODUCED_UV_DEGENERACY"]);
});

void test("GX14: additive reasons are appended in one fixed order, the strongest disposition wins, and the whole evaluation is deterministic", () => {
  const evidence = attributeEvidence({ kind: "MEASURED", metrics: normalMetrics(0.5) }, { kind: "MEASURED", sets: [texcoordMetrics(0, 1)] });
  const policy = (normalDisposition: "BLOCKED" | "WARN"): GeometryPreservationGatePolicy => ({
    // Deliberately written in reverse of the canonical order: reason order never follows object-key order.
    maximumIntroducedUvDegenerateTriangles: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" },
    maximumNormalQuantizationAngularDeviationRadians: { limit: TEST_ONLY_NORMAL_LIMIT_RADIANS, onViolation: normalDisposition },
    maximumCollapsedRetainedProtectedEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "UNSAFE_TO_AUTO_TRANSLATE" },
    maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  });
  const expectedOrder = [
    "INTRODUCED_ZERO_AREA_TRIANGLES_EXCEEDED",
    "INTRODUCED_COLLAPSED_EDGES_EXCEEDED",
    "COLLAPSED_RETAINED_PROTECTED_EDGES_EXCEEDED",
    "NORMAL_QUANTIZATION_DEVIATION_EXCEEDED",
    "INTRODUCED_UV_DEGENERACY_EXCEEDED",
  ];
  const blocked = evaluate(collapsedInput({ gatePolicy: policy("BLOCKED"), attributeQuantizationEvidence: evidence }));
  assert.deepEqual(codes(blocked), expectedOrder);
  assert.equal(blocked.overallStatus, "BLOCKED");
  const warned = evaluate(collapsedInput({ gatePolicy: policy("WARN"), attributeQuantizationEvidence: evidence }));
  assert.deepEqual(codes(warned), expectedOrder);
  assert.equal(warned.overallStatus, "UNSAFE_TO_AUTO_TRANSLATE", "a later WARN never weakens an earlier stronger reason");
  assert.deepEqual(evaluate(collapsedInput({ gatePolicy: policy("BLOCKED"), attributeQuantizationEvidence: evidence })), blocked, "identical inputs give an identical evaluation");

  // A legacy reason keeps its place ahead of every additive one.
  const withLegacy = evaluate(
    collapsedInput({
      candidateIndices: Uint32Array.from([0, 1, 4]),
      gatePolicy: { ...policy("WARN"), maximumMissingUvSeamEdges: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "BLOCKED" } },
      attributeQuantizationEvidence: evidence,
    }),
  );
  const order = codes(withLegacy);
  assert.equal(order[0], "UV_SEAM_EDGES_MISSING", "the legacy reason comes first");
  assert.deepEqual(order.slice(1).filter((code) => expectedOrder.includes(code)), expectedOrder.filter((code) => order.includes(code)));
});

// ---------------------------------------------------------------------------
// GX15-GX20: gateCoverage.
// ---------------------------------------------------------------------------

function assertCoverageInvariants(evaluation: GeometryCandidatePreservationEvaluation): void {
  const { configuredKinds, evaluatedKinds, unmeasuredKinds, isEmpty } = evaluation.gateCoverage;
  assert.equal(isEmpty, configuredKinds.length === 0);
  assert.deepEqual(
    GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => evaluatedKinds.includes(kind) || unmeasuredKinds.includes(kind)),
    [...configuredKinds],
    "evaluated and unmeasured together are exactly the configured kinds, in canonical order",
  );
  assert.ok(!evaluatedKinds.some((kind) => unmeasuredKinds.includes(kind)), "evaluated and unmeasured are disjoint");
  for (const list of [configuredKinds, evaluatedKinds, unmeasuredKinds]) {
    assert.deepEqual(
      GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => list.includes(kind)),
      [...list],
      "every list is in canonical order",
    );
  }
}

/** The status recomputed from the reasons alone (strongest disposition wins) -- independent of anything coverage says. */
function statusFromReasons(evaluation: GeometryCandidatePreservationEvaluation): string {
  const dispositions = new Set(evaluation.diagnostics.map((reason) => reason.disposition));
  for (const disposition of ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED"] as const) {
    if (dispositions.has(disposition)) {
      return disposition;
    }
  }
  return dispositions.has("WARN") ? "READY_WITH_WARNINGS" : "READY";
}

const FULL_BASE_KINDS = [
  "SILHOUETTE_XOR_OVER_UNION",
  "LOST_SILHOUETTE_RATIO",
  "THIN_REGION_COMPONENTS",
  "MISSING_UV_SEAM_EDGES",
  "MISSING_MATERIAL_BOUNDARY_EDGES",
  "INTRODUCED_DEGENERACY",
  "COLLAPSED_PROTECTED_EDGES",
] as const;

void test("GX15: gateCoverage -- an empty legacy policy, an action-only policy, and a partial legacy policy report exactly what they configure", () => {
  const empty = evaluate(goldenBaseInput());
  assert.deepEqual(empty.gateCoverage, { configuredKinds: [], evaluatedKinds: [], unmeasuredKinds: [], isEmpty: true });
  assert.equal(empty.overallStatus, "READY", "READY with isEmpty coverage is exactly the ungated reading the disposition layer must not trust");

  const actionOnly = evaluate(goldenBaseInput({ gatePolicy: { incompleteEvidenceAction: "REVIEW_REQUIRED" } }));
  assert.equal(actionOnly.gateCoverage.isEmpty, true);

  const partial = evaluate(goldenBaseInput({ gatePolicy: { maxSilhouetteXorOverUnion: { limit: TEST_ONLY_RATIO_LIMIT, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "REVIEW_REQUIRED" } }));
  assert.deepEqual(partial.gateCoverage, {
    configuredKinds: ["SILHOUETTE_XOR_OVER_UNION"],
    evaluatedKinds: ["SILHOUETTE_XOR_OVER_UNION"],
    unmeasuredKinds: [],
    isEmpty: false,
  });
  for (const evaluation of [empty, actionOnly, partial]) {
    assertCoverageInvariants(evaluation);
  }
});

void test("GX16: gateCoverage -- the full topology/position policy configures all seven base kinds in canonical order regardless of object-key order, all measured", () => {
  const reversed = Object.fromEntries(Object.entries(TEST_ONLY_FULL_BASE_POLICY).reverse()) as GeometryPreservationGatePolicy;
  for (const gatePolicy of [TEST_ONLY_FULL_BASE_POLICY, reversed]) {
    const evaluation = evaluate(intactInput({ gatePolicy }));
    assert.deepEqual(evaluation.gateCoverage.configuredKinds, [...FULL_BASE_KINDS]);
    assert.deepEqual(evaluation.gateCoverage.evaluatedKinds, [...FULL_BASE_KINDS]);
    assert.deepEqual(evaluation.gateCoverage.unmeasuredKinds, []);
    assert.equal(evaluation.gateCoverage.isEmpty, false);
    assert.equal(evaluation.overallStatus, "READY");
    assertCoverageInvariants(evaluation);
  }
});

void test("GX17: gateCoverage -- the NORMAL and introduced-UV kinds appear only when their constraint is configured, after the seven base kinds, in canonical order", () => {
  const normalEvidence = { kind: "MEASURED", metrics: normalMetrics(0.001) } as const;
  const uvEvidence = { kind: "MEASURED", sets: [texcoordMetrics(0, 0)] } as const;
  const normalConstraint = { maximumNormalQuantizationAngularDeviationRadians: { limit: TEST_ONLY_NORMAL_LIMIT_RADIANS, onViolation: "REVIEW_REQUIRED" } } as const;
  const uvConstraint = { maximumIntroducedUvDegenerateTriangles: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" } } as const;

  const baseOnly = evaluate(intactInput({ gatePolicy: TEST_ONLY_FULL_BASE_POLICY, attributeQuantizationEvidence: attributeEvidence(normalEvidence, uvEvidence) }));
  assert.deepEqual(baseOnly.gateCoverage.configuredKinds, [...FULL_BASE_KINDS], "measured attribute evidence alone configures nothing");

  const withNormal = evaluate(intactInput({ gatePolicy: { ...TEST_ONLY_FULL_BASE_POLICY, ...normalConstraint }, attributeQuantizationEvidence: attributeEvidence(normalEvidence, TEXCOORD_NOT_REQUESTED) }));
  assert.deepEqual(withNormal.gateCoverage.configuredKinds, [...FULL_BASE_KINDS, "NORMAL_QUANTIZATION_DEVIATION"]);
  assert.deepEqual(withNormal.gateCoverage.unmeasuredKinds, []);

  const withUv = evaluate(intactInput({ gatePolicy: { ...uvConstraint, ...TEST_ONLY_FULL_BASE_POLICY }, attributeQuantizationEvidence: attributeEvidence(NORMAL_NOT_REQUESTED, uvEvidence) }));
  assert.deepEqual(withUv.gateCoverage.configuredKinds, [...FULL_BASE_KINDS, "INTRODUCED_UV_DEGENERACY"]);

  const withBoth = evaluate(intactInput({ gatePolicy: { ...uvConstraint, ...normalConstraint, ...TEST_ONLY_FULL_BASE_POLICY }, attributeQuantizationEvidence: attributeEvidence(normalEvidence, uvEvidence) }));
  assert.deepEqual(withBoth.gateCoverage.configuredKinds, [...FULL_BASE_KINDS, "NORMAL_QUANTIZATION_DEVIATION", "INTRODUCED_UV_DEGENERACY"]);
  assert.deepEqual(withBoth.gateCoverage.evaluatedKinds, withBoth.gateCoverage.configuredKinds);
  assert.equal(withBoth.overallStatus, "READY");
  for (const evaluation of [baseOnly, withNormal, withUv, withBoth]) {
    assertCoverageInvariants(evaluation);
  }
});

void test("GX18: gateCoverage tracks unmeasured kinds -- an unrenderable view, an unavailable UV-seam category and unavailable attribute evidence each move exactly the kinds they affect", () => {
  const unrenderableView = evaluate(intactInput({ referenceViews: [GOLDEN_VIEW_FRONT, GOLDEN_VIEW_UNRENDERABLE], gatePolicy: TEST_ONLY_FULL_BASE_POLICY }));
  assert.deepEqual(unrenderableView.gateCoverage.unmeasuredKinds, ["SILHOUETTE_XOR_OVER_UNION", "LOST_SILHOUETTE_RATIO", "THIN_REGION_COMPONENTS"]);
  assert.deepEqual(unrenderableView.gateCoverage.evaluatedKinds, ["MISSING_UV_SEAM_EDGES", "MISSING_MATERIAL_BOUNDARY_EDGES", "INTRODUCED_DEGENERACY", "COLLAPSED_PROTECTED_EDGES"]);
  assert.equal(unrenderableView.overallStatus, "REVIEW_REQUIRED", "the review-class incompleteEvidenceAction reads the unmeasured kinds");

  const seamUnavailable = evaluate(intactInput({ uvSeamInput: { kind: "UNAVAILABLE", reason: "test: no UV channel" }, gatePolicy: TEST_ONLY_FULL_BASE_POLICY }));
  assert.deepEqual(seamUnavailable.gateCoverage.unmeasuredKinds, ["MISSING_UV_SEAM_EDGES", "COLLAPSED_PROTECTED_EDGES"], "the UV-seam category feeds both the missing-edge and the collapsed-edge kind");

  const materialSkipped = evaluate(intactInput({ materialBoundaryInput: { kind: "SKIPPED_RESOURCE_LIMIT", reason: "test: over the edge budget" }, gatePolicy: TEST_ONLY_FULL_BASE_POLICY }));
  assert.deepEqual(materialSkipped.gateCoverage.unmeasuredKinds, ["MISSING_MATERIAL_BOUNDARY_EDGES", "COLLAPSED_PROTECTED_EDGES"]);

  const materialNotApplicable = evaluate(intactInput({ materialBoundaryInput: NOT_APPLICABLE_EDGES_INPUT, gatePolicy: TEST_ONLY_FULL_BASE_POLICY }));
  assert.deepEqual(materialNotApplicable.gateCoverage.unmeasuredKinds, [], "a genuinely NOT_APPLICABLE category is evaluated, never unmeasured");
  assert.deepEqual(materialNotApplicable.gateCoverage.evaluatedKinds, [...FULL_BASE_KINDS]);

  const attributesUnavailable = evaluate(
    intactInput({
      gatePolicy: {
        ...TEST_ONLY_FULL_BASE_POLICY,
        maximumNormalQuantizationAngularDeviationRadians: { limit: TEST_ONLY_NORMAL_LIMIT_RADIANS, onViolation: "REVIEW_REQUIRED" },
        maximumIntroducedUvDegenerateTriangles: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" },
      },
      attributeQuantizationEvidence: attributeEvidence({ kind: "UNAVAILABLE", reason: "test" }, { kind: "UNAVAILABLE", reason: "test" }),
    }),
  );
  assert.deepEqual(attributesUnavailable.gateCoverage.unmeasuredKinds, ["NORMAL_QUANTIZATION_DEVIATION", "INTRODUCED_UV_DEGENERACY"]);
  for (const evaluation of [unrenderableView, seamUnavailable, materialSkipped, materialNotApplicable, attributesUnavailable]) {
    assertCoverageInvariants(evaluation);
  }
});

void test("GX19: gateCoverage never changes gateStatus -- status follows the reasons alone, an unmeasured kind under IGNORE still reads READY, and the gate does not depend on the coverage function", () => {
  const ignoredUnmeasured = evaluate(
    goldenBaseInput({
      referenceViews: [GOLDEN_VIEW_FRONT, GOLDEN_VIEW_UNRENDERABLE],
      gatePolicy: { maxSilhouetteXorOverUnion: { limit: TEST_ONLY_RATIO_LIMIT, onViolation: "BLOCKED" }, incompleteEvidenceAction: "IGNORE" },
    }),
  );
  assert.equal(ignoredUnmeasured.overallStatus, "READY", "coverage records the gap; it does not turn it into a status");
  assert.deepEqual(ignoredUnmeasured.gateCoverage.unmeasuredKinds, ["SILHOUETTE_XOR_OVER_UNION"]);

  for (const goldenCase of GOLDEN_EVALUATION_CASES) {
    const evaluation = evaluate(goldenCase.build());
    assert.equal(evaluation.overallStatus, statusFromReasons(evaluation), `${goldenCase.id}: status is a function of the reasons only`);
    assertCoverageInvariants(evaluation);
  }

  // Purity: deriving coverage neither reads nor writes anything the gate uses.
  const input = gateInput(
    { maximumIntroducedDegeneracy: { limit: TEST_ONLY_ZERO_LIMIT, onViolation: "REVIEW_REQUIRED" }, incompleteEvidenceAction: "REVIEW_REQUIRED" },
    { finalGeometryDegeneracy: measured(measurement(1, 1)) },
  );
  const before = evaluatePreservationGate(input);
  deriveGeometryPreservationGateCoverage(input.gatePolicy, gateEvidenceCompletenessByKind(input));
  assert.deepEqual(evaluatePreservationGate(input), before);

  const gateSource = readFileSync(fileURLToPath(new URL("./geometry-preservation-gate.ts", import.meta.url)), "utf8");
  const coverageImports = gateSource.match(/^import[^;]*geometry-preservation-gate-coverage\.ts";/gm) ?? [];
  assert.ok(coverageImports.length > 0, "the gate module refers to the coverage module's types");
  assert.ok(
    coverageImports.every((statement) => statement.startsWith("import type")),
    "the gate module imports only TYPES from the coverage module -- it cannot call the coverage derivation",
  );
});

void test("GX20: aggregateEvidenceCompleteness keeps the pre-RSP-6G-C per-view truth table and gateEvidenceCompletenessByKind aggregates the two protected-edge categories with it", () => {
  assert.equal(aggregateEvidenceCompleteness([]), "NOT_APPLICABLE");
  assert.equal(aggregateEvidenceCompleteness(["MEASURED"]), "MEASURED");
  assert.equal(aggregateEvidenceCompleteness(["NOT_APPLICABLE", "NOT_APPLICABLE"]), "NOT_APPLICABLE");
  assert.equal(aggregateEvidenceCompleteness(["MEASURED", "NOT_APPLICABLE"]), "MEASURED");
  assert.equal(aggregateEvidenceCompleteness(["MEASURED", "UNAVAILABLE"]), "UNAVAILABLE", "one measured entry never makes an incomplete set complete");
  assert.equal(aggregateEvidenceCompleteness(["MEASURED", "SKIPPED_RESOURCE_LIMIT"]), "SKIPPED_RESOURCE_LIMIT");
  assert.equal(aggregateEvidenceCompleteness(["SKIPPED_RESOURCE_LIMIT", "UNAVAILABLE"]), "UNAVAILABLE", "UNAVAILABLE is the one stable label of a mixed set");

  const mixed = gateEvidenceCompletenessByKind(
    gateInput({}, { uvSeamsCollapsedRetainedCount: measured(1), materialBoundariesCollapsedRetainedCount: skippedResourceLimit("test") }),
  );
  assert.equal(mixed.COLLAPSED_PROTECTED_EDGES, "SKIPPED_RESOURCE_LIMIT");
  const absent = gateEvidenceCompletenessByKind(gateInput({}));
  for (const kind of ["INTRODUCED_DEGENERACY", "COLLAPSED_PROTECTED_EDGES", "NORMAL_QUANTIZATION_DEVIATION", "INTRODUCED_UV_DEGENERACY"] as const) {
    assert.equal(absent[kind], "UNAVAILABLE", `${kind}: evidence never supplied is UNAVAILABLE`);
  }
  const unavailableUv = gateEvidenceCompletenessByKind(gateInput({}, { uvSeamsCollapsedRetainedCount: unavailable("test"), materialBoundariesCollapsedRetainedCount: measured(0) }));
  assert.equal(unavailableUv.COLLAPSED_PROTECTED_EDGES, "UNAVAILABLE");
});

// ---------------------------------------------------------------------------
// GX21: attribute-quantization evidence input validation.
// ---------------------------------------------------------------------------

void test("GX21: malformed attribute-quantization evidence is INVALID_REQUEST before the gate reads it (a NaN figure could never read as a pass)", () => {
  const policy: GeometryPreservationGatePolicy = {
    maximumNormalQuantizationAngularDeviationRadians: { limit: TEST_ONLY_NORMAL_LIMIT_RADIANS, onViolation: "BLOCKED" },
    incompleteEvidenceAction: "REVIEW_REQUIRED",
  };
  const bad: readonly GeometryPreservationAttributeQuantizationEvidenceInput[] = [
    { normal: { kind: "MEASURED", metrics: normalMetrics(Number.NaN) }, texcoord: TEXCOORD_NOT_REQUESTED },
    { normal: { kind: "MEASURED", metrics: normalMetrics(-0.1) }, texcoord: TEXCOORD_NOT_REQUESTED },
    { normal: { kind: "NOT_A_KIND" } as unknown as GeometryPreservationAttributeQuantizationEvidenceInput["normal"], texcoord: TEXCOORD_NOT_REQUESTED },
    { normal: { kind: "UNAVAILABLE" } as unknown as GeometryPreservationAttributeQuantizationEvidenceInput["normal"], texcoord: TEXCOORD_NOT_REQUESTED },
    { normal: NORMAL_NOT_REQUESTED, texcoord: { kind: "MEASURED", sets: [texcoordMetrics(0, 1.5)] } },
    { normal: NORMAL_NOT_REQUESTED, texcoord: { kind: "MEASURED", sets: [texcoordMetrics(0, -1)] } },
    { normal: NORMAL_NOT_REQUESTED, texcoord: { kind: "MEASURED", sets: "nope" } as unknown as GeometryPreservationAttributeQuantizationEvidenceInput["texcoord"] },
    { normal: NORMAL_NOT_REQUESTED, texcoord: { kind: "NOT_A_KIND" } as unknown as GeometryPreservationAttributeQuantizationEvidenceInput["texcoord"] },
  ];
  for (const evidence of bad) {
    assert.notEqual(findAttributeQuantizationEvidenceInvalidity(evidence), undefined);
    invalidReason(intactInput({ gatePolicy: policy, attributeQuantizationEvidence: evidence }));
  }
  assert.equal(
    findAttributeQuantizationEvidenceInvalidity(attributeEvidence({ kind: "MEASURED", metrics: normalMetrics(0) }, { kind: "MEASURED", sets: [texcoordMetrics(0, 0), texcoordMetrics(1, 3)] })),
    undefined,
  );
  assert.equal(findAttributeQuantizationEvidenceInvalidity(attributeEvidence(NORMAL_NOT_REQUESTED, { kind: "UNAVAILABLE", reason: "test" })), undefined);
});

// ---------------------------------------------------------------------------
// GX22: the tier-intent snapshot must carry EVERY gate key.
// ---------------------------------------------------------------------------

void test("GX22: snapshotFrozenPreservationValidationPolicy carries every gate-policy key (all nine coverage kinds plus incompleteEvidenceAction) -- a key dropped by this key-by-key copy would leave a configured constraint silently unevaluated", () => {
  const everyKind: Record<string, { limit: number; onViolation: "BLOCKED" }> = {};
  for (const kind of GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS) {
    everyKind[GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind]] = { limit: 1, onViolation: "BLOCKED" };
  }
  // Keyed off the canonical kind->key map, so a FUTURE gate key added to the
  // coverage map without being added to the snapshot fails here by name.
  const gatePolicy = { ...everyKind, incompleteEvidenceAction: "REVIEW_REQUIRED" } as unknown as GeometryPreservationGatePolicy;
  assert.equal(findGatePolicyInvalidity(gatePolicy), undefined, "precondition: the all-keys policy is itself valid");

  const snapshot = snapshotFrozenPreservationValidationPolicy({ referenceViews: [GOLDEN_VIEW_FRONT], gatePolicy });
  assert.deepEqual(Object.keys(snapshot.gatePolicy).sort(), Object.keys(gatePolicy).sort());
  for (const kind of GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS) {
    const key = GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind];
    assert.deepEqual(snapshot.gatePolicy[key], { limit: 1, onViolation: "BLOCKED" }, `${kind} (${key}) must survive the snapshot`);
  }
  assert.equal(snapshot.gatePolicy.incompleteEvidenceAction, "REVIEW_REQUIRED");
  assert.ok(Object.isFrozen(snapshot.gatePolicy));
});
