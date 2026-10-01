/**
 * RSP-6G-C (C5) test groups PO (precision-only trusted parser + legacy
 * isolation + identity), PG (worker payload/result wire guards), PH (host
 * re-verification of an untrusted worker peer) and PT (topology-stage
 * resolution).
 *
 * Real resolved recipes -> the real parsers -> the real worker; the only
 * substitution anywhere is `forgeWorkerValue`, which replaces the SUCCEEDED
 * worker VALUE the host sees (a corrupted/forged untrusted peer). Every
 * numeric value is a TEST_ONLY fixture value.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { createLogicalOutputIdentity } from "@retrostage-prep/contracts";
import {
  createCapabilityManifest,
  type ToolchainManifest,
} from "@retrostage-prep/processing-ir";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import type { JsonValue } from "@retrostage-prep/project-domain";
import {
  findMissingRequiredGateCoverageKinds,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  type GeometryPreservationGateCoverageKind,
} from "@retrostage-prep/geometry";

import { createGeometryCandidateOnlyTrustedWorkerEntrypoints, startGeometryCandidateJob } from "./geometry-candidate-job.ts";
import { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
import {
  isGeometryCandidateWorkerPayload,
  isGeometryCandidateWorkerResult,
  isGeometryPrecisionOnlyWorkerPayload,
  type GeometryCandidateWorkerResult,
  type GeometryPrecisionOnlyWorkerPayload,
} from "./geometry-candidate-worker-protocol.ts";
import { findPrecisionOnlyResultInconsistency, startGeometryPrecisionOnlyCandidateJob } from "./geometry-precision-only-job.ts";
import { GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION, isTrustedPrecisionOnlyTierIntent } from "./geometry-precision-only-recipe.ts";
import { GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS, resolveGeometryPrecisionOnlyTopologyStage } from "./geometry-precision-only-topology-stage.ts";
import { parseGeometryPrecisionTierIntent } from "./geometry-precision-recipe.ts";
import {
  buildPolicyFixtureFullCoverageGatePolicy,
  buildPolicyFixtureLadder,
  buildPolicyFixtureManifest,
  buildPolicyFixturePrecisionOnlyBasePayload,
  parsePolicyFixturePrecisionOnlyTier,
  policyFixtureSameSpec,
  runPolicyFixtureLadder,
  runPolicyFixturePrecisionOnlyJob,
  type PolicyFixturePrecisionOnlyParsed,
  type PolicyFixturePrecisionOnlyRun,
  type PolicyFixturePrecisionOnlySpec,
} from "./geometry-policy-mechanics-ladder-fixture.ts";

const TEST_ONLY_POSITION_STEP = 0.05;
const TEST_ONLY_NORMAL_LEVELS = 8;
const BASE_SPEC: PolicyFixturePrecisionOnlySpec = { positionStep: TEST_ONLY_POSITION_STEP };

type PrecisionOnlyWorkerResult = Extract<GeometryCandidateWorkerResult, { readonly outcome: "PRECISION_ONLY_OUTCOME" }>;

function mustParse(spec: PolicyFixturePrecisionOnlySpec = BASE_SPEC) {
  const parsed = parsePolicyFixturePrecisionOnlyTier(spec);
  assert.equal(parsed.outcome.kind, "PARSED", parsed.outcome.kind === "PARSED" ? "" : `${parsed.outcome.kind}: ${parsed.outcome.reason}`);
  if (parsed.outcome.kind !== "PARSED") throw new Error("unreachable");
  return { parsed, tierIntent: parsed.outcome.tierIntent };
}

function kindOf(parsed: PolicyFixturePrecisionOnlyParsed): string {
  return parsed.outcome.kind;
}

function gateWithout(kind: GeometryPreservationGateCoverageKind, attributes = { normal: false, texcoord: false }): JsonValue {
  const full = buildPolicyFixtureFullCoverageGatePolicy(attributes) as Record<string, JsonValue>;
  const key = GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind];
  const { [key]: _dropped, ...rest } = full;
  void _dropped;
  return rest;
}

let genuineRunPromise: Promise<PolicyFixturePrecisionOnlyRun> | undefined;
/** One genuine real-worker run (UV fixture, POSITION + NORMAL precision) shared by the wire-guard and host-verification tests. */
function genuineRun(): Promise<PolicyFixturePrecisionOnlyRun> {
  genuineRunPromise ??= runPolicyFixturePrecisionOnlyJob({ positionStep: TEST_ONLY_POSITION_STEP, normalLevels: TEST_ONLY_NORMAL_LEVELS }, { uv: true });
  return genuineRunPromise;
}

async function genuineWireParts(): Promise<{ readonly payload: GeometryPrecisionOnlyWorkerPayload; readonly result: PrecisionOnlyWorkerResult; readonly run: PolicyFixturePrecisionOnlyRun }> {
  const run = await genuineRun();
  const payload = run.dispatched[0];
  assert.ok(payload !== undefined);
  assert.ok(isGeometryPrecisionOnlyWorkerPayload(payload), "the genuinely dispatched payload must satisfy the precision-only payload guard");
  const value = run.rawWorkerValues[0];
  assert.ok(isGeometryCandidateWorkerResult(value), "the genuine worker value must satisfy the result guard");
  if (!isGeometryCandidateWorkerResult(value) || value.outcome !== "PRECISION_ONLY_OUTCOME") throw new Error("the genuine worker value must be a PRECISION_ONLY_OUTCOME");
  return { payload: payload as unknown as GeometryPrecisionOnlyWorkerPayload, result: value, run };
}

// ---------------------------------------------------------------------------
// PO: the trusted precision-only parser.
// ---------------------------------------------------------------------------

void test("PO1: a valid POSITION precision-only recipe parses -- derived BASELINE intent, frozen, trusted, full coverage, no SimplifyMesh anywhere", () => {
  const { parsed, tierIntent } = mustParse();
  assert.equal(tierIntent.shapeVersion, GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION);
  assert.equal(GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION, "rsp6g.precisionOnlyTier.v1");
  assert.deepEqual(tierIntent.preservationIntent, { mode: "BASELINE", protectPrimitiveBorders: false, protectUvSeams: true, attributeWeights: [], fallback: "NONE" });
  assert.deepEqual(tierIntent.precisionTierIntent.positionPolicy, { kind: "QUANTIZE", step: TEST_ONLY_POSITION_STEP });
  assert.equal(tierIntent.precisionTierIntent.attributePolicy, undefined);
  assert.equal(tierIntent.assetSafeCleanupRequested, undefined);
  assert.equal(Object.isFrozen(tierIntent), true);
  assert.equal(isTrustedPrecisionOnlyTierIntent(tierIntent), true);
  assert.deepEqual(findMissingRequiredGateCoverageKinds(tierIntent.preservationValidation.gatePolicy, { attributeQuantizationRequested: { normal: false, texcoord: false } }), []);
  assert.equal(parsed.resolvedRecipe.operations.some((operation) => operation.operationType === "SimplifyMesh"), false);
});

void test("PO2: attribute-only precision (position NONE companion) and a NORMAL+TEXCOORD recipe parse, and their full coverage is tier-conditional", () => {
  const attributeOnly = mustParse({ normalLevels: TEST_ONLY_NORMAL_LEVELS });
  assert.deepEqual(attributeOnly.tierIntent.precisionTierIntent.positionPolicy, { kind: "NONE" });
  assert.deepEqual(findMissingRequiredGateCoverageKinds(attributeOnly.tierIntent.preservationValidation.gatePolicy, { attributeQuantizationRequested: { normal: true, texcoord: false } }), []);
  const both = mustParse({ positionStep: TEST_ONLY_POSITION_STEP, normalLevels: TEST_ONLY_NORMAL_LEVELS, texcoordStep: 0.05 });
  assert.deepEqual(findMissingRequiredGateCoverageKinds(both.tierIntent.preservationValidation.gatePolicy, { attributeQuantizationRequested: { normal: true, texcoord: true } }), []);
});

void test("PO3: a structurally identical COPY of a tier intent is never trusted (object identity is the proof)", () => {
  const { tierIntent } = mustParse();
  assert.equal(isTrustedPrecisionOnlyTierIntent({ ...tierIntent }), false);
  assert.equal(isTrustedPrecisionOnlyTierIntent(structuredClone(tierIntent)), false);
  assert.equal(isTrustedPrecisionOnlyTierIntent(undefined), false);
});

void test("PO4: an enabled SimplifyMesh is SIMPLIFY_MESH_PRESENT (this is a simplification tier, never silently treated as precision-only); no Stage-40 op at all is still no intent", () => {
  assert.equal(kindOf(parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, includeSimplifyMesh: true })), "SIMPLIFY_MESH_PRESENT");
});

void test("PO5: zero SimplifyMesh + nothing meaningful is NO_MEANINGFUL_PRECISION_OPERATION -- position NONE without attribute quantization is not a tier", () => {
  const parsed = parsePolicyFixturePrecisionOnlyTier({});
  assert.equal(parsed.outcome.kind, "NO_MEANINGFUL_PRECISION_OPERATION");
});

void test("PO6: the preservation anchor is REQUIRED and CLOSED -- missing, non-object, unknown key, bad evidence, missing validation are all INVALID_PARAMETERS", () => {
  const validation = { referenceViews: [], gatePolicy: {} };
  const cases: readonly { readonly label: string; readonly spec: PolicyFixturePrecisionOnlySpec }[] = [
    { label: "anchor omitted", spec: { ...BASE_SPEC, omitAnchor: true } },
    { label: "anchor not an object", spec: { ...BASE_SPEC, anchorOverride: "yes" } },
    { label: "anchor unknown key", spec: { ...BASE_SPEC, anchorOverride: { evidence: { protectUvSeams: true }, validation, extra: 1 } } },
    { label: "evidence missing", spec: { ...BASE_SPEC, anchorOverride: { validation } } },
    { label: "evidence unknown key", spec: { ...BASE_SPEC, anchorOverride: { evidence: { protectUvSeams: true, protectPrimitiveBorders: true }, validation } } },
    { label: "protectUvSeams not boolean", spec: { ...BASE_SPEC, anchorOverride: { evidence: { protectUvSeams: "true" }, validation } } },
    { label: "validation missing", spec: { ...BASE_SPEC, anchorOverride: { evidence: { protectUvSeams: true } } } },
  ];
  for (const { label, spec } of cases) {
    assert.equal(kindOf(parsePolicyFixturePrecisionOnlyTier(spec)), "INVALID_PARAMETERS", label);
  }
});

void test("PO7: gate coverage must be FULL -- dropping any ONE required kind is GATE_COVERAGE_INCOMPLETE naming exactly that kind; an empty policy names all seven", () => {
  const baseKinds = GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => kind !== "NORMAL_QUANTIZATION_DEVIATION" && kind !== "INTRODUCED_UV_DEGENERACY");
  assert.equal(baseKinds.length, 7);
  for (const kind of baseKinds) {
    const parsed = parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, gatePolicy: gateWithout(kind) });
    assert.equal(parsed.outcome.kind, "GATE_COVERAGE_INCOMPLETE", `dropping ${kind}`);
    if (parsed.outcome.kind === "GATE_COVERAGE_INCOMPLETE") assert.deepEqual(parsed.outcome.missingKinds, [kind]);
  }
  const empty = parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, gatePolicy: { incompleteEvidenceAction: "REVIEW_REQUIRED" } });
  assert.equal(empty.outcome.kind, "GATE_COVERAGE_INCOMPLETE");
  if (empty.outcome.kind === "GATE_COVERAGE_INCOMPLETE") assert.deepEqual(empty.outcome.missingKinds, baseKinds);

  // Attribute-conditional: NORMAL quantization requested but no NORMAL constraint.
  const normalMissing = parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, normalLevels: TEST_ONLY_NORMAL_LEVELS, gatePolicy: buildPolicyFixtureFullCoverageGatePolicy({ normal: false, texcoord: false }) });
  assert.equal(normalMissing.outcome.kind, "GATE_COVERAGE_INCOMPLETE");
  if (normalMissing.outcome.kind === "GATE_COVERAGE_INCOMPLETE") assert.deepEqual(normalMissing.outcome.missingKinds, ["NORMAL_QUANTIZATION_DEVIATION"]);
});

void test("PO8: incompleteEvidenceAction must be fail-closed -- IGNORE and WARN are GATE_COVERAGE_INCOMPLETE, an absent or unrecognized action is INVALID_PARAMETERS; all are refused even with every kind configured", () => {
  const full = buildPolicyFixtureFullCoverageGatePolicy() as Record<string, JsonValue>;
  const { incompleteEvidenceAction: _removed, ...withoutAction } = full;
  void _removed;
  const refusals: readonly { readonly label: string; readonly gatePolicy: Record<string, JsonValue>; readonly expected: string }[] = [
    { label: "IGNORE", gatePolicy: { ...full, incompleteEvidenceAction: "IGNORE" }, expected: "GATE_COVERAGE_INCOMPLETE" },
    // CORR3 §11.4 (existing rule, reused): constraints without an explicit incompleteEvidenceAction are semantically invalid.
    { label: "absent", gatePolicy: withoutAction, expected: "INVALID_PARAMETERS" },
    { label: "WARN (a recognized but non-fail-closed action)", gatePolicy: { ...full, incompleteEvidenceAction: "WARN" }, expected: "GATE_COVERAGE_INCOMPLETE" },
    { label: "unrecognized action", gatePolicy: { ...full, incompleteEvidenceAction: "SHRUG" }, expected: "INVALID_PARAMETERS" },
  ];
  for (const { label, gatePolicy, expected } of refusals) {
    const parsed = parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, gatePolicy });
    assert.equal(parsed.outcome.kind, expected, label);
  }
  for (const action of ["REVIEW_REQUIRED", "UNSAFE_TO_AUTO_TRANSLATE", "BLOCKED"]) {
    assert.equal(kindOf(parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, gatePolicy: { ...full, incompleteEvidenceAction: action } })), "PARSED", action);
  }
});

void test("PO9: the valid B order is enforced -- attributes authored before positions is INVALID_OPERATION_ORDER, never silently reordered", () => {
  const parsed = parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, normalLevels: TEST_ONLY_NORMAL_LEVELS, attributesBeforePositions: true });
  assert.equal(parsed.outcome.kind, "INVALID_OPERATION_ORDER");
});

void test("PO10: existing semantic validity still applies -- a NORMAL constraint without NORMAL quantization, and a UV-seam constraint with protectUvSeams false, are INVALID_PARAMETERS", () => {
  const withNormalConstraint = parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, gatePolicy: buildPolicyFixtureFullCoverageGatePolicy({ normal: true, texcoord: false }) });
  assert.equal(withNormalConstraint.outcome.kind, "INVALID_PARAMETERS");
  const uvSeamsOff = parsePolicyFixturePrecisionOnlyTier({ ...BASE_SPEC, protectUvSeams: false });
  assert.equal(uvSeamsOff.outcome.kind, "INVALID_PARAMETERS");
});

void test("PO11: the evaluator capability must be admitted at the v3 implementation version", () => {
  assert.equal(RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION, "geometry-preservation-evaluator-v3");
  const noEvaluator = parsePolicyFixturePrecisionOnlyTier(BASE_SPEC, buildPolicyFixtureManifest(false));
  assert.equal(noEvaluator.outcome.kind, "MISSING_REQUIRED_CAPABILITY");

  const current = buildPolicyFixtureManifest(true);
  const staleEntries = Array.from(current.capabilities.values()).map((entry) =>
    entry.capability === GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY ? { ...entry, implementationVersion: "geometry-preservation-evaluator-v2" } : entry,
  );
  const staleManifest: ToolchainManifest = { ...current, capabilities: createCapabilityManifest(staleEntries) };
  const stale = parsePolicyFixturePrecisionOnlyTier(BASE_SPEC, staleManifest);
  assert.equal(stale.outcome.kind, "MISSING_REQUIRED_CAPABILITY");
  if (stale.outcome.kind === "MISSING_REQUIRED_CAPABILITY") assert.match(stale.outcome.reason, /geometry-preservation-evaluator-v2/);
});

void test("PO12: legacy isolation -- the legacy Stage-40 parser still rejects the `preservation` key, and the legacy ladder parser never accepts a precision-only recipe", () => {
  const { parsed } = mustParse();
  const legacyStage40 = parseGeometryPrecisionTierIntent({
    resolvedRecipe: parsed.resolvedRecipe,
    toolchainIdentity: parsed.toolchainIdentity,
    geometryAnalysisIdentity: parsed.geometryAnalysisIdentity,
    toolchainManifest: parsed.toolchainManifest,
  });
  assert.equal(legacyStage40.kind, "INVALID_PARAMETERS");
  if (legacyStage40.kind === "INVALID_PARAMETERS") assert.match(legacyStage40.reason, /preservation/);

  const legacyLadder = parseCandidateLadderTierIntent({
    resolvedRecipe: parsed.resolvedRecipe,
    toolchainIdentity: parsed.toolchainIdentity,
    toolchainManifest: parsed.toolchainManifest,
    geometryAnalysisIdentity: parsed.geometryAnalysisIdentity,
  });
  assert.notEqual(legacyLadder.kind, "PARSED", "a recipe without SimplifyMesh is never a legacy ladder tier");
});

void test("PO13: identity -- the same recipe is deterministic; a changed gate limit, step or attribute policy changes RecipeHash and LogicalOutputIdentity", () => {
  const a = mustParse().tierIntent.precisionTierIntent;
  const b = mustParse().tierIntent.precisionTierIntent;
  assert.equal(a.recipeHash, b.recipeHash);
  assert.equal(a.logicalOutputIdentity, b.logicalOutputIdentity);

  const distinct = [
    mustParse({ positionStep: 0.1 }).tierIntent.precisionTierIntent,
    mustParse({ positionStep: TEST_ONLY_POSITION_STEP, normalLevels: TEST_ONLY_NORMAL_LEVELS }).tierIntent.precisionTierIntent,
  ];
  const fullGate = buildPolicyFixtureFullCoverageGatePolicy() as Record<string, { limit: number; onViolation: string }>;
  const loosened = { ...fullGate, maxSilhouetteXorOverUnion: { ...(fullGate["maxSilhouetteXorOverUnion"] ?? { limit: 0.5, onViolation: "REVIEW_REQUIRED" }), limit: 0.4 } };
  distinct.push(mustParse({ ...BASE_SPEC, gatePolicy: loosened as unknown as JsonValue }).tierIntent.precisionTierIntent);
  for (const other of distinct) {
    assert.notEqual(other.recipeHash, a.recipeHash);
    assert.notEqual(other.logicalOutputIdentity, a.logicalOutputIdentity);
  }
});

// ---------------------------------------------------------------------------
// PG: worker payload / result wire guards.
// ---------------------------------------------------------------------------

void test("PG1: the genuinely dispatched payload satisfies the precision-only guard and is REJECTED by the legacy guard; a legacy payload is the reverse", async () => {
  const { payload } = await genuineWireParts();
  assert.equal(isGeometryCandidateWorkerPayload(payload), false, "the legacy guard must reject the precision-only marker");

  const ladderRun = await runPolicyFixtureLadder(buildPolicyFixtureLadder(policyFixtureSameSpec({ position: true })));
  const legacyPayload = ladderRun.dispatched[0];
  assert.ok(legacyPayload !== undefined);
  assert.equal(isGeometryCandidateWorkerPayload(legacyPayload), true);
  assert.equal(isGeometryPrecisionOnlyWorkerPayload(legacyPayload), false);
});

void test("PG2: the precision-only payload guard is closed and self-consistent -- no simplification, one identity, strict derived BASELINE intent, required validation/budget/precision", async () => {
  const { payload } = await genuineWireParts();
  const base = payload as unknown as Record<string, unknown>;
  const intent = payload.precisionOnly.preservationIntent;
  const withPrecisionOnly = (precisionOnly: unknown): unknown => ({ ...base, precisionOnly });
  const rejected: readonly { readonly label: string; readonly value: unknown }[] = [
    { label: "simplification added", value: { ...base, simplification: { targetTriangleCount: 10, targetError: 0.1 } } },
    { label: "identities differ", value: { ...base, geometryPrecisionLogicalOutputIdentity: createLogicalOutputIdentity("logical-output:forged") } },
    { label: "unknown topologyBasis", value: withPrecisionOnly({ ...payload.precisionOnly, topologyBasis: "SIMPLIFIED" }) },
    { label: "extra precisionOnly key", value: withPrecisionOnly({ ...payload.precisionOnly, extra: 1 }) },
    { label: "mode not BASELINE", value: withPrecisionOnly({ ...payload.precisionOnly, preservationIntent: { ...intent, mode: "ATTRIBUTE_AWARE" } }) },
    { label: "attribute weights present", value: withPrecisionOnly({ ...payload.precisionOnly, preservationIntent: { ...intent, attributeWeights: [{ attribute: "NORMAL", weight: 1 }] } }) },
    { label: "primitive borders protected", value: withPrecisionOnly({ ...payload.precisionOnly, preservationIntent: { ...intent, protectPrimitiveBorders: true } }) },
    { label: "fallback not NONE", value: withPrecisionOnly({ ...payload.precisionOnly, preservationIntent: { ...intent, fallback: "RETRY_BASELINE" } }) },
    { label: "precisionOnly absent", value: (({ precisionOnly: _omit, ...rest }) => (void _omit, rest))(base) },
    { label: "preservationValidation absent", value: (({ preservationValidation: _omit, ...rest }) => (void _omit, rest))(base) },
    { label: "geometryPrecision absent", value: (({ geometryPrecision: _omit, ...rest }) => (void _omit, rest))(base) },
    { label: "preservationResourceBudget absent", value: (({ preservationResourceBudget: _omit, ...rest }) => (void _omit, rest))(base) },
  ];
  for (const { label, value } of rejected) {
    assert.equal(isGeometryPrecisionOnlyWorkerPayload(value), false, label);
  }
});

void test("PG3: the result guard accepts the genuine PRECISION_ONLY_OUTCOME and refuses a precision-only result that also claims a simplification outcome", async () => {
  const { result } = await genuineWireParts();
  assert.equal(isGeometryCandidateWorkerResult(result), true);
  assert.equal(isGeometryCandidateWorkerResult({ ...result, candidateOutcome: { kind: "NO_REDUCTION" } }), false);
  assert.equal(isGeometryCandidateWorkerResult({ ...result, topologyStage: { kind: "NOT_A_STAGE" } }), false);
  assert.equal(isGeometryCandidateWorkerResult({ ...result, topologyStage: { kind: "NO_TOPOLOGY_REDUCTION", simplifierInvoked: true, preparedTriangleCount: 256, preparedVertexCount: 10 } }), false, "simplifierInvoked must be the literal false");
});

void test("PG4: findPrecisionOnlyResultInconsistency -- the genuine result is consistent; each defect is named", async () => {
  const { payload, result } = await genuineWireParts();
  assert.equal(findPrecisionOnlyResultInconsistency(result, payload), undefined);

  const precision = result.geometryPrecisionOutcome;
  assert.ok(precision !== undefined && precision.kind === "GENERATED");
  if (precision === undefined || precision.kind !== "GENERATED") throw new Error("unreachable");

  const without = (key: "geometryPrecisionOutcome" | "tangentRepairOutcome" | "preservationEvaluation" | "geometryAttributeOutcome"): PrecisionOnlyWorkerResult => {
    const { [key]: _omit, ...rest } = result;
    void _omit;
    return rest;
  };
  assert.match(findPrecisionOnlyResultInconsistency(without("geometryPrecisionOutcome"), payload) ?? "", /Stage-40/);
  assert.match(findPrecisionOnlyResultInconsistency(without("tangentRepairOutcome"), payload) ?? "", /tangent/);
  assert.match(findPrecisionOnlyResultInconsistency(without("preservationEvaluation"), payload) ?? "", /evaluation/);
  assert.match(findPrecisionOnlyResultInconsistency(without("geometryAttributeOutcome"), payload) ?? "", /attribute/);

  assert.ok(result.topologyStage.kind === "NO_TOPOLOGY_REDUCTION");
  if (result.topologyStage.kind !== "NO_TOPOLOGY_REDUCTION") throw new Error("unreachable");
  const wrongCount = { ...result, topologyStage: { ...result.topologyStage, preparedTriangleCount: result.topologyStage.preparedTriangleCount - 1 } };
  assert.match(findPrecisionOnlyResultInconsistency(wrongCount, payload) ?? "", /preparedTriangleCount/);

  const wrongBasis = { ...result, geometryPrecisionOutcome: { ...precision, candidate: { ...precision.candidate, topologyBasisKind: "GENERATED_TOPOLOGY_CANDIDATE" as const } } };
  assert.match(findPrecisionOnlyResultInconsistency(wrongBasis, payload) ?? "", /NO_TOPOLOGY_REDUCTION/);

  const fewerTriangles = { ...result, geometryPrecisionOutcome: { ...precision, candidate: { ...precision.candidate, indices: precision.candidate.indices.slice(0, precision.candidate.indices.length - 3) } } };
  assert.match(findPrecisionOnlyResultInconsistency(fewerTriangles, payload) ?? "", /prepared/);

  const unavailable = { ...result, topologyStage: { kind: "PRESERVATION_INPUT_UNAVAILABLE" as const, reason: "x" } };
  assert.match(findPrecisionOnlyResultInconsistency(unavailable, payload) ?? "", /downstream/);
});

// ---------------------------------------------------------------------------
// PH: host re-verification of an untrusted worker peer.
// ---------------------------------------------------------------------------

void test("PH1: a forged worker value is never relayed as evidence -- tampered identities are IDENTITY_MISMATCH, structural lies are MALFORMED_WORKER_RESULT, a CANDIDATE_OUTCOME-shaped lie is MALFORMED", async () => {
  const { result } = await genuineWireParts();
  const spec: PolicyFixturePrecisionOnlySpec = { positionStep: TEST_ONLY_POSITION_STEP, normalLevels: TEST_ONLY_NORMAL_LEVELS };
  const forgedIdentity = createLogicalOutputIdentity("logical-output:forged");
  const precision = result.geometryPrecisionOutcome;
  assert.ok(precision !== undefined && precision.kind === "GENERATED");
  if (precision === undefined || precision.kind !== "GENERATED") throw new Error("unreachable");
  const evaluation = result.preservationEvaluation;
  assert.ok(evaluation !== undefined && evaluation.kind === "EVALUATED");
  if (evaluation === undefined || evaluation.kind !== "EVALUATED") throw new Error("unreachable");

  const cases: readonly { readonly label: string; readonly expected: string; readonly forge: unknown }[] = [
    { label: "evaluation identity", expected: "IDENTITY_MISMATCH", forge: { ...result, preservationEvaluation: { kind: "EVALUATED", evaluation: { ...evaluation.evaluation, logicalOutputIdentity: forgedIdentity } } } },
    { label: "Stage-40 identity", expected: "IDENTITY_MISMATCH", forge: { ...result, geometryPrecisionOutcome: { kind: "GENERATED", candidate: { ...precision.candidate, logicalOutputIdentity: forgedIdentity } } } },
    // Dropping Stage 40 leaves the evaluation bound to an identity the host cannot derive without it -> the evaluation-identity check fires first.
    { label: "Stage 40 silently absent", expected: "IDENTITY_MISMATCH", forge: (({ geometryPrecisionOutcome: _omit, ...rest }) => (void _omit, rest))(result) },
    { label: "prepared count lies", expected: "MALFORMED_WORKER_RESULT", forge: { ...result, topologyStage: { kind: "NO_TOPOLOGY_REDUCTION", simplifierInvoked: false, preparedTriangleCount: 7, preparedVertexCount: 10 } } },
    { label: "simplification-shaped outcome", expected: "MALFORMED_WORKER_RESULT", forge: { ...result, outcome: "CANDIDATE_OUTCOME" } },
    { label: "unsolicited basis mismatch", expected: "MALFORMED_WORKER_RESULT", forge: { outcome: "PREPARED_BASIS_MISMATCH", reasonCode: "PREPARED_BASIS_MISMATCH", field: "PREPARED_TRIANGLE_COUNT", expectedPreparedTriangleCount: 256, actualPreparedTriangleCount: 100 } },
    { label: "not a result at all", expected: "MALFORMED_WORKER_RESULT", forge: { hello: "world" } },
  ];
  for (const { label, expected, forge } of cases) {
    const forgedRun = await runPolicyFixturePrecisionOnlyJob(spec, { uv: true }, { forgeWorkerValue: () => forge });
    assert.equal(forgedRun.outcome.state, expected, label);
  }
});

void test("PH2: REJECTED_BEFORE_DISPATCH -- an untrusted tier intent, an unproven toolchain manifest and a missing execution budget never reach a worker", async () => {
  const { parsed, tierIntent } = mustParse({ positionStep: TEST_ONLY_POSITION_STEP, normalLevels: TEST_ONLY_NORMAL_LEVELS });
  const basePayload = buildPolicyFixturePrecisionOnlyBasePayload(parsed.geometryAnalysisIdentity, { uv: true });
  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  let dispatchCount = 0;
  const original = runner.startJob.bind(runner);
  runner.startJob = (options) => {
    dispatchCount += 1;
    return original(options);
  };
  const execution = {
    basisResourceBudget: { maxMeshPrimitiveCount: 10, maxAggregatePositionVertexCount: 10_000, maxAggregatePositionScalarCount: 100_000 },
    quantizationResourceBudget: { maxVertexCount: 10_000, maxScalarCount: 100_000, maxOutputBufferBytes: 10_000_000 },
    applyToDocument: false,
  };
  const attributeBudget = { maxVertexCount: 10_000, maxIndexCount: 30_000, maxTexcoordSetCount: 8, maxScalarCount: 1_000_000, maxOutputBufferBytes: 8_000_000 };

  const untrusted = startGeometryPrecisionOnlyCandidateJob({ runner, tierIntent: { ...tierIntent }, basePayload, execution: { ...execution, attributeResourceBudget: attributeBudget }, toolchainManifest: parsed.toolchainManifest });
  assert.equal(untrusted.jobId, undefined);
  assert.equal((await untrusted.outcome).state, "REJECTED_BEFORE_DISPATCH");

  const unproven = startGeometryPrecisionOnlyCandidateJob({ runner, tierIntent, basePayload, execution: { ...execution, attributeResourceBudget: attributeBudget }, toolchainManifest: buildPolicyFixtureManifest(false) });
  assert.equal((await unproven.outcome).state, "REJECTED_BEFORE_DISPATCH");

  const noAttributeBudget = startGeometryPrecisionOnlyCandidateJob({ runner, tierIntent, basePayload, execution, toolchainManifest: parsed.toolchainManifest });
  const noBudgetOutcome = await noAttributeBudget.outcome;
  assert.equal(noBudgetOutcome.state, "REJECTED_BEFORE_DISPATCH");
  if (noBudgetOutcome.state === "REJECTED_BEFORE_DISPATCH") assert.match(noBudgetOutcome.reason, /attributeResourceBudget/);

  assert.equal(dispatchCount, 0, "no worker may be dispatched for a rejected request");
});

void test("PH3: the LEGACY host job fails closed on a precision-only worker value -- it can never relay one as a simplification candidate", async () => {
  const { result } = await genuineWireParts();
  const ladderRun = await runPolicyFixtureLadder(buildPolicyFixtureLadder(policyFixtureSameSpec({ position: true })));
  const legacyPayload = ladderRun.dispatched[0];
  assert.ok(legacyPayload !== undefined && isGeometryCandidateWorkerPayload(legacyPayload));

  const runner = new ProcessingJobRunner(createGeometryCandidateOnlyTrustedWorkerEntrypoints());
  const original = runner.startJob.bind(runner);
  runner.startJob = (startOptions) => {
    const handle = original(startOptions);
    return {
      ...handle,
      outcome: handle.outcome.then((outcome) => (outcome.state === "SUCCEEDED" ? { ...outcome, result: { ...outcome.result, value: result as never } } : outcome)),
    };
  };
  const outcome = await startGeometryCandidateJob({ runner, payload: legacyPayload, timeoutMs: 30_000 }).outcome;
  assert.equal(outcome.state, "MALFORMED_WORKER_RESULT");
});

// ---------------------------------------------------------------------------
// PT: topology-stage resolution.
// ---------------------------------------------------------------------------

void test("PT1: the topology-stage vocabulary is closed and the simplifier-free stage never reports the simplifier as invoked", async () => {
  assert.deepEqual([...GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS], ["NO_TOPOLOGY_REDUCTION", "NOT_READY_FOR_PRECISION_ONLY", "UNSUPPORTED_PRIMITIVE", "RESOURCE_LIMIT", "PRESERVATION_INPUT_UNAVAILABLE"]);
  const { result } = await genuineWireParts();
  assert.equal(result.topologyStage.kind, "NO_TOPOLOGY_REDUCTION");
  if (result.topologyStage.kind === "NO_TOPOLOGY_REDUCTION") {
    assert.equal(result.topologyStage.simplifierInvoked, false);
    assert.equal(result.topologyStage.preparedTriangleCount, 256);
  }
  assert.equal(typeof resolveGeometryPrecisionOnlyTopologyStage, "function");
});
