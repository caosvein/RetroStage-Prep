/**
 * RSP-6G-E: the EVIDENCE side of the candidate-disposition evaluator (Layer 1) and the explicit-intent suggestion (Layer 2).
 *
 * This module is PURE over the BUILT geometry package: it drives the real `evaluateGeometryCandidateDisposition` and `suggestGeometryCandidate` over
 * hand-declared case matrices whose expected standings are written down HERE from the rule tables (an independent oracle, not read back from the evaluator),
 * prints the shipped rule tables, and proves the D catalog the evaluator reads is the accepted one WITHOUT re-running any calibration (it compares the
 * shipped catalog's numeric projection with the recorded D evidence file). It never measures, never runs a worker and never recalibrates a D number; the
 * real-worker corpus table lives in `e-corpus.ts`. RSP-6G-E CORR1: the real D-chain table (a candidate bound to the real D resolution its ACTUAL recipe was
 * authored from, and the negative controls that refuse a borrowed D status) lives in `e-catalog-chain-corpus.ts`; the evidence assembled here carries it.
 *
 * Nothing here adopts, persists, writes a file or touches a project: the harness only RECORDS what the pure functions return.
 */
import { createHash } from "node:crypto";
import { geometry } from "./built-packages.ts";
import { canonicalJsonStringify, sha256OfCanonicalJson } from "./canonical-json.ts";

export const E_EVIDENCE_VERSION = "rsp6ge.dispositionEvidence.v1" as const;

/** The accepted D identities this harness pins (E must not recalibrate or re-version D). */
export const E_PINNED_D_CATALOG = {
  catalogVersion: "rsp6g.geometryPolicyCatalog.v1",
  parameterCount: 531,
  statusCounts: { CALIBRATED: 453, INSUFFICIENT_EVIDENCE: 29, NONE_WITH_EVIDENCE: 24, UNCHANGED_FROM_EXISTING_WITH_EVIDENCE: 25 },
  catalogProjectionDigest: "50686582a9754478ff4542816b207cc0dbe5b7dca2e25bae767bbbb6c1628e50",
  dLogicalDigest: "03f8958cd290fb6ef4494a64a8e64496d80bbbff7e63c6e3211477edf8fdeb1e",
} as const;

/**
 * RSP-6G-E CORR2: the authentication rule strings the binder is documented to report, written down HERE by hand (an independent oracle, never read back from the
 * binder). They are descriptive evidence -- not a version, and never RecipeHash / ToolchainIdentity / LogicalOutputIdentity material.
 */
export const E_PINNED_AUTHENTICATION_RULES = {
  catalog: "GOVERNED_V1_COMPLETE_STRUCTURAL_EQUALITY",
  resolution: "RESOLVER_RECOMPUTE_COMPLETE_SEMANTIC_EQUALITY",
} as const;

type Kind = geometry.GeometryPreservationGateCoverageKind;
type Disposition = geometry.GeometryCandidateDisposition;
type ReasonCode = geometry.GeometryCandidateDispositionReasonCode;
type ViolationDisposition = "BLOCKED" | "UNSAFE_TO_AUTO_TRANSLATE" | "REVIEW_REQUIRED" | "WARN";
type GateStatus = "READY" | "READY_WITH_WARNINGS" | "REVIEW_REQUIRED" | "UNSAFE_TO_AUTO_TRANSLATE" | "BLOCKED";

// ---------------------------------------------------------------------------
// fact builders (plain data, exactly the evaluator's input contract)
// ---------------------------------------------------------------------------

const STATUS_BY_DISPOSITION: Readonly<Record<ViolationDisposition, GateStatus>> = {
  BLOCKED: "BLOCKED",
  UNSAFE_TO_AUTO_TRANSLATE: "UNSAFE_TO_AUTO_TRANSLATE",
  REVIEW_REQUIRED: "REVIEW_REQUIRED",
  WARN: "READY_WITH_WARNINGS",
};
const VIOLATION_PRECEDENCE: readonly ViolationDisposition[] = ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED", "WARN"];

/** The coverage kinds a tier shape REQUIRES (the shipped helper; E adds no kind). */
export function requiredKindsFor(attributes: { readonly normal: boolean; readonly texcoord: boolean }): readonly Kind[] {
  return geometry.findRequiredGateCoverageKinds({ attributeQuantizationRequested: attributes });
}

interface GateSpec {
  readonly configured: readonly Kind[];
  readonly unmeasured?: readonly Kind[];
  readonly diagnostics?: readonly { readonly code: string; readonly disposition: ViolationDisposition }[];
}

function gateFacts(spec: GateSpec): geometry.GeometryDispositionGateFacts {
  const unmeasured = spec.unmeasured ?? [];
  const diagnostics = (spec.diagnostics ?? []).map((item) => ({ code: item.code, message: "", disposition: item.disposition }));
  const strongest = VIOLATION_PRECEDENCE.find((candidate) => diagnostics.some((item) => item.disposition === candidate));
  return {
    overallStatus: strongest === undefined ? "READY" : STATUS_BY_DISPOSITION[strongest],
    diagnostics,
    gateCoverage: {
      configuredKinds: [...spec.configured],
      evaluatedKinds: spec.configured.filter((kind) => !unmeasured.includes(kind)),
      unmeasuredKinds: [...unmeasured],
      isEmpty: spec.configured.length === 0,
    },
  };
}

type Generated = geometry.GeometryCandidateGeneratedFact;

/** Every integrity stage is reported (a missing stage is missing evidence, never read as satisfied); at most one is overridden as UNSATISFIED. */
function integrityConditions(unsatisfied?: { readonly stage: "TANGENT_REPAIR" | "CANDIDATE_VALIDATION"; readonly sourceCode: string }): readonly geometry.GeometryDispositionIntegrityCondition[] {
  const satisfied = (stage: "TANGENT_REPAIR" | "CANDIDATE_VALIDATION", sourceCode: string): geometry.GeometryDispositionIntegrityCondition => ({ stage, standing: unsatisfied?.stage === stage ? "UNSATISFIED" : "SATISFIED", sourceCode: unsatisfied?.stage === stage ? unsatisfied.sourceCode : sourceCode });
  return [satisfied("TANGENT_REPAIR", "NOT_REQUIRED"), satisfied("CANDIDATE_VALIDATION", "NOT_REQUESTED")];
}

function generatedFact(overrides: Partial<Generated> & { readonly gate?: GateSpec } = {}): Generated {
  const { gate, ...rest } = overrides;
  const attributes = rest.attributeQuantizationRequested ?? { normal: false, texcoord: false };
  return {
    kind: "CANDIDATE_GENERATED",
    origin: "SIMPLIFICATION",
    integrity: integrityConditions(),
    preservation: { kind: "EVALUATED", gate: gateFacts(gate ?? { configured: requiredKindsFor(attributes) }) },
    positionQuantizationRequested: false,
    attributeQuantizationRequested: attributes,
    scaleRisk: { kind: "NOT_APPLICABLE" },
    catalog: { kind: "NOT_SUPPLIED" },
    informationBudget: { kind: "NOT_SUPPLIED" },
    ...rest,
  };
}

const PROCESS_ADMISSION: geometry.GeometryDispositionAdmissionFacts = { outcome: "PROCESS", reasonCodes: [] };

function dispositionInput(execution: geometry.GeometryCandidateExecutionFact, admission: geometry.GeometryDispositionAdmissionFacts = PROCESS_ADMISSION): geometry.GeometryCandidateDispositionInput {
  return { admission, execution };
}

const NOT_DISPATCHED = { kind: "NOT_EVALUATED", cause: "EXECUTION_STATE", stage: "SLOT", sourceCode: "NOT_DISPATCHED" } as const;

const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const ENLARGED_WORLD_MATRIX = [8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 8, 0, 0, 0, 0, 1];

/** The REAL mesh-local scale-risk evidence builder over one occurrence (a unit world matrix proves the calibrated scale; an enlarged one requires review). */
function scaleEvidence(worldMatrix: readonly number[]): geometry.GeometryDispositionScaleRiskEvidence {
  return geometry.buildMeshLocalPrecisionScaleEvidence({
    position: { policy: "QUANTIZE", step: 0.01 },
    occurrences: [{ occurrenceId: "occ:0", localMatrix: IDENTITY_MATRIX, worldMatrix }],
  });
}

// ---------------------------------------------------------------------------
// Layer 1: the declared evaluator case matrix
// ---------------------------------------------------------------------------

export interface EEvaluatorCaseSpec {
  readonly caseId: string;
  readonly description: string;
  /** Which of the E mutation checks (M-E1..M-E10) this case is the observable of, or `null`. */
  readonly guards: string | null;
  readonly input: geometry.GeometryCandidateDispositionInput;
  readonly expectedDisposition: Disposition;
  readonly expectedReasonCodes: readonly ReasonCode[];
}

const BASE_KINDS = requiredKindsFor({ normal: false, texcoord: false });
const ATTRIBUTE_KINDS = requiredKindsFor({ normal: true, texcoord: true });
const FIRST_KIND = BASE_KINDS[0] as Kind;
const SECOND_KIND = BASE_KINDS[1] as Kind;

export function declaredEvaluatorCases(): readonly EEvaluatorCaseSpec[] {
  const generated = (overrides: Parameters<typeof generatedFact>[0] = {}): geometry.GeometryCandidateDispositionInput => dispositionInput(generatedFact(overrides));
  return [
    // --- execution / existence ---
    { caseId: "L1-01 job did not run", description: "the job failed: the slot has no evaluation standing", guards: null, input: dispositionInput({ kind: "NOT_EVALUATED", cause: "EXECUTION_STATE", stage: "JOB", sourceCode: "FAILED" }), expectedDisposition: "NOT_EVALUATED", expectedReasonCodes: ["EXECUTION_NOT_EVALUATED"] },
    { caseId: "L1-02 prepared basis mismatch", description: "DF-1 basis mismatch is terminal and its own reason", guards: null, input: dispositionInput({ kind: "NOT_EVALUATED", cause: "PREPARED_BASIS_MISMATCH", stage: "RESOLUTION", sourceCode: "PREPARED_BASIS_MISMATCH" }), expectedDisposition: "NOT_EVALUATED", expectedReasonCodes: ["PREPARED_BASIS_MISMATCH"] },
    { caseId: "L1-03 DF-1 no reduction needed", description: "the exact DF-1 resolution says no reduction is needed and nothing was requested", guards: "M-E8", input: dispositionInput({ kind: "NO_TRANSFORM_RESOLVED", sourceCode: "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED" }), expectedDisposition: "NO_REDUCTION_NEEDED", expectedReasonCodes: [] },
    { caseId: "L1-04 simplifier empty result", description: "the simplifier ran and produced nothing: absent, never 'no reduction needed'", guards: "M-E9", input: dispositionInput({ kind: "CANDIDATE_ABSENT", stage: "TOPOLOGY", sourceCode: "SIMPLIFIER_EMPTY_RESULT" }), expectedDisposition: "CANDIDATE_ABSENT", expectedReasonCodes: ["CANDIDATE_NOT_GENERATED"] },
    { caseId: "L1-05 precision stage resource limit", description: "Stage 40 hit a resource limit: no usable final candidate", guards: "M-E8", input: dispositionInput({ kind: "CANDIDATE_ABSENT", stage: "PRECISION", sourceCode: "RESOURCE_LIMIT" }), expectedDisposition: "CANDIDATE_ABSENT", expectedReasonCodes: ["CANDIDATE_NOT_GENERATED"] },
    { caseId: "L1-06 admission deferred to subset", description: "whole-source admission deferred: no slot ran and no subset is chosen", guards: null, input: dispositionInput(NOT_DISPATCHED, { outcome: "DEFER_TO_SUBSET", reasonCodes: ["SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"] }), expectedDisposition: "NOT_EVALUATED", expectedReasonCodes: ["EXECUTION_NOT_EVALUATED", "FULL_SOURCE_DEFERRED_TO_SUBSET"] },
    { caseId: "L1-07 admission rejected", description: "whole-source admission rejected: nothing is retried", guards: null, input: dispositionInput(NOT_DISPATCHED, { outcome: "REJECT_WITH_DIAGNOSTIC", reasonCodes: ["SOURCE_BYTES_ABOVE_SAFE_BOUND"] }), expectedDisposition: "NOT_EVALUATED", expectedReasonCodes: ["EXECUTION_NOT_EVALUATED", "FULL_SOURCE_ADMISSION_REJECTED"] },
    // --- integrity ---
    { caseId: "L1-08 required tangent repair impossible", description: "an unsatisfied integrity condition outranks every other standing", guards: null, input: generated({ integrity: integrityConditions({ stage: "TANGENT_REPAIR", sourceCode: "VERTEX_DOMAIN_SPLIT_REQUIRED" }) }), expectedDisposition: "INTEGRITY_REJECTED", expectedReasonCodes: ["CANDIDATE_INTEGRITY_UNSATISFIED"] },
    { caseId: "L1-09 integrity outranks measured damage", description: "integrity unsatisfied AND a blocking violation: INTEGRITY_REJECTED, both reasons kept in canonical order", guards: null, input: generated({ integrity: integrityConditions({ stage: "CANDIDATE_VALIDATION", sourceCode: "INVALID_IMPLEMENTATION_OUTPUT" }), gate: { configured: BASE_KINDS, diagnostics: [{ code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }] } }), expectedDisposition: "INTEGRITY_REJECTED", expectedReasonCodes: ["CANDIDATE_INTEGRITY_UNSATISFIED", "PRESERVATION_CONSTRAINT_VIOLATED"] },
    // --- measured preservation damage ---
    { caseId: "L1-10 blocked violation", description: "a measured BLOCKED violation rejects the candidate", guards: null, input: generated({ gate: { configured: BASE_KINDS, diagnostics: [{ code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }] } }), expectedDisposition: "PRESERVATION_REJECTED", expectedReasonCodes: ["PRESERVATION_CONSTRAINT_VIOLATED"] },
    { caseId: "L1-11 unsafe violation", description: "a measured UNSAFE_TO_AUTO_TRANSLATE violation rejects the candidate", guards: null, input: generated({ gate: { configured: BASE_KINDS, diagnostics: [{ code: "THIN_REGION_COMPONENT_COUNT_EXCEEDED", disposition: "UNSAFE_TO_AUTO_TRANSLATE" }] } }), expectedDisposition: "PRESERVATION_REJECTED", expectedReasonCodes: ["PRESERVATION_CONSTRAINT_VIOLATED"] },
    { caseId: "L1-12 rejection outranks review and warning", description: "a blocking violation next to a review and a warning violation stays PRESERVATION_REJECTED; the other reasons are kept", guards: null, input: generated({ gate: { configured: BASE_KINDS, diagnostics: [{ code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }, { code: "UV_SEAM_EDGES_MISSING", disposition: "REVIEW_REQUIRED" }, { code: "MATERIAL_BOUNDARY_EDGES_MISSING", disposition: "WARN" }] } }), expectedDisposition: "PRESERVATION_REJECTED", expectedReasonCodes: ["PRESERVATION_CONSTRAINT_VIOLATED", "PRESERVATION_REVIEW_REQUIRED", "GATE_WARNINGS_PRESENT"] },
    // --- evidence sufficiency (missing evidence is never measured damage, and never a pass) ---
    { caseId: "L1-13 no preservation evaluation", description: "no usable preservation evaluation exists", guards: "M-E2", input: generated({ preservation: { kind: "NO_EVALUATION", sourceCode: "PRESERVATION_INPUT_UNAVAILABLE" } }), expectedDisposition: "EVIDENCE_INSUFFICIENT", expectedReasonCodes: ["NO_PRESERVATION_EVALUATION"] },
    { caseId: "L1-14 empty gate policy", description: "no gate constraint configured at all (the empty policy): a green 'READY' over nothing is never RECOMMENDABLE; the more specific reason replaces 'incomplete coverage'", guards: "M-E1", input: generated({ gate: { configured: [] } }), expectedDisposition: "EVIDENCE_INSUFFICIENT", expectedReasonCodes: ["NO_GATE_CONSTRAINTS_CONFIGURED"] },
    { caseId: "L1-15 partial gate coverage", description: "one required kind is not configured", guards: "M-E1", input: generated({ gate: { configured: BASE_KINDS.slice(1) } }), expectedDisposition: "EVIDENCE_INSUFFICIENT", expectedReasonCodes: ["INCOMPLETE_GATE_COVERAGE"] },
    { caseId: "L1-16 attribute kinds required but not configured", description: "attribute quantization requires the NORMAL / UV kinds; a base-only gate is incomplete", guards: "M-E1", input: generated({ attributeQuantizationRequested: { normal: true, texcoord: true }, gate: { configured: BASE_KINDS } }), expectedDisposition: "EVIDENCE_INSUFFICIENT", expectedReasonCodes: ["INCOMPLETE_GATE_COVERAGE"] },
    { caseId: "L1-17 required kind unmeasured", description: "a configured kind could not be measured (never read as 'no damage')", guards: "M-E2", input: generated({ gate: { configured: BASE_KINDS, unmeasured: [FIRST_KIND] } }), expectedDisposition: "EVIDENCE_INSUFFICIENT", expectedReasonCodes: ["REQUIRED_EVIDENCE_UNMEASURED"] },
    { caseId: "L1-18 unmeasured next to measured damage", description: "measured blocking damage outranks missing evidence; both are kept", guards: "M-E2", input: generated({ gate: { configured: BASE_KINDS, unmeasured: [SECOND_KIND], diagnostics: [{ code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }] } }), expectedDisposition: "PRESERVATION_REJECTED", expectedReasonCodes: ["PRESERVATION_CONSTRAINT_VIOLATED", "REQUIRED_EVIDENCE_UNMEASURED"] },
    { caseId: "L1-19 reduced-evidence admission", description: "a fully passing candidate admitted for reduced evidence only is never RECOMMENDABLE", guards: "M-E3", input: dispositionInput(generatedFact(), { outcome: "PROCESS_REDUCED_EVIDENCE", reasonCodes: ["SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"] }), expectedDisposition: "EVIDENCE_INSUFFICIENT", expectedReasonCodes: ["REDUCED_EVIDENCE_ADMISSION"] },
    // --- calibrated-policy evidence sufficiency ---
    { caseId: "L1-20 catalog number insufficient", description: "an active catalog number is INSUFFICIENT_EVIDENCE: a clean gate cannot make the slot RECOMMENDABLE", guards: null, input: generated({ catalog: { kind: "SUPPLIED", numbers: [{ parameterId: "demo.retention", status: "INSUFFICIENT_EVIDENCE" }, { parameterId: "demo.step", status: "CALIBRATED" }] } }), expectedDisposition: "EVIDENCE_INSUFFICIENT", expectedReasonCodes: ["CATALOG_EVIDENCE_INSUFFICIENT"] },
    { caseId: "L1-21 catalog numbers all calibrated", description: "every active number is CALIBRATED / NONE_WITH_EVIDENCE / UNCHANGED_FROM_EXISTING_WITH_EVIDENCE", guards: null, input: generated({ catalog: { kind: "SUPPLIED", numbers: [{ parameterId: "demo.a", status: "CALIBRATED" }, { parameterId: "demo.b", status: "NONE_WITH_EVIDENCE" }, { parameterId: "demo.c", status: "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" }] } }), expectedDisposition: "RECOMMENDABLE", expectedReasonCodes: [] },
    { caseId: "L1-22 catalog number needs review", description: "an active number carries the REVIEW_REQUIRED calibration status", guards: null, input: generated({ catalog: { kind: "SUPPLIED", numbers: [{ parameterId: "demo.a", status: "REVIEW_REQUIRED" }] } }), expectedDisposition: "NEEDS_HUMAN_REVIEW", expectedReasonCodes: ["CATALOG_NUMBER_REVIEW_REQUIRED"] },
    // --- review-only ---
    { caseId: "L1-23 review-class violation", description: "a measured REVIEW_REQUIRED violation needs a human", guards: null, input: generated({ gate: { configured: BASE_KINDS, diagnostics: [{ code: "UV_SEAM_EDGES_MISSING", disposition: "REVIEW_REQUIRED" }] } }), expectedDisposition: "NEEDS_HUMAN_REVIEW", expectedReasonCodes: ["PRESERVATION_REVIEW_REQUIRED"] },
    { caseId: "L1-24 position quantization, scale not supplied", description: "position quantization with no scale-risk evidence is never silently fine", guards: "M-E4", input: generated({ positionQuantizationRequested: true, scaleRisk: { kind: "NOT_SUPPLIED" } }), expectedDisposition: "NEEDS_HUMAN_REVIEW", expectedReasonCodes: ["MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED"] },
    { caseId: "L1-25 position quantization, scale review", description: "the mesh-local scale-risk evidence reports REVIEW_REQUIRED", guards: "M-E4", input: generated({ positionQuantizationRequested: true, scaleRisk: { kind: "EVIDENCE", evidence: scaleEvidence(ENLARGED_WORLD_MATRIX) } }), expectedDisposition: "NEEDS_HUMAN_REVIEW", expectedReasonCodes: ["MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED"] },
    { caseId: "L1-26 position quantization, unit scale measured", description: "unit-scale evidence for the requested position step is sufficient", guards: "M-E4", input: generated({ positionQuantizationRequested: true, scaleRisk: { kind: "EVIDENCE", evidence: scaleEvidence(IDENTITY_MATRIX) } }), expectedDisposition: "RECOMMENDABLE", expectedReasonCodes: [] },
    // --- recommendable ---
    { caseId: "L1-27 full coverage, clean gate", description: "every required kind configured and evaluated, nothing violated", guards: null, input: generated(), expectedDisposition: "RECOMMENDABLE", expectedReasonCodes: [] },
    { caseId: "L1-28 attribute quantization, full coverage", description: "the nine-kind gate with attribute quantization requested", guards: null, input: generated({ attributeQuantizationRequested: { normal: true, texcoord: true }, gate: { configured: ATTRIBUTE_KINDS } }), expectedDisposition: "RECOMMENDABLE", expectedReasonCodes: [] },
    { caseId: "L1-29 warn-level violation", description: "a measured WARN violation stays offerable with the warning kept", guards: null, input: generated({ gate: { configured: BASE_KINDS, diagnostics: [{ code: "MATERIAL_BOUNDARY_EDGES_MISSING", disposition: "WARN" }] } }), expectedDisposition: "RECOMMENDABLE", expectedReasonCodes: ["GATE_WARNINGS_PRESENT"] },
    { caseId: "L1-30 precision-only candidate", description: "a precision-only (DI-1) candidate is a real candidate, evaluated like any other", guards: "M-E8", input: generated({ origin: "PRECISION_ONLY" }), expectedDisposition: "RECOMMENDABLE", expectedReasonCodes: [] },
    { caseId: "L1-31 reason order independent of input order", description: "the same three violations as L1-12 supplied in the reverse order: the reason order is the canonical one, never the input order", guards: "M-E10", input: generated({ gate: { configured: BASE_KINDS, diagnostics: [{ code: "MATERIAL_BOUNDARY_EDGES_MISSING", disposition: "WARN" }, { code: "UV_SEAM_EDGES_MISSING", disposition: "REVIEW_REQUIRED" }, { code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "BLOCKED" }] } }), expectedDisposition: "PRESERVATION_REJECTED", expectedReasonCodes: ["PRESERVATION_CONSTRAINT_VIOLATED", "PRESERVATION_REVIEW_REQUIRED", "GATE_WARNINGS_PRESENT"] },
  ];
}

export interface EEvaluatorCaseRow {
  readonly caseId: string;
  readonly description: string;
  readonly guards: string | null;
  readonly expectedDisposition: Disposition;
  readonly actualDisposition: Disposition | "INVALID_INPUT";
  readonly expectedReasonCodes: readonly ReasonCode[];
  readonly actualReasonCodes: readonly string[];
  readonly matches: boolean;
}

/** Runs the declared cases through the REAL evaluator; a case "matches" only when BOTH the disposition and the full ordered reason list equal the declared expectation. */
export function runEvaluatorCases(cases: readonly EEvaluatorCaseSpec[] = declaredEvaluatorCases()): readonly EEvaluatorCaseRow[] {
  return cases.map((spec): EEvaluatorCaseRow => {
    const outcome = geometry.evaluateGeometryCandidateDisposition(spec.input);
    const actualDisposition = outcome.kind === "EVALUATED" ? outcome.evaluation.disposition : "INVALID_INPUT";
    const actualReasonCodes = outcome.kind === "EVALUATED" ? outcome.evaluation.reasonCodes : [`${outcome.code}@${outcome.path}`];
    const matches = actualDisposition === spec.expectedDisposition && JSON.stringify(actualReasonCodes) === JSON.stringify(spec.expectedReasonCodes);
    return { caseId: spec.caseId, description: spec.description, guards: spec.guards, expectedDisposition: spec.expectedDisposition, actualDisposition, expectedReasonCodes: spec.expectedReasonCodes, actualReasonCodes, matches };
  });
}

// ---------------------------------------------------------------------------
// Layer 2: the declared suggestion case matrix
// ---------------------------------------------------------------------------

type Tier = geometry.CandidateLadderTier;
type SuggestionExpectation =
  | { readonly kind: "SUGGESTED_CANDIDATE"; readonly tier: Tier; readonly candidateTriangleCount: number; readonly candidateLogicalOutputIdentity: string; readonly reasonCodes: readonly geometry.GeometrySuggestionReasonCode[] }
  | { readonly kind: "SUGGESTED_NO_REDUCTION"; readonly tier: Tier; readonly reasonCodes: readonly geometry.GeometrySuggestionReasonCode[] }
  | {
      readonly kind: "NO_SUGGESTION";
      readonly reasonCodes: readonly geometry.GeometrySuggestionReasonCode[];
      readonly tiers: readonly Tier[];
      readonly requestedTierDisposition?: Disposition;
      readonly inconsistentContextKeys?: readonly geometry.GeometrySuggestionContextKey[];
    }
  | { readonly kind: "INVALID_INPUT"; readonly code: geometry.GeometrySuggestionInvalidInputCode };

export interface EBuiltSuggestionCase {
  readonly caseId: string;
  readonly description: string;
  readonly guards: string | null;
  readonly input: geometry.GeometryCandidateSuggestionInput;
  readonly expected: SuggestionExpectation;
}

const CONTEXT: geometry.GeometrySuggestionSlotContext = {
  sourceGraphHash: "sg:evidence",
  contentSelectionIdentity: null,
  preparedBasisIdentity: "basis:evidence",
  preparedTriangleCount: 1000,
  role: "STATIC_PROP",
  relevance: "MID_VIEW",
  precisionLevel: "PRECISION_MEDIUM",
  catalogVersion: "rsp6g.geometryPolicyCatalog.v1",
  resolverVersion: "rsp6g.geometryPolicyResolver.v1",
  catalogEvidenceDigest: "digest:evidence",
  policyInputIdentity: "policy:evidence",
};

/** One declared slot: a candidate (any disposition) references `loi:<tier>:<count>`; a slot without a candidate has neither count nor identity. */
const slot = (tier: Tier, disposition: Disposition, candidateTriangleCount: number | null, context: geometry.GeometrySuggestionSlotContext = CONTEXT): geometry.GeometryCandidateSuggestionSlot => ({
  tier,
  disposition,
  candidateTriangleCount,
  candidateLogicalOutputIdentity: candidateTriangleCount === null ? null : `loi:${tier}:${String(candidateTriangleCount)}`,
  context,
});
const identityOf = (tier: Tier, count: number): string => `loi:${tier}:${String(count)}`;

const ALL_RECOMMENDABLE = [slot("Conservative", "RECOMMENDABLE", 218), slot("Balanced", "RECOMMENDABLE", 102), slot("Aggressive", "RECOMMENDABLE", 92)];
// The cheapest candidate (51 triangles) is the DAMAGING one: no intent may ever reach it.
const UNSAFE_LOWEST = [slot("Conservative", "RECOMMENDABLE", 218), slot("Balanced", "NEEDS_HUMAN_REVIEW", 102), slot("Aggressive", "PRESERVATION_REJECTED", 51)];
const TIED = [slot("Conservative", "RECOMMENDABLE", 218), slot("Balanced", "RECOMMENDABLE", 90), slot("Aggressive", "RECOMMENDABLE", 90)];
const NONE_RECOMMENDABLE = [slot("Conservative", "EVIDENCE_INSUFFICIENT", 218), slot("Balanced", "NEEDS_HUMAN_REVIEW", 102), slot("Aggressive", "CANDIDATE_ABSENT", null)];
// Balanced needs no reduction: there is nothing to reduce and no candidate to reference.
const WITH_NO_REDUCTION = [slot("Conservative", "RECOMMENDABLE", 218), slot("Balanced", "NO_REDUCTION_NEEDED", null), slot("Aggressive", "RECOMMENDABLE", 92)];
const ALL_NO_REDUCTION = [slot("Conservative", "NO_REDUCTION_NEEDED", null), slot("Balanced", "NO_REDUCTION_NEEDED", null), slot("Aggressive", "NO_REDUCTION_NEEDED", null)];

export function declaredSuggestionCases(): readonly EBuiltSuggestionCase[] {
  const exact = (requestedTier: Tier): geometry.GeometrySelectionIntent => ({ kind: "EXACT_TIER", requestedTier });
  const preservation: geometry.GeometrySelectionIntent = { kind: "PREFER_PRESERVATION" };
  const economy: geometry.GeometrySelectionIntent = { kind: "PREFER_ECONOMY" };
  const pair = (lower: Tier, higher: Tier, verdict: geometry.GeometryTierDistinguishabilityVerdict): geometry.GeometryTierDistinguishabilityEvidence => ({ pairs: [{ lower, higher, verdict }] });
  const candidate = (tier: Tier, count: number, reason: geometry.GeometrySuggestionReasonCode): SuggestionExpectation => ({ kind: "SUGGESTED_CANDIDATE", tier, candidateTriangleCount: count, candidateLogicalOutputIdentity: identityOf(tier, count), reasonCodes: [reason] });
  const mixed = (key: geometry.GeometrySuggestionContextKey, value: string | number | null): readonly geometry.GeometryCandidateSuggestionSlot[] => [
    slot("Conservative", "RECOMMENDABLE", 218),
    slot("Balanced", "RECOMMENDABLE", 102, { ...CONTEXT, [key]: value }),
    slot("Aggressive", "RECOMMENDABLE", 92),
  ];
  const mixedExpectation = (key: geometry.GeometrySuggestionContextKey): SuggestionExpectation => ({ kind: "NO_SUGGESTION", reasonCodes: ["INVALID_SUGGESTION_SET"], tiers: [], inconsistentContextKeys: [key] });
  return [
    { caseId: "L2-01 preservation, all recommendable", description: "the most conservative RECOMMENDABLE tier", guards: null, input: { intent: preservation, slots: ALL_RECOMMENDABLE }, expected: candidate("Conservative", 218, "PRESERVATION_INTENT_SELECTED") },
    { caseId: "L2-02 economy, all recommendable", description: "the fewest final triangles among RECOMMENDABLE slots", guards: null, input: { intent: economy, slots: ALL_RECOMMENDABLE }, expected: candidate("Aggressive", 92, "ECONOMY_INTENT_SELECTED") },
    { caseId: "L2-03 exact tier, recommendable", description: "the requested tier itself", guards: null, input: { intent: exact("Balanced"), slots: ALL_RECOMMENDABLE }, expected: candidate("Balanced", 102, "EXACT_TIER_SELECTED") },
    { caseId: "L2-04 economy never reaches the unsafe cheapest slot", description: "the lowest-triangle slot is PRESERVATION_REJECTED: economy suggests the only RECOMMENDABLE slot", guards: "M-E6", input: { intent: economy, slots: UNSAFE_LOWEST }, expected: candidate("Conservative", 218, "ECONOMY_INTENT_SELECTED") },
    { caseId: "L2-05 exact tier, not recommendable: no fallback", description: "the requested tier is PRESERVATION_REJECTED; Conservative is RECOMMENDABLE but is never substituted", guards: "M-E5", input: { intent: exact("Aggressive"), slots: UNSAFE_LOWEST }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["REQUESTED_TIER_NOT_RECOMMENDABLE"], tiers: ["Aggressive"], requestedTierDisposition: "PRESERVATION_REJECTED" } },
    { caseId: "L2-06 exact tier, review-class: no fallback", description: "the requested tier needs a human; no neighbour is substituted", guards: "M-E5", input: { intent: exact("Balanced"), slots: UNSAFE_LOWEST }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["REQUESTED_TIER_NOT_RECOMMENDABLE"], tiers: ["Balanced"], requestedTierDisposition: "NEEDS_HUMAN_REVIEW" } },
    { caseId: "L2-07 economy tie", description: "two RECOMMENDABLE slots share the minimum: no invented tie-break", guards: null, input: { intent: economy, slots: TIED }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["NO_UNIQUE_SUGGESTION"], tiers: ["Balanced", "Aggressive"] } },
    { caseId: "L2-08 preservation ignores a tie", description: "preservation does not compare counts", guards: null, input: { intent: preservation, slots: TIED }, expected: candidate("Conservative", 218, "PRESERVATION_INTENT_SELECTED") },
    { caseId: "L2-09 nothing recommendable (preservation)", description: "no RECOMMENDABLE slot exists: NO_SUGGESTION is a valid result", guards: null, input: { intent: preservation, slots: NONE_RECOMMENDABLE }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["NO_RECOMMENDABLE_CANDIDATES"], tiers: [] } },
    { caseId: "L2-10 nothing recommendable (economy)", description: "same, for economy", guards: null, input: { intent: economy, slots: NONE_RECOMMENDABLE }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["NO_RECOMMENDABLE_CANDIDATES"], tiers: [] } },
    { caseId: "L2-11 mixed precision labels", description: "slots of different precision levels are never compared (no cross-precision ranking)", guards: null, input: { intent: economy, slots: mixed("precisionLevel", "PRECISION_HIGH") }, expected: mixedExpectation("precisionLevel") },
    { caseId: "L2-12 no intent supplied", description: "there is no default intent", guards: null, input: { slots: ALL_RECOMMENDABLE } as unknown as geometry.GeometryCandidateSuggestionInput, expected: { kind: "INVALID_INPUT", code: "INTENT_NOT_SUPPLIED" } },
    { caseId: "L2-13 unknown disposition", description: "an unknown disposition is refused, not ignored", guards: null, input: { intent: economy, slots: [{ ...slot("Conservative", "RECOMMENDABLE", 218), disposition: "MAYBE" as unknown as Disposition }] }, expected: { kind: "INVALID_INPUT", code: "UNKNOWN_DISPOSITION" } },
    { caseId: "L2-14 requested tier not in the set", description: "an exact request for a tier the ladder does not have is refused", guards: null, input: { intent: exact("Aggressive"), slots: [slot("Conservative", "RECOMMENDABLE", 218)] }, expected: { kind: "INVALID_INPUT", code: "REQUESTED_TIER_NOT_IN_SET" } },
    { caseId: "L2-15 exact tier, no reduction needed", description: "the explicit keep-the-prepared-geometry option is suggestible; no candidate or identity is invented", guards: "M-E5", input: { intent: exact("Balanced"), slots: WITH_NO_REDUCTION }, expected: { kind: "SUGGESTED_NO_REDUCTION", tier: "Balanced", reasonCodes: ["EXACT_TIER_SELECTED", "NO_REDUCTION_OPTION_SELECTED"] } },
    { caseId: "L2-16 preservation prefers no reduction", description: "keeping the prepared geometry is the least transformed option, ahead of a RECOMMENDABLE Conservative candidate", guards: null, input: { intent: preservation, slots: WITH_NO_REDUCTION }, expected: { kind: "SUGGESTED_NO_REDUCTION", tier: "Balanced", reasonCodes: ["PRESERVATION_INTENT_SELECTED", "NO_REDUCTION_OPTION_SELECTED"] } },
    { caseId: "L2-17 economy ignores a no-reduction slot", description: "a no-reduction slot has no candidate triangle count to compare: economy compares the generated candidates only", guards: null, input: { intent: economy, slots: WITH_NO_REDUCTION }, expected: candidate("Aggressive", 92, "ECONOMY_INTENT_SELECTED") },
    { caseId: "L2-18 economy, nothing but no reduction", description: "no generated candidate exists to compare", guards: null, input: { intent: economy, slots: ALL_NO_REDUCTION }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["NO_RECOMMENDABLE_CANDIDATES"], tiers: [] } },
    { caseId: "L2-19 economy, adjacent tiers indistinguishable", description: "the cheapest and the runner-up are adjacent tiers D found INDISTINGUISHABLE: no unique winner is manufactured", guards: null, input: { intent: economy, slots: ALL_RECOMMENDABLE, tierDistinguishability: pair("Balanced", "Aggressive", "INDISTINGUISHABLE") }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["NO_UNIQUE_SUGGESTION", "TIER_INDISTINGUISHABLE"], tiers: ["Balanced", "Aggressive"] } },
    { caseId: "L2-20 preservation, adjacent tiers indistinguishable", description: "the two most conservative RECOMMENDABLE tiers are INDISTINGUISHABLE: no unique winner", guards: null, input: { intent: preservation, slots: ALL_RECOMMENDABLE, tierDistinguishability: pair("Conservative", "Balanced", "INDISTINGUISHABLE") }, expected: { kind: "NO_SUGGESTION", reasonCodes: ["NO_UNIQUE_SUGGESTION", "TIER_INDISTINGUISHABLE"], tiers: ["Conservative", "Balanced"] } },
    { caseId: "L2-21 exact tier is never overridden by indistinguishability", description: "an explicit tier request is honoured whatever the distinguishability evidence says", guards: "M-E5", input: { intent: exact("Balanced"), slots: ALL_RECOMMENDABLE, tierDistinguishability: pair("Balanced", "Aggressive", "INDISTINGUISHABLE") }, expected: candidate("Balanced", 102, "EXACT_TIER_SELECTED") },
    { caseId: "L2-22 distinguishable evidence claims nothing", description: "a DISTINGUISHABLE finding does not change the economy choice", guards: null, input: { intent: economy, slots: ALL_RECOMMENDABLE, tierDistinguishability: pair("Balanced", "Aggressive", "DISTINGUISHABLE") }, expected: candidate("Aggressive", 92, "ECONOMY_INTENT_SELECTED") },
    { caseId: "L2-23 mixed role", description: "slots of different roles are never compared", guards: null, input: { intent: preservation, slots: mixed("role", "ENVIRONMENT_MODULE") }, expected: mixedExpectation("role") },
    { caseId: "L2-24 mixed source", description: "slots of different source graphs are never compared (no cross-source ranking)", guards: null, input: { intent: economy, slots: mixed("sourceGraphHash", "sg:other") }, expected: mixedExpectation("sourceGraphHash") },
    { caseId: "L2-25 mixed catalog generation", description: "slots resolved against different catalog evidence are never compared", guards: null, input: { intent: economy, slots: mixed("catalogEvidenceDigest", "digest:other") }, expected: mixedExpectation("catalogEvidenceDigest") },
    { caseId: "L2-26 mixed DF-1 policy identity", description: "slots whose topology targets were resolved with different DF-1 policies (CORR1: the policy input identity is the 11th homogeneity key) are never compared", guards: "M-EC6", input: { intent: economy, slots: mixed("policyInputIdentity", "policy:other") }, expected: mixedExpectation("policyInputIdentity") },
  ];
}

export interface ESuggestionCaseRow {
  readonly caseId: string;
  readonly description: string;
  readonly guards: string | null;
  readonly intent: string;
  readonly expected: SuggestionExpectation;
  readonly actual: string;
  readonly matches: boolean;
}

/** A one-line, machine-comparable rendering of a suggestion outcome (used by the declared cases and the corpus table). */
export function suggestionText(outcome: geometry.GeometryCandidateSuggestionOutcome): string {
  return describeSuggestion(outcome).text;
}

function describeSuggestion(outcome: geometry.GeometryCandidateSuggestionOutcome): { readonly text: string; readonly matches: (expected: SuggestionExpectation) => boolean } {
  const sameCodes = (left: readonly string[], right: readonly string[]): boolean => left.join(",") === right.join(",");
  if (outcome.kind === "INVALID_INPUT") return { text: `INVALID_INPUT:${outcome.code}`, matches: (expected) => expected.kind === "INVALID_INPUT" && expected.code === outcome.code };
  if (outcome.kind === "SUGGESTED_CANDIDATE") {
    return {
      text: `SUGGESTED_CANDIDATE:${outcome.tier}:${String(outcome.candidateTriangleCount)}:${outcome.reasonCodes.join("+")}`,
      matches: (expected) =>
        expected.kind === "SUGGESTED_CANDIDATE" &&
        expected.tier === outcome.tier &&
        expected.candidateTriangleCount === outcome.candidateTriangleCount &&
        expected.candidateLogicalOutputIdentity === outcome.candidateLogicalOutputIdentity &&
        sameCodes(expected.reasonCodes, outcome.reasonCodes),
    };
  }
  if (outcome.kind === "SUGGESTED_NO_REDUCTION") {
    return { text: `SUGGESTED_NO_REDUCTION:${outcome.tier}:${outcome.reasonCodes.join("+")}`, matches: (expected) => expected.kind === "SUGGESTED_NO_REDUCTION" && expected.tier === outcome.tier && sameCodes(expected.reasonCodes, outcome.reasonCodes) };
  }
  const requested = outcome.requestedTierDisposition;
  const keys = outcome.inconsistentContextKeys;
  return {
    text: `NO_SUGGESTION:${outcome.reasonCodes.join("+")}:[${outcome.tiers.join(",")}]${requested === undefined ? "" : `:${requested}`}${keys === undefined ? "" : `:keys=[${keys.join(",")}]`}`,
    matches: (expected) =>
      expected.kind === "NO_SUGGESTION" &&
      sameCodes(expected.reasonCodes, outcome.reasonCodes) &&
      sameCodes(expected.tiers, outcome.tiers) &&
      expected.requestedTierDisposition === requested &&
      sameCodes(expected.inconsistentContextKeys ?? [], keys ?? []) &&
      (expected.inconsistentContextKeys === undefined) === (keys === undefined),
  };
}

export function runSuggestionCases(cases: readonly EBuiltSuggestionCase[] = declaredSuggestionCases()): readonly ESuggestionCaseRow[] {
  return cases.map((spec): ESuggestionCaseRow => {
    const outcome = geometry.suggestGeometryCandidate(spec.input);
    const described = describeSuggestion(outcome);
    const intentObject = (spec.input as { readonly intent?: geometry.GeometrySelectionIntent }).intent;
    const intent = intentObject === undefined ? "NOT_SUPPLIED" : intentObject.kind === "EXACT_TIER" ? `EXACT_TIER:${intentObject.requestedTier}` : intentObject.kind;
    return { caseId: spec.caseId, description: spec.description, guards: spec.guards, intent, expected: spec.expected, actual: described.text, matches: described.matches(spec.expected) };
  });
}

// ---------------------------------------------------------------------------
// independent "damaging or unproven" predicate (an oracle over the declared INPUT FACTS, never over the evaluator's output)
// ---------------------------------------------------------------------------

/**
 * Why a declared input is NOT safe to recommend, computed from the raw facts alone with its own small rules (so a mutation of the evaluator cannot move it).
 * An empty list means the facts prove a clean, fully-evidenced candidate. A non-empty list means a RECOMMENDABLE verdict would be a safety defect.
 */
export function unprovenOrDamagingFacts(input: geometry.GeometryCandidateDispositionInput): readonly string[] {
  const reasons: string[] = [];
  if (input.admission.outcome !== "PROCESS" && input.admission.outcome !== "NOT_CONSULTED") reasons.push(`ADMISSION:${input.admission.outcome}`);
  const execution = input.execution;
  if (execution.kind !== "CANDIDATE_GENERATED") {
    reasons.push(`NOT_A_CANDIDATE:${execution.kind}`);
    return reasons;
  }
  if (execution.integrity.some((condition) => condition.standing === "UNSATISFIED")) reasons.push("INTEGRITY_UNSATISFIED");
  if (execution.preservation.kind === "NO_EVALUATION") {
    reasons.push("NO_PRESERVATION_EVALUATION");
  } else {
    const { gate } = execution.preservation;
    if (gate.diagnostics.some((diagnostic) => diagnostic.disposition !== "WARN")) reasons.push("GATE_VIOLATION_OR_INCOMPLETE");
    const configured = gate.gateCoverage.configuredKinds;
    if (requiredKindsFor(execution.attributeQuantizationRequested).some((kind) => !configured.includes(kind))) reasons.push("GATE_COVERAGE_INCOMPLETE");
    if (gate.gateCoverage.unmeasuredKinds.length > 0) reasons.push("GATE_EVIDENCE_UNMEASURED");
  }
  if (execution.catalog.kind === "SUPPLIED" && execution.catalog.numbers.some((number) => number.status === "INSUFFICIENT_EVIDENCE" || number.status === "REVIEW_REQUIRED")) reasons.push("CATALOG_NUMBER_NOT_SUFFICIENT");
  if (execution.positionQuantizationRequested && !(execution.scaleRisk.kind === "EVIDENCE" && execution.scaleRisk.evidence.status === "SCALE_MEASURED_UNIT")) reasons.push("SCALE_RISK_UNPROVEN");
  return reasons;
}

// ---------------------------------------------------------------------------
// the shipped rule tables (printed from the SAME constants the evaluator reads)
// ---------------------------------------------------------------------------

export interface ERuleTables {
  readonly dispositions: readonly Disposition[];
  readonly generatedDispositionRules: readonly { readonly disposition: string; readonly anyOf: readonly string[] }[];
  readonly reasonOrder: readonly string[];
  readonly gateDiagnosticClassification: readonly { readonly code: string; readonly diagnosticClass: string; readonly kinds: readonly string[] }[];
  readonly suggestionIntentKinds: readonly string[];
  readonly suggestionReasonCodes: readonly string[];
  readonly suggestionContextKeys: readonly string[];
  readonly suggestionInvalidInputCodes: readonly string[];
}

export function buildRuleTables(): ERuleTables {
  return {
    dispositions: [...geometry.GEOMETRY_CANDIDATE_DISPOSITIONS],
    generatedDispositionRules: geometry.GEOMETRY_GENERATED_DISPOSITION_RULES.map((rule) => ({ disposition: rule.disposition, anyOf: [...rule.anyOf] })),
    reasonOrder: [...geometry.GEOMETRY_DISPOSITION_REASON_ORDER],
    gateDiagnosticClassification: geometry.GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION.map((rule) => ({ code: rule.code, diagnosticClass: rule.diagnosticClass, kinds: [...rule.kinds] })),
    suggestionIntentKinds: [...geometry.GEOMETRY_SELECTION_INTENT_KINDS],
    suggestionReasonCodes: [...geometry.GEOMETRY_SUGGESTION_REASON_CODES],
    suggestionContextKeys: [...geometry.GEOMETRY_SUGGESTION_CONTEXT_KEYS],
    suggestionInvalidInputCodes: [...geometry.GEOMETRY_SUGGESTION_INVALID_INPUT_CODES],
  };
}

export const E_VERSION_MARKERS = [
  geometry.GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
  geometry.GEOMETRY_DISPOSITION_RULES_VERSION,
  geometry.GEOMETRY_SELECTION_INTENT_VERSION,
  geometry.GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
] as const;

/** The version markers (E and the evidence marker itself) found inside any supplied identity material text. Must be empty: E versions are provenance only. */
export function findMarkersInIdentityMaterial(materials: readonly { readonly label: string; readonly text: string }[]): readonly { readonly marker: string; readonly label: string }[] {
  const found: { marker: string; label: string }[] = [];
  for (const material of materials) {
    for (const marker of [...E_VERSION_MARKERS, E_EVIDENCE_VERSION]) {
      if (material.text.includes(marker)) found.push({ marker, label: material.label });
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// D catalog immutability (mechanical; no calibration is re-run)
// ---------------------------------------------------------------------------

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) sorted[key] = sortKeysDeep((value as Record<string, unknown>)[key]);
    return sorted;
  }
  return value;
}

interface ProjectedParameter {
  readonly parameterId: string;
  readonly value: unknown;
  readonly units: unknown;
  readonly role: unknown;
  readonly relevance: unknown;
  readonly context: unknown;
  readonly status: string;
  readonly selectedCandidate: unknown;
  readonly testedCandidateValues: unknown;
}

/** The numeric / status projection D recorded for its catalog (RSP-6G-D CORR1): the same fields, key order and hash as the D evidence documents. */
function projectParameters(parameters: readonly ProjectedParameter[]): { readonly digest: string; readonly count: number; readonly statusCounts: Readonly<Record<string, number>> } {
  const projected = parameters
    .map((record) =>
      sortKeysDeep({
        parameterId: record.parameterId,
        value: record.value,
        units: record.units,
        role: record.role,
        relevance: record.relevance,
        context: record.context,
        status: record.status,
        selectedCandidate: record.selectedCandidate,
        testedCandidateValues: record.testedCandidateValues,
      }) as ProjectedParameter,
    )
    .sort((a, b) => (a.parameterId < b.parameterId ? -1 : a.parameterId > b.parameterId ? 1 : 0));
  const statusCounts: Record<string, number> = {};
  for (const record of projected) statusCounts[record.status] = (statusCounts[record.status] ?? 0) + 1;
  return { digest: createHash("sha256").update(JSON.stringify(projected)).digest("hex"), count: projected.length, statusCounts };
}

export interface EDCatalogImmutability {
  readonly catalogVersion: string;
  readonly parameterCount: number;
  readonly statusCounts: Readonly<Record<string, number>>;
  readonly catalogProjectionDigest: string;
  readonly recordedEvidenceProjectionDigest: string;
  readonly catalogEvidenceDigest: string;
  readonly recordedEvidenceLogicalDigest: string;
  readonly matchesPinnedIdentities: boolean;
  /** The catalog's numbers equal the D evidence file's recorded parameters (digest-equal projections). */
  readonly catalogEqualsRecordedEvidence: boolean;
  /** E never re-runs the D calibration or the D heavy ladder; this block reads the shipped catalog and one recorded evidence file. */
  readonly dCalibrationRerun: false;
}

export function checkDCatalogImmutability(recordedEvidenceJsonText: string): EDCatalogImmutability {
  const catalog = geometry.GEOMETRY_POLICY_CATALOG_V1;
  const shipped = projectParameters(geometry.listGeometryPolicyProvenance(catalog));
  const recorded = JSON.parse(recordedEvidenceJsonText) as { readonly parameters: readonly ProjectedParameter[]; readonly logicalDigest: string };
  const recordedProjection = projectParameters(recorded.parameters);
  const statusCountsEqual = JSON.stringify(sortKeysDeep(shipped.statusCounts)) === JSON.stringify(sortKeysDeep(E_PINNED_D_CATALOG.statusCounts));
  return {
    catalogVersion: catalog.catalogVersion,
    parameterCount: shipped.count,
    statusCounts: shipped.statusCounts,
    catalogProjectionDigest: shipped.digest,
    recordedEvidenceProjectionDigest: recordedProjection.digest,
    catalogEvidenceDigest: catalog.evidenceDigest,
    recordedEvidenceLogicalDigest: recorded.logicalDigest,
    matchesPinnedIdentities:
      catalog.catalogVersion === E_PINNED_D_CATALOG.catalogVersion &&
      shipped.count === E_PINNED_D_CATALOG.parameterCount &&
      statusCountsEqual &&
      shipped.digest === E_PINNED_D_CATALOG.catalogProjectionDigest &&
      catalog.evidenceDigest === E_PINNED_D_CATALOG.dLogicalDigest &&
      recorded.logicalDigest === E_PINNED_D_CATALOG.dLogicalDigest,
    catalogEqualsRecordedEvidence: shipped.digest === recordedProjection.digest && shipped.count === recordedProjection.count,
    dCalibrationRerun: false,
  };
}

// ---------------------------------------------------------------------------
// assembly
// ---------------------------------------------------------------------------

/** The logical (host-independent) result of the real-worker corpus runner (`e-corpus.ts`). Plain data; no candidate bytes, no timings. */
export interface ECorpusBlock {
  readonly corpusVersion: string;
  readonly assetIds: readonly string[];
  readonly rows: readonly ECorpusRow[];
  readonly counts: {
    readonly ladders: number;
    readonly slots: number;
    readonly byDisposition: Readonly<Record<string, number>>;
    readonly damagingRecommendableCount: number;
    readonly benignRecommendableCount: number;
  };
  /** One summary per ladder: the explicit-intent suggestions Layer 2 returned over that ladder's final dispositions (nothing is adopted). */
  readonly ladders: readonly ECorpusLadderSummary[];
  /** Assets / cases that could not be run as a ladder (for example mixed DF-1 resolutions), with the structured reason. Never silently dropped. */
  readonly skipped: readonly { readonly assetId: string; readonly reason: string }[];
  /** Every `SUGGESTED_CANDIDATE` outcome named a slot whose own Layer-1 disposition is RECOMMENDABLE, and every `SUGGESTED_NO_REDUCTION` outcome named a NO_REDUCTION_NEEDED slot (and only slots whose OWN identity it echoes). */
  readonly suggestionsOnlyNameEligibleSlots: boolean;
  readonly sourceUnchangedByAssessment: boolean;
  readonly identityMarkersFound: readonly { readonly marker: string; readonly label: string }[];
}

export interface ECorpusLadderSummary {
  readonly assetId: string;
  readonly variant: string;
  readonly gateProfile: string;
  readonly precisionLabel: string;
  readonly dispositionsByTier: Readonly<Record<string, string>>;
  readonly suggestions: Readonly<Record<string, string>>;
}

/** Whether a slot can be named by a Layer-2 suggestion: decided by the slot's FINAL disposition alone. */
export type ESuggestionEligibility = "ELIGIBLE_CANDIDATE" | "ELIGIBLE_NO_REDUCTION" | "NOT_ELIGIBLE";
export type EIntegrityStanding = "SATISFIED" | "UNSATISFIED" | "NOT_APPLICABLE";
export type ECatalogEvidenceStanding = "SUFFICIENT" | "INSUFFICIENT" | "REVIEW_REQUIRED" | "NOT_SUPPLIED" | "NOT_APPLICABLE";
export type EScaleRiskStanding = "MEASURED_UNIT" | "REVIEW_REQUIRED" | "NOT_APPLICABLE";

export interface ECorpusRow {
  readonly assetId: string;
  readonly variant: string;
  readonly gateProfile: string;
  readonly tier: string;
  readonly runState: string;
  readonly finalTriangleCount: number | null;
  /** The REAL gate's overall status read straight from the worker outcome (never from the disposition). */
  readonly rawGateStatus: string | null;
  /** Every required coverage kind is configured AND measured (`null` when no preservation evaluation exists). */
  readonly coverageComplete: boolean | null;
  readonly integrityStanding: EIntegrityStanding;
  readonly catalogEvidenceStanding: ECatalogEvidenceStanding;
  readonly scaleRiskStanding: EScaleRiskStanding;
  readonly disposition: Disposition;
  readonly reasonCodes: readonly string[];
  readonly suggestionEligibility: ESuggestionEligibility;
  readonly warningCodes: readonly string[];
  readonly requiredCoverageKinds: number;
  readonly unmeasuredCoverageKinds: number;
  readonly missingCoverageKinds: number;
  /** The raw worker facts alone prove a clean, fully-evidenced candidate (gate READY / READY_WITH_WARNINGS, every required kind configured and measured). Independent of the disposition. */
  readonly rawFactsProveBenign: boolean;
}

// ---------------------------------------------------------------------------
// RSP-6G-E CORR1: the REAL D-chain block (D resolution -> DF-1 target -> actual resolved recipe -> strict parsed intent -> real worker -> final logical output
// identity -> E disposition). The rows are produced by `e-catalog-chain-corpus.ts`; no D number is read or re-measured here.
// ---------------------------------------------------------------------------

export type ECatalogChainStanding = "SUFFICIENT" | "INSUFFICIENT" | "REVIEW_REQUIRED" | "NOT_APPLICABLE";

export interface ECatalogChainScenario {
  readonly chainId: string;
  readonly role: string;
  readonly relevance: string;
  readonly precisionLevel: string;
  readonly sourceKind: string;
  readonly catalogVersion: string;
  readonly resolverVersion: string;
  readonly catalogEvidenceDigest: string;
  /** The DF-1 policy identity of the D resolution (`resolution.targetResolutionPolicy.policyInputIdentity`). */
  readonly policyInputIdentity: string;
  /** What the D builder authored per tier (`SIMPLIFICATION_TIER` / `PRECISION_ONLY_TIER` / `NO_TRANSFORM_CANDIDATE`). */
  readonly builtKindByTier: Readonly<Record<string, string>>;
}

export interface ECatalogChainRow {
  readonly chainId: string;
  readonly tier: string;
  readonly builtKind: string;
  readonly runState: string;
  readonly finalTriangleCount: number | null;
  /** The REAL gate's overall status read straight from the worker outcome (never from the disposition). */
  readonly rawGateStatus: string | null;
  readonly coverageComplete: boolean | null;
  /** The raw worker facts alone prove a clean, fully-evidenced candidate. Independent of the disposition. */
  readonly rawFactsProveBenign: boolean;
  // --- binding evidence (RSP-6G-E CORR1) ---
  readonly bindingVersion: string;
  readonly bindingShape: string;
  /** The binding object is the exact object the binder minted (never a copy). */
  readonly bindingTrusted: boolean;
  readonly recipeHash: string | null;
  readonly toolchainIdentity: string | null;
  /** The identity the PROVEN recipe implies for the final candidate (the binder passes through the strict parsers' value). */
  readonly boundFinalLogicalOutputIdentity: string | null;
  /** The identity the real worker's final candidate carries (read from the candidate by the adapter). */
  readonly candidateFinalLogicalOutputIdentity: string | null;
  /** The two identities above are equal and non-null (the adapter proved this BEFORE any D status was read). */
  readonly finalIdentityEqualsBound: boolean;
  readonly resolutionPolicyInputIdentity: string;
  readonly resolutionCatalogEvidenceDigest: string;
  // --- the standing the bound D statuses produced ---
  /** The D statuses of the numbers ACTIVE for this slot, counted straight from the shipped catalog (an oracle independent of the evaluator). */
  readonly activeNumberStatusCounts: Readonly<Record<string, number>>;
  readonly catalogEvidenceStanding: ECatalogChainStanding;
  /** `<status>:<parameterId>` of every ACTIVE number whose D status made the slot insufficient or review-required (from the evaluator's `sourceEvidence`). */
  readonly catalogNumberEvidence: readonly string[];
  readonly disposition: Disposition;
  readonly reasonCodes: readonly string[];
  readonly suggestionEligibility: ESuggestionEligibility;
}

export interface ECatalogChainLadder {
  readonly chainId: string;
  readonly precisionLabel: string;
  readonly dispositionsByTier: Readonly<Record<string, string>>;
  readonly suggestions: Readonly<Record<string, string>>;
  /** Each slot's Layer-2 `policyInputIdentity` context value (the 11th homogeneity key). */
  readonly policyInputIdentityByTier: Readonly<Record<string, string>>;
}

export interface ECatalogChainNegativeControl {
  readonly controlId: string;
  readonly description: string;
  readonly guards: string | null;
  /** `INVALID_SLOT_INPUT:<code>` / `INVALID_BINDING_INPUT:<code>` / `ASSESSED:<disposition>:<noCatalogEvidence|catalogEvidence>`, written down by hand from the design. */
  readonly expected: string;
  readonly actual: string;
  readonly actualPath: string | null;
  readonly matches: boolean;
  /** A D catalog status reached an assessment this control was not entitled to (it must stay false: no borrowed status). */
  readonly borrowedCatalogStatus: boolean;
  readonly recommendable: boolean;
}

// ---------------------------------------------------------------------------
// RSP-6G-E CORR2: the D AUTHORITY evidence. CORR1 proved recipe <-> resolution; CORR2 additionally proves the resolution itself is the one the governed D resolver
// produces for the ORIGINAL request over the governed catalog. The block below records (a) the governed catalog's identity, (b) every real-chain tier's authentication,
// and (c) hand-declared forged / wrong-request controls whose expected refusal is written down by hand (never read back from the binder).
// ---------------------------------------------------------------------------

export interface ECatalogAuthenticationGoverned {
  readonly catalogVersion: string;
  readonly statusLabel: string;
  readonly evidenceDigest: string;
  readonly parameterCount: number;
  /** The catalog authentication rule string the binder reports (descriptive evidence, not a version and not identity material). */
  readonly catalogRule: string;
  /** The resolution authentication rule string the binder reports. */
  readonly resolutionRule: string;
  /** The shipped production constant equals the governed snapshot the binder authenticates against, over its COMPLETE content. */
  readonly shippedCatalogIsGoverned: boolean;
}

export interface ECatalogAuthenticatedRow {
  readonly chainId: string;
  readonly tier: string;
  /** The ORIGINAL resolution request the resolution was produced from (the parts DF-1 and the resolution can cross-check; bounds / attribute presence live in the minted binding). */
  readonly request: { readonly role: string; readonly relevance: string; readonly precisionLevel: string; readonly preparedTriangleCount: number };
  /** `authenticateGeometryPolicyResolution` over (shipped catalog, original request, resolution, DF-1 record) answered AUTHENTIC. */
  readonly authentic: boolean;
  /** The binding is the exact object the binder minted. */
  readonly bindingTrusted: boolean;
  /** The minted binding holds the governed catalog (complete structural equality with the shipped constant), never a caller's object. */
  readonly bindingCatalogIsGoverned: boolean;
  /** The minted binding holds a frozen copy of the ORIGINAL request, equal to the one the chain preserved. */
  readonly bindingRequestEqualsOriginal: boolean;
  readonly bindingCatalogRule: string;
  readonly bindingResolutionRule: string;
  /** Count of emitted resolution numbers per D status (the whole resolution; the active subset is in the chain rows). */
  readonly resolutionStatusCounts: Readonly<Record<string, number>>;
}

export type ECatalogAuthenticationControlKind = "FORGED_RESOLUTION" | "FORGED_CATALOG" | "WRONG_REQUEST" | "MISSING_REQUEST" | "ACCEPTED_BY_CONTRACT";

export interface ECatalogAuthenticationControl {
  readonly controlId: string;
  readonly kind: ECatalogAuthenticationControlKind;
  readonly description: string;
  readonly guards: string | null;
  /** `INVALID_BINDING_INPUT:CATALOG_RESOLUTION_AUTHENTICATION_FAILED:<authenticationReason>` or `BOUND`, written down by hand from the design. */
  readonly expected: string;
  /** A regular expression (source text) the refusal's `path` must match, written by hand; `null` for a bound control. */
  readonly expectedPath: string | null;
  readonly actual: string;
  readonly actualPath: string | null;
  readonly matches: boolean;
  /** A binding was minted for this control (must be false for every refusal control). */
  readonly bindingMinted: boolean;
  /** CORR1's recipe-against-resolution proof ALONE accepted the forged input (`null` when the control is not a forged-input control): the trust gap CORR2 closes. */
  readonly corr1ProofAloneAccepts: boolean | null;
}

export interface ECatalogAuthenticationBlock {
  readonly governedCatalog: ECatalogAuthenticationGoverned;
  readonly authenticatedRows: readonly ECatalogAuthenticatedRow[];
  readonly controls: readonly ECatalogAuthenticationControl[];
  readonly counts: {
    readonly authenticatedRows: number;
    readonly authenticRows: number;
    readonly controls: number;
    /** Controls that MUST be refused (every kind except `ACCEPTED_BY_CONTRACT`). */
    readonly refusalControls: number;
    readonly refusedAtAuthentication: number;
    readonly refusalControlsThatMintedABinding: number;
    /** Forged-resolution / forged-catalog controls CORR1's recipe proof alone would have accepted. */
    readonly corr1AloneAcceptedForgeries: number;
    readonly acceptedByContractControls: number;
  };
  readonly allAuthenticRowsBound: boolean;
  readonly allRefusalControlsRefused: boolean;
  /** Real-chain slots whose ACTIVE numbers include an INSUFFICIENT_EVIDENCE number, and whether EVERY one of them is still EVIDENCE_INSUFFICIENT (authentication never turns it into an invalid input). */
  readonly authenticInsufficientRows: number;
  readonly authenticInsufficientStayEvidenceInsufficient: boolean;
  /** Real-chain slots whose ACTIVE numbers include a NONE_WITH_EVIDENCE number, and whether none of those without an INSUFFICIENT number is read as insufficient. */
  readonly authenticNoneWithEvidenceRows: number;
  readonly authenticNoneWithEvidenceStayValid: boolean;
}

// ---------------------------------------------------------------------------
// RSP-6G-E CORR3: the CANONICAL REFERENCE VIEW RIG evidence. CORR2 proved the resolution is the governed one, but the recipe's reference views were checked only for
// count and raster size, so a recipe with arbitrary matrices could borrow a governed D standing. CORR3 regenerates the canonical rig from the AUTHENTICATED prepared
// bounds and requires the recipe's views to equal it. The block records (a) every real-chain recipe against an INDEPENDENT regeneration and (b) hand-declared controls
// whose expected outcome is written down by hand (never read back from the binder). The controls' recipes are the D builder's own, edited in place; no new identity.
// ---------------------------------------------------------------------------

export interface ECatalogCanonicalRigRow {
  readonly chainId: string;
  readonly tier: string;
  /** The tier shape the D builder authored (a no-transform slot has no recipe and no row). */
  readonly shape: string;
  readonly viewCount: number;
  /** The recipe's reference views equal an INDEPENDENT regeneration (`buildGeometryReferenceRig` over the chain's ORIGINAL request bounds, the authentic resolution's raster policy / relevance / role and the catalog's real raster budget). */
  readonly equalsIndependentRegeneration: boolean;
  /** The tier's minted binding is trusted (the binder proved the recipe, including its rig). */
  readonly bindingTrusted: boolean;
}

export type ECatalogCanonicalRigControlKind = "CANONICAL_ACCEPTED" | "NON_CANONICAL_REFUSED" | "POSITION_NONE_WRONG_BOUNDS_REFUSED" | "POSITION_NONE_CORRECT_BOUNDS_ACCEPTED";

/** The named evidence flags of the block: each is true only when at least one control carries it and every control carrying it matched (and, for a refusal, minted nothing). */
export type ECatalogCanonicalRigFlag =
  | "canonicalRigPositivePass"
  | "matrixTamperRefused"
  | "viewIdTamperRefused"
  | "viewOrderTamperRefused"
  | "wrongBoundsPositionNoneRefused"
  | "correctBoundsPositionNonePass"
  | "rasterTamperRefused"
  | "extraViewRefused"
  | "missingViewRefused";

export interface ECatalogCanonicalRigControl {
  readonly controlId: string;
  readonly kind: ECatalogCanonicalRigControlKind;
  readonly flag: ECatalogCanonicalRigFlag;
  readonly description: string;
  /** The mutation ids whose sweep these controls are the repository's catching evidence for (descriptive). */
  readonly guards: string | null;
  /** `BOUND`, or `INVALID_BINDING_INPUT:<code>:<authenticationReason or ->`, written down by hand from the design. */
  readonly expected: string;
  /** A regular expression (source text) the refusal's `path` must match, written by hand; `null` for a bound control. */
  readonly expectedPath: string | null;
  readonly actual: string;
  readonly actualPath: string | null;
  readonly matches: boolean;
  /** A binding was minted for this control (must be false for every refusal control; a D status reaches a candidate only through a minted binding). */
  readonly bindingMinted: boolean;
  /** Resolver-level authentication ALONE (catalog, request, resolution, record) answered AUTHENTIC for this input (`null` when not applicable): the gap a NONE position policy leaves open. */
  readonly resolverAuthenticationAccepts: boolean | null;
}

export interface ECatalogCanonicalRigBlock {
  readonly rows: readonly ECatalogCanonicalRigRow[];
  readonly controls: readonly ECatalogCanonicalRigControl[];
  readonly counts: {
    readonly rows: number;
    readonly rowsEqualIndependentRegeneration: number;
    readonly controls: number;
    readonly refusalControls: number;
    /** Refusals by the binder's canonical-rig proof (`RECIPE_FIELD_MISMATCH`). */
    readonly refusedByCanonicalRigProof: number;
    /** Refusals by the EXISTING strict recipe parser, before the binder's proof (a malformed shape). */
    readonly refusedByStrictParser: number;
    readonly refusalControlsThatMintedABinding: number;
    readonly acceptedControls: number;
    readonly acceptedControlsBound: number;
    /** Wrong-bounds controls that resolver authentication alone ACCEPTS: the exact CORR2 gap CORR3 closes (evidence is not vacuous when this is at least 1). */
    readonly resolverAloneAcceptedWrongBounds: number;
  };
  readonly canonicalRigPositivePass: boolean;
  readonly matrixTamperRefused: boolean;
  readonly viewIdTamperRefused: boolean;
  readonly viewOrderTamperRefused: boolean;
  readonly wrongBoundsPositionNoneRefused: boolean;
  readonly correctBoundsPositionNonePass: boolean;
  readonly rasterTamperRefused: boolean;
  readonly extraViewRefused: boolean;
  readonly missingViewRefused: boolean;
  /** Controls whose recipe is NOT the canonical rig of the authenticated bounds and that nevertheless minted a binding. Must be 0: with no binding no D status (and no RECOMMENDABLE) can reach the candidate. */
  readonly nonCanonicalRigBindingsMinted: number;
  readonly allControlsHold: boolean;
}

export interface ECatalogChainBlock {
  readonly chainVersion: string;
  /** RSP-6G-E CORR2: the D authority evidence (governed catalog, authenticated rows, forged and wrong-request controls). */
  readonly authentication: ECatalogAuthenticationBlock;
  /** RSP-6G-E CORR3: the Reference View Rig is the canonical rig of the AUTHENTICATED prepared bounds (real-chain rows and hand-declared controls). */
  readonly canonicalRig: ECatalogCanonicalRigBlock;
  readonly scenarios: readonly ECatalogChainScenario[];
  readonly rows: readonly ECatalogChainRow[];
  readonly ladders: readonly ECatalogChainLadder[];
  readonly negativeControls: readonly ECatalogChainNegativeControl[];
  /** Tiers the harness did not dispatch (a no-transform or non-precision-only tier of a quad scenario); never silently dropped. */
  readonly notDispatched: readonly { readonly chainId: string; readonly tier: string; readonly builtKind: string }[];
  readonly counts: {
    readonly rows: number;
    readonly byDisposition: Readonly<Record<string, number>>;
    readonly damagingRecommendableCount: number;
    readonly benignRecommendableCount: number;
  };
  /** Every row's binding is the minted object AND its final candidate identity equals the proven recipe's identity. */
  readonly everyRowBindingProven: boolean;
  /** The real worker results were byte-for-byte unchanged by assessment and suggestion. */
  readonly sourceUnchangedByAssessment: boolean;
  /** Every `SUGGESTED_CANDIDATE` over a real D-chain ladder named a RECOMMENDABLE slot and echoed the identity the PROVEN recipe implies for it. */
  readonly suggestionsOnlyNameEligibleSlots: boolean;
}

export interface EDispositionEvidenceLogical {
  readonly evidenceVersion: typeof E_EVIDENCE_VERSION;
  readonly versions: { readonly candidateDisposition: string; readonly dispositionRules: string; readonly selectionIntent: string; readonly candidateSuggestion: string };
  readonly ruleTables: ERuleTables;
  readonly evaluatorCases: readonly EEvaluatorCaseRow[];
  readonly suggestionCases: readonly ESuggestionCaseRow[];
  readonly dCatalog: EDCatalogImmutability;
  readonly corpus: ECorpusBlock;
  readonly catalogChain: ECatalogChainBlock;
  readonly invariants: EInvariants;
}

export interface EInvariants {
  readonly everyEvaluatorCaseMatches: boolean;
  readonly everySuggestionCaseMatches: boolean;
  readonly everyDispositionValueObserved: boolean;
  readonly unobservedDispositions: readonly string[];
  /** Declared + corpus candidates whose facts are damaging or unproven yet carry RECOMMENDABLE. Must be 0. */
  readonly damagingRecommendableCount: number;
  /** Declared + corpus candidates whose facts prove a clean fully-evidenced candidate and that are RECOMMENDABLE. Must be at least 1 (the evaluator is not vacuously safe). */
  readonly benignRecommendableCount: number;
  readonly declaredDamagingRecommendableCount: number;
  readonly declaredBenignRecommendableCount: number;
  readonly corpusDamagingRecommendableCount: number;
  readonly corpusBenignRecommendableCount: number;
  readonly dCatalogUnchanged: boolean;
  readonly noEIdentityMarkerInIdentityMaterial: boolean;
  readonly corpusSourceUnchanged: boolean;
  readonly suggestionsOnlyNameEligibleSlots: boolean;
  /** RSP-6G-E CORR1: real-D-chain candidates that are RECOMMENDABLE and proven benign by their raw worker facts. Must be at least 1. */
  readonly catalogChainBenignRecommendableCount: number;
  /** RSP-6G-E CORR1: real-D-chain candidates whose raw facts are damaging or unproven yet carry RECOMMENDABLE. Must be 0 (also part of `damagingRecommendableCount`). */
  readonly catalogChainDamagingRecommendableCount: number;
  /** Every real-D-chain row carries a minted binding and its final candidate identity equals the bound recipe's. */
  readonly catalogChainEveryRowBindingProven: boolean;
  /** Every hand-declared negative control (borrowed / forged / detached / unbound) produced exactly the expected refusal or standing. */
  readonly catalogChainNegativeControlsHold: boolean;
  readonly catalogChainSourceUnchanged: boolean;
  /** RSP-6G-E CORR2: the shipped catalog IS the governed catalog the binder authenticates against, and the binder reports the two documented rule strings. */
  readonly catalogAuthenticationGovernedCatalog: boolean;
  /** RSP-6G-E CORR2: every real-chain tier authenticates and its minted binding holds the governed catalog and the original request. */
  readonly catalogAuthenticationEveryRowAuthentic: boolean;
  /** RSP-6G-E CORR2: every forged-resolution / forged-catalog / wrong-request / missing-request control was refused at authentication with the hand-declared reason and minted nothing. */
  readonly catalogAuthenticationAllForgedRefused: boolean;
  /** RSP-6G-E CORR2: the evidence is not vacuous -- at least one forged input is one CORR1's recipe proof alone accepts (the exact gap CORR2 closes). */
  readonly catalogAuthenticationCorr1GapDemonstrated: boolean;
  /** RSP-6G-E CORR2: an authentic INSUFFICIENT_EVIDENCE slot is still EVIDENCE_INSUFFICIENT (at least one exists). */
  readonly catalogAuthenticationInsufficiencyPreserved: boolean;
  /** RSP-6G-E CORR2: an authentic NONE_WITH_EVIDENCE slot stays valid and is not read as insufficient. */
  readonly catalogAuthenticationNoneWithEvidenceValid: boolean;
  /** RSP-6G-E CORR3: every real-chain recipe's reference views equal an INDEPENDENT regeneration of the canonical rig from the authenticated prepared bounds (at least one exists). */
  readonly catalogCanonicalRigRealRowsMatch: boolean;
  /** RSP-6G-E CORR3: every canonical-rig control (canonical accepted; matrix / view id / view order / raster / extra / missing view refused; position-NONE wrong bounds refused and correct bounds accepted) matched its hand-declared expectation. */
  readonly catalogCanonicalRigControlsHold: boolean;
  /** RSP-6G-E CORR3: no non-canonical rig minted a binding, so none can carry a D status or a RECOMMENDABLE disposition. */
  readonly catalogCanonicalRigNoNonCanonicalBinding: boolean;
  /** RSP-6G-E CORR3: the evidence is not vacuous -- at least one wrong-bounds input is one resolver authentication ALONE accepts (the exact gap a NONE position policy leaves open). */
  readonly catalogCanonicalRigResolverGapDemonstrated: boolean;
  /** `policyInputIdentity` is the 11th Layer-2 homogeneity context key. */
  readonly layer2ContextHasPolicyInputIdentity: boolean;
}

export function assembleEvidence(corpus: ECorpusBlock, catalogChain: ECatalogChainBlock, recordedEvidenceJsonText: string): { readonly logical: EDispositionEvidenceLogical; readonly logicalDigest: string } {
  const evaluatorSpecs = declaredEvaluatorCases();
  const evaluatorCases = runEvaluatorCases(evaluatorSpecs);
  const suggestionCases = runSuggestionCases();
  const dCatalog = checkDCatalogImmutability(recordedEvidenceJsonText);

  let declaredDamaging = 0;
  let declaredBenign = 0;
  for (const [index, spec] of evaluatorSpecs.entries()) {
    const row = evaluatorCases[index];
    if (row === undefined) continue;
    const unproven = unprovenOrDamagingFacts(spec.input);
    if (unproven.length > 0 && row.actualDisposition === "RECOMMENDABLE") declaredDamaging += 1;
    if (unproven.length === 0 && row.actualDisposition === "RECOMMENDABLE") declaredBenign += 1;
  }
  const observed = new Set<string>(evaluatorCases.map((row) => row.actualDisposition));
  const unobserved = geometry.GEOMETRY_CANDIDATE_DISPOSITIONS.filter((value) => !observed.has(value));

  const invariants: EInvariants = {
    everyEvaluatorCaseMatches: evaluatorCases.every((row) => row.matches),
    everySuggestionCaseMatches: suggestionCases.every((row) => row.matches),
    everyDispositionValueObserved: unobserved.length === 0,
    unobservedDispositions: unobserved,
    damagingRecommendableCount: declaredDamaging + corpus.counts.damagingRecommendableCount + catalogChain.counts.damagingRecommendableCount,
    benignRecommendableCount: declaredBenign + corpus.counts.benignRecommendableCount + catalogChain.counts.benignRecommendableCount,
    declaredDamagingRecommendableCount: declaredDamaging,
    declaredBenignRecommendableCount: declaredBenign,
    corpusDamagingRecommendableCount: corpus.counts.damagingRecommendableCount,
    corpusBenignRecommendableCount: corpus.counts.benignRecommendableCount,
    dCatalogUnchanged: dCatalog.matchesPinnedIdentities && dCatalog.catalogEqualsRecordedEvidence,
    noEIdentityMarkerInIdentityMaterial: corpus.identityMarkersFound.length === 0,
    corpusSourceUnchanged: corpus.sourceUnchangedByAssessment,
    suggestionsOnlyNameEligibleSlots: corpus.suggestionsOnlyNameEligibleSlots && catalogChain.suggestionsOnlyNameEligibleSlots,
    catalogChainBenignRecommendableCount: catalogChain.counts.benignRecommendableCount,
    catalogChainDamagingRecommendableCount: catalogChain.counts.damagingRecommendableCount,
    catalogChainEveryRowBindingProven: catalogChain.everyRowBindingProven,
    catalogChainNegativeControlsHold: catalogChain.negativeControls.length > 0 && catalogChain.negativeControls.every((control) => control.matches && !control.borrowedCatalogStatus),
    catalogChainSourceUnchanged: catalogChain.sourceUnchangedByAssessment,
    catalogAuthenticationGovernedCatalog:
      catalogChain.authentication.governedCatalog.shippedCatalogIsGoverned &&
      catalogChain.authentication.governedCatalog.catalogRule === E_PINNED_AUTHENTICATION_RULES.catalog &&
      catalogChain.authentication.governedCatalog.resolutionRule === E_PINNED_AUTHENTICATION_RULES.resolution,
    catalogAuthenticationEveryRowAuthentic: catalogChain.authentication.counts.authenticatedRows > 0 && catalogChain.authentication.allAuthenticRowsBound,
    catalogAuthenticationAllForgedRefused: catalogChain.authentication.counts.refusalControls > 0 && catalogChain.authentication.allRefusalControlsRefused,
    catalogAuthenticationCorr1GapDemonstrated: catalogChain.authentication.counts.corr1AloneAcceptedForgeries >= 1,
    catalogAuthenticationInsufficiencyPreserved: catalogChain.authentication.authenticInsufficientRows >= 1 && catalogChain.authentication.authenticInsufficientStayEvidenceInsufficient,
    catalogAuthenticationNoneWithEvidenceValid: catalogChain.authentication.authenticNoneWithEvidenceRows >= 1 && catalogChain.authentication.authenticNoneWithEvidenceStayValid,
    catalogCanonicalRigRealRowsMatch: catalogChain.canonicalRig.counts.rows > 0 && catalogChain.canonicalRig.counts.rowsEqualIndependentRegeneration === catalogChain.canonicalRig.counts.rows,
    catalogCanonicalRigControlsHold:
      catalogChain.canonicalRig.allControlsHold &&
      catalogChain.canonicalRig.canonicalRigPositivePass &&
      catalogChain.canonicalRig.matrixTamperRefused &&
      catalogChain.canonicalRig.viewIdTamperRefused &&
      catalogChain.canonicalRig.viewOrderTamperRefused &&
      catalogChain.canonicalRig.wrongBoundsPositionNoneRefused &&
      catalogChain.canonicalRig.correctBoundsPositionNonePass &&
      catalogChain.canonicalRig.rasterTamperRefused &&
      catalogChain.canonicalRig.extraViewRefused &&
      catalogChain.canonicalRig.missingViewRefused,
    catalogCanonicalRigNoNonCanonicalBinding: catalogChain.canonicalRig.counts.refusalControls > 0 && catalogChain.canonicalRig.nonCanonicalRigBindingsMinted === 0,
    catalogCanonicalRigResolverGapDemonstrated: catalogChain.canonicalRig.counts.resolverAloneAcceptedWrongBounds >= 1,
    layer2ContextHasPolicyInputIdentity: geometry.GEOMETRY_SUGGESTION_CONTEXT_KEYS.length === 11 && geometry.GEOMETRY_SUGGESTION_CONTEXT_KEYS.includes("policyInputIdentity"),
  };

  const logical: EDispositionEvidenceLogical = {
    evidenceVersion: E_EVIDENCE_VERSION,
    versions: {
      candidateDisposition: geometry.GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
      dispositionRules: geometry.GEOMETRY_DISPOSITION_RULES_VERSION,
      selectionIntent: geometry.GEOMETRY_SELECTION_INTENT_VERSION,
      candidateSuggestion: geometry.GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
    },
    ruleTables: buildRuleTables(),
    evaluatorCases,
    suggestionCases,
    dCatalog,
    corpus,
    catalogChain,
    invariants,
  };
  return { logical, logicalDigest: sha256OfCanonicalJson(logical) };
}

/** True when every invariant that gates the E evidence holds. */
export function evidenceHolds(invariants: EInvariants): boolean {
  return (
    invariants.everyEvaluatorCaseMatches &&
    invariants.everySuggestionCaseMatches &&
    invariants.everyDispositionValueObserved &&
    invariants.damagingRecommendableCount === 0 &&
    invariants.benignRecommendableCount >= 1 &&
    invariants.dCatalogUnchanged &&
    invariants.noEIdentityMarkerInIdentityMaterial &&
    invariants.corpusSourceUnchanged &&
    invariants.suggestionsOnlyNameEligibleSlots &&
    invariants.catalogChainBenignRecommendableCount >= 1 &&
    invariants.catalogChainDamagingRecommendableCount === 0 &&
    invariants.catalogChainEveryRowBindingProven &&
    invariants.catalogChainNegativeControlsHold &&
    invariants.catalogChainSourceUnchanged &&
    invariants.catalogAuthenticationGovernedCatalog &&
    invariants.catalogAuthenticationEveryRowAuthentic &&
    invariants.catalogAuthenticationAllForgedRefused &&
    invariants.catalogAuthenticationCorr1GapDemonstrated &&
    invariants.catalogAuthenticationInsufficiencyPreserved &&
    invariants.catalogAuthenticationNoneWithEvidenceValid &&
    invariants.catalogCanonicalRigRealRowsMatch &&
    invariants.catalogCanonicalRigControlsHold &&
    invariants.catalogCanonicalRigNoNonCanonicalBinding &&
    invariants.catalogCanonicalRigResolverGapDemonstrated &&
    invariants.layer2ContextHasPolicyInputIdentity
  );
}

// ---------------------------------------------------------------------------
// rendering (human-readable; never hashed)
// ---------------------------------------------------------------------------

const cell = (value: unknown): string => String(value).replaceAll("|", "\\|");

export function renderEvidenceMarkdown(logical: EDispositionEvidenceLogical, logicalDigest: string): string {
  const lines: string[] = [];
  lines.push(`# RSP-6G-E candidate disposition and explicit-intent suggestion evidence`, "");
  lines.push(`- evidence version: \`${logical.evidenceVersion}\``, `- logical digest (E_LOGICAL_DIGEST): \`${logicalDigest}\``);
  lines.push(`- versions: \`${logical.versions.candidateDisposition}\`, \`${logical.versions.dispositionRules}\`, \`${logical.versions.selectionIntent}\`, \`${logical.versions.candidateSuggestion}\``, "");
  lines.push("## Disposition truth table (generated candidate; first matching row wins, no match = RECOMMENDABLE)", "", "| precedence | disposition | any of these reasons |", "| --- | --- | --- |");
  for (const [index, rule] of logical.ruleTables.generatedDispositionRules.entries()) lines.push(`| ${String(index + 1)} | ${rule.disposition} | ${rule.anyOf.join(", ")} |`);
  lines.push(`| ${String(logical.ruleTables.generatedDispositionRules.length + 1)} | RECOMMENDABLE | (none of the above; \`GATE_WARNINGS_PRESENT\` is recorded, never blocking) |`, "");
  lines.push("## Declared evaluator cases", "", "| case | guards | expected | actual | reasons (actual) | match |", "| --- | --- | --- | --- | --- | --- |");
  for (const row of logical.evaluatorCases) lines.push(`| ${cell(row.caseId)} | ${row.guards ?? ""} | ${row.expectedDisposition} | ${row.actualDisposition} | ${cell(row.actualReasonCodes.join(", "))} | ${row.matches ? "yes" : "NO"} |`);
  lines.push("", "## Suggestion truth table (explicit intent; no default intent, no fallback tier, no global ranking)", "", "| case | guards | intent | expected | actual | match |", "| --- | --- | --- | --- | --- | --- |");
  for (const row of logical.suggestionCases) lines.push(`| ${cell(row.caseId)} | ${row.guards ?? ""} | ${row.intent} | ${cell(row.expected.kind)} | ${cell(row.actual)} | ${row.matches ? "yes" : "NO"} |`);
  const corpus = logical.corpus;
  lines.push("", "## Real-worker corpus", "", `- assets: ${corpus.assetIds.join(", ")}`, `- ladders: ${String(corpus.counts.ladders)}; slots: ${String(corpus.counts.slots)}`, `- dispositions: ${Object.entries(corpus.counts.byDisposition).map(([key, count]) => `${key}=${String(count)}`).join(", ")}`, `- damagingRecommendableCount: ${String(corpus.counts.damagingRecommendableCount)}; benignRecommendableCount: ${String(corpus.counts.benignRecommendableCount)}`, "");
  lines.push(
    "| asset | precision (variant) | gate profile | tier | run | final tris | gate status | coverage complete | integrity | catalog evidence | scale risk | candidate disposition | reason codes | suggestion eligibility |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const row of corpus.rows) {
    lines.push(
      `| ${cell(row.assetId)} | ${row.variant} | ${row.gateProfile} | ${row.tier} | ${row.runState} | ${row.finalTriangleCount === null ? "-" : String(row.finalTriangleCount)} | ${row.rawGateStatus ?? "-"} | ${row.coverageComplete === null ? "-" : row.coverageComplete ? "yes" : "no"} | ${row.integrityStanding} | ${row.catalogEvidenceStanding} | ${row.scaleRiskStanding} | ${row.disposition} | ${cell(row.reasonCodes.join(", "))} | ${row.suggestionEligibility} |`,
    );
  }
  lines.push("", "### Explicit-intent suggestions per ladder (nothing is adopted)", "", "| asset | variant | gate profile | dispositions (C/B/A) | PREFER_PRESERVATION | PREFER_ECONOMY | EXACT_TIER Conservative | EXACT_TIER Balanced | EXACT_TIER Aggressive |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const ladder of corpus.ladders) {
    const tiers = ["Conservative", "Balanced", "Aggressive"].map((tier) => ladder.dispositionsByTier[tier] ?? "-").join(" / ");
    lines.push(`| ${cell(ladder.assetId)} | ${ladder.variant} | ${ladder.gateProfile} | ${cell(tiers)} | ${cell(ladder.suggestions["PREFER_PRESERVATION"] ?? "-")} | ${cell(ladder.suggestions["PREFER_ECONOMY"] ?? "-")} | ${cell(ladder.suggestions["EXACT_TIER:Conservative"] ?? "-")} | ${cell(ladder.suggestions["EXACT_TIER:Balanced"] ?? "-")} | ${cell(ladder.suggestions["EXACT_TIER:Aggressive"] ?? "-")} |`);
  }
  if (corpus.skipped.length > 0) lines.push("", `Skipped: ${corpus.skipped.map((item) => `${item.assetId} (${item.reason})`).join("; ")}`);
  const chain = logical.catalogChain;
  lines.push("", "## Real D chain (RSP-6G-E CORR1: D resolution -> DF-1 target -> actual resolved recipe -> strict parsed intent -> real worker -> final logical output identity -> E disposition)", "");
  lines.push(`- chain version: \`${chain.chainVersion}\`; rows: ${String(chain.counts.rows)}; dispositions: ${Object.entries(chain.counts.byDisposition).map(([key, count]) => `${key}=${String(count)}`).join(", ")}`);
  lines.push(`- damagingRecommendableCount: ${String(chain.counts.damagingRecommendableCount)}; benignRecommendableCount: ${String(chain.counts.benignRecommendableCount)}; every row binding proven: ${String(chain.everyRowBindingProven)}; worker results unchanged by assessment: ${String(chain.sourceUnchangedByAssessment)}`, "");
  lines.push("| chain | role / relevance / precision / source | D catalog evidence digest | DF-1 policy identity | built kinds (C/B/A) |", "| --- | --- | --- | --- | --- |");
  for (const scenario of chain.scenarios) {
    lines.push(`| ${cell(scenario.chainId)} | ${scenario.role} / ${scenario.relevance} / ${scenario.precisionLevel} / ${scenario.sourceKind} | \`${scenario.catalogEvidenceDigest}\` | \`${cell(scenario.policyInputIdentity)}\` | ${["Conservative", "Balanced", "Aggressive"].map((tier) => scenario.builtKindByTier[tier] ?? "-").join(" / ")} |`);
  }
  lines.push("", "| chain | tier | built | run | final tris | gate status | coverage complete | binding (trusted / shape) | final identity = bound | D standing | D numbers named | disposition | reason codes | suggestion eligibility |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of chain.rows) {
    lines.push(
      `| ${cell(row.chainId)} | ${row.tier} | ${row.builtKind} | ${row.runState} | ${row.finalTriangleCount === null ? "-" : String(row.finalTriangleCount)} | ${row.rawGateStatus ?? "-"} | ${row.coverageComplete === null ? "-" : row.coverageComplete ? "yes" : "no"} | ${row.bindingTrusted ? "trusted" : "UNTRUSTED"} / ${row.bindingShape} | ${row.finalIdentityEqualsBound ? "yes" : "NO"} | ${row.catalogEvidenceStanding} | ${cell(row.catalogNumberEvidence.join(", ") || "-")} | ${row.disposition} | ${cell(row.reasonCodes.join(", "))} | ${row.suggestionEligibility} |`,
    );
  }
  if (chain.notDispatched.length > 0) lines.push("", `Not dispatched by the harness: ${chain.notDispatched.map((item) => `${item.chainId}/${item.tier} (${item.builtKind})`).join("; ")}`);
  lines.push("", "### Explicit-intent suggestions over the real D-chain ladders (nothing is adopted)", "", "| chain | dispositions (C/B/A) | Layer-2 policy identity (shared by the slots) | PREFER_PRESERVATION | PREFER_ECONOMY | EXACT_TIER Conservative |", "| --- | --- | --- | --- | --- | --- |");
  for (const ladder of chain.ladders) {
    const tiers = ["Conservative", "Balanced", "Aggressive"].map((tier) => ladder.dispositionsByTier[tier] ?? "-").join(" / ");
    // One identity when every slot of the ladder shares it (the homogeneity the suggestion requires); otherwise every slot's own.
    const policies = [...new Set(["Conservative", "Balanced", "Aggressive"].map((tier) => ladder.policyInputIdentityByTier[tier] ?? "-"))].join(" / ");
    lines.push(`| ${cell(ladder.chainId)} | ${cell(tiers)} | \`${cell(policies)}\` | ${cell(ladder.suggestions["PREFER_PRESERVATION"] ?? "-")} | ${cell(ladder.suggestions["PREFER_ECONOMY"] ?? "-")} | ${cell(ladder.suggestions["EXACT_TIER:Conservative"] ?? "-")} |`);
  }
  lines.push("", "### Detached-resolution negative controls (a candidate may use D statuses only when the actual recipe is proven to come from that resolution)", "", "| control | guards | expected | actual | path | match | borrowed status | recommendable |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const control of chain.negativeControls) {
    lines.push(`| ${cell(control.controlId)} | ${control.guards ?? ""} | ${cell(control.expected)} | ${cell(control.actual)} | ${cell(control.actualPath ?? "-")} | ${control.matches ? "yes" : "NO"} | ${control.borrowedCatalogStatus ? "YES" : "no"} | ${control.recommendable ? "yes" : "no"} |`);
  }
  const authentication = chain.authentication;
  lines.push("", "### D authority: catalog and resolution authentication (RSP-6G-E CORR2: the resolution must be the one the GOVERNED D resolver produces for the ORIGINAL request)", "");
  lines.push(
    `- governed catalog: \`${authentication.governedCatalog.catalogVersion}\` / \`${authentication.governedCatalog.statusLabel}\`, ${String(authentication.governedCatalog.parameterCount)} parameters, evidence digest \`${authentication.governedCatalog.evidenceDigest}\`; shipped constant equals the governed snapshot: ${String(authentication.governedCatalog.shippedCatalogIsGoverned)}`,
    `- rules (descriptive, never identity material): catalog \`${authentication.governedCatalog.catalogRule}\`; resolution \`${authentication.governedCatalog.resolutionRule}\``,
    `- authenticated real-chain tiers: ${String(authentication.counts.authenticRows)} of ${String(authentication.counts.authenticatedRows)}; every authentic row bound: ${String(authentication.allAuthenticRowsBound)}`,
    `- refusal controls: ${String(authentication.counts.refusalControls)}; refused at authentication: ${String(authentication.counts.refusedAtAuthentication)}; bindings minted for a refusal control: ${String(authentication.counts.refusalControlsThatMintedABinding)}; all refused: ${String(authentication.allRefusalControlsRefused)}`,
    `- forged inputs CORR1's recipe proof ALONE would have accepted (the closed trust gap): ${String(authentication.counts.corr1AloneAcceptedForgeries)}; accepted-by-contract controls: ${String(authentication.counts.acceptedByContractControls)}`,
    `- authentic INSUFFICIENT_EVIDENCE slots: ${String(authentication.authenticInsufficientRows)} (all still EVIDENCE_INSUFFICIENT: ${String(authentication.authenticInsufficientStayEvidenceInsufficient)}); authentic NONE_WITH_EVIDENCE slots: ${String(authentication.authenticNoneWithEvidenceRows)} (stay valid: ${String(authentication.authenticNoneWithEvidenceStayValid)})`,
    "",
  );
  lines.push("| chain | tier | request (role / relevance / precision / prepared tris) | authentic | binding trusted | governed catalog held | original request held | resolution numbers by D status |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of authentication.authenticatedRows) {
    lines.push(
      `| ${cell(row.chainId)} | ${row.tier} | ${row.request.role} / ${row.request.relevance} / ${row.request.precisionLevel} / ${String(row.request.preparedTriangleCount)} | ${row.authentic ? "yes" : "NO"} | ${row.bindingTrusted ? "yes" : "NO"} | ${row.bindingCatalogIsGoverned ? "yes" : "NO"} | ${row.bindingRequestEqualsOriginal ? "yes" : "NO"} | ${cell(JSON.stringify(row.resolutionStatusCounts))} |`,
    );
  }
  lines.push("", "| control | kind | guards | expected | expected path | actual | path | match | binding minted | CORR1 proof alone accepts |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const control of authentication.controls) {
    lines.push(
      `| ${cell(control.controlId)} | ${control.kind} | ${control.guards ?? ""} | ${cell(control.expected)} | ${cell(control.expectedPath ?? "-")} | ${cell(control.actual)} | ${cell(control.actualPath ?? "-")} | ${control.matches ? "yes" : "NO"} | ${control.bindingMinted ? "YES" : "no"} | ${control.corr1ProofAloneAccepts === null ? "-" : control.corr1ProofAloneAccepts ? "YES (the gap)" : "no"} |`,
    );
  }
  const canonicalRig = chain.canonicalRig;
  lines.push("", "### D authority: the Reference View Rig is the canonical rig of the AUTHENTICATED prepared bounds (RSP-6G-E CORR3)", "");
  lines.push(
    `- real-chain recipes: ${String(canonicalRig.counts.rows)}; equal to an independent regeneration from the authenticated prepared bounds: ${String(canonicalRig.counts.rowsEqualIndependentRegeneration)}`,
    `- controls: ${String(canonicalRig.counts.controls)} (accepted ${String(canonicalRig.counts.acceptedControls)}, bound ${String(canonicalRig.counts.acceptedControlsBound)}; refusal ${String(canonicalRig.counts.refusalControls)}: by the canonical-rig proof ${String(canonicalRig.counts.refusedByCanonicalRigProof)}, by the existing strict parser ${String(canonicalRig.counts.refusedByStrictParser)}); bindings minted for a refusal control: ${String(canonicalRig.counts.refusalControlsThatMintedABinding)}; non-canonical rigs that minted a binding: ${String(canonicalRig.nonCanonicalRigBindingsMinted)}`,
    `- wrong bounds that resolver authentication ALONE accepts (the gap a NONE position policy leaves open): ${String(canonicalRig.counts.resolverAloneAcceptedWrongBounds)}`,
    `- flags: canonicalRigPositivePass ${String(canonicalRig.canonicalRigPositivePass)}; matrixTamperRefused ${String(canonicalRig.matrixTamperRefused)}; viewIdTamperRefused ${String(canonicalRig.viewIdTamperRefused)}; viewOrderTamperRefused ${String(canonicalRig.viewOrderTamperRefused)}; wrongBoundsPositionNoneRefused ${String(canonicalRig.wrongBoundsPositionNoneRefused)}; correctBoundsPositionNonePass ${String(canonicalRig.correctBoundsPositionNonePass)}; rasterTamperRefused ${String(canonicalRig.rasterTamperRefused)}; extraViewRefused ${String(canonicalRig.extraViewRefused)}; missingViewRefused ${String(canonicalRig.missingViewRefused)}`,
    "",
  );
  lines.push("| chain | tier | shape | views | equals independent regeneration | binding trusted |", "| --- | --- | --- | --- | --- | --- |");
  for (const row of canonicalRig.rows) {
    lines.push(`| ${cell(row.chainId)} | ${row.tier} | ${row.shape} | ${String(row.viewCount)} | ${row.equalsIndependentRegeneration ? "yes" : "NO"} | ${row.bindingTrusted ? "yes" : "NO"} |`);
  }
  lines.push("", "| control | kind | flag | guards | expected | expected path | actual | path | match | binding minted | resolver authentication alone accepts |", "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const control of canonicalRig.controls) {
    lines.push(
      `| ${cell(control.controlId)} | ${control.kind} | ${control.flag} | ${control.guards ?? ""} | ${cell(control.expected)} | ${cell(control.expectedPath ?? "-")} | ${cell(control.actual)} | ${cell(control.actualPath ?? "-")} | ${control.matches ? "yes" : "NO"} | ${control.bindingMinted ? "YES" : "no"} | ${control.resolverAuthenticationAccepts === null ? "-" : control.resolverAuthenticationAccepts ? "YES (the gap)" : "no"} |`,
    );
  }
  lines.push("", "## D catalog immutability (no D calibration re-run)", "", `- catalog: \`${logical.dCatalog.catalogVersion}\`, ${String(logical.dCatalog.parameterCount)} parameters, statuses ${JSON.stringify(logical.dCatalog.statusCounts)}`, `- projection digest: \`${logical.dCatalog.catalogProjectionDigest}\` (recorded evidence: \`${logical.dCatalog.recordedEvidenceProjectionDigest}\`)`, `- D logical digest: \`${logical.dCatalog.catalogEvidenceDigest}\``, `- matches pinned identities: ${String(logical.dCatalog.matchesPinnedIdentities)}; catalog equals recorded evidence: ${String(logical.dCatalog.catalogEqualsRecordedEvidence)}`, "");
  lines.push("## Invariants", "", "```json", canonicalJsonStringify(logical.invariants, 2), "```", "");
  return `${lines.join("\n")}\n`;
}
