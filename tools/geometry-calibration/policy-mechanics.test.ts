/**
 * Test category: the RSP-6G-C policy-mechanics evidence (`measure-policy-mechanics.ts`, CLI `--policy-mechanics`). The pure parts (limit profiles,
 * gap-probe materiality) run instantly; the evidence tests run the REAL built production path on real worker threads once (well under a minute for the
 * smoke profile on a developer machine), assert INVARIANTS (never exact float values, so the tests stay valid across hosts), and prove run-twice logical
 * equality. Every number the harness feeds the mechanics is TEST-ONLY; nothing here is a product default, a tier, a calibrated limit or a recommendation.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { geometry } from "./built-packages.ts";
import { sha256OfCanonicalJson } from "./canonical-json.ts";
import { POLICY_MECHANICS_EVIDENCE_VERSION, POLICY_MECHANICS_TEST_ONLY_STATEMENT } from "./harness-version.ts";
import { createHarnessRunner } from "./jobs.ts";
import { buildCorpusAsset, findCorpusEntry } from "./corpus.ts";
import { measurePolicyMechanics, POLICY_MECHANICS_RUN_ID, POLICY_MECHANICS_THIN_WIRE_UV_ASSET_ID, renderPolicyMechanicsMarkdown, thinWireWithUvAsset } from "./measure-policy-mechanics.ts";
import { ORIENTATION_SLIVER_EVIDENCE_VERSION, TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD, type OrientationFlipEvidence, type SliverSummary } from "./orientation-sliver.ts";
import {
  GAP_PROBE_PROFILE,
  TEST_ONLY_MATERIAL_FLIPPED_AREA_FRACTION,
  TEST_ONLY_MATERIAL_TRIANGLE_FRACTION,
  gapProbeObservation,
  type GateEvaluationEvidence,
  type GateCaseLogical,
  type PolicyMechanicsLogical,
  type TierOrientationSliverEvidence,
} from "./policy-mechanics-evidence.ts";
import { LIMIT_PROFILES, buildPolicyMechanicsGatePolicy, testOnlyGateConstraint } from "./policy-mechanics-recipes.ts";
import { buildPolicyMechanicsToolchain } from "./recipes.ts";
import { primitiveGeometryBuffers } from "./source-facts.ts";

async function measureOnce(): Promise<PolicyMechanicsLogical> {
  return measurePolicyMechanics({ runner: createHarnessRunner(), toolchain: buildPolicyMechanicsToolchain(), runId: POLICY_MECHANICS_RUN_ID, profile: "smoke" });
}

let evidence: Promise<PolicyMechanicsLogical> | undefined;
const sharedEvidence = (): Promise<PolicyMechanicsLogical> => {
  evidence ??= measureOnce();
  return evidence;
};

// ---------------------------------------------------------------------------
// Pure: limit profiles and the full-coverage policy assembly
// ---------------------------------------------------------------------------

void test("the three TEST-ONLY limit profiles are ordered LOOSE >= MODERATE >= STRICT for every gate kind, and the gap-probe profile has finite limits", () => {
  assert.deepEqual([...LIMIT_PROFILES], ["LOOSE", "MODERATE", "STRICT"]);
  assert.equal(GAP_PROBE_PROFILE, "MODERATE");
  for (const kind of geometry.GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS) {
    const loose = testOnlyGateConstraint(kind, "LOOSE").limit;
    const moderate = testOnlyGateConstraint(kind, "MODERATE").limit;
    const strict = testOnlyGateConstraint(kind, "STRICT").limit;
    assert.ok(loose >= moderate && moderate >= strict, `${kind}: ${String(loose)} >= ${String(moderate)} >= ${String(strict)}`);
    assert.ok(Number.isFinite(moderate) && moderate < 1_000_000, `${kind}: the MODERATE limit is finite and can actually be violated`);
    assert.equal(testOnlyGateConstraint(kind, "MODERATE").onViolation, "REVIEW_REQUIRED");
  }
});

const canonicalOrder = (kinds: readonly geometry.GeometryPreservationGateCoverageKind[]): readonly geometry.GeometryPreservationGateCoverageKind[] =>
  [...kinds].sort((a, b) => geometry.GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.indexOf(a) - geometry.GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.indexOf(b));

void test("the full-coverage gate policy is built by the REAL production builder: 7 required kinds without attribute quantization, 9 with NORMAL and TEXCOORD quantization", () => {
  for (const limitProfile of LIMIT_PROFILES) {
    const plain = buildPolicyMechanicsGatePolicy({ attributeQuantizationRequested: { normal: false, texcoord: false }, referenceViewCount: 10, limitProfile });
    const attributes = buildPolicyMechanicsGatePolicy({ attributeQuantizationRequested: { normal: true, texcoord: true }, referenceViewCount: 10, limitProfile });
    assert.equal(plain.requiredKinds.length, 7, limitProfile);
    assert.equal(attributes.requiredKinds.length, 9, limitProfile);
    const plainTier = { attributeQuantizationRequested: { normal: false, texcoord: false } };
    assert.deepEqual(canonicalOrder(plain.requiredKinds), canonicalOrder(geometry.findRequiredGateCoverageKinds(plainTier)));
    assert.ok(attributes.requiredKinds.includes("NORMAL_QUANTIZATION_DEVIATION") && attributes.requiredKinds.includes("INTRODUCED_UV_DEGENERACY"));
    assert.ok(!plain.requiredKinds.includes("NORMAL_QUANTIZATION_DEVIATION"));
  }
});

// ---------------------------------------------------------------------------
// Pure: gap-probe materiality
// ---------------------------------------------------------------------------

const GATE: GateEvaluationEvidence = {
  outcomeKind: "EVALUATED",
  reason: null,
  evaluationVersion: null,
  evaluatorVersion: null,
  overallStatus: "READY",
  diagnosticCodes: [],
  coverage: null,
  completeness: null,
  measures: null,
  degeneracyCounts: null,
  perView: {},
};

function sliverSummary(triangleCount: number, nearSliverCount: number): SliverSummary {
  return {
    evidenceVersion: ORIENTATION_SLIVER_EVIDENCE_VERSION,
    nearSliverQualityThreshold: TEST_ONLY_NEAR_SLIVER_QUALITY_THRESHOLD,
    productionZeroAreaEpsilon: 1e-12,
    triangleCount,
    exactDegenerateCount: 0,
    belowProductionEpsilonCount: 0,
    nearSliverCount,
    healthyCount: triangleCount - nearSliverCount,
    productionComparableZeroAreaCount: 0,
    minimumQuality: nearSliverCount > 0 ? 0 : 0.4,
    reasonCounts: {},
  };
}

function orientationEvidence(compared: number, flipped: number, flippedAreaFraction: number): OrientationFlipEvidence {
  return { evidenceVersion: ORIENTATION_SLIVER_EVIDENCE_VERSION, correspondence: "SAME_TRIANGLE_INDEX", comparedTriangleCount: compared, flippedTriangleCount: flipped, indeterminateTriangleCount: 0, flippedAreaFraction, reasonCounts: {} };
}

function tierEvidence(input: { readonly triangles: number; readonly nearSliver: number; readonly flipped: number; readonly flippedAreaFraction: number; readonly increase: number }): TierOrientationSliverEvidence {
  return {
    candidateIndexStream: "SAME_AS_SOURCE",
    candidate: sliverSummary(input.triangles, input.nearSliver),
    orientation: orientationEvidence(input.triangles, input.flipped, input.flippedAreaFraction),
    transitions: null,
    productionFinalZeroAreaTriangleCount: 0,
    zeroAreaCountsAgree: true,
    nearSliverOrWorseIncrease: input.increase,
  };
}

const probe = (input: Parameters<typeof tierEvidence>[0]): ReturnType<typeof gapProbeObservation> => gapProbeObservation({ caseId: "unit", tier: "Conservative", gate: GATE, orientationSliver: tierEvidence(input) });

void test("gap probe: nothing to report for an unchanged, healthy candidate; one near-zero-area flip is reported but immaterial; a large flipped area or many flips are material; a sliver increase alone is reported, not material", () => {
  assert.equal(probe({ triangles: 1000, nearSliver: 0, flipped: 0, flippedAreaFraction: 0, increase: 0 }), null);

  const tiny = probe({ triangles: 1000, nearSliver: 1, flipped: 1, flippedAreaFraction: 0, increase: 1 });
  assert.ok(tiny !== null);
  assert.equal(tiny.material, false, "one of 1000 triangles with area fraction 0 is below both TEST-ONLY thresholds");
  assert.deepEqual([...tiny.materialReasons], []);
  assert.equal(tiny.flippedTriangleCount, 1);
  assert.equal(tiny.nearSliverOrWorseIncrease, 1);

  const bigArea = probe({ triangles: 1000, nearSliver: 0, flipped: 1, flippedAreaFraction: TEST_ONLY_MATERIAL_FLIPPED_AREA_FRACTION, increase: 0 });
  assert.ok(bigArea !== null);
  assert.deepEqual([...bigArea.materialReasons], ["FLIPPED_AREA_FRACTION_AT_OR_ABOVE_TEST_ONLY_THRESHOLD"]);

  const manyFlips = probe({ triangles: 1000, nearSliver: 0, flipped: Math.ceil(1000 * TEST_ONLY_MATERIAL_TRIANGLE_FRACTION), flippedAreaFraction: 0, increase: 0 });
  assert.ok(manyFlips !== null);
  assert.deepEqual([...manyFlips.materialReasons], ["FLIPPED_TRIANGLE_FRACTION_AT_OR_ABOVE_TEST_ONLY_THRESHOLD"]);

  assert.equal(tiny.sliverIncreaseAtOrAboveTestOnlyFraction, false);

  // A sliver increase alone (no flip) is REPORTED, never material: a sliver is a shape-quality fact, not damage by itself.
  const manySlivers = probe({ triangles: 1000, nearSliver: 10, flipped: 0, flippedAreaFraction: 0, increase: Math.ceil(1000 * TEST_ONLY_MATERIAL_TRIANGLE_FRACTION) });
  assert.ok(manySlivers !== null);
  assert.deepEqual([...manySlivers.materialReasons], []);
  assert.equal(manySlivers.material, false);
  assert.equal(manySlivers.sliverIncreaseAtOrAboveTestOnlyFraction, true);
  assert.equal(manySlivers.nearSliverIncreaseFraction, 0.01);
});

void test("the derived thin-wire asset carries NORMAL and TEXCOORD_0 (so the full-coverage gate can be required), unlike the welded corpus wire, and is deterministic", () => {
  const first = thinWireWithUvAsset();
  const second = thinWireWithUvAsset();
  assert.equal(first.entry.id, POLICY_MECHANICS_THIN_WIRE_UV_ASSET_ID);
  assert.equal(first.digest, second.digest);
  const text = JSON.stringify(first.source.gltfJson);
  assert.match(text, /"TEXCOORD_0"/);
  assert.match(text, /"NORMAL"/);
  const corpusWire = buildCorpusAsset(findCorpusEntry("L1-wire-loop-thin-2k"));
  assert.doesNotMatch(JSON.stringify(corpusWire.source.gltfJson), /"TEXCOORD_0"/, "the welded corpus wire has no UVs: it exercises the PRESERVATION_INPUT_UNAVAILABLE fail-closed path instead");
  const buffers = primitiveGeometryBuffers(first.source, { meshIndex: 0, primitiveIndex: 0 });
  assert.equal(buffers.indices.length / 3, 1536);
});

// ---------------------------------------------------------------------------
// Real evidence: one smoke run on real workers
// ---------------------------------------------------------------------------

const gateCasesWhere = (logical: PolicyMechanicsLogical, predicate: (entry: GateCaseLogical) => boolean): readonly GateCaseLogical[] => logical.gateCases.filter(predicate);

void test("the policy-mechanics evidence carries its version and TEST-ONLY statement, and every summary invariant holds", async () => {
  const logical = await sharedEvidence();
  assert.equal(logical.evidenceVersion, POLICY_MECHANICS_EVIDENCE_VERSION);
  assert.equal(logical.statement, POLICY_MECHANICS_TEST_ONLY_STATEMENT);
  assert.match(logical.statement, /NOT PRODUCT NUMBERS/);
  assert.match(logical.statement, /NO RECOMMENDATION/);
  const summary = logical.summary;
  assert.equal(summary.allSourcesUnchanged, true, "no step ever mutates a source");
  assert.equal(summary.rigAlwaysBuilt, true);
  assert.deepEqual([...summary.rigViewCounts], [10]);
  assert.equal(summary.rigRebuildAlwaysEqual, true, "the governed rig is a pure function of its inputs");
  assert.ok(summary.gateTiersEvaluated > 0);
  assert.deepEqual([...summary.evaluatorVersionsSeen], ["geometry-preservation-evaluator-v3"]);
  assert.deepEqual([...summary.evaluationVersionsSeen], ["rsp6e.geometryCandidatePreservationEvaluation.v2"]);
  assert.equal(summary.everyEvaluatedTierFullyCovered, true, "configured == builder-required, nothing unmeasured, everything evaluated");
  assert.equal(summary.gateTiersWithUnmeasuredKinds, 0);
  assert.equal(summary.allNineKindsEvaluatedSomewhere, true);
  assert.equal(summary.looseProfileAlwaysReadyWhenEvaluated, true);
  assert.equal(summary.strictProfileViolatedSomewhere, true, "the gate actually fires");
  assert.equal(summary.df1ExactBasisDiffersFromInspectionSomewhere, true, "DF-1 is not vacuous: the exact prepared basis differs from the inspection estimate");
  assert.equal(summary.df1ExactBasisRunsAlwaysMatch, true);
  assert.equal(summary.df1WrongBasisAlwaysFailsClosed, true);
  assert.equal(summary.noReductionNeededObserved, true);
  assert.deepEqual([...summary.noReductionReasonsObserved], ["PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION", "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED"]);
  assert.ok(summary.precisionOnlyRunCount > 0);
  assert.equal(summary.precisionOnlyNeverInvokedSimplifier, true);
  assert.equal(summary.precisionOnlyTopologyUnchanged, true);
  assert.equal(summary.noTransformCasesDispatchedNothing, true);
  assert.equal(summary.zeroAreaCountsAlwaysAgree, true, "the harness's zero-area count equals the production gate's for every tier");
  assert.ok(summary.orientationComparedTierCount > 0);
  assert.ok(summary.oblique.evaluatedTierCount > 0);
});

void test("the orientation / sliver gap probe is NON-VACUOUS and finds no material damaged candidate that passes every required gate (otherwise POTENTIAL_GATE_GAP: stop and report)", async () => {
  const { summary } = await sharedEvidence();
  assert.equal(summary.gapProbeProfile, "MODERATE");
  assert.ok(summary.gapProbeEvaluatedTierCount > 0);
  assert.ok(summary.gapProbePassingTierCount > 0, "some MODERATE tiers pass every required gate (otherwise the probe could never observe invisible damage)");
  assert.ok(summary.gapProbePassingTierCount < summary.gapProbeEvaluatedTierCount, "and some are violated (the limits are finite)");
  assert.equal(summary.gapProbeNonVacuous, true);
  assert.deepEqual([...summary.potentialGateGapObservations], [], "no material flipped / sliver damage is invisible to the required gates");
  for (const observation of summary.gapProbeObservations) {
    assert.equal(observation.material, false);
    assert.ok(observation.flippedTriangleCount > 0 || observation.nearSliverOrWorseIncrease > 0, "an observation exists only when a diagnostic fired");
  }
});

void test("rig: every case builds the governed rsp6g.gpvr.v1 rig with the closed 10-view set, and the raster size follows the explicit relevance table", async () => {
  const logical = await sharedEvidence();
  assert.ok(logical.rigCases.length >= 4);
  const expectedNames = ["axis-px", "axis-nx", "axis-py", "axis-ny", "axis-pz", "axis-nz", "oblique-ppp", "oblique-npp", "oblique-ppn", "oblique-npn"];
  for (const entry of logical.rigCases) {
    assert.equal(entry.outcomeKind, "BUILT");
    assert.equal(entry.rigVersion, "rsp6g.gpvr.v1");
    assert.equal(entry.projection, "ORTHOGRAPHIC");
    assert.equal(entry.viewCount, 10);
    assert.deepEqual([...entry.viewNames], expectedNames);
    assert.equal(entry.rebuildEqual, true);
    assert.match(entry.viewsSha256 ?? "", /^[0-9a-f]{64}$/);
    if (entry.relevance === "CLOSE_VIEW") assert.equal(entry.rasterWidth, 64);
    if (entry.relevance === "MID_VIEW") assert.equal(entry.rasterWidth, 48);
    if (entry.relevance === "DISTANT") assert.equal(entry.rasterWidth, 32);
    if (entry.relevance === "UNSPECIFIED") assert.equal(entry.rasterRule, "UNSPECIFIED_COMPONENTWISE_MAX_OF_SUPPLIED_SIZES");
  }
});

void test("gate coverage matrix: every tier shape is fully covered, 7 kinds without attribute quantization and 9 with it, under all three TEST-ONLY limit profiles", async () => {
  const logical = await sharedEvidence();
  for (const profile of LIMIT_PROFILES) {
    assert.ok(gateCasesWhere(logical, (entry) => entry.limitProfile === profile).length > 0, `${profile} cases exist`);
  }
  for (const entry of logical.gateCases) {
    const expectedKinds = entry.variant === "POSITION_STEP_ATTRIBUTES" ? 9 : 7;
    assert.equal(entry.requiredKinds.length, expectedKinds, `${entry.caseId}: the builder's required kinds`);
    for (const tier of entry.tiers) {
      assert.equal(tier.basisCheck, "MATCH", `${entry.caseId}/${tier.tier}: the candidate was produced against the exact resolved basis`);
      const gate = tier.gate;
      assert.ok(gate !== null && gate.outcomeKind === "EVALUATED", `${entry.caseId}/${tier.tier}: evaluated`);
      assert.deepEqual([...(gate.coverage?.configuredKinds ?? [])], [...entry.requiredKinds]);
      assert.deepEqual([...(gate.coverage?.unmeasuredKinds ?? ["x"])], []);
      assert.deepEqual([...(gate.coverage?.evaluatedKinds ?? [])], [...entry.requiredKinds]);
    }
  }
  const attributeCases = gateCasesWhere(logical, (entry) => entry.variant === "POSITION_STEP_ATTRIBUTES");
  assert.ok(attributeCases.length > 0, "the attribute-quantization variant ran");
  for (const entry of attributeCases) {
    for (const tier of entry.tiers) {
      assert.ok(tier.gate?.measures?.normalMaxAngularDeviationRadians !== null && tier.gate?.measures?.normalMaxAngularDeviationRadians !== undefined, "NORMAL deviation is measured");
      assert.ok(tier.gate?.measures?.introducedUvDegenerateTriangles !== null && tier.gate?.measures?.introducedUvDegenerateTriangles !== undefined, "UV introduced degeneracy is measured");
    }
  }
});

void test("the governed rig's oblique views add silhouette / thin-part sensitivity beyond the six axis views (evidence for keeping four oblique directions)", async () => {
  const { summary } = await sharedEvidence();
  assert.ok(summary.oblique.tiersWhereObliqueRaisesWorstXor > 0, "at least one evaluated tier has an oblique view with a larger silhouette XOR than every axis view");
  assert.ok(summary.oblique.tiersWhereObliqueAddsFlaggedThin > 0);
  assert.ok(summary.oblique.maxWorstXorGainOverAxisOnly > 0);
});

void test("DF-1: the exact prepared basis differs from the inspection estimate for the degenerate cube, runs against it MATCH, and an injected wrong basis fails closed with later tiers NOT_RUN", async () => {
  const logical = await sharedEvidence();
  const cube = logical.df1Cases.find((entry) => entry.assetId === "L0-degenerate-triangles-cube");
  assert.ok(cube !== undefined);
  assert.equal(cube.resolutionKind, "RESOLVED");
  assert.equal(cube.differsFromInspection, true);
  assert.equal(cube.targetsDifferFromInspectionEstimate, true);
  assert.equal(cube.exactBasisRun?.allMatch, true);
  const wrong = cube.wrongBasisRun;
  assert.ok(wrong !== null);
  assert.equal(wrong.firstTierFailedClosed, true);
  assert.equal(wrong.laterTiersNotRun, true);
  const first = wrong.tiers[0];
  assert.equal(first?.jobState, "PREPARED_BASIS_MISMATCH");
  assert.equal(first?.basisCheck, "MISMATCH");
  assert.equal(first?.standing?.disposition, "NOT_EVALUATED");
  assert.equal(first?.standing?.reasonCode, "PREPARED_BASIS_MISMATCH");
  assert.equal(first?.standing?.field, "PREPARED_TRIANGLE_COUNT");
  assert.equal(first?.standing?.expected, String(wrong.injectedPreparedTriangleCount));
  assert.equal(first?.standing?.actual, String(cube.preparedTriangleCount));
  for (const entry of logical.df1Cases) assert.equal(entry.sourceSha256, entry.sourceSha256AfterMeasurement, `${entry.caseId}: source immutable`);
});

void test("NO_REDUCTION_NEEDED and DI-1: without a precision request no job is dispatched; with one, only precision-only jobs run and the simplifier is never invoked", async () => {
  const logical = await sharedEvidence();
  const noPrecision = logical.noReductionCases.filter((entry) => !entry.precisionRequested);
  const withPrecision = logical.noReductionCases.filter((entry) => entry.precisionRequested);
  assert.ok(noPrecision.length > 0 && withPrecision.length > 0);
  for (const entry of noPrecision) {
    assert.equal(entry.dispatchedJobCount, 0, `${entry.caseId}: a NO_TRANSFORM_CANDIDATE tier dispatches nothing`);
    assert.ok(entry.tierShapes.every((shape) => shape.resolvedKind === "NO_REDUCTION_NEEDED" && shape.executionShape === "NO_TRANSFORM_CANDIDATE"));
  }
  for (const entry of withPrecision) {
    assert.ok(entry.tierShapes.every((shape) => shape.resolvedKind === "NO_REDUCTION_NEEDED" && shape.executionShape === "PRECISION_ONLY_TIER"));
    assert.ok(entry.precisionOnlyRuns.length > 0);
    for (const run of entry.precisionOnlyRuns) {
      assert.equal(run.jobState, "PRECISION_ONLY_OUTCOME");
      assert.equal(run.topologyStageKind, "NO_TOPOLOGY_REDUCTION");
      assert.equal(run.simplifierInvoked, false);
      assert.equal(run.basisCheck, "MATCH");
      assert.equal(run.indicesEqualSource, true, "the precision-only tier never changes the topology");
      assert.equal(run.gate?.outcomeKind, "EVALUATED");
      assert.deepEqual([...(run.gate?.coverage?.unmeasuredKinds ?? ["x"])], []);
      assert.deepEqual([...(run.gate?.coverage?.configuredKinds ?? [])], [...run.requiredKinds]);
    }
  }
  const oneTriangle = logical.noReductionCases.filter((entry) => entry.assetId === "NRN-one-triangle");
  assert.equal(oneTriangle.length, 2);
  for (const entry of oneTriangle) assert.ok(entry.tierShapes.every((shape) => shape.noReductionReason === "PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION"));
  for (const entry of logical.noReductionCases) assert.equal(entry.sourceSha256, entry.sourceSha256AfterMeasurement, `${entry.caseId}: source immutable`);
});

void test("orientation / sliver evidence is evidence only: every compared tier carries counts, reasons and the production zero-area cross-check, and is deterministic", async () => {
  const logical = await sharedEvidence();
  let compared = 0;
  for (const entry of logical.gateCases) {
    for (const tier of entry.tiers) {
      const evidenceOfTier = tier.orientationSliver;
      if (evidenceOfTier === null) continue;
      compared += 1;
      assert.ok(evidenceOfTier.orientation.comparedTriangleCount > 0);
      assert.ok(evidenceOfTier.orientation.flippedTriangleCount <= evidenceOfTier.orientation.comparedTriangleCount);
      const candidate = evidenceOfTier.candidate;
      assert.equal(candidate.exactDegenerateCount + candidate.belowProductionEpsilonCount + candidate.nearSliverCount + candidate.healthyCount, candidate.triangleCount);
      assert.equal(evidenceOfTier.zeroAreaCountsAgree, true);
      assert.ok(evidenceOfTier.nearSliverOrWorseIncrease >= 0);
    }
  }
  assert.ok(compared > 0);
  assert.match(logical.orientationSliverStatement, /EVIDENCE ONLY/);
  assert.match(logical.orientationSliverStatement, /NOT gate keys/);
});

void test("run-twice: the policy-mechanics logical evidence and its Markdown are identical across two independent runs (same host, same Node, same build)", async () => {
  const first = await sharedEvidence();
  const second = await measureOnce();
  assert.equal(sha256OfCanonicalJson(second), sha256OfCanonicalJson(first));
  assert.equal(renderPolicyMechanicsMarkdown(second), renderPolicyMechanicsMarkdown(first));
  assert.doesNotMatch(JSON.stringify(first), /wallMs|inspectionMs|preparationMs|elapsed/i, "no timing is part of the logical evidence");
});
