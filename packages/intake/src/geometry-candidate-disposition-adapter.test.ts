/**
 * Test category: RSP-6G-E (Layer 1 adapter) -- the thin projection of the REAL runtime outcome unions onto the pure disposition evaluator's facts.
 *
 * AX  mechanical exhaustiveness: every runtime union the adapter classifies is read from its declaring SOURCE and compared with the adapter's total
 *     classification table (a new upstream variant fails here and fails to compile in the adapter);
 * AJ  every job state; AS every simplifier outcome kind; AP every precision-only topology stage / state; AN the DF-1 no-transform shapes; AB basis binding;
 * AG generated-candidate downstream classification (tangent, cleanup, Stage 40, preservation); AC slot context (admission, catalog, scale risk);
 * AQ quantization-request derivation; AZ purity / determinism / no free-text parsing / no storage or export reach.
 *
 * The outcome fixtures below carry only the fields the adapter reads (they are synthetic and TEST_ONLY); the real worker path, the real D resolver /
 * catalog and the real admission policy are exercised in `geometry-candidate-disposition-integration.test.ts`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  GEOMETRY_DISPOSITION_ADMISSION_OUTCOMES,
  GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
  GEOMETRY_POLICY_CATALOG_V1,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  findRequiredGateCoverageKinds,
  resolveGeometryPolicy,
  resolveGeometryTierExecutionShape,
  resolveGeometryTopologyTarget,
  type AssetSafeCleanupEvidence,
  type CandidateLadderTier,
  type GeometryAttributeCandidate,
  type GeometryAssetRole,
  type GeometryCandidateDisposition,
  type GeometryCandidatePreservationEvaluation,
  type GeometryCandidatePreservationEvaluationOutcome,
  type GeometryDispositionGateFacts,
  type GeometryMeshLocalPrecisionScaleEvidence,
  type GeometryPolicyResolution,
  type GeometryPrecisionCandidate,
  type GeometryPrecisionIntent,
  type GeometryPreparationResult,
  type GeometryPreservationGateCoverageKind,
  type GeometryRelevanceHint,
  type GeometryTargetResolutionRecord,
  type StaticGeometryCandidate,
  type StaticGeometryCandidateOutcome,
  type TangentRepairOutcome,
} from "@retrostage-prep/geometry";

import { GEOMETRY_ADMISSION_OUTCOMES, GEOMETRY_ADMISSION_VERSION, type GeometryAdmissionDecision } from "./geometry-admission-policy.ts";
import {
  GEOMETRY_ATTRIBUTE_OUTCOME_CLASS,
  GEOMETRY_JOB_STATE_CLASS,
  GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS,
  GEOMETRY_PRECISION_ONLY_TOPOLOGY_CLASS,
  GEOMETRY_PRECISION_OUTCOME_CLASS,
  GEOMETRY_PRESERVATION_OUTCOME_CLASS,
  GEOMETRY_SLOT_INVALID_INPUT_CODES,
  GEOMETRY_STATIC_OUTCOME_CLASS,
  GEOMETRY_TANGENT_OUTCOME_STANDING,
  assessGeometryCandidateSlotDisposition,
  deriveQuantizationRequestFromPrecisionTierIntent,
  deriveQuantizationRequestFromResolution,
  projectGeometryCandidateSlotToDispositionInput,
  type GeometryCandidateSlotAssessment,
  type GeometryCandidateSlotInput,
  type GeometryDispositionQuantizationRequest,
  type GeometrySlotRun,
} from "./geometry-candidate-disposition-adapter.ts";
import type { GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import type { GeometryAttributeWorkerOutcome, GeometryPrecisionWorkerOutcome } from "./geometry-candidate-worker-protocol.ts";
import { GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS, type GeometryPrecisionOnlyTopologyStage } from "./geometry-precision-only-topology-stage.ts";
import type { GeometryPrecisionOnlyJobOutcome } from "./geometry-precision-only-job.ts";
import { buildCatalogChain } from "./geometry-policy-catalog-chain-fixture.ts";
import { computeGeometryPreparationEvidenceIdentity } from "./geometry-prepared-target-resolution.ts";

// ---------------------------------------------------------------------------
// reading declaring sources (the mechanical half of the exhaustiveness proof)
// ---------------------------------------------------------------------------

const SOURCE_ROOT = fileURLToPath(new URL(".", import.meta.url));
const GEOMETRY_SOURCE_ROOT = fileURLToPath(new URL("../../geometry/src/", import.meta.url));

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** The members of `export type <typeName> = | {<discriminant>: "X"} | ...`, read from the declaring source (comments removed). */
function unionMembers(file: string, typeName: string, discriminant: string): string[] {
  const code = stripComments(readFileSync(file, "utf8"));
  const start = code.indexOf(`export type ${typeName} =`);
  assert.notEqual(start, -1, `${typeName} must be declared in ${file}`);
  const rest = code.slice(start + 1);
  const next = rest.search(/\n(?:export |const |function |interface |type )/);
  const block = next === -1 ? rest : rest.slice(0, next);
  return [...block.matchAll(new RegExp(`\\b${discriminant}: "([A-Z0-9_]+)"`, "g"))].map((match) => match[1] as string);
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

function assertTableCovers(table: Readonly<Record<string, string>>, members: readonly string[], label: string): void {
  assert.equal(new Set(members).size, members.length, `${label}: the declaring source lists a member twice`);
  assert.deepEqual(sorted(Object.keys(table)), sorted(members), `${label}: the adapter's classification table must cover exactly the declared members`);
}

const JOB_STATES = unionMembers(`${SOURCE_ROOT}geometry-candidate-job.ts`, "GeometryCandidateJobOutcome", "state");
const PRECISION_ONLY_STATES = [
  "PRECISION_ONLY_OUTCOME",
  // The union block also names the excluded `CANDIDATE_OUTCOME` (`Exclude<GeometryCandidateJobOutcome, { state: "CANDIDATE_OUTCOME" }>`); only its OWN state counts here.
  ...unionMembers(`${SOURCE_ROOT}geometry-precision-only-job.ts`, "GeometryPrecisionOnlyJobOutcome", "state").filter((state) => state !== "CANDIDATE_OUTCOME"),
  ...JOB_STATES.filter((state) => state !== "CANDIDATE_OUTCOME"),
];

void test("AX1: every state of GeometryCandidateJobOutcome (11) and GeometryPrecisionOnlyJobOutcome (12) is classified, read from the declaring source", () => {
  assert.equal(JOB_STATES.length, 11);
  assertTableCovers(GEOMETRY_JOB_STATE_CLASS, JOB_STATES, "GeometryCandidateJobOutcome.state");
  assert.equal(PRECISION_ONLY_STATES.length, 12);
  assert.ok(/readonly state: "PRECISION_ONLY_OUTCOME"/.test(readFileSync(`${SOURCE_ROOT}geometry-precision-only-job.ts`, "utf8")), "PRECISION_ONLY_OUTCOME is declared on the evidence interface");
  assertTableCovers(GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS, PRECISION_ONLY_STATES, "GeometryPrecisionOnlyJobOutcome.state");
});

void test("AX2: every kind of StaticGeometryCandidateOutcome (10) is classified", () => {
  const members = unionMembers(`${GEOMETRY_SOURCE_ROOT}static-candidate-types.ts`, "StaticGeometryCandidateOutcome", "kind");
  assert.equal(members.length, 10);
  assertTableCovers(GEOMETRY_STATIC_OUTCOME_CLASS, members, "StaticGeometryCandidateOutcome.kind");
});

void test("AX3: every kind of GeometryPrecisionWorkerOutcome (5) and GeometryAttributeWorkerOutcome (7) is classified", () => {
  const protocol = `${SOURCE_ROOT}geometry-candidate-worker-protocol.ts`;
  const protocolText = stripComments(readFileSync(protocol, "utf8"));
  assert.ok(/export type GeometryPrecisionWorkerOutcome =\s*\|\s*GeometryPrecisionCandidateOutcome/.test(protocolText), "the worker precision outcome extends the pure precision outcome");
  assert.ok(/export type GeometryAttributeWorkerOutcome =\s*\|\s*GeometryAttributeCandidateOutcome/.test(protocolText), "the worker attribute outcome extends the pure attribute outcome");
  const precision = [
    ...unionMembers(`${GEOMETRY_SOURCE_ROOT}geometry-precision-candidate-types.ts`, "GeometryPrecisionCandidateOutcome", "kind"),
    ...unionMembers(protocol, "GeometryPrecisionWorkerOutcome", "kind"),
  ];
  assert.equal(precision.length, 5);
  assertTableCovers(GEOMETRY_PRECISION_OUTCOME_CLASS, precision, "GeometryPrecisionWorkerOutcome.kind");
  const attribute = [
    ...unionMembers(`${GEOMETRY_SOURCE_ROOT}geometry-attribute-quantization-types.ts`, "GeometryAttributeCandidateOutcome", "kind"),
    ...unionMembers(protocol, "GeometryAttributeWorkerOutcome", "kind"),
  ];
  assert.equal(attribute.length, 7);
  assertTableCovers(GEOMETRY_ATTRIBUTE_OUTCOME_CLASS, attribute, "GeometryAttributeWorkerOutcome.kind");
});

void test("AX4: every kind of TangentRepairOutcome (8), GeometryCandidatePreservationEvaluationOutcome (3) and the precision-only topology stage (5) is classified", () => {
  const tangent = unionMembers(`${GEOMETRY_SOURCE_ROOT}tangent-regeneration-types.ts`, "TangentRepairOutcome", "kind");
  assert.equal(tangent.length, 8);
  assertTableCovers(GEOMETRY_TANGENT_OUTCOME_STANDING, tangent, "TangentRepairOutcome.kind");
  const preservation = unionMembers(`${GEOMETRY_SOURCE_ROOT}geometry-preservation-types.ts`, "GeometryCandidatePreservationEvaluationOutcome", "kind");
  assert.equal(preservation.length, 3);
  assertTableCovers(GEOMETRY_PRESERVATION_OUTCOME_CLASS, preservation, "GeometryCandidatePreservationEvaluationOutcome.kind");
  const topology = unionMembers(`${SOURCE_ROOT}geometry-precision-only-topology-stage.ts`, "GeometryPrecisionOnlyTopologyStage", "kind");
  assert.equal(topology.length, 5);
  assertTableCovers(GEOMETRY_PRECISION_ONLY_TOPOLOGY_CLASS, topology, "GeometryPrecisionOnlyTopologyStage.kind");
  assert.deepEqual(sorted(GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS), sorted(topology), "the stage-kind constant agrees with the declared union");
});

void test("AX5: the heavy-source admission outcomes are exactly the evaluator's admission outcomes minus NOT_CONSULTED (and NOT_CONSULTED has no admission twin)", () => {
  assert.deepEqual(sorted(GEOMETRY_ADMISSION_OUTCOMES), sorted(GEOMETRY_DISPOSITION_ADMISSION_OUTCOMES.filter((outcome) => outcome !== "NOT_CONSULTED")));
  assert.equal((GEOMETRY_ADMISSION_OUTCOMES as readonly string[]).includes("NOT_CONSULTED"), false);
});

void test("AX6: the classification values are drawn from closed sets, and the slot invalid-input codes are machine codes", () => {
  const jobClasses = new Set(["INSPECT_OUTCOME", "NOT_EVALUATED", "CANDIDATE_ABSENT", "PREPARED_BASIS_MISMATCH"]);
  for (const value of [...Object.values(GEOMETRY_JOB_STATE_CLASS), ...Object.values(GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS)]) assert.ok(jobClasses.has(value), value);
  assert.equal(Object.values(GEOMETRY_JOB_STATE_CLASS).filter((value) => value === "INSPECT_OUTCOME").length, 1);
  assert.equal(Object.values(GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS).filter((value) => value === "INSPECT_OUTCOME").length, 1);
  for (const code of GEOMETRY_SLOT_INVALID_INPUT_CODES) assert.match(code, /^[A-Z][A-Z0-9_]*$/);
  assert.equal(new Set(GEOMETRY_SLOT_INVALID_INPUT_CODES).size, GEOMETRY_SLOT_INVALID_INPUT_CODES.length);
});

// ---------------------------------------------------------------------------
// fixtures (TEST_ONLY: synthetic outcomes that carry exactly the fields the adapter reads)
// ---------------------------------------------------------------------------

/** A typed view of a partial fixture. The adapter reads only the fields the fixtures below set. */
function partial<T>(value: unknown): T {
  return value as T;
}

const PREPARED_TRIANGLES = 2000;
const REDUCED_TRIANGLES = 800;
const BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const;

function preparation(triangleCountAfter: number, sourceGraphHash = "sha256:rsp6ge-adapter"): GeometryPreparationResult {
  return partial<GeometryPreparationResult>({
    preparationVersion: "rsp6b.preparation.v1",
    identity: { sourceGraphHash, primitiveLocatorValue: "prim:0", meshLocatorValue: "mesh:0" },
    normalization: { kind: "NO_CONVERSION_NEEDED" },
    repairAssessments: [],
    appliedRepairs: [],
    metrics: { vertexCountBefore: triangleCountAfter * 3, vertexCountAfter: triangleCountAfter * 3, triangleCountBefore: triangleCountAfter, triangleCountAfter, countsChangedOnlyDueToTechnicalCleanup: true },
    readyForDownstreamSimplification: true,
  });
}

const PREPARATION = preparation(PREPARED_TRIANGLES);

function policyResolution(role: GeometryAssetRole, relevance: GeometryRelevanceHint, precisionLevel: GeometryPrecisionIntent, preparedTriangleCount: number): GeometryPolicyResolution {
  const outcome = resolveGeometryPolicy({ role, relevance, precisionLevel, preparedBounds: BOUNDS, preparedTriangleCount, attributePresence: { normal: true, texcoordSet0: true } }, GEOMETRY_POLICY_CATALOG_V1);
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

function targetRecord(resolution: GeometryPolicyResolution, tier: CandidateLadderTier, prep: GeometryPreparationResult): GeometryTargetResolutionRecord {
  const outcome = resolveGeometryTopologyTarget({
    basis: {
      identity: { sourceGraphHash: prep.identity.sourceGraphHash, primitiveLocatorValue: prep.identity.primitiveLocatorValue, meshLocatorValue: prep.identity.meshLocatorValue },
      preparedTriangleCount: prep.metrics.triangleCountAfter ?? 0,
      preparationEvidenceIdentity: computeGeometryPreparationEvidenceIdentity(prep),
    },
    tier,
    role: resolution.role,
    relevance: resolution.relevance,
    policy: resolution.targetResolutionPolicy,
  });
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.record;
}

const RESOLUTION = policyResolution("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", PREPARED_TRIANGLES);
const TARGET_RECORD = targetRecord(RESOLUTION, "Balanced", PREPARATION);
/** A prepared basis too small to reduce: DF-1 resolves `NO_REDUCTION_NEEDED`. */
const TINY_PREPARATION = preparation(1);
const NO_REDUCTION_RECORD = targetRecord(policyResolution("STATIC_PROP", "DISTANT", "PRECISION_MEDIUM", 1), "Balanced", TINY_PREPARATION);

const NO_QUANTIZATION: GeometryDispositionQuantizationRequest = { position: false, normal: false, texcoord: false };
const POSITION_ONLY: GeometryDispositionQuantizationRequest = { position: true, normal: false, texcoord: false };
const ATTRIBUTES_ONLY: GeometryDispositionQuantizationRequest = { position: false, normal: true, texcoord: true };

const PROCESS_DECISION: GeometryAdmissionDecision = {
  version: GEOMETRY_ADMISSION_VERSION,
  outcome: "PROCESS",
  reasons: [{ code: "WITHIN_FULL_EVIDENCE_BOUNDS" }],
  facts: { sourceBytes: 1000, primitiveCount: 1, sourceTriangleCount: PREPARED_TRIANGLES, largestPrimitiveTriangleCount: PREPARED_TRIANGLES, smallestPrimitiveTriangleCount: PREPARED_TRIANGLES, primitivesWithinFullEvidenceBoundCount: 1 },
};

function decision(outcome: GeometryAdmissionDecision["outcome"], codes: readonly GeometryAdmissionDecision["reasons"][number]["code"][]): GeometryAdmissionDecision {
  return { ...PROCESS_DECISION, outcome, reasons: codes.map((code) => ({ code })) };
}

function indices(triangleCount: number): Uint32Array {
  return new Uint32Array(triangleCount * 3);
}

const GENERATED_TOPOLOGY: StaticGeometryCandidateOutcome = { kind: "GENERATED", candidate: partial<StaticGeometryCandidate>({ indices: indices(REDUCED_TRIANGLES) }) };

function precisionGenerated(triangleCount: number): GeometryPrecisionWorkerOutcome {
  return { kind: "GENERATED", candidate: partial<GeometryPrecisionCandidate>({ indices: indices(triangleCount) }) };
}

const ATTRIBUTE_GENERATED: GeometryAttributeWorkerOutcome = { kind: "GENERATED", candidate: partial<GeometryAttributeCandidate>({}) };

const BASE_REQUIRED = findRequiredGateCoverageKinds({ attributeQuantizationRequested: { normal: false, texcoord: false } });
const ATTRIBUTE_REQUIRED = findRequiredGateCoverageKinds({ attributeQuantizationRequested: { normal: true, texcoord: true } });

type Violation = "BLOCKED" | "UNSAFE_TO_AUTO_TRANSLATE" | "REVIEW_REQUIRED" | "WARN";

/** A self-consistent gate fact in the shape of the real evaluation's `{overallStatus, diagnostics, gateCoverage}`. */
function gate(options: { configured?: readonly GeometryPreservationGateCoverageKind[]; unmeasured?: readonly GeometryPreservationGateCoverageKind[]; diagnostics?: readonly { code: string; disposition: Violation }[] } = {}): GeometryDispositionGateFacts {
  const configuredKinds = GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => (options.configured ?? BASE_REQUIRED).includes(kind));
  const unmeasuredKinds = configuredKinds.filter((kind) => (options.unmeasured ?? []).includes(kind));
  const diagnostics = (options.diagnostics ?? []).map((diagnostic) => ({ code: diagnostic.code, message: "TEST_ONLY free-text message that must never be read", disposition: diagnostic.disposition }));
  const rank: readonly string[] = ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED", "WARN"];
  const strongest = diagnostics.map((diagnostic) => diagnostic.disposition).sort((left, right) => rank.indexOf(left) - rank.indexOf(right))[0];
  const overallStatus = strongest === undefined ? "READY" : strongest === "WARN" ? "READY_WITH_WARNINGS" : strongest;
  return {
    overallStatus,
    diagnostics,
    gateCoverage: { configuredKinds, evaluatedKinds: configuredKinds.filter((kind) => !unmeasuredKinds.includes(kind)), unmeasuredKinds, isEmpty: configuredKinds.length === 0 },
  };
}

function evaluated(facts: GeometryDispositionGateFacts = gate()): GeometryCandidatePreservationEvaluationOutcome {
  return { kind: "EVALUATED", evaluation: partial<GeometryCandidatePreservationEvaluation>(facts) };
}

interface JobOptions {
  readonly topology?: StaticGeometryCandidateOutcome;
  readonly precision?: GeometryPrecisionWorkerOutcome;
  readonly attribute?: GeometryAttributeWorkerOutcome;
  readonly tangent?: TangentRepairOutcome;
  readonly preservation?: GeometryCandidatePreservationEvaluationOutcome | "ABSENT";
  readonly cleanup?: AssetSafeCleanupEvidence;
  readonly preparation?: GeometryPreparationResult;
}

function downstream(options: JobOptions) {
  return {
    ...(options.precision === undefined ? {} : { geometryPrecisionOutcome: options.precision }),
    ...(options.attribute === undefined ? {} : { geometryAttributeOutcome: options.attribute }),
    ...(options.tangent === undefined ? {} : { tangentRepairOutcome: options.tangent }),
    ...(options.preservation === "ABSENT" ? {} : { preservationEvaluation: options.preservation ?? evaluated() }),
    ...(options.cleanup === undefined ? {} : { assetSafeCleanupEvidence: options.cleanup }),
  };
}

function candidateJob(options: JobOptions = {}): GeometryCandidateJobOutcome {
  return partial<GeometryCandidateJobOutcome>({
    state: "CANDIDATE_OUTCOME",
    preparationResult: options.preparation ?? PREPARATION,
    mutationApplied: false,
    appliedRepairKinds: [],
    vertexStreamKnowledge: {},
    candidateOutcome: options.topology ?? GENERATED_TOPOLOGY,
    ...downstream(options),
  });
}

function precisionOnlyJob(options: JobOptions & { readonly stage?: GeometryPrecisionOnlyTopologyStage } = {}): GeometryPrecisionOnlyJobOutcome {
  return partial<GeometryPrecisionOnlyJobOutcome>({
    state: "PRECISION_ONLY_OUTCOME",
    preparationResult: options.preparation ?? TINY_PREPARATION,
    mutationApplied: false,
    appliedRepairKinds: [],
    vertexStreamKnowledge: {},
    topologyStage: options.stage ?? { kind: "NO_TOPOLOGY_REDUCTION", simplifierInvoked: false, preparedTriangleCount: 1, preparedVertexCount: 3 },
    ...downstream(options),
  });
}

const SIMPLIFICATION_RUN = (outcome: GeometryCandidateJobOutcome): GeometrySlotRun => ({ kind: "SIMPLIFICATION_JOB", outcome });

function slot(run: GeometrySlotRun, overrides: Partial<GeometryCandidateSlotInput> = {}): GeometryCandidateSlotInput {
  return { record: TARGET_RECORD, quantization: NO_QUANTIZATION, run, admission: PROCESS_DECISION, ...overrides };
}

function precisionOnlySlot(outcome: GeometryPrecisionOnlyJobOutcome, overrides: Partial<GeometryCandidateSlotInput> = {}): GeometryCandidateSlotInput {
  return { record: NO_REDUCTION_RECORD, quantization: POSITION_ONLY, run: { kind: "PRECISION_ONLY_JOB", outcome }, admission: PROCESS_DECISION, ...overrides };
}

type Assessed = Extract<GeometryCandidateSlotAssessment, { readonly kind: "ASSESSED" }>;

function assess(input: GeometryCandidateSlotInput): Assessed {
  const assessment = assessGeometryCandidateSlotDisposition(input);
  assert.equal(assessment.kind, "ASSESSED", assessment.kind === "ASSESSED" ? "" : `${assessment.kind}: ${assessment.code} at ${assessment.path}`);
  if (assessment.kind !== "ASSESSED") throw new Error("unreachable");
  return assessment;
}

function expectInvalid(input: GeometryCandidateSlotInput, code: string, path?: string): void {
  const assessment = assessGeometryCandidateSlotDisposition(input);
  assert.notEqual(assessment.kind, "ASSESSED", "the input must not be assessed");
  if (assessment.kind === "ASSESSED") return;
  assert.equal(assessment.code, code);
  if (path !== undefined) assert.equal(assessment.path, path);
}

function disposition(input: GeometryCandidateSlotInput): GeometryCandidateDisposition {
  return assess(input).evaluation.disposition;
}

function sourceCodes(assessed: Assessed, source: string): string[] {
  return assessed.evaluation.sourceEvidence.filter((entry) => entry.source === source).map((entry) => entry.code);
}

void test("AX0: the fixtures themselves are what they claim (a reducible TARGET basis, a NO_REDUCTION basis, the shapes they imply)", () => {
  assert.equal(TARGET_RECORD.resolved.kind, "TARGET_TRIANGLE_COUNT");
  assert.equal(NO_REDUCTION_RECORD.resolved.kind, "NO_REDUCTION_NEEDED");
  assert.equal(resolveGeometryTierExecutionShape(TARGET_RECORD, false).kind, "SIMPLIFICATION_TIER");
  assert.equal(resolveGeometryTierExecutionShape(NO_REDUCTION_RECORD, true).kind, "PRECISION_ONLY_TIER");
  assert.equal(resolveGeometryTierExecutionShape(NO_REDUCTION_RECORD, false).kind, "NO_TRANSFORM_CANDIDATE");
  assert.equal(TARGET_RECORD.basis.preparedTriangleCount, PREPARED_TRIANGLES);
  assert.deepEqual(BASE_REQUIRED.length, 7);
  assert.ok(ATTRIBUTE_REQUIRED.length > BASE_REQUIRED.length);
});

// ---------------------------------------------------------------------------
// AJ: every job state
// ---------------------------------------------------------------------------

const FREE_TEXT = "TEST_ONLY free text that must never be read";

type NonCandidateJobState = Exclude<GeometryCandidateJobOutcome["state"], "CANDIDATE_OUTCOME">;

const JOB_FIELDS: Readonly<Record<NonCandidateJobState, Readonly<Record<string, unknown>>>> = {
  ASSET_SAFE_CLEANUP_FAILED: { failureCode: "TEST_ONLY_CODE", reason: FREE_TEXT },
  PREPARED_BASIS_MISMATCH: { reasonCode: "PREPARED_BASIS_MISMATCH", field: "PREPARED_TRIANGLE_COUNT", expectedPreparedTriangleCount: PREPARED_TRIANGLES, actualPreparedTriangleCount: PREPARED_TRIANGLES - 1 },
  PRIMITIVE_NOT_FOUND: { reason: FREE_TEXT },
  BLOCKED_MISSING_REQUIRED_EXTENSION: { extensionName: "KHR_TEST_ONLY" },
  READ_FAILED: { reason: FREE_TEXT },
  IDENTITY_MISMATCH: { reason: FREE_TEXT },
  MALFORMED_WORKER_RESULT: {},
  FAILED: { failure: {} },
  CANCELLED: {},
  TIMED_OUT: { timeoutMs: 1 },
};
const NON_CANDIDATE_STATES = Object.keys(JOB_FIELDS) as NonCandidateJobState[];

function nonCandidateJob(state: NonCandidateJobState): GeometryCandidateJobOutcome {
  return partial<GeometryCandidateJobOutcome>({ state, ...JOB_FIELDS[state] });
}

function nonOutcomePrecisionOnlyJob(state: NonCandidateJobState | "REJECTED_BEFORE_DISPATCH"): GeometryPrecisionOnlyJobOutcome {
  return partial<GeometryPrecisionOnlyJobOutcome>({ state, ...(state === "REJECTED_BEFORE_DISPATCH" ? { reason: FREE_TEXT } : JOB_FIELDS[state]) });
}

function expectStateStanding(cls: string, state: string, run: GeometrySlotRun, record: GeometryTargetResolutionRecord, quantization: GeometryDispositionQuantizationRequest): void {
  const input = { ...slot(run), record, quantization };
  const projection = projectGeometryCandidateSlotToDispositionInput(input);
  assert.equal(projection.kind, "PROJECTED", `${state}`);
  if (projection.kind !== "PROJECTED") return;
  const assessed = assess(input);
  assert.equal(assessed.candidateTriangleCount, null, `${state}: no candidate exists`);
  switch (cls) {
    case "NOT_EVALUATED":
      assert.deepEqual(projection.input.execution, { kind: "NOT_EVALUATED", cause: "EXECUTION_STATE", stage: "JOB", sourceCode: state });
      assert.equal(assessed.evaluation.disposition, "NOT_EVALUATED", state);
      assert.deepEqual(assessed.evaluation.reasonCodes, ["EXECUTION_NOT_EVALUATED"], state);
      break;
    case "CANDIDATE_ABSENT":
      assert.deepEqual(projection.input.execution, { kind: "CANDIDATE_ABSENT", stage: "JOB", sourceCode: state });
      assert.equal(assessed.evaluation.disposition, "CANDIDATE_ABSENT", state);
      assert.deepEqual(assessed.evaluation.reasonCodes, ["CANDIDATE_NOT_GENERATED"], state);
      break;
    case "PREPARED_BASIS_MISMATCH":
      assert.deepEqual(projection.input.execution, { kind: "NOT_EVALUATED", cause: "PREPARED_BASIS_MISMATCH", stage: "JOB", sourceCode: "PREPARED_TRIANGLE_COUNT" });
      assert.equal(assessed.evaluation.disposition, "NOT_EVALUATED", state);
      assert.deepEqual(assessed.evaluation.reasonCodes, ["PREPARED_BASIS_MISMATCH"], state);
      break;
    default:
      assert.fail(`${state}: unexpected class ${cls}`);
  }
}

void test("AJ1: every non-CANDIDATE_OUTCOME simplification-job state maps by its table class, with the state as the structured source code", () => {
  assert.equal(NON_CANDIDATE_STATES.length, 10);
  const tally: Record<string, number> = {};
  for (const state of NON_CANDIDATE_STATES) {
    const cls = GEOMETRY_JOB_STATE_CLASS[state];
    tally[cls] = (tally[cls] ?? 0) + 1;
    expectStateStanding(cls, state, SIMPLIFICATION_RUN(nonCandidateJob(state)), TARGET_RECORD, NO_QUANTIZATION);
  }
  assert.deepEqual(tally, { CANDIDATE_ABSENT: 3, PREPARED_BASIS_MISMATCH: 1, NOT_EVALUATED: 6 });
});

void test("AJ2: every non-PRECISION_ONLY_OUTCOME precision-only job state (REJECTED_BEFORE_DISPATCH included) maps by its table class", () => {
  const states: readonly (NonCandidateJobState | "REJECTED_BEFORE_DISPATCH")[] = ["REJECTED_BEFORE_DISPATCH", ...NON_CANDIDATE_STATES];
  assert.equal(states.length, 11);
  for (const state of states) {
    expectStateStanding(GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS[state], state, { kind: "PRECISION_ONLY_JOB", outcome: nonOutcomePrecisionOnlyJob(state) }, NO_REDUCTION_RECORD, POSITION_ONLY);
  }
});

void test("AJ3: a job that never concluded (cancelled, timed out, crashed, unreadable) is NOT_EVALUATED, never CANDIDATE_ABSENT and never a failure of the candidate", () => {
  for (const state of ["CANCELLED", "TIMED_OUT", "FAILED", "READ_FAILED", "MALFORMED_WORKER_RESULT", "PRIMITIVE_NOT_FOUND"] as const) {
    assert.equal(disposition(slot(SIMPLIFICATION_RUN(nonCandidateJob(state)))), "NOT_EVALUATED", state);
  }
  for (const state of ["ASSET_SAFE_CLEANUP_FAILED", "BLOCKED_MISSING_REQUIRED_EXTENSION", "IDENTITY_MISMATCH"] as const) {
    assert.equal(disposition(slot(SIMPLIFICATION_RUN(nonCandidateJob(state)))), "CANDIDATE_ABSENT", state);
  }
});

// ---------------------------------------------------------------------------
// AS: every simplifier outcome kind
// ---------------------------------------------------------------------------

const ABSENT_TOPOLOGY_OUTCOMES: Readonly<Record<Exclude<StaticGeometryCandidateOutcome["kind"], "GENERATED" | "NO_REDUCTION">, StaticGeometryCandidateOutcome>> = {
  NOT_READY_FOR_SIMPLIFICATION: { kind: "NOT_READY_FOR_SIMPLIFICATION", reason: FREE_TEXT },
  UNSUPPORTED_PRIMITIVE: { kind: "UNSUPPORTED_PRIMITIVE", reason: FREE_TEXT },
  RESOURCE_LIMIT: { kind: "RESOURCE_LIMIT", reason: FREE_TEXT },
  SIMPLIFIER_UNSUPPORTED: { kind: "SIMPLIFIER_UNSUPPORTED", reason: FREE_TEXT },
  INVALID_REQUEST: { kind: "INVALID_REQUEST", reason: FREE_TEXT },
  IDENTITY_MISMATCH: { kind: "IDENTITY_MISMATCH", reason: FREE_TEXT },
  PRESERVATION_INPUT_UNAVAILABLE: { kind: "PRESERVATION_INPUT_UNAVAILABLE", reason: FREE_TEXT },
  SIMPLIFIER_EMPTY_RESULT: {
    kind: "SIMPLIFIER_EMPTY_RESULT",
    reason: FREE_TEXT,
    metrics: { preparedVertexCountBeforeSimplification: 6000, preparedTriangleCountBeforeSimplification: PREPARED_TRIANGLES, requestedTargetTriangleCount: REDUCED_TRIANGLES, meshoptimizerResultError: 0 },
  },
};

const NO_REDUCTION_TOPOLOGY: StaticGeometryCandidateOutcome = partial<StaticGeometryCandidateOutcome>({ kind: "NO_REDUCTION", reason: FREE_TEXT, metrics: {} });

void test("AS1: every simplifier outcome kind other than GENERATED / NO_REDUCTION is CANDIDATE_ABSENT at the TOPOLOGY stage, even beside a perfect-looking preservation evaluation", () => {
  for (const outcome of Object.values(ABSENT_TOPOLOGY_OUTCOMES)) {
    assert.equal(GEOMETRY_STATIC_OUTCOME_CLASS[outcome.kind], "ABSENT");
    const input = slot(SIMPLIFICATION_RUN(candidateJob({ topology: outcome, preservation: evaluated() })));
    const projection = projectGeometryCandidateSlotToDispositionInput(input);
    assert.equal(projection.kind, "PROJECTED");
    if (projection.kind === "PROJECTED") assert.deepEqual(projection.input.execution, { kind: "CANDIDATE_ABSENT", stage: "TOPOLOGY", sourceCode: outcome.kind });
    const assessed = assess(input);
    assert.equal(assessed.evaluation.disposition, "CANDIDATE_ABSENT", outcome.kind);
    assert.equal(assessed.candidateTriangleCount, null);
  }
});

void test("AS2 (M-E9): a SIMPLIFIER_EMPTY_RESULT is CANDIDATE_ABSENT -- never NO_REDUCTION_NEEDED, and never a zero-triangle candidate", () => {
  const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob({ topology: ABSENT_TOPOLOGY_OUTCOMES.SIMPLIFIER_EMPTY_RESULT }))));
  assert.equal(assessed.evaluation.disposition, "CANDIDATE_ABSENT");
  assert.notEqual(assessed.evaluation.disposition, "NO_REDUCTION_NEEDED");
  assert.equal(assessed.candidateTriangleCount, null);
  assert.deepEqual(assessed.evaluation.reasonCodes, ["CANDIDATE_NOT_GENERATED"]);
});

void test("AS3: a simplifier NO_REDUCTION without a Stage-40 candidate is CANDIDATE_ABSENT (reduction was needed and not achieved) -- NO_REDUCTION_NEEDED belongs to DF-1 only", () => {
  const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob({ topology: NO_REDUCTION_TOPOLOGY }))));
  assert.equal(assessed.evaluation.disposition, "CANDIDATE_ABSENT");
  assert.equal(assessed.candidateTriangleCount, null);
  assert.deepEqual(sourceCodes(assessed, "EXECUTION"), ["NO_REDUCTION"]);
});

void test("AS4: a simplifier NO_REDUCTION WITH a generated Stage-40 candidate over the unreduced topology is a real candidate whose triangle count is the unreduced count", () => {
  const input = slot(SIMPLIFICATION_RUN(candidateJob({ topology: NO_REDUCTION_TOPOLOGY, precision: precisionGenerated(PREPARED_TRIANGLES), preservation: "ABSENT" })), {
    quantization: POSITION_ONLY,
    scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []),
  });
  const assessed = assess(input);
  assert.equal(assessed.candidateTriangleCount, PREPARED_TRIANGLES);
  // The worker reports no preservation evaluation for a non-GENERATED topology, so the candidate has no evidence: never RECOMMENDABLE.
  assert.equal(assessed.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.ok(assessed.evaluation.reasonCodes.includes("NO_PRESERVATION_EVALUATION"));
});

void test("AS5: a GENERATED candidate with a READY full-coverage gate and no Stage 40 is RECOMMENDABLE and its count is the candidate's own index count", () => {
  const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob())));
  assert.equal(assessed.evaluation.disposition, "RECOMMENDABLE");
  assert.deepEqual(assessed.evaluation.reasonCodes, []);
  assert.equal(assessed.candidateTriangleCount, REDUCED_TRIANGLES);
  assert.deepEqual(sourceCodes(assessed, "INTEGRITY"), ["HOST_VERIFIED_OUTCOME", "NOT_REQUESTED"], "structured evidence is listed in canonical (code) order");
});

// ---------------------------------------------------------------------------
// AP: precision-only (DI-1)
// ---------------------------------------------------------------------------

const PRECISION_ONLY_ABSENT_STAGES: Readonly<Record<Exclude<GeometryPrecisionOnlyTopologyStage["kind"], "NO_TOPOLOGY_REDUCTION">, GeometryPrecisionOnlyTopologyStage>> = {
  NOT_READY_FOR_PRECISION_ONLY: { kind: "NOT_READY_FOR_PRECISION_ONLY", reason: FREE_TEXT },
  UNSUPPORTED_PRIMITIVE: { kind: "UNSUPPORTED_PRIMITIVE", reason: FREE_TEXT },
  RESOURCE_LIMIT: { kind: "RESOURCE_LIMIT", reason: FREE_TEXT },
  PRESERVATION_INPUT_UNAVAILABLE: { kind: "PRESERVATION_INPUT_UNAVAILABLE", reason: FREE_TEXT },
};

void test("AP1: every precision-only topology stage other than NO_TOPOLOGY_REDUCTION is CANDIDATE_ABSENT at the PRECISION_ONLY_TOPOLOGY stage", () => {
  for (const stage of Object.values(PRECISION_ONLY_ABSENT_STAGES)) {
    assert.equal(GEOMETRY_PRECISION_ONLY_TOPOLOGY_CLASS[stage.kind], "ABSENT");
    const input = precisionOnlySlot(precisionOnlyJob({ stage, precision: precisionGenerated(1) }));
    const projection = projectGeometryCandidateSlotToDispositionInput(input);
    assert.equal(projection.kind, "PROJECTED");
    if (projection.kind === "PROJECTED") assert.deepEqual(projection.input.execution, { kind: "CANDIDATE_ABSENT", stage: "PRECISION_ONLY_TOPOLOGY", sourceCode: stage.kind });
    assert.equal(assess(input).evaluation.disposition, "CANDIDATE_ABSENT", stage.kind);
  }
});

void test("AP2 (M-E8): a GENERATED precision-only candidate is a real candidate evaluated like any other -- never labelled NO_REDUCTION_NEEDED", () => {
  const input = precisionOnlySlot(precisionOnlyJob({ precision: precisionGenerated(1) }), { scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []) });
  const projection = projectGeometryCandidateSlotToDispositionInput(input);
  assert.equal(projection.kind, "PROJECTED");
  if (projection.kind === "PROJECTED") assert.equal(projection.input.execution.kind, "CANDIDATE_GENERATED");
  const assessed = assess(input);
  assert.notEqual(assessed.evaluation.disposition, "NO_REDUCTION_NEEDED");
  assert.equal(assessed.evaluation.disposition, "RECOMMENDABLE");
  assert.equal(assessed.candidateTriangleCount, 1);
});

void test("AP3: a precision-only candidate whose Stage-40 outcome is missing or not GENERATED is CANDIDATE_ABSENT at the PRECISION stage", () => {
  assert.deepEqual(assess(precisionOnlySlot(precisionOnlyJob({}))).evaluation.sourceEvidence.filter((entry) => entry.source === "EXECUTION").map((entry) => entry.code), ["STAGE_OUTCOME_NOT_REPORTED"]);
  assert.equal(disposition(precisionOnlySlot(precisionOnlyJob({}))), "CANDIDATE_ABSENT");
  for (const kind of ["INVALID_REQUEST", "RESOURCE_LIMIT", "BASIS_UNAVAILABLE", "BASIS_RESOURCE_LIMIT"] as const) {
    assert.equal(GEOMETRY_PRECISION_OUTCOME_CLASS[kind], "ABSENT");
    const outcome: GeometryPrecisionWorkerOutcome = { kind, reason: FREE_TEXT };
    const assessed = assess(precisionOnlySlot(precisionOnlyJob({ precision: outcome })));
    assert.equal(assessed.evaluation.disposition, "CANDIDATE_ABSENT", kind);
    assert.deepEqual(sourceCodes(assessed, "EXECUTION"), [kind]);
  }
});

// ---------------------------------------------------------------------------
// AN: DF-1 no-transform shapes, runs that never happened, admission refusals
// ---------------------------------------------------------------------------

void test("AN1: DF-1 NO_REDUCTION_NEEDED with no transform requested and nothing dispatched is NO_REDUCTION_NEEDED -- the ONLY source of that disposition", () => {
  const assessed = assess(slot({ kind: "NOT_DISPATCHED" }, { record: NO_REDUCTION_RECORD }));
  assert.equal(assessed.evaluation.disposition, "NO_REDUCTION_NEEDED");
  assert.equal(assessed.candidateTriangleCount, null);
  assert.deepEqual(assessed.evaluation.reasonCodes, []);
  const { resolved } = NO_REDUCTION_RECORD;
  assert.equal(resolved.kind, "NO_REDUCTION_NEEDED");
  if (resolved.kind === "NO_REDUCTION_NEEDED") assert.deepEqual(sourceCodes(assessed, "RESOLUTION"), [resolved.reason], "the DF-1 closed reason code is the structured evidence");
});

void test("AN2: a slot whose transform was expected but never dispatched is NOT_EVALUATED, never NO_REDUCTION_NEEDED", () => {
  assert.equal(disposition(slot({ kind: "NOT_DISPATCHED" })), "NOT_EVALUATED");
  assert.equal(disposition(slot({ kind: "NOT_DISPATCHED" }, { record: NO_REDUCTION_RECORD, quantization: POSITION_ONLY })), "NOT_EVALUATED");
});

void test("AN3: a ladder tier that did not run is NOT_EVALUATED (its free-text reason is never read)", () => {
  const assessed = assess(slot({ kind: "LADDER_TIER_NOT_RUN" }));
  assert.equal(assessed.evaluation.disposition, "NOT_EVALUATED");
  assert.deepEqual(sourceCodes(assessed, "EXECUTION"), ["LADDER_TIER_NOT_RUN"]);
});

void test("AN4: a run that contradicts the DF-1 shape is an explicit invalid input, never reinterpreted", () => {
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob()), { record: NO_REDUCTION_RECORD }), "RUN_CONTRADICTS_RESOLUTION", "run");
  expectInvalid(slot({ kind: "PRECISION_ONLY_JOB", outcome: precisionOnlyJob({ precision: precisionGenerated(1) }) }, { quantization: POSITION_ONLY }), "RUN_CONTRADICTS_RESOLUTION", "run");
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob()), { record: NO_REDUCTION_RECORD, quantization: POSITION_ONLY }), "RUN_CONTRADICTS_RESOLUTION", "run");
});

void test("AN5: admission DEFER_TO_SUBSET / REJECT_WITH_DIAGNOSTIC leave every slot NOT_EVALUATED (no subset is chosen, nothing is retried); a run beside them is invalid", () => {
  const deferred = assess(slot({ kind: "NOT_DISPATCHED" }, { admission: decision("DEFER_TO_SUBSET", ["SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"]) }));
  assert.equal(deferred.evaluation.disposition, "NOT_EVALUATED");
  assert.deepEqual(deferred.evaluation.reasonCodes, ["EXECUTION_NOT_EVALUATED", "FULL_SOURCE_DEFERRED_TO_SUBSET"]);
  const rejected = assess(slot({ kind: "NOT_DISPATCHED" }, { admission: decision("REJECT_WITH_DIAGNOSTIC", ["SOURCE_BYTES_ABOVE_SAFE_BOUND"]), record: NO_REDUCTION_RECORD }));
  assert.equal(rejected.evaluation.disposition, "NOT_EVALUATED");
  assert.deepEqual(rejected.evaluation.reasonCodes, ["EXECUTION_NOT_EVALUATED", "FULL_SOURCE_ADMISSION_REJECTED"]);
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob()), { admission: decision("DEFER_TO_SUBSET", ["SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"]) }), "ADMISSION_NOT_PROCESSABLE_BUT_RUN_PRESENT", "run");
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob()), { admission: decision("REJECT_WITH_DIAGNOSTIC", ["INVALID_FACTS"]) }), "ADMISSION_NOT_PROCESSABLE_BUT_RUN_PRESENT", "run");
});

void test("AN6: no admission policy consulted is an explicit NOT_CONSULTED (no restriction asserted, none implied); a reduced-evidence admission is never RECOMMENDABLE", () => {
  const consulted = assess(slot(SIMPLIFICATION_RUN(candidateJob()), { admission: undefined }));
  assert.equal(consulted.evaluation.disposition, "RECOMMENDABLE");
  assert.deepEqual(sourceCodes(consulted, "ADMISSION_OUTCOME"), ["NOT_CONSULTED"]);
  const reduced = assess(slot(SIMPLIFICATION_RUN(candidateJob()), { admission: decision("PROCESS_REDUCED_EVIDENCE", ["SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"]) }));
  assert.equal(reduced.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.ok(reduced.evaluation.reasonCodes.includes("REDUCED_EVIDENCE_ADMISSION"));
  // The admission reason codes are carried verbatim (unique, sorted) as structured evidence.
  const twice = assess(slot(SIMPLIFICATION_RUN(candidateJob()), { admission: decision("PROCESS", ["WITHIN_FULL_EVIDENCE_BOUNDS", "WITHIN_FULL_EVIDENCE_BOUNDS"]) }));
  assert.deepEqual(sourceCodes(twice, "ADMISSION_REASON"), ["WITHIN_FULL_EVIDENCE_BOUNDS"]);
});

// ---------------------------------------------------------------------------
// AB: binding to the exact prepared basis
// ---------------------------------------------------------------------------

void test("AB1: a candidate run whose prepared triangle count differs from the resolved basis is NOT_EVALUATED / PREPARED_BASIS_MISMATCH (host-side), never clamped or recommended", () => {
  const input = slot(SIMPLIFICATION_RUN(candidateJob({ preparation: preparation(PREPARED_TRIANGLES - 1) })));
  const projection = projectGeometryCandidateSlotToDispositionInput(input);
  assert.equal(projection.kind, "PROJECTED");
  if (projection.kind === "PROJECTED") assert.deepEqual(projection.input.execution, { kind: "NOT_EVALUATED", cause: "PREPARED_BASIS_MISMATCH", stage: "RESOLUTION", sourceCode: "PREPARED_TRIANGLE_COUNT" });
  const assessed = assess(input);
  assert.equal(assessed.evaluation.disposition, "NOT_EVALUATED");
  assert.deepEqual(assessed.evaluation.reasonCodes, ["PREPARED_BASIS_MISMATCH"]);
  assert.equal(assessed.candidateTriangleCount, null);
});

void test("AB2: the same count under a different preparation-evidence identity is also a basis mismatch (the second field of the fixed check order)", () => {
  const input = slot(SIMPLIFICATION_RUN(candidateJob({ preparation: preparation(PREPARED_TRIANGLES, "sha256:another-source-graph") })));
  const projection = projectGeometryCandidateSlotToDispositionInput(input);
  assert.equal(projection.kind, "PROJECTED");
  if (projection.kind === "PROJECTED") assert.deepEqual(projection.input.execution, { kind: "NOT_EVALUATED", cause: "PREPARED_BASIS_MISMATCH", stage: "RESOLUTION", sourceCode: "PREPARATION_EVIDENCE_IDENTITY" });
  assert.equal(disposition(input), "NOT_EVALUATED");
});

void test("AB3: a precision-only run bound to a different basis is also NOT_EVALUATED / PREPARED_BASIS_MISMATCH", () => {
  const input = precisionOnlySlot(precisionOnlyJob({ precision: precisionGenerated(1), preparation: preparation(3) }));
  const assessed = assess(input);
  assert.equal(assessed.evaluation.disposition, "NOT_EVALUATED");
  assert.deepEqual(assessed.evaluation.reasonCodes, ["PREPARED_BASIS_MISMATCH"]);
});

// ---------------------------------------------------------------------------
// AG: the downstream stages of a generated candidate
// ---------------------------------------------------------------------------

const TANGENT_FIXTURES: Readonly<Record<TangentRepairOutcome["kind"], TangentRepairOutcome>> = {
  NOT_REQUIRED: { kind: "NOT_REQUIRED", reason: FREE_TEXT },
  PRESERVED: { kind: "PRESERVED", reason: FREE_TEXT },
  REGENERATED: partial<TangentRepairOutcome>({ kind: "REGENERATED", candidate: {} }),
  INPUT_UNAVAILABLE: { kind: "INPUT_UNAVAILABLE", reason: FREE_TEXT },
  CAPABILITY_UNAVAILABLE: { kind: "CAPABILITY_UNAVAILABLE", reason: FREE_TEXT },
  RESOURCE_LIMIT: { kind: "RESOURCE_LIMIT", reason: FREE_TEXT },
  VERTEX_DOMAIN_SPLIT_REQUIRED: { kind: "VERTEX_DOMAIN_SPLIT_REQUIRED", reason: FREE_TEXT, metrics: { vertexCount: 3, disagreeingVertexCount: 1, firstDisagreeingVertexIndex: 0 } },
  INVALID_IMPLEMENTATION_OUTPUT: { kind: "INVALID_IMPLEMENTATION_OUTPUT", reason: FREE_TEXT },
};

void test("AG1: every TangentRepairOutcome kind is classified: a delivered or unneeded repair satisfies integrity, a requested repair that did not deliver leaves it UNSATISFIED (INTEGRITY_REJECTED)", () => {
  for (const outcome of Object.values(TANGENT_FIXTURES)) {
    const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob({ tangent: outcome }))));
    if (GEOMETRY_TANGENT_OUTCOME_STANDING[outcome.kind] === "SATISFIED") {
      assert.equal(assessed.evaluation.disposition, "RECOMMENDABLE", outcome.kind);
    } else {
      assert.equal(assessed.evaluation.disposition, "INTEGRITY_REJECTED", outcome.kind);
      assert.deepEqual(assessed.evaluation.reasonCodes, ["CANDIDATE_INTEGRITY_UNSATISFIED"], outcome.kind);
      assert.ok(assessed.evaluation.sourceEvidence.some((entry) => entry.source === "INTEGRITY" && entry.code === outcome.kind && entry.subject === "TANGENT_REPAIR:UNSATISFIED"));
    }
  }
});

void test("AG2: asset-safe cleanup evidence is read as the existing structured idempotence proof: a non-idempotent cleanup is INTEGRITY_REJECTED, an applied or no-change one is satisfied", () => {
  const cleanup = (outcome: "APPLIED" | "NO_CHANGE", secondPass: number) => partial<AssetSafeCleanupEvidence>({ outcome, secondPassPlannedRemovalCount: secondPass });
  const applied = assess(slot(SIMPLIFICATION_RUN(candidateJob({ cleanup: cleanup("APPLIED", 0) }))));
  assert.equal(applied.evaluation.disposition, "RECOMMENDABLE");
  assert.deepEqual(sourceCodes(applied, "INTEGRITY"), ["CLEANUP_APPLIED", "NOT_REQUESTED"]);
  assert.deepEqual(sourceCodes(assess(slot(SIMPLIFICATION_RUN(candidateJob({ cleanup: cleanup("NO_CHANGE", 0) })))), "INTEGRITY"), ["CLEANUP_NO_CHANGE", "NOT_REQUESTED"]);
  const broken = assess(slot(SIMPLIFICATION_RUN(candidateJob({ cleanup: cleanup("APPLIED", 2) }))));
  assert.equal(broken.evaluation.disposition, "INTEGRITY_REJECTED");
  assert.deepEqual(sourceCodes(broken, "INTEGRITY"), ["CLEANUP_NOT_IDEMPOTENT", "NOT_REQUESTED"]);
});

void test("AG3: an index buffer that is not whole triangles fails integrity (INTEGRITY_REJECTED) and carries no triangle count", () => {
  const topology: StaticGeometryCandidateOutcome = { kind: "GENERATED", candidate: partial<StaticGeometryCandidate>({ indices: new Uint32Array(4) }) };
  const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob({ topology }))));
  assert.equal(assessed.evaluation.disposition, "INTEGRITY_REJECTED");
  assert.equal(assessed.candidateTriangleCount, null);
  assert.deepEqual(sourceCodes(assessed, "INTEGRITY"), ["INDEX_COUNT_NOT_TRIANGLES", "NOT_REQUESTED"]);
});

void test("AG4: a missing preservation evaluation, or one that is INVALID_REQUEST / RESOURCE_LIMIT, is an explicit absence -> EVIDENCE_INSUFFICIENT (never inferred from a count, a tier or simplifier success)", () => {
  const absentSource = (preservation: NonNullable<JobOptions["preservation"]>) => assess(slot(SIMPLIFICATION_RUN(candidateJob({ preservation }))));
  const missing = absentSource("ABSENT");
  assert.equal(missing.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.deepEqual(missing.evaluation.reasonCodes, ["NO_PRESERVATION_EVALUATION"]);
  assert.deepEqual(sourceCodes(missing, "PRESERVATION_EVALUATION"), ["NOT_REPORTED"]);
  for (const kind of ["INVALID_REQUEST", "RESOURCE_LIMIT"] as const) {
    assert.equal(GEOMETRY_PRESERVATION_OUTCOME_CLASS[kind], "NO_EVALUATION");
    const assessed = absentSource({ kind, reason: FREE_TEXT });
    assert.equal(assessed.evaluation.disposition, "EVIDENCE_INSUFFICIENT", kind);
    assert.deepEqual(sourceCodes(assessed, "PRESERVATION_EVALUATION"), [kind]);
  }
});

void test("AG5 (M-E1 / M-E2): an empty gate, a partially configured gate and an unmeasured required kind are EVIDENCE_INSUFFICIENT -- never RECOMMENDABLE", () => {
  const withGate = (facts: GeometryDispositionGateFacts) => assess(slot(SIMPLIFICATION_RUN(candidateJob({ preservation: evaluated(facts) }))));
  const empty = withGate(gate({ configured: [] }));
  assert.equal(empty.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.ok(empty.evaluation.reasonCodes.includes("NO_GATE_CONSTRAINTS_CONFIGURED"));
  const partialGate = withGate(gate({ configured: BASE_REQUIRED.slice(1) }));
  assert.equal(partialGate.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.ok(partialGate.evaluation.reasonCodes.includes("INCOMPLETE_GATE_COVERAGE"));
  const unmeasured = withGate(gate({ unmeasured: ["MISSING_UV_SEAM_EDGES"], diagnostics: [{ code: "UV_SEAM_EVIDENCE_INCOMPLETE", disposition: "REVIEW_REQUIRED" }] }));
  assert.equal(unmeasured.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.ok(unmeasured.evaluation.reasonCodes.includes("REQUIRED_EVIDENCE_UNMEASURED"));
  assert.deepEqual(unmeasured.evaluation.unmeasuredCoverageKinds, ["MISSING_UV_SEAM_EDGES"]);
});

void test("AG6: measured damage (a BLOCKED / UNSAFE gate) is PRESERVATION_REJECTED; a review-class violation is NEEDS_HUMAN_REVIEW only when nothing is missing; missing evidence outranks review", () => {
  const withGate = (facts: GeometryDispositionGateFacts) => assess(slot(SIMPLIFICATION_RUN(candidateJob({ preservation: evaluated(facts) }))));
  assert.equal(withGate(gate({ diagnostics: [{ code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }] })).evaluation.disposition, "PRESERVATION_REJECTED");
  assert.equal(withGate(gate({ diagnostics: [{ code: "UV_SEAM_EDGES_MISSING", disposition: "UNSAFE_TO_AUTO_TRANSLATE" }] })).evaluation.disposition, "PRESERVATION_REJECTED");
  assert.equal(withGate(gate({ diagnostics: [{ code: "THIN_REGION_COMPONENT_COUNT_EXCEEDED", disposition: "REVIEW_REQUIRED" }] })).evaluation.disposition, "NEEDS_HUMAN_REVIEW");
  // A review-class violation beside an unmeasured required kind is missing evidence first.
  const reviewAndUnmeasured = withGate(
    gate({
      unmeasured: ["MISSING_UV_SEAM_EDGES"],
      diagnostics: [
        { code: "UV_SEAM_EVIDENCE_INCOMPLETE", disposition: "REVIEW_REQUIRED" },
        { code: "THIN_REGION_COMPONENT_COUNT_EXCEEDED", disposition: "REVIEW_REQUIRED" },
      ],
    }),
  );
  assert.equal(reviewAndUnmeasured.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.ok(reviewAndUnmeasured.evaluation.reasonCodes.includes("PRESERVATION_REVIEW_REQUIRED"), "the review reason stays visible beside the missing-evidence reason");
});

void test("AG7: a gate WARN stays visible (READY_WITH_WARNINGS) and does not by itself block a RECOMMENDABLE candidate", () => {
  const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob({ preservation: evaluated(gate({ diagnostics: [{ code: "INTRODUCED_COLLAPSED_EDGES_EXCEEDED", disposition: "WARN" }] })) }))));
  assert.equal(assessed.evaluation.disposition, "RECOMMENDABLE");
  assert.deepEqual(assessed.evaluation.warningCodes, ["INTRODUCED_COLLAPSED_EDGES_EXCEEDED"]);
  assert.deepEqual(assessed.evaluation.reasonCodes, ["GATE_WARNINGS_PRESENT"]);
});

void test("AG8: Stage 40 requested -- a missing or non-GENERATED precision outcome (or attribute outcome) is CANDIDATE_ABSENT at that stage; success reads the FINAL count from the Stage-40 candidate", () => {
  const stage40 = { quantization: POSITION_ONLY, scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []) };
  const missing = assess(slot(SIMPLIFICATION_RUN(candidateJob({})), stage40));
  assert.equal(missing.evaluation.disposition, "CANDIDATE_ABSENT");
  assert.deepEqual(sourceCodes(missing, "EXECUTION"), ["STAGE_OUTCOME_NOT_REPORTED"]);
  for (const kind of ["INVALID_REQUEST", "RESOURCE_LIMIT", "BASIS_UNAVAILABLE", "BASIS_RESOURCE_LIMIT"] as const) {
    const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: { kind, reason: FREE_TEXT } })), stage40));
    assert.equal(assessed.evaluation.disposition, "CANDIDATE_ABSENT", kind);
    assert.deepEqual(sourceCodes(assessed, "EXECUTION"), [kind]);
  }
  const ok = assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: precisionGenerated(REDUCED_TRIANGLES - 10) })), stage40));
  assert.equal(ok.evaluation.disposition, "RECOMMENDABLE");
  assert.equal(ok.candidateTriangleCount, REDUCED_TRIANGLES - 10, "the final candidate is the Stage-40 candidate, not the topology candidate");
});

void test("AG9: attributes requested -- every non-GENERATED attribute outcome kind is CANDIDATE_ABSENT at the ATTRIBUTE stage (never a success of the requested recipe); the required gate coverage grows with the request", () => {
  const request = { quantization: ATTRIBUTES_ONLY };
  const attributeFailures: Readonly<Record<Exclude<GeometryAttributeWorkerOutcome["kind"], "GENERATED">, GeometryAttributeWorkerOutcome>> = {
    INVALID_REQUEST: { kind: "INVALID_REQUEST", reason: FREE_TEXT },
    RESOURCE_LIMIT: { kind: "RESOURCE_LIMIT", reason: FREE_TEXT },
    INVALID_VALUES: { kind: "INVALID_VALUES", reason: FREE_TEXT, semantic: "NORMAL", zeroNormalCount: 1, nonFiniteVertexCount: 0 },
    ATTRIBUTE_UNAVAILABLE: { kind: "ATTRIBUTE_UNAVAILABLE", reason: FREE_TEXT, semantic: "NORMAL" },
    ATTRIBUTE_DOMAIN_NOT_ADMITTED: partial<GeometryAttributeWorkerOutcome>({ kind: "ATTRIBUTE_DOMAIN_NOT_ADMITTED", category: "SKINNED", semantic: "NORMAL", reason: FREE_TEXT }),
    ATTRIBUTE_STORAGE_NOT_FLOAT32: { kind: "ATTRIBUTE_STORAGE_NOT_FLOAT32", semantic: "NORMAL", reason: FREE_TEXT },
  };
  const fullGate = evaluated(gate({ configured: ATTRIBUTE_REQUIRED }));
  for (const outcome of Object.values(attributeFailures)) {
    assert.equal(GEOMETRY_ATTRIBUTE_OUTCOME_CLASS[outcome.kind], "ABSENT");
    const assessed = assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: precisionGenerated(REDUCED_TRIANGLES), attribute: outcome, preservation: fullGate })), request));
    assert.equal(assessed.evaluation.disposition, "CANDIDATE_ABSENT", outcome.kind);
    assert.deepEqual(sourceCodes(assessed, "EXECUTION"), [outcome.kind]);
  }
  const missing = assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: precisionGenerated(REDUCED_TRIANGLES), preservation: fullGate })), request));
  assert.deepEqual(sourceCodes(missing, "EXECUTION"), ["STAGE_OUTCOME_NOT_REPORTED"]);
  const generated = (preservation: GeometryCandidatePreservationEvaluationOutcome) =>
    assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: precisionGenerated(REDUCED_TRIANGLES), attribute: ATTRIBUTE_GENERATED, preservation })), request));
  assert.equal(generated(fullGate).evaluation.disposition, "RECOMMENDABLE");
  const baseOnly = generated(evaluated(gate()));
  assert.equal(baseOnly.evaluation.disposition, "EVIDENCE_INSUFFICIENT");
  assert.ok(baseOnly.evaluation.reasonCodes.includes("INCOMPLETE_GATE_COVERAGE"));
  assert.deepEqual(baseOnly.evaluation.requiredCoverageKinds, ATTRIBUTE_REQUIRED);
  assert.ok(baseOnly.evaluation.missingCoverageKinds.length > 0);
});

void test("AG10: a Stage-40 outcome without a position request is an explicit NO-OP Stage 40 (a recipe `position.policy NONE` operation) classified by its kind -- but a candidate that CHANGED positions while position quantization is not requested, or an attribute outcome without an attribute request, is an explicit invalid input", () => {
  // The explicit no-op: Stage 40 ran, produced THE candidate, and nothing was quantized.
  const noOp = assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: precisionGenerated(REDUCED_TRIANGLES - 4) }))));
  assert.equal(noOp.evaluation.disposition, "RECOMMENDABLE");
  assert.equal(noOp.candidateTriangleCount, REDUCED_TRIANGLES - 4, "the final candidate is the Stage-40 candidate");
  assert.deepEqual(noOp.evaluation.reasonCodes, [], "no position quantization was requested, so no scale-risk reason applies");
  const noOpFailure = assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: { kind: "RESOURCE_LIMIT", reason: FREE_TEXT } }))));
  assert.equal(noOpFailure.evaluation.disposition, "CANDIDATE_ABSENT");
  assert.deepEqual(sourceCodes(noOpFailure, "EXECUTION"), ["RESOURCE_LIMIT"]);
  // A candidate that moved vertices although position quantization was not requested contradicts the request.
  const moved: GeometryPrecisionWorkerOutcome = { kind: "GENERATED", candidate: partial<GeometryPrecisionCandidate>({ indices: indices(REDUCED_TRIANGLES), quantizationMetrics: { changedVertexCount: 5 } }) };
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob({ precision: moved }))), "QUANTIZATION_CONTRADICTS_OUTCOME", "run.outcome.geometryPrecisionOutcome");
  // ... while the same candidate is consistent when position quantization WAS requested.
  const requested = assess(slot(SIMPLIFICATION_RUN(candidateJob({ precision: moved })), { quantization: POSITION_ONLY, scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []) }));
  assert.equal(requested.evaluation.disposition, "RECOMMENDABLE");
  // An attribute outcome without an attribute request (with or without a Stage-40 request) is a contradiction.
  expectInvalid(
    slot(SIMPLIFICATION_RUN(candidateJob({ precision: precisionGenerated(REDUCED_TRIANGLES), attribute: ATTRIBUTE_GENERATED })), { quantization: POSITION_ONLY, scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []) }),
    "QUANTIZATION_CONTRADICTS_OUTCOME",
    "run.outcome.geometryAttributeOutcome",
  );
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob({ attribute: ATTRIBUTE_GENERATED }))), "QUANTIZATION_CONTRADICTS_OUTCOME", "quantization");
});

// ---------------------------------------------------------------------------
// AC: slot context -- scale risk, catalog evidence, information budget
// ---------------------------------------------------------------------------

function scale(status: GeometryMeshLocalPrecisionScaleEvidence["status"], reasons: readonly string[], positionPrecisionRequested = true): GeometryMeshLocalPrecisionScaleEvidence {
  return partial<GeometryMeshLocalPrecisionScaleEvidence>({
    evidenceVersion: GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
    status,
    positionPrecisionRequested,
    diagnostics: reasons.length === 0 ? [] : [{ code: "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED", reasons, detail: FREE_TEXT }],
  });
}

function positionSlot(overrides: Partial<GeometryCandidateSlotInput> = {}): GeometryCandidateSlotInput {
  return slot(SIMPLIFICATION_RUN(candidateJob({ precision: precisionGenerated(REDUCED_TRIANGLES) })), { quantization: POSITION_ONLY, ...overrides });
}

void test("AC1 (M-E4): requested position quantization needs scale evidence -- none supplied, partial or non-unit evidence is NEEDS_HUMAN_REVIEW; only measured unit scale is clean", () => {
  const unsupplied = assess(positionSlot());
  assert.equal(unsupplied.evaluation.disposition, "NEEDS_HUMAN_REVIEW");
  assert.ok(unsupplied.evaluation.reasonCodes.includes("MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED"));
  assert.deepEqual(sourceCodes(unsupplied, "SCALE_RISK"), ["SCALE_EVIDENCE_NOT_SUPPLIED"]);
  assert.equal(disposition(positionSlot({ scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []) })), "RECOMMENDABLE");
  assert.equal(disposition(positionSlot({ scaleRiskEvidence: scale("NON_UNIT_SCALE_MEASURED", ["NON_UNIT_SCALE_CONTEXT"]) })), "NEEDS_HUMAN_REVIEW");
  assert.equal(disposition(positionSlot({ scaleRiskEvidence: scale("REVIEW_REQUIRED", ["SCALE_EVIDENCE_PARTIAL"]) })), "NEEDS_HUMAN_REVIEW");
  assert.equal(disposition(positionSlot({ scaleRiskEvidence: scale("SCALE_NOT_MEASURED", ["SCALE_EVIDENCE_NOT_MEASURED"]) })), "NEEDS_HUMAN_REVIEW");
});

void test("AC2: scale evidence that contradicts the quantization request is an explicit invalid input; without a position request scale risk is NOT_APPLICABLE", () => {
  expectInvalid(positionSlot({ scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", [], false) }), "SCALE_EVIDENCE_CONTRADICTS_REQUEST", "scaleRiskEvidence.positionPrecisionRequested");
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob()), { scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", [], true) }), "SCALE_EVIDENCE_CONTRADICTS_REQUEST", "scaleRiskEvidence.positionPrecisionRequested");
  const none = assess(slot(SIMPLIFICATION_RUN(candidateJob()), { scaleRiskEvidence: scale("NO_POSITION_QUANTIZATION_REQUESTED", [], false) }));
  assert.equal(none.evaluation.disposition, "RECOMMENDABLE");
  assert.deepEqual(sourceCodes(none, "SCALE_RISK"), []);
});

/** Like `expectInvalid`, but the path only has to be at or below `pathPrefix` (a record mismatch names the first differing record path). */
function expectInvalidUnder(input: GeometryCandidateSlotInput, code: string, pathPrefix: string): void {
  const assessment = assessGeometryCandidateSlotDisposition(input);
  assert.notEqual(assessment.kind, "ASSESSED", "the input must not be assessed");
  if (assessment.kind === "ASSESSED") return;
  assert.equal(assessment.code, code);
  assert.ok(assessment.path === pathPrefix || assessment.path.startsWith(`${pathPrefix}.`), `path ${assessment.path} must be at or below ${pathPrefix}`);
}

void test("AC3 (CORR1): the catalog standing of a slot is reached ONLY through a binder-minted binding -- no catalogEvidence asserts nothing, and a REAL binding around a TEST_ONLY candidate never lends it D numbers", async () => {
  // No catalog evidence supplied asserts nothing either way (the legacy behaviour for a recipe that was not resolved from the governed catalog).
  assert.deepEqual(sourceCodes(assess(slot(SIMPLIFICATION_RUN(candidateJob()))), "CATALOG_NUMBER"), []);
  for (const [role, relevance] of [
    ["STATIC_PROP", "DISTANT"],
    ["ENVIRONMENT_MODULE", "DISTANT"],
  ] as const) {
    const chain = await buildCatalogChain({ role, relevance, precisionLevel: "PRECISION_NONE" }, "SPHERE");
    const { binding, record } = chain.tiers.Balanced;
    // The binding was proven for the REAL chain's DF-1 record; the TEST_ONLY slot carries its own record and candidate: the borrowed D standing is refused.
    expectInvalidUnder(slot(SIMPLIFICATION_RUN(candidateJob()), { catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, binding } }), "CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding");
    // Around the very record the binding was proven for, the TEST_ONLY candidate still cannot lend itself a D status: never D facts, never RECOMMENDABLE, never EVIDENCE_INSUFFICIENT.
    const around = assessGeometryCandidateSlotDisposition(slot(SIMPLIFICATION_RUN(candidateJob()), { record, catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, binding } }));
    if (around.kind === "ASSESSED") {
      assert.deepEqual(sourceCodes(around, "CATALOG_NUMBER"), [], `${role}: no catalog number of a borrowed standing`);
      assert.notEqual(around.evaluation.disposition, "RECOMMENDABLE", role);
      assert.notEqual(around.evaluation.disposition, "EVIDENCE_INSUFFICIENT", role);
    } else {
      assert.equal(around.code, "CATALOG_RECIPE_BINDING_MISMATCH", role);
    }
  }
});

void test("AC4 (CORR1): a catalog evidence that is not a proven binding OF THIS SLOT (the pre-CORR1 detached resolution, a structural copy, another quantization request, another catalog) is an explicit invalid input, never silently treated as sufficient", async () => {
  const chain = await buildCatalogChain({ role: "STATIC_PROP", relevance: "DISTANT", precisionLevel: "PRECISION_MEDIUM" }, "SPHERE");
  const { binding, record } = chain.tiers.Balanced;
  const quantization = deriveQuantizationRequestFromResolution(chain.resolution);
  assert.deepEqual(quantization, binding.quantization);
  assert.ok(quantization.normal || quantization.texcoord, "the PRECISION_MEDIUM STATIC_PROP resolution requests quantization");
  const run = SIMPLIFICATION_RUN(candidateJob());
  // the pre-CORR1 detached resolution shape is NOT a binding (and is never read as 'no catalog evidence')
  expectInvalid(slot(run, { catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, resolution: chain.resolution } as unknown as GeometryCandidateSlotInput["catalogEvidence"] }), "CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding");
  // a structural copy with the very same data is not the object the binder minted
  expectInvalid(slot(run, { record, quantization, catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, binding: { ...binding } } }), "CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding");
  // a binding proven for a request that quantizes cannot vouch for a slot whose recipe does not (and the reverse)
  expectInvalid(slot(run, { record, quantization: NO_QUANTIZATION, catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, binding } }), "CATALOG_RECIPE_BINDING_MISMATCH", "quantization");
  expectInvalid(slot(run, { record, quantization: POSITION_ONLY, scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []), catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, binding } }), "CATALOG_RECIPE_BINDING_MISMATCH", "quantization");
  // a binding proven for the record of ANOTHER tier
  expectInvalidUnder(slot(run, { record: chain.tiers.Aggressive.record, quantization, catalogEvidence: { catalog: GEOMETRY_POLICY_CATALOG_V1, binding } }), "CATALOG_RECIPE_BINDING_MISMATCH", "catalogEvidence.binding");
  // a binding proven against another catalog version
  const otherCatalog = { ...GEOMETRY_POLICY_CATALOG_V1, catalogVersion: partial<typeof GEOMETRY_POLICY_CATALOG_V1.catalogVersion>("rsp6g.geometryPolicyCatalog.v999") };
  expectInvalid(slot(run, { record, quantization, catalogEvidence: { catalog: otherCatalog, binding } }), "CATALOG_RESOLUTION_MISMATCH", "catalogEvidence.catalog");
});

void test("AC5: information-budget missing evidence is RECORDED context only -- it never changes the disposition and is never zero-filled", () => {
  const without = assess(slot(SIMPLIFICATION_RUN(candidateJob())));
  const withBudget = assess(slot(SIMPLIFICATION_RUN(candidateJob()), { informationBudgetMissingEvidence: ["SILHOUETTE", "SCALE_RISK"] }));
  assert.equal(withBudget.evaluation.disposition, without.evaluation.disposition);
  assert.deepEqual(withBudget.evaluation.reasonCodes, without.evaluation.reasonCodes);
  assert.deepEqual(sourceCodes(withBudget, "INFORMATION_BUDGET"), ["SCALE_RISK", "SILHOUETTE"]);
  assert.deepEqual(sourceCodes(without, "INFORMATION_BUDGET"), []);
});

void test("AC6: an invalid quantization request (non-boolean fields) is an explicit invalid input", () => {
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob()), { quantization: partial<GeometryDispositionQuantizationRequest>({ position: "yes", normal: false, texcoord: false }) }), "INVALID_QUANTIZATION_REQUEST", "quantization");
});

// ---------------------------------------------------------------------------
// AQ: quantization-request derivation
// ---------------------------------------------------------------------------

void test("AQ1: the quantization request derived from a REAL D resolution mirrors resolution.precision exactly", () => {
  for (const level of ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const) {
    for (const role of ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"] as const) {
      const resolution = policyResolution(role, "MID_VIEW", level, PREPARED_TRIANGLES);
      const request = deriveQuantizationRequestFromResolution(resolution);
      assert.equal(request.position, resolution.precision.position.policy === "QUANTIZE");
      assert.equal(request.normal, resolution.precision.normal.policy === "QUANTIZE");
      assert.equal(request.texcoord, resolution.precision.texcoord.policy === "QUANTIZE");
      assert.equal(request.position || request.normal || request.texcoord, resolution.precision.requestsQuantization);
    }
  }
  assert.deepEqual(deriveQuantizationRequestFromResolution(policyResolution("STATIC_PROP", "MID_VIEW", "PRECISION_NONE", PREPARED_TRIANGLES)), NO_QUANTIZATION);
});

void test("AQ2: the quantization request derived from a parsed Stage-40 tier intent reads positionPolicy / attributePolicy; an absent intent requests nothing", () => {
  type TierIntent = Parameters<typeof deriveQuantizationRequestFromPrecisionTierIntent>[0];
  assert.deepEqual(deriveQuantizationRequestFromPrecisionTierIntent(undefined), NO_QUANTIZATION);
  assert.deepEqual(deriveQuantizationRequestFromPrecisionTierIntent(partial<TierIntent>({ positionPolicy: { kind: "NONE" } })), NO_QUANTIZATION);
  assert.deepEqual(deriveQuantizationRequestFromPrecisionTierIntent(partial<TierIntent>({ positionPolicy: { kind: "QUANTIZE", step: 0.01 } })), POSITION_ONLY);
  assert.deepEqual(
    deriveQuantizationRequestFromPrecisionTierIntent(partial<TierIntent>({ positionPolicy: { kind: "NONE" }, attributePolicy: { normal: { kind: "QUANTIZE", levels: 256 }, texcoord: { kind: "NONE" } } })),
    { position: false, normal: true, texcoord: false },
  );
});

// ---------------------------------------------------------------------------
// AZ: purity, determinism, no free-text parsing, no storage / export reach
// ---------------------------------------------------------------------------

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !ArrayBuffer.isView(value) && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const member of Object.values(value)) deepFreeze(member);
  }
  return value;
}

const ASSESSED_INPUTS: readonly (() => GeometryCandidateSlotInput)[] = [
  () => slot(SIMPLIFICATION_RUN(candidateJob())),
  () => slot(SIMPLIFICATION_RUN(candidateJob({ tangent: TANGENT_FIXTURES.VERTEX_DOMAIN_SPLIT_REQUIRED }))),
  () => positionSlot({ scaleRiskEvidence: scale("NON_UNIT_SCALE_MEASURED", ["NON_UNIT_SCALE_CONTEXT"]), informationBudgetMissingEvidence: ["SCALE_RISK"] }),
  () => slot(SIMPLIFICATION_RUN(nonCandidateJob("TIMED_OUT"))),
  () => slot({ kind: "NOT_DISPATCHED" }, { record: NO_REDUCTION_RECORD }),
  () => precisionOnlySlot(precisionOnlyJob({ precision: precisionGenerated(1) }), { scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []) }),
];

void test("AZ1: the assessment never mutates its (deeply frozen) input, is deterministic, and is plain JSON-round-trippable data without candidate bytes", () => {
  for (const make of ASSESSED_INPUTS) {
    const input = deepFreeze(make());
    const first = assessGeometryCandidateSlotDisposition(input);
    const second = assessGeometryCandidateSlotDisposition(make());
    assert.deepEqual(first, second);
    assert.deepEqual(JSON.parse(JSON.stringify(first)), first);
    const text = JSON.stringify(first);
    assert.equal(text.includes("TEST_ONLY"), false, "free text never reaches the assessment");
    assert.equal(/"indices"|"positions"|"normals"|"tangents"/.test(text), false, "candidate bytes never reach the assessment");
  }
});

void test("AZ2: free text is never read -- rewriting every reason / message / detail string leaves the assessment unchanged", () => {
  const rewrite = (value: unknown): unknown => {
    if (typeof value === "string") return value.startsWith("TEST_ONLY") ? "A COMPLETELY DIFFERENT REASON" : value;
    if (ArrayBuffer.isView(value) || value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(rewrite);
    return Object.fromEntries(Object.entries(value).map(([key, member]) => [key, rewrite(member)]));
  };
  for (const make of ASSESSED_INPUTS) {
    const original = make();
    assert.deepEqual(assessGeometryCandidateSlotDisposition(partial<GeometryCandidateSlotInput>(rewrite(original))), assessGeometryCandidateSlotDisposition(original));
  }
  for (const state of NON_CANDIDATE_STATES) {
    const original = slot(SIMPLIFICATION_RUN(nonCandidateJob(state)));
    assert.deepEqual(assessGeometryCandidateSlotDisposition(partial<GeometryCandidateSlotInput>(rewrite(original))), assessGeometryCandidateSlotDisposition(original), state);
  }
});

void test("AZ3: unknown runtime variants (a state / kind outside the audited unions) fail closed as UNKNOWN_RUNTIME_VARIANT, never as a guessed disposition", () => {
  const unknownState = partial<GeometryCandidateJobOutcome>({ state: "A_FUTURE_STATE" });
  expectInvalid(slot(SIMPLIFICATION_RUN(unknownState)), "UNKNOWN_RUNTIME_VARIANT", "run.outcome.state");
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob({ topology: partial<StaticGeometryCandidateOutcome>({ kind: "A_FUTURE_KIND" }) }))), "UNKNOWN_RUNTIME_VARIANT", "run.outcome.candidateOutcome.kind");
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob({ tangent: partial<TangentRepairOutcome>({ kind: "A_FUTURE_KIND" }) }))), "UNKNOWN_RUNTIME_VARIANT", "run.outcome.tangentRepairOutcome.kind");
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob({ preservation: partial<GeometryCandidatePreservationEvaluationOutcome>({ kind: "A_FUTURE_KIND" }) }))), "UNKNOWN_RUNTIME_VARIANT", "run.outcome.preservationEvaluation.kind");
  expectInvalid(slot(SIMPLIFICATION_RUN(candidateJob({ precision: partial<GeometryPrecisionWorkerOutcome>({ kind: "A_FUTURE_KIND" }) })), { quantization: POSITION_ONLY, scaleRiskEvidence: scale("SCALE_MEASURED_UNIT", []) }), "UNKNOWN_RUNTIME_VARIANT", "run.outcome.geometryPrecisionOutcome.kind");
  expectInvalid(slot(partial<GeometrySlotRun>({ kind: "SOMETHING_ELSE" })), "UNKNOWN_RUNTIME_VARIANT", "run.kind");
  // A table lookup never walks the prototype chain.
  expectInvalid(slot(SIMPLIFICATION_RUN(partial<GeometryCandidateJobOutcome>({ state: "constructor" }))), "UNKNOWN_RUNTIME_VARIANT", "run.outcome.state");
});

void test("AZ4: SOURCE GUARD -- the adapter and the ladder assembly are pure: no clock, randomness, process, file system, storage, export, preview or project mutation, and no free-text reads", () => {
  for (const file of ["geometry-candidate-disposition-adapter.ts", "geometry-candidate-ladder-disposition.ts"]) {
    const code = stripComments(readFileSync(`${SOURCE_ROOT}${file}`, "utf8"));
    for (const pattern of [/Math\.random/, /Date\.now/, /new Date/, /performance\.now/, /\bprocess\./, /from "node:/, /\brequire\(/, /\bfetch\(/]) assert.equal(pattern.test(code), false, `${file}: ${String(pattern)}`);
    for (const specifier of ["workspace-storage", "project-domain", "preview-babylon", "export", "desktop", "processing-ir"]) {
      assert.equal(new RegExp(`from "[^"]*${specifier}[^"]*"`).test(code), false, `${file}: must not import ${specifier}`);
    }
    // The only `.reason` read is DF-1's CLOSED `GeometryNoReductionNeededReason` code on the resolution record -- a machine code, not free text.
    const reads = code.match(/[A-Za-z_.]*\.(?:reason|message|detail)\b/g) ?? [];
    assert.deepEqual(reads.filter((read) => read !== "record.resolved.reason"), [], `${file}: free text is never read`);
    assert.equal(/\.(slice|subarray|fill|buffer)\b/.test(code), false, `${file}: candidate bytes are only counted, never copied or edited`);
    assert.equal(/\b(adopt|persist|writeFile|createPreparedOutputManifest|createCanonical)\w*\(/.test(code), false, `${file}: nothing is adopted, persisted or exported`);
  }
});
