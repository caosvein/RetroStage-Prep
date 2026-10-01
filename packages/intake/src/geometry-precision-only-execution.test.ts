/**
 * RSP-6G-C (C5) test group DI: the PRECISION-ONLY / NO-TOPOLOGY-REDUCTION tier
 * executed through the REAL trusted parser, the REAL host job and the REAL
 * candidate worker (nothing mocked; `runPolicyFixturePrecisionOnlyJob` only
 * WRAPS `runner.startJob` to capture the payloads actually dispatched), plus
 * the DF-1 + DI-1 end-to-end fixture: exact-prepared-basis resolution ->
 * explicit `NO_REDUCTION_NEEDED` -> precision-only tier -> Stage 40 with no
 * simplification.
 *
 * Every numeric value is a TEST_ONLY fixture value; no production default is
 * defined or implied.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import { resolveGeometryTierExecutionShape, type GeometryTargetResolutionPolicy } from "@retrostage-prep/geometry";

import { checkGeometryCandidateOutcomeAgainstResolutionBasis, resolveGeometryTargetsFromExactPreparation } from "./geometry-prepared-target-resolution.ts";
import { createGeometryPreparationOnlyTrustedWorkerEntrypoints } from "./geometry-preparation-job.ts";
import type { GeometryPreparationWorkerPayload } from "./geometry-preparation-worker-protocol.ts";
import type { GeometryPrecisionOnlyOutcomeEvidence } from "./geometry-precision-only-job.ts";
import {
  buildPolicyFixtureSphere,
  POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT,
  runPolicyFixturePrecisionOnlyJob,
  type PolicyFixturePrecisionOnlyRun,
  type PolicyFixturePrecisionOnlyRunOptions,
  type PolicyFixturePrecisionOnlySpec,
} from "./geometry-policy-mechanics-ladder-fixture.ts";

const TEST_ONLY_POSITION_STEP = 0.05;
const TEST_ONLY_NORMAL_LEVELS = 8;
const TEST_ONLY_TEXCOORD_STEP = 0.05;

const DEGENERATE_COUNT = 2;
const INSPECTION_STYLE_TRIANGLE_COUNT = POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT + DEGENERATE_COUNT;

const NO_REDUCTION_POLICY: GeometryTargetResolutionPolicy = {
  policyInputIdentity: "TEST_ONLY:rsp6gc-di1-no-reduction-policy",
  retentionByTier: {
    // Retention 1 on Conservative: the resolved target would equal the prepared count -> explicit NO_REDUCTION_NEEDED.
    Conservative: { closeView: 1, midView: 1, distant: 1 },
    Balanced: { closeView: 0.4, midView: 0.35, distant: 0.3 },
    Aggressive: { closeView: 0.25, midView: 0.2, distant: 0.15 },
  },
};

function mustBePrecisionOnlyOutcome(run: PolicyFixturePrecisionOnlyRun): GeometryPrecisionOnlyOutcomeEvidence {
  assert.equal(run.outcome.state, "PRECISION_ONLY_OUTCOME", `expected PRECISION_ONLY_OUTCOME, got ${JSON.stringify(run.outcome, (_key, value: unknown) => (value instanceof Uint8Array ? "<bytes>" : value)).slice(0, 600)}`);
  if (run.outcome.state !== "PRECISION_ONLY_OUTCOME") throw new Error("unreachable");
  return run.outcome;
}

/** A content digest of the source the run consumed: the glTF JSON and every resource byte. */
function sourceDigest(run: PolicyFixturePrecisionOnlyRun): string {
  const base = run.basePayload;
  if (base.format !== "gltf") throw new Error("DI fixture: expected a gltf base payload.");
  const hash = createHash("sha256");
  hash.update(JSON.stringify(base.gltfJson));
  for (const key of Object.keys(base.resourceMap).sort()) {
    hash.update(key);
    hash.update(base.resourceMap[key] ?? new Uint8Array());
  }
  return hash.digest("hex");
}

function generatedPositions(evidence: GeometryPrecisionOnlyOutcomeEvidence): { readonly positions: Float32Array; readonly indices: Uint32Array; readonly topologyBasisKind: string } {
  const precision = evidence.geometryPrecisionOutcome;
  assert.ok(precision !== undefined, "Stage 40 must have produced an outcome");
  assert.equal(precision.kind, "GENERATED");
  if (precision.kind !== "GENERATED") throw new Error("unreachable");
  return { positions: precision.candidate.positions, indices: precision.candidate.indices, topologyBasisKind: precision.candidate.topologyBasisKind };
}

function differingComponentCount(actual: Float32Array, expected: readonly number[]): number {
  assert.equal(actual.length, expected.length);
  let count = 0;
  for (let i = 0; i < actual.length; i += 1) {
    if (actual[i] !== Math.fround(expected[i] ?? Number.NaN)) count += 1;
  }
  return count;
}

/**
 * Runs on a fixture that carries TEXCOORD_0 unless a test says otherwise: a
 * full-coverage tier requires `protectUvSeams: true`, and UV-seam detection
 * needs a TEXCOORD_0 accessor (DI8 proves the no-UV case fails closed).
 */
async function run(spec: PolicyFixturePrecisionOnlySpec, options: PolicyFixturePrecisionOnlyRunOptions = {}): Promise<PolicyFixturePrecisionOnlyRun> {
  return runPolicyFixturePrecisionOnlyJob(spec, { uv: true, ...options });
}

void test("DI1: a POSITION precision-only tier runs through the real worker -- no simplifier, Stage 40 GENERATED on the no-topology-reduction basis, triangle count == prepared count, values differ, evaluation ran, source immutable", async () => {
  const fixtureRun = await run({ positionStep: TEST_ONLY_POSITION_STEP });
  const digestBefore = sourceDigest(fixtureRun);
  const evidence = mustBePrecisionOnlyOutcome(fixtureRun);

  // The simplifier never ran: the topology stage is its own honest record.
  assert.equal(evidence.topologyStage.kind, "NO_TOPOLOGY_REDUCTION");
  if (evidence.topologyStage.kind !== "NO_TOPOLOGY_REDUCTION") throw new Error("unreachable");
  assert.equal(evidence.topologyStage.simplifierInvoked, false);
  assert.equal(evidence.topologyStage.preparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.equal("candidateOutcome" in evidence, false, "a precision-only result must carry no simplification outcome");

  // The dispatched payload carries the precision-only marker and NO simplification request.
  assert.equal(fixtureRun.dispatched.length, 1);
  const payload = fixtureRun.dispatched[0];
  assert.ok(payload !== undefined);
  assert.equal("simplification" in payload, false);
  assert.deepEqual(payload["precisionOnly"], { topologyBasis: "NO_TOPOLOGY_REDUCTION", preservationIntent: fixtureRun.tierIntent.preservationIntent });
  assert.equal(payload["logicalOutputIdentity"], payload["geometryPrecisionLogicalOutputIdentity"], "one Stage-40 candidate, one identity");

  // No SIMPLIFYING phase is ever reported; Stage 40, candidate-ready and validation are.
  const phases = fixtureRun.progress.map((event) => event.phase);
  assert.equal(phases.includes("SIMPLIFYING"), false);
  assert.ok(phases.includes("PARSING"));
  assert.ok(phases.includes("PREPARING"));
  assert.ok(phases.includes("QUANTIZING_GEOMETRY"));
  assert.ok(phases.includes("CANDIDATE_READY"));

  // Stage 40 ran on the prepared primitive as it is: same triangle count (never prepared - 1), values differ where quantization applies.
  const { positions, indices, topologyBasisKind } = generatedPositions(evidence);
  assert.equal(topologyBasisKind, "NO_TOPOLOGY_REDUCTION");
  assert.equal(indices.length / 3, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.notEqual(indices.length / 3, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT - 1);
  assert.ok(differingComponentCount(positions, buildPolicyFixtureSphere().positions) > 0, "a 0.05 step must change some sphere positions");
  assert.equal(evidence.geometryAttributeOutcome, undefined, "no attribute quantization was requested");

  // Tangent repair: not required for this primitive, and reported.
  assert.ok(evidence.tangentRepairOutcome !== undefined);

  // The gate evaluation ran, with full-coverage evidence.
  assert.ok(evidence.preservationEvaluation !== undefined);
  assert.equal(evidence.preservationEvaluation.kind, "EVALUATED");
  if (evidence.preservationEvaluation.kind !== "EVALUATED") throw new Error("unreachable");
  const coverage = evidence.preservationEvaluation.evaluation.gateCoverage;
  assert.equal(coverage.isEmpty, false);
  assert.equal(coverage.configuredKinds.length, 7, "the full-coverage base kinds (no attribute quantization requested)");

  // Mislabel guard: a precision-only result is never a CANDIDATE_OUTCOME.
  assert.notEqual(fixtureRun.outcome.state, "CANDIDATE_OUTCOME");
  // The source the run consumed is byte-for-byte unchanged.
  assert.equal(sourceDigest(fixtureRun), digestBefore);
});

void test("DI2: attribute-only precision (position policy NONE companion) -- positions are a deterministic no-op, NORMAL values change, NORMAL-deviation coverage becomes required", async () => {
  const fixtureRun = await run({ normalLevels: TEST_ONLY_NORMAL_LEVELS });
  const evidence = mustBePrecisionOnlyOutcome(fixtureRun);

  const { positions, indices } = generatedPositions(evidence);
  assert.equal(indices.length / 3, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.equal(differingComponentCount(positions, buildPolicyFixtureSphere().positions), 0, "position NONE is a deterministic no-op");

  const attribute = evidence.geometryAttributeOutcome;
  assert.ok(attribute !== undefined);
  assert.equal(attribute.kind, "GENERATED");
  if (attribute.kind !== "GENERATED") throw new Error("unreachable");
  assert.ok(attribute.candidate.normal !== undefined);
  assert.equal(differingComponentCount(attribute.candidate.normal.values, buildPolicyFixtureSphere().normals) > 0, true, "8-level NORMAL quantization must change some normals");

  assert.ok(evidence.preservationEvaluation?.kind === "EVALUATED");
  if (evidence.preservationEvaluation.kind !== "EVALUATED") throw new Error("unreachable");
  const coverage = evidence.preservationEvaluation.evaluation.gateCoverage;
  assert.ok(coverage.configuredKinds.includes("NORMAL_QUANTIZATION_DEVIATION"));
  assert.equal(coverage.configuredKinds.includes("INTRODUCED_UV_DEGENERACY"), false, "TEXCOORD quantization was not requested");
  assert.equal(coverage.configuredKinds.length, 8);
});

void test("DI3: POSITION + NORMAL + TEXCOORD precision-only on a UV fixture -- all nine coverage kinds configured, and none left unmeasured", async () => {
  const fixtureRun = await run({ positionStep: TEST_ONLY_POSITION_STEP, normalLevels: TEST_ONLY_NORMAL_LEVELS, texcoordStep: TEST_ONLY_TEXCOORD_STEP });
  const evidence = mustBePrecisionOnlyOutcome(fixtureRun);
  assert.equal(evidence.topologyStage.kind, "NO_TOPOLOGY_REDUCTION");

  assert.ok(evidence.preservationEvaluation?.kind === "EVALUATED");
  if (evidence.preservationEvaluation.kind !== "EVALUATED") throw new Error("unreachable");
  const coverage = evidence.preservationEvaluation.evaluation.gateCoverage;
  assert.equal(coverage.configuredKinds.length, 9);
  assert.deepEqual(coverage.unmeasuredKinds, [], "every configured kind must have been evaluated on this fixture");
  assert.deepEqual(coverage.evaluatedKinds, coverage.configuredKinds);
});

void test("DI4: equal inputs give equal logical results -- recipe identity, final output identity, Stage-40 bytes and the whole evaluation", async () => {
  const spec: PolicyFixturePrecisionOnlySpec = { positionStep: TEST_ONLY_POSITION_STEP, normalLevels: TEST_ONLY_NORMAL_LEVELS };
  const first = await run(spec);
  const second = await run(spec);
  const a = mustBePrecisionOnlyOutcome(first);
  const b = mustBePrecisionOnlyOutcome(second);

  assert.equal(first.tierIntent.precisionTierIntent.recipeHash, second.tierIntent.precisionTierIntent.recipeHash);
  assert.equal(first.tierIntent.precisionTierIntent.logicalOutputIdentity, second.tierIntent.precisionTierIntent.logicalOutputIdentity);
  assert.deepEqual(Array.from(generatedPositions(a).positions), Array.from(generatedPositions(b).positions));
  assert.equal(JSON.stringify(a.preservationEvaluation), JSON.stringify(b.preservationEvaluation));
  assert.equal(JSON.stringify(a.topologyStage), JSON.stringify(b.topologyStage));
});

void test("DI5: a primitive whose index stream holds degenerate triangles is prepared first -- the precision-only candidate keeps the EXACT prepared count (256), never the inspection-style count (258), never prepared - 1", async () => {
  const fixtureRun = await run({ positionStep: TEST_ONLY_POSITION_STEP }, { extraDegenerateTriangleCount: DEGENERATE_COUNT });
  const evidence = mustBePrecisionOnlyOutcome(fixtureRun);
  assert.equal(evidence.topologyStage.kind, "NO_TOPOLOGY_REDUCTION");
  if (evidence.topologyStage.kind !== "NO_TOPOLOGY_REDUCTION") throw new Error("unreachable");
  assert.equal(evidence.topologyStage.preparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  const { indices } = generatedPositions(evidence);
  assert.equal(indices.length / 3, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.notEqual(indices.length / 3, INSPECTION_STYLE_TRIANGLE_COUNT);
  assert.notEqual(indices.length / 3, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT - 1);
});

void test("DI6: DF-1 + DI-1 end to end -- exact preparation resolves NO_REDUCTION_NEEDED, the tier is PRECISION_ONLY, the simplifier never runs, Stage 40 does, the basis check MATCHes and the source is immutable", async () => {
  // A fixture whose inspection-style count (258) differs from its exact prepared count (256).
  const probe = await run({ positionStep: TEST_ONLY_POSITION_STEP }, { extraDegenerateTriangleCount: DEGENERATE_COUNT });
  const preparationPayload: GeometryPreparationWorkerPayload = (() => {
    const base = probe.basePayload;
    if (base.format !== "gltf") throw new Error("DI6 fixture: expected a gltf base payload.");
    return {
      format: "gltf",
      gltfJson: base.gltfJson,
      resourceMap: base.resourceMap,
      primitiveLocator: base.primitiveLocator,
      identity: probe.parsed.geometryAnalysisIdentity,
      maxTriangleCountForDeepAnalysis: base.maxTriangleCountForDeepAnalysis,
      applyAutoSafeRepairs: base.applyAutoSafeRepairs,
      ...(base.translationEligibility === undefined ? {} : { translationEligibility: base.translationEligibility }),
    };
  })();

  const resolution = await resolveGeometryTargetsFromExactPreparation({
    runner: new ProcessingJobRunner(createGeometryPreparationOnlyTrustedWorkerEntrypoints()),
    preparationPayload,
    role: "STATIC_PROP",
    relevance: "CLOSE_VIEW",
    policy: NO_REDUCTION_POLICY,
    timeoutMs: 30_000,
  });
  assert.equal(resolution.kind, "RESOLVED");
  if (resolution.kind !== "RESOLVED") throw new Error("unreachable");
  assert.equal(resolution.basis.preparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  const record = resolution.recordsByTier.Conservative;
  assert.equal(record.resolved.kind, "NO_REDUCTION_NEEDED");
  assert.deepEqual(resolveGeometryTierExecutionShape(record, true), { kind: "PRECISION_ONLY_TIER" });
  assert.deepEqual(resolveGeometryTierExecutionShape(record, false), { kind: "NO_TRANSFORM_CANDIDATE" });

  // The precision-only tier, bound to the exact basis the resolution recorded.
  const fixtureRun = await run({ positionStep: TEST_ONLY_POSITION_STEP }, { extraDegenerateTriangleCount: DEGENERATE_COUNT, expectedPreparedBasis: resolution.expectedPreparedBasis });
  const digestBefore = sourceDigest(fixtureRun);
  const evidence = mustBePrecisionOnlyOutcome(fixtureRun);

  // NO_REDUCTION_NEEDED (topology) is a different fact from "nothing generated": Stage 40 GENERATED.
  assert.equal(evidence.topologyStage.kind, "NO_TOPOLOGY_REDUCTION");
  if (evidence.topologyStage.kind !== "NO_TOPOLOGY_REDUCTION") throw new Error("unreachable");
  assert.equal(evidence.topologyStage.simplifierInvoked, false);
  assert.equal(fixtureRun.progress.some((event) => event.phase === "SIMPLIFYING"), false);
  const { positions, indices } = generatedPositions(evidence);
  assert.equal(indices.length / 3, resolution.basis.preparedTriangleCount, "output triangle count == prepared triangle count");
  assert.ok(differingComponentCount(positions, buildPolicyFixtureSphere().positions) > 0, "output values differ where precision applies");
  assert.ok(evidence.preservationEvaluation?.kind === "EVALUATED", "gate evaluation ran");
  assert.notEqual(fixtureRun.outcome.state, "CANDIDATE_OUTCOME", "not mislabeled as simplification-generated");

  // The host-side basis check accepts the result against the resolution record.
  assert.deepEqual(checkGeometryCandidateOutcomeAgainstResolutionBasis(record, fixtureRun.outcome), { kind: "MATCH" });
  assert.equal(sourceDigest(fixtureRun), digestBefore, "source bytes unchanged");
});

void test("DI7: a prepared-basis mismatch at precision-only execution is terminal PREPARED_BASIS_MISMATCH -- one dispatch, no retry, no recomputed target, no candidate", async () => {
  const fixtureRun = await run({ positionStep: TEST_ONLY_POSITION_STEP }, { expectedPreparedBasis: { preparedTriangleCount: POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT - 1 } });
  assert.equal(fixtureRun.outcome.state, "PREPARED_BASIS_MISMATCH");
  if (fixtureRun.outcome.state !== "PREPARED_BASIS_MISMATCH") throw new Error("unreachable");
  assert.equal(fixtureRun.outcome.reasonCode, "PREPARED_BASIS_MISMATCH");
  assert.equal(fixtureRun.outcome.expectedPreparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT - 1);
  assert.equal(fixtureRun.outcome.actualPreparedTriangleCount, POLICY_FIXTURE_SPHERE_TRIANGLE_COUNT);
  assert.equal(fixtureRun.dispatched.length, 1, "no retry");
  assert.equal(fixtureRun.progress.some((event) => event.phase === "QUANTIZING_GEOMETRY"), false, "Stage 40 never starts on a mismatched basis");
  assert.equal(fixtureRun.progress.some((event) => event.phase === "SIMPLIFYING"), false);
});

void test("DI8: a full-coverage tier on a primitive WITHOUT TEXCOORD_0 fails closed -- PRESERVATION_INPUT_UNAVAILABLE, no Stage 40, no tangent repair, no evaluation, never a silent skip", async () => {
  // Full coverage requires protectUvSeams: true (RSP-6E CORR3 section 11.3 admits the UV-seam constraint only then), and UV-seam detection needs TEXCOORD_0.
  const fixtureRun = await runPolicyFixturePrecisionOnlyJob({ positionStep: TEST_ONLY_POSITION_STEP }, { uv: false });
  const evidence = mustBePrecisionOnlyOutcome(fixtureRun);
  assert.equal(evidence.topologyStage.kind, "PRESERVATION_INPUT_UNAVAILABLE");
  if (evidence.topologyStage.kind !== "PRESERVATION_INPUT_UNAVAILABLE") throw new Error("unreachable");
  assert.match(evidence.topologyStage.reason, /TEXCOORD_0/);
  assert.equal(evidence.geometryPrecisionOutcome, undefined);
  assert.equal(evidence.geometryAttributeOutcome, undefined);
  assert.equal(evidence.tangentRepairOutcome, undefined);
  assert.equal(evidence.preservationEvaluation, undefined);
  assert.equal(fixtureRun.progress.some((event) => event.phase === "QUANTIZING_GEOMETRY"), false);
});
