/**
 * RSP-6G-E (Layer 1): the pure CANDIDATE DISPOSITION evaluator.
 *
 * `evaluateGeometryCandidateDisposition` answers ONE question about ONE candidate slot: "what is the safety and
 * evidence standing of THIS slot?" It returns exactly ONE closed disposition (`rsp6g.candidateDisposition.v1`),
 * every applicable reason (never only the strongest), and structured source evidence. It never chooses another
 * candidate, never ranks, never recommends in the sense of adopting, and never touches the canonical project.
 * Economy (a smaller triangle count) is not an input and can never change a disposition.
 *
 * PURE. No I/O, no clock, no randomness, no environment, no module state; it does not call the D policy resolver,
 * does not re-rasterize, does not re-evaluate a preservation gate and never parses free text (a gate diagnostic
 * `message` is never read). The input is plain FACTS projected by the intake adapter from the real runtime unions.
 *
 * PRECEDENCE (fixed, first match wins; every applicable reason is still retained):
 *
 *   execution / existence -> no-reduction -> integrity -> preservation rejection -> coverage / evidence
 *   sufficiency -> calibrated-policy evidence sufficiency -> review-only context -> RECOMMENDABLE
 *
 * MISSING EVIDENCE IS NOT MEASURED DAMAGE. A gate `*_EVIDENCE_INCOMPLETE` diagnostic (and every unmeasured coverage
 * kind) is evidence that the gate could not look, never evidence that the candidate is damaged: it yields
 * `EVIDENCE_INSUFFICIENT`, whatever the policy's `incompleteEvidenceAction` made the gate STATUS. Only a measured
 * `*_EXCEEDED` / `*_MISSING` violation yields `PRESERVATION_REJECTED` / `NEEDS_HUMAN_REVIEW` / a warning. The
 * classification of the gate's diagnostic codes is the E-owned table
 * {@link GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION}; a source-scan test pins it against the gate module.
 *
 * INVALID OR CONTRADICTORY INPUT is an explicit `INVALID_INPUT` outcome with a structured code and path: never a
 * thrown exception and never a fabricated disposition (and never `INTEGRITY_REJECTED`).
 *
 * VERSIONS. `rsp6g.candidateDisposition.v1` (the closed vocabulary) is unchanged; `rsp6g.dispositionRules.v2` versions
 * this behavior. Both are provenance/evidence only: they are never `ToolchainIdentity`, `RecipeHash` or
 * `LogicalOutputIdentity` material.
 */
import {
  GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
  GEOMETRY_DISPOSITION_RULES_VERSION,
  type GeometryCandidateDisposition,
  type GeometryCandidateDispositionReasonCode,
} from "./geometry-candidate-disposition-vocabulary.ts";
import {
  GEOMETRY_DISPOSITION_ADMISSION_OUTCOMES,
  GEOMETRY_DISPOSITION_EVIDENCE_SOURCES,
  GEOMETRY_DISPOSITION_EXECUTION_STAGES,
  GEOMETRY_DISPOSITION_INTEGRITY_STAGES,
  GEOMETRY_DISPOSITION_INTEGRITY_STANDINGS,
  type GeometryCandidateAbsentFact,
  type GeometryCandidateDispositionEvaluation,
  type GeometryCandidateDispositionInput,
  type GeometryCandidateDispositionOutcome,
  type GeometryCandidateGeneratedFact,
  type GeometryCandidateNoTransformFact,
  type GeometryCandidateNotEvaluatedFact,
  type GeometryDispositionAdmissionFacts,
  type GeometryDispositionCatalogFacts,
  type GeometryDispositionEvidenceSource,
  type GeometryDispositionIntegrityCondition,
  type GeometryDispositionInformationBudgetFacts,
  type GeometryDispositionInvalidInputCode,
  type GeometryDispositionScaleRiskFacts,
  type GeometryDispositionSourceEvidence,
} from "./geometry-candidate-disposition-types.ts";
import { findRequiredGateCoverageKinds } from "./geometry-full-coverage-gate-policy.ts";
import { GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS } from "./geometry-information-budget.ts";
import { GEOMETRY_POLICY_CALIBRATION_STATUSES } from "./geometry-policy-types.ts";
import { GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION } from "./geometry-policy-version.ts";
import { MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE, MESH_LOCAL_PRECISION_SCALE_STATUSES } from "./geometry-precision-scale-risk.ts";
import { GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS, type GeometryPreservationGateCoverageKind } from "./geometry-preservation-gate-coverage.ts";
import {
  GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE,
  GEOMETRY_PRESERVATION_GATE_STATUSES,
  type GeometryPreservationConstraintViolationDisposition,
  type GeometryPreservationGateStatus,
} from "./geometry-preservation-types.ts";

// ---------------------------------------------------------------------------
// the E-owned classification of the preservation gate's diagnostic codes
// ---------------------------------------------------------------------------

/** `VIOLATION`: a measured, configured constraint was breached. `INCOMPLETE_EVIDENCE`: the gate could not measure what the constraint needs. */
export type GeometryGateDiagnosticClass = "VIOLATION" | "INCOMPLETE_EVIDENCE";

export interface GeometryGateDiagnosticRule {
  readonly code: string;
  readonly diagnosticClass: GeometryGateDiagnosticClass;
  /** The coverage kind(s) this diagnostic is about (an incomplete-silhouette diagnostic is about either silhouette kind). */
  readonly kinds: readonly GeometryPreservationGateCoverageKind[];
}

/**
 * Every diagnostic code the RSP-6E/6G-C preservation gate can emit, in the gate's own emission order (which is also
 * the canonical order evidence and warning codes are listed in). A gate diagnostic whose code is not in this table is
 * `INVALID_INPUT` (`UNKNOWN_GATE_DIAGNOSTIC_CODE`): an unclassified code is never guessed to be benign or damaging.
 */
export const GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION: readonly GeometryGateDiagnosticRule[] = [
  { code: "SILHOUETTE_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["SILHOUETTE_XOR_OVER_UNION", "LOST_SILHOUETTE_RATIO"] },
  { code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["SILHOUETTE_XOR_OVER_UNION"] },
  { code: "SILHOUETTE_LOST_RATIO_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["LOST_SILHOUETTE_RATIO"] },
  { code: "THIN_REGION_COMPONENT_COUNT_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["THIN_REGION_COMPONENTS"] },
  { code: "THIN_PART_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["THIN_REGION_COMPONENTS"] },
  { code: "UV_SEAM_EDGES_MISSING", diagnosticClass: "VIOLATION", kinds: ["MISSING_UV_SEAM_EDGES"] },
  { code: "UV_SEAM_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["MISSING_UV_SEAM_EDGES"] },
  { code: "MATERIAL_BOUNDARY_EDGES_MISSING", diagnosticClass: "VIOLATION", kinds: ["MISSING_MATERIAL_BOUNDARY_EDGES"] },
  { code: "MATERIAL_BOUNDARY_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["MISSING_MATERIAL_BOUNDARY_EDGES"] },
  { code: "INTRODUCED_ZERO_AREA_TRIANGLES_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["INTRODUCED_DEGENERACY"] },
  { code: "INTRODUCED_COLLAPSED_EDGES_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["INTRODUCED_DEGENERACY"] },
  { code: "INTRODUCED_DEGENERACY_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["INTRODUCED_DEGENERACY"] },
  { code: "COLLAPSED_RETAINED_PROTECTED_EDGES_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["COLLAPSED_PROTECTED_EDGES"] },
  { code: "COLLAPSED_PROTECTED_EDGE_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["COLLAPSED_PROTECTED_EDGES"] },
  { code: "NORMAL_QUANTIZATION_DEVIATION_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["NORMAL_QUANTIZATION_DEVIATION"] },
  { code: "NORMAL_QUANTIZATION_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["NORMAL_QUANTIZATION_DEVIATION"] },
  { code: "INTRODUCED_UV_DEGENERACY_EXCEEDED", diagnosticClass: "VIOLATION", kinds: ["INTRODUCED_UV_DEGENERACY"] },
  { code: "UV_QUANTIZATION_EVIDENCE_INCOMPLETE", diagnosticClass: "INCOMPLETE_EVIDENCE", kinds: ["INTRODUCED_UV_DEGENERACY"] },
];

// ---------------------------------------------------------------------------
// the fixed rule tables (exported so tests, the evidence harness and the architecture doc print the SAME tables)
// ---------------------------------------------------------------------------

/**
 * The fixed order every reason list is emitted in -- grouped by the precedence group the reason belongs to, never
 * by input order. A mechanical test pins that this is a permutation of `GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES`.
 */
export const GEOMETRY_DISPOSITION_REASON_ORDER: readonly GeometryCandidateDispositionReasonCode[] = [
  // execution / existence
  "EXECUTION_NOT_EVALUATED",
  "PREPARED_BASIS_MISMATCH",
  "CANDIDATE_NOT_GENERATED",
  // whole-source admission that stops the slot
  "FULL_SOURCE_DEFERRED_TO_SUBSET",
  "FULL_SOURCE_ADMISSION_REJECTED",
  // integrity
  "CANDIDATE_INTEGRITY_UNSATISFIED",
  // measured preservation damage
  "PRESERVATION_CONSTRAINT_VIOLATED",
  // coverage / evidence sufficiency
  "NO_PRESERVATION_EVALUATION",
  "NO_GATE_CONSTRAINTS_CONFIGURED",
  "INCOMPLETE_GATE_COVERAGE",
  "REQUIRED_EVIDENCE_UNMEASURED",
  "REDUCED_EVIDENCE_ADMISSION",
  // calibrated-policy evidence sufficiency
  "CATALOG_EVIDENCE_INSUFFICIENT",
  // review-only context
  "PRESERVATION_REVIEW_REQUIRED",
  "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED",
  "CATALOG_NUMBER_REVIEW_REQUIRED",
  // recorded, never blocking
  "GATE_WARNINGS_PRESENT",
];

/**
 * The disposition rules for a GENERATED candidate, in precedence order: the first row with any listed reason present
 * decides the disposition; no row matching means `RECOMMENDABLE`. (The non-generated slots are decided by the execution
 * kind before this table is consulted.) `GATE_WARNINGS_PRESENT` appears in no row: a warning is recorded, never blocking.
 */
export const GEOMETRY_GENERATED_DISPOSITION_RULES: readonly {
  readonly disposition: Extract<GeometryCandidateDisposition, "INTEGRITY_REJECTED" | "PRESERVATION_REJECTED" | "EVIDENCE_INSUFFICIENT" | "NEEDS_HUMAN_REVIEW">;
  readonly anyOf: readonly GeometryCandidateDispositionReasonCode[];
}[] = [
  { disposition: "INTEGRITY_REJECTED", anyOf: ["CANDIDATE_INTEGRITY_UNSATISFIED"] },
  { disposition: "PRESERVATION_REJECTED", anyOf: ["PRESERVATION_CONSTRAINT_VIOLATED"] },
  {
    disposition: "EVIDENCE_INSUFFICIENT",
    anyOf: [
      "NO_PRESERVATION_EVALUATION",
      "NO_GATE_CONSTRAINTS_CONFIGURED",
      "INCOMPLETE_GATE_COVERAGE",
      "REQUIRED_EVIDENCE_UNMEASURED",
      "REDUCED_EVIDENCE_ADMISSION",
      "CATALOG_EVIDENCE_INSUFFICIENT",
    ],
  },
  { disposition: "NEEDS_HUMAN_REVIEW", anyOf: ["PRESERVATION_REVIEW_REQUIRED", "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED", "CATALOG_NUMBER_REVIEW_REQUIRED"] },
];

/** The reason a measured violation of each gate disposition maps to (a total `Record`, so a new gate disposition is a compile error here). */
const REASON_BY_VIOLATION_DISPOSITION: Readonly<Record<GeometryPreservationConstraintViolationDisposition, GeometryCandidateDispositionReasonCode>> = {
  BLOCKED: "PRESERVATION_CONSTRAINT_VIOLATED",
  UNSAFE_TO_AUTO_TRANSLATE: "PRESERVATION_CONSTRAINT_VIOLATED",
  REVIEW_REQUIRED: "PRESERVATION_REVIEW_REQUIRED",
  WARN: "GATE_WARNINGS_PRESENT",
};

const GATE_STATUS_BY_STRONGEST_DISPOSITION: Readonly<Record<GeometryPreservationConstraintViolationDisposition, GeometryPreservationGateStatus>> = {
  BLOCKED: "BLOCKED",
  UNSAFE_TO_AUTO_TRANSLATE: "UNSAFE_TO_AUTO_TRANSLATE",
  REVIEW_REQUIRED: "REVIEW_REQUIRED",
  WARN: "READY_WITH_WARNINGS",
};

// ---------------------------------------------------------------------------
// small deterministic helpers
// ---------------------------------------------------------------------------

type Ok<T> = { readonly ok: true; readonly value: T };
type Fail = { readonly ok: false; readonly code: GeometryDispositionInvalidInputCode; readonly path: string };
type Parsed<T> = Ok<T> | Fail;

function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}
function fail(code: GeometryDispositionInvalidInputCode, path: string): Fail {
  return { ok: false, code, path };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}
/** A machine code is an UPPER_SNAKE identifier: structured evidence is never free text. */
function isMachineCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z][A-Z0-9_]{0,127}$/.test(value);
}
/** UTF-16 code-unit order: never locale-, platform- or insertion-order dependent. */
function compareCodeUnits(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareCodeUnits);
}
function coverageKindIndex(kind: GeometryPreservationGateCoverageKind): number {
  return GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.indexOf(kind);
}
const DIAGNOSTIC_RULE_BY_CODE: ReadonlyMap<string, { readonly rule: GeometryGateDiagnosticRule; readonly index: number }> = new Map(
  GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION.map((rule, index) => [rule.code, { rule, index }] as const),
);

// ---------------------------------------------------------------------------
// runtime validation and normalization: a COPY is built, the input is never mutated and nothing throws
// ---------------------------------------------------------------------------

function asArray(value: unknown): readonly unknown[] | undefined {
  return Array.isArray(value) ? (value as readonly unknown[]) : undefined;
}

function parseMachineCode(raw: unknown, path: string): Parsed<string> {
  return isMachineCode(raw) ? ok(raw) : fail("INVALID_MACHINE_CODE", path);
}

function parseAdmission(raw: unknown, path: string): Parsed<GeometryDispositionAdmissionFacts> {
  if (!isRecord(raw)) return fail("INVALID_ADMISSION", path);
  const outcome = raw["outcome"];
  if (!isOneOf(GEOMETRY_DISPOSITION_ADMISSION_OUTCOMES, outcome)) return fail("INVALID_ADMISSION", `${path}.outcome`);
  const rawCodes = asArray(raw["reasonCodes"]);
  if (rawCodes === undefined) return fail("INVALID_ADMISSION", `${path}.reasonCodes`);
  const codes: string[] = [];
  for (const [index, code] of rawCodes.entries()) {
    if (!isMachineCode(code)) return fail("INVALID_MACHINE_CODE", `${path}.reasonCodes[${String(index)}]`);
    codes.push(code);
  }
  return ok({ outcome, reasonCodes: sortedUnique(codes) });
}

function parseStage(raw: unknown, path: string): Parsed<(typeof GEOMETRY_DISPOSITION_EXECUTION_STAGES)[number]> {
  return isOneOf(GEOMETRY_DISPOSITION_EXECUTION_STAGES, raw) ? ok(raw) : fail("UNKNOWN_EXECUTION_STAGE", path);
}

function parseIntegrity(raw: unknown, path: string): Parsed<readonly GeometryDispositionIntegrityCondition[]> {
  const items = asArray(raw);
  if (items === undefined) return fail("INVALID_GENERATED_FACTS", path);
  const conditions: GeometryDispositionIntegrityCondition[] = [];
  for (const [index, item] of items.entries()) {
    const itemPath = `${path}[${String(index)}]`;
    if (!isRecord(item)) return fail("INVALID_GENERATED_FACTS", itemPath);
    const stage = item["stage"];
    if (!isOneOf(GEOMETRY_DISPOSITION_INTEGRITY_STAGES, stage)) return fail("UNKNOWN_INTEGRITY_STAGE", `${itemPath}.stage`);
    const standing = item["standing"];
    if (!isOneOf(GEOMETRY_DISPOSITION_INTEGRITY_STANDINGS, standing)) return fail("UNKNOWN_INTEGRITY_STANDING", `${itemPath}.standing`);
    const sourceCode = parseMachineCode(item["sourceCode"], `${itemPath}.sourceCode`);
    if (!sourceCode.ok) return sourceCode;
    conditions.push({ stage, standing, sourceCode: sourceCode.value });
  }
  // Every integrity stage must be reported at least once: a missing stage is missing integrity evidence, never read as "satisfied".
  for (const requiredStage of GEOMETRY_DISPOSITION_INTEGRITY_STAGES) {
    if (!conditions.some((condition) => condition.stage === requiredStage)) return fail("INVALID_GENERATED_FACTS", path);
  }
  return ok(conditions);
}

/** The gate facts, validated and classified. `message` is never read. */
interface NormalizedGate {
  readonly overallStatus: GeometryPreservationGateStatus;
  readonly diagnostics: readonly { readonly rule: GeometryGateDiagnosticRule; readonly order: number; readonly disposition: GeometryPreservationConstraintViolationDisposition }[];
  readonly configuredKinds: readonly GeometryPreservationGateCoverageKind[];
  readonly evaluatedKinds: readonly GeometryPreservationGateCoverageKind[];
  readonly unmeasuredKinds: readonly GeometryPreservationGateCoverageKind[];
  readonly isEmpty: boolean;
}

type NormalizedPreservation = { readonly kind: "NO_EVALUATION"; readonly sourceCode: string } | { readonly kind: "EVALUATED"; readonly gate: NormalizedGate };

function parseKindList(raw: unknown, path: string): Parsed<readonly GeometryPreservationGateCoverageKind[]> {
  const items = asArray(raw);
  if (items === undefined) return fail("GATE_COVERAGE_INCONSISTENT", path);
  const kinds: GeometryPreservationGateCoverageKind[] = [];
  for (const [index, item] of items.entries()) {
    if (!isOneOf(GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS, item)) return fail("UNKNOWN_COVERAGE_KIND", `${path}[${String(index)}]`);
    const previous = kinds[kinds.length - 1];
    // Canonical order (strictly increasing in the closed kind order) means unique AND input-order independent.
    if (previous !== undefined && coverageKindIndex(previous) >= coverageKindIndex(item)) return fail("GATE_COVERAGE_INCONSISTENT", `${path}[${String(index)}]`);
    kinds.push(item);
  }
  return ok(kinds);
}

function parseGate(raw: unknown, path: string): Parsed<NormalizedGate> {
  if (!isRecord(raw)) return fail("INVALID_GENERATED_FACTS", path);
  const overallStatus = raw["overallStatus"];
  if (!isOneOf(GEOMETRY_PRESERVATION_GATE_STATUSES, overallStatus)) return fail("UNKNOWN_GATE_STATUS", `${path}.overallStatus`);

  const rawDiagnostics = asArray(raw["diagnostics"]);
  if (rawDiagnostics === undefined) return fail("INVALID_GENERATED_FACTS", `${path}.diagnostics`);
  const diagnostics: { rule: GeometryGateDiagnosticRule; order: number; disposition: GeometryPreservationConstraintViolationDisposition }[] = [];
  for (const [index, item] of rawDiagnostics.entries()) {
    const itemPath = `${path}.diagnostics[${String(index)}]`;
    if (!isRecord(item)) return fail("INVALID_GENERATED_FACTS", itemPath);
    const code = item["code"];
    const entry = typeof code === "string" ? DIAGNOSTIC_RULE_BY_CODE.get(code) : undefined;
    if (entry === undefined) return fail("UNKNOWN_GATE_DIAGNOSTIC_CODE", `${itemPath}.code`);
    const disposition = item["disposition"];
    if (!isOneOf(GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE, disposition)) return fail("UNKNOWN_GATE_DISPOSITION", `${itemPath}.disposition`);
    diagnostics.push({ rule: entry.rule, order: entry.index, disposition });
  }

  // The gate status must be exactly what its own diagnostics imply (strongest disposition wins): a contradictory
  // status/diagnostic pair is refused, never reconciled by guessing which one is right.
  const strongest = GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE.find((candidate) => diagnostics.some((diagnostic) => diagnostic.disposition === candidate));
  const expectedStatus: GeometryPreservationGateStatus = strongest === undefined ? "READY" : GATE_STATUS_BY_STRONGEST_DISPOSITION[strongest];
  if (overallStatus !== expectedStatus) return fail("GATE_STATUS_DIAGNOSTICS_CONTRADICTION", `${path}.overallStatus`);

  const coverage = raw["gateCoverage"];
  if (!isRecord(coverage)) return fail("INVALID_GENERATED_FACTS", `${path}.gateCoverage`);
  const configured = parseKindList(coverage["configuredKinds"], `${path}.gateCoverage.configuredKinds`);
  if (!configured.ok) return configured;
  const evaluated = parseKindList(coverage["evaluatedKinds"], `${path}.gateCoverage.evaluatedKinds`);
  if (!evaluated.ok) return evaluated;
  const unmeasured = parseKindList(coverage["unmeasuredKinds"], `${path}.gateCoverage.unmeasuredKinds`);
  if (!unmeasured.ok) return unmeasured;
  const isEmpty = coverage["isEmpty"];
  if (typeof isEmpty !== "boolean" || isEmpty !== (configured.value.length === 0)) return fail("GATE_COVERAGE_INCONSISTENT", `${path}.gateCoverage.isEmpty`);
  const configuredSet = new Set<string>(configured.value);
  const unmeasuredSet = new Set<string>(unmeasured.value);
  const partitions =
    evaluated.value.every((kind) => configuredSet.has(kind) && !unmeasuredSet.has(kind)) &&
    unmeasured.value.every((kind) => configuredSet.has(kind)) &&
    evaluated.value.length + unmeasured.value.length === configured.value.length;
  if (!partitions) return fail("GATE_COVERAGE_INCONSISTENT", `${path}.gateCoverage`);

  // A diagnostic must be about a kind the evaluated policy configured (a violation) or could not measure (incomplete evidence).
  for (const [index, diagnostic] of diagnostics.entries()) {
    const aboutAKind =
      diagnostic.rule.diagnosticClass === "VIOLATION"
        ? diagnostic.rule.kinds.some((kind) => configuredSet.has(kind))
        : diagnostic.rule.kinds.some((kind) => unmeasuredSet.has(kind));
    if (!aboutAKind) return fail("GATE_COVERAGE_INCONSISTENT", `${path}.diagnostics[${String(index)}].code`);
  }

  return ok({ overallStatus, diagnostics, configuredKinds: configured.value, evaluatedKinds: evaluated.value, unmeasuredKinds: unmeasured.value, isEmpty });
}

function parsePreservation(raw: unknown, path: string): Parsed<NormalizedPreservation> {
  if (!isRecord(raw)) return fail("UNKNOWN_PRESERVATION_KIND", path);
  if (raw["kind"] === "NO_EVALUATION") {
    const sourceCode = parseMachineCode(raw["sourceCode"], `${path}.sourceCode`);
    return sourceCode.ok ? ok({ kind: "NO_EVALUATION", sourceCode: sourceCode.value }) : sourceCode;
  }
  if (raw["kind"] === "EVALUATED") {
    const gate = parseGate(raw["gate"], `${path}.gate`);
    return gate.ok ? ok({ kind: "EVALUATED", gate: gate.value }) : gate;
  }
  return fail("UNKNOWN_PRESERVATION_KIND", `${path}.kind`);
}

function parseScaleRisk(raw: unknown, positionRequested: boolean, path: string): Parsed<GeometryDispositionScaleRiskFacts> {
  if (!isRecord(raw)) return fail("INVALID_SCALE_RISK", path);
  const kind = raw["kind"];
  if (kind === "NOT_APPLICABLE") return positionRequested ? fail("SCALE_RISK_CONTRADICTION", `${path}.kind`) : ok({ kind: "NOT_APPLICABLE" });
  if (kind === "NOT_SUPPLIED") return positionRequested ? ok({ kind: "NOT_SUPPLIED" }) : fail("SCALE_RISK_CONTRADICTION", `${path}.kind`);
  if (kind !== "EVIDENCE") return fail("INVALID_SCALE_RISK", `${path}.kind`);

  const evidence = raw["evidence"];
  if (!isRecord(evidence)) return fail("INVALID_SCALE_RISK", `${path}.evidence`);
  if (evidence["evidenceVersion"] !== GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION) return fail("INVALID_SCALE_RISK", `${path}.evidence.evidenceVersion`);
  const status = evidence["status"];
  if (!isOneOf(MESH_LOCAL_PRECISION_SCALE_STATUSES, status)) return fail("INVALID_SCALE_RISK", `${path}.evidence.status`);
  const requestedFlag = evidence["positionPrecisionRequested"];
  if (typeof requestedFlag !== "boolean") return fail("INVALID_SCALE_RISK", `${path}.evidence.positionPrecisionRequested`);
  if (requestedFlag !== positionRequested) return fail("SCALE_RISK_CONTRADICTION", `${path}.evidence.positionPrecisionRequested`);
  const rawDiagnostics = asArray(evidence["diagnostics"]);
  if (rawDiagnostics === undefined) return fail("INVALID_SCALE_RISK", `${path}.evidence.diagnostics`);
  const diagnostics: { code: string; reasons: readonly string[] }[] = [];
  for (const [index, item] of rawDiagnostics.entries()) {
    const itemPath = `${path}.evidence.diagnostics[${String(index)}]`;
    if (!isRecord(item) || item["code"] !== MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE) return fail("INVALID_SCALE_RISK", `${itemPath}.code`);
    const rawReasons = asArray(item["reasons"]);
    if (rawReasons === undefined) return fail("INVALID_SCALE_RISK", `${itemPath}.reasons`);
    const reasons: string[] = [];
    for (const [reasonIndex, reason] of rawReasons.entries()) {
      if (!isMachineCode(reason)) return fail("INVALID_MACHINE_CODE", `${itemPath}.reasons[${String(reasonIndex)}]`);
      reasons.push(reason);
    }
    diagnostics.push({ code: MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE, reasons: sortedUnique(reasons) });
  }
  // The scale evidence is self-consistent only when: no position quantization <=> the NO_POSITION status with no diagnostic;
  // position quantization <=> a diagnostic exactly when the status is not the proven-unit status.
  const noRequestStatus = status === "NO_POSITION_QUANTIZATION_REQUESTED";
  if (positionRequested === noRequestStatus) return fail("SCALE_RISK_CONTRADICTION", `${path}.evidence.status`);
  const provenSafe = noRequestStatus || status === "SCALE_MEASURED_UNIT";
  if (provenSafe !== (diagnostics.length === 0)) return fail("SCALE_RISK_CONTRADICTION", `${path}.evidence.diagnostics`);
  return ok({ kind: "EVIDENCE", evidence: { evidenceVersion: GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION, status, positionPrecisionRequested: requestedFlag, diagnostics } });
}

function parseCatalog(raw: unknown, path: string): Parsed<GeometryDispositionCatalogFacts> {
  if (!isRecord(raw)) return fail("INVALID_CATALOG_FACTS", path);
  if (raw["kind"] === "NOT_SUPPLIED") return ok({ kind: "NOT_SUPPLIED" });
  if (raw["kind"] !== "SUPPLIED") return fail("INVALID_CATALOG_FACTS", `${path}.kind`);
  const items = asArray(raw["numbers"]);
  if (items === undefined) return fail("INVALID_CATALOG_FACTS", `${path}.numbers`);
  const seen = new Set<string>();
  const numbers: { parameterId: string; status: (typeof GEOMETRY_POLICY_CALIBRATION_STATUSES)[number] }[] = [];
  for (const [index, item] of items.entries()) {
    const itemPath = `${path}.numbers[${String(index)}]`;
    if (!isRecord(item)) return fail("INVALID_CATALOG_FACTS", itemPath);
    const parameterId = item["parameterId"];
    if (typeof parameterId !== "string" || parameterId.length === 0 || seen.has(parameterId)) return fail("INVALID_CATALOG_FACTS", `${itemPath}.parameterId`);
    const status = item["status"];
    if (!isOneOf(GEOMETRY_POLICY_CALIBRATION_STATUSES, status)) return fail("UNKNOWN_CATALOG_STATUS", `${itemPath}.status`);
    seen.add(parameterId);
    numbers.push({ parameterId, status });
  }
  return ok({ kind: "SUPPLIED", numbers: numbers.sort((left, right) => compareCodeUnits(left.parameterId, right.parameterId)) });
}

function parseInformationBudget(raw: unknown, path: string): Parsed<GeometryDispositionInformationBudgetFacts> {
  if (!isRecord(raw)) return fail("INVALID_INFORMATION_BUDGET_FACTS", path);
  if (raw["kind"] === "NOT_SUPPLIED") return ok({ kind: "NOT_SUPPLIED" });
  if (raw["kind"] !== "SUPPLIED") return fail("INVALID_INFORMATION_BUDGET_FACTS", `${path}.kind`);
  const items = asArray(raw["missingEvidence"]);
  if (items === undefined) return fail("INVALID_INFORMATION_BUDGET_FACTS", `${path}.missingEvidence`);
  const kinds: (typeof GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS)[number][] = [];
  for (const [index, item] of items.entries()) {
    if (!isOneOf(GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS, item) || kinds.includes(item)) return fail("INVALID_INFORMATION_BUDGET_FACTS", `${path}.missingEvidence[${String(index)}]`);
    kinds.push(item);
  }
  return ok({ kind: "SUPPLIED", missingEvidence: GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS.filter((kind) => kinds.includes(kind)) });
}

type NormalizedGenerated = Omit<GeometryCandidateGeneratedFact, "preservation"> & { readonly preservation: NormalizedPreservation };
type NormalizedExecution = GeometryCandidateNotEvaluatedFact | GeometryCandidateNoTransformFact | GeometryCandidateAbsentFact | NormalizedGenerated;

function parseGenerated(raw: Readonly<Record<string, unknown>>, path: string): Parsed<NormalizedGenerated> {
  const origin = raw["origin"];
  if (origin !== "SIMPLIFICATION" && origin !== "PRECISION_ONLY") return fail("INVALID_GENERATED_FACTS", `${path}.origin`);
  const positionQuantizationRequested = raw["positionQuantizationRequested"];
  if (typeof positionQuantizationRequested !== "boolean") return fail("INVALID_GENERATED_FACTS", `${path}.positionQuantizationRequested`);
  const attributes = raw["attributeQuantizationRequested"];
  if (!isRecord(attributes) || typeof attributes["normal"] !== "boolean" || typeof attributes["texcoord"] !== "boolean") {
    return fail("INVALID_GENERATED_FACTS", `${path}.attributeQuantizationRequested`);
  }
  const integrity = parseIntegrity(raw["integrity"], `${path}.integrity`);
  if (!integrity.ok) return integrity;
  const preservation = parsePreservation(raw["preservation"], `${path}.preservation`);
  if (!preservation.ok) return preservation;
  const scaleRisk = parseScaleRisk(raw["scaleRisk"], positionQuantizationRequested, `${path}.scaleRisk`);
  if (!scaleRisk.ok) return scaleRisk;
  const catalog = parseCatalog(raw["catalog"], `${path}.catalog`);
  if (!catalog.ok) return catalog;
  const informationBudget = parseInformationBudget(raw["informationBudget"], `${path}.informationBudget`);
  if (!informationBudget.ok) return informationBudget;
  return ok({
    kind: "CANDIDATE_GENERATED",
    origin,
    integrity: integrity.value,
    preservation: preservation.value,
    positionQuantizationRequested,
    attributeQuantizationRequested: { normal: attributes["normal"], texcoord: attributes["texcoord"] },
    scaleRisk: scaleRisk.value,
    catalog: catalog.value,
    informationBudget: informationBudget.value,
  });
}

function parseExecution(raw: unknown, path: string): Parsed<NormalizedExecution> {
  if (!isRecord(raw)) return fail("INVALID_EXECUTION_FACTS", path);
  switch (raw["kind"]) {
    case "NOT_EVALUATED": {
      const cause = raw["cause"];
      if (cause !== "PREPARED_BASIS_MISMATCH" && cause !== "EXECUTION_STATE") return fail("INVALID_EXECUTION_FACTS", `${path}.cause`);
      const stage = parseStage(raw["stage"], `${path}.stage`);
      if (!stage.ok) return stage;
      const sourceCode = parseMachineCode(raw["sourceCode"], `${path}.sourceCode`);
      if (!sourceCode.ok) return sourceCode;
      return ok({ kind: "NOT_EVALUATED", cause, stage: stage.value, sourceCode: sourceCode.value });
    }
    case "NO_TRANSFORM_RESOLVED": {
      const sourceCode = parseMachineCode(raw["sourceCode"], `${path}.sourceCode`);
      return sourceCode.ok ? ok({ kind: "NO_TRANSFORM_RESOLVED", sourceCode: sourceCode.value }) : sourceCode;
    }
    case "CANDIDATE_ABSENT": {
      const stage = parseStage(raw["stage"], `${path}.stage`);
      if (!stage.ok) return stage;
      const sourceCode = parseMachineCode(raw["sourceCode"], `${path}.sourceCode`);
      if (!sourceCode.ok) return sourceCode;
      return ok({ kind: "CANDIDATE_ABSENT", stage: stage.value, sourceCode: sourceCode.value });
    }
    case "CANDIDATE_GENERATED":
      return parseGenerated(raw, path);
    default:
      return fail("UNKNOWN_EXECUTION_KIND", `${path}.kind`);
  }
}

function parseInput(raw: unknown): Parsed<{ readonly admission: GeometryDispositionAdmissionFacts; readonly execution: NormalizedExecution }> {
  if (!isRecord(raw)) return fail("INPUT_NOT_AN_OBJECT", "");
  const admission = parseAdmission(raw["admission"], "admission");
  if (!admission.ok) return admission;
  const execution = parseExecution(raw["execution"], "execution");
  if (!execution.ok) return execution;
  // Whole-source processing was deferred or rejected: no slot of that source can have been run, so ANY other execution fact contradicts the admission.
  const stopped = admission.value.outcome === "DEFER_TO_SUBSET" || admission.value.outcome === "REJECT_WITH_DIAGNOSTIC";
  if (stopped && execution.value.kind !== "NOT_EVALUATED") return fail("ADMISSION_EXECUTION_CONTRADICTION", "execution.kind");
  return ok({ admission: admission.value, execution: execution.value });
}

// ---------------------------------------------------------------------------
// evidence canonicalization
// ---------------------------------------------------------------------------

function pushEvidence(list: GeometryDispositionSourceEvidence[], source: GeometryDispositionEvidenceSource, code: string, subject?: string): void {
  list.push(subject === undefined ? { source, code } : { source, code, subject });
}

function evidenceRank(evidence: GeometryDispositionSourceEvidence): readonly [number, number, string, number, string] {
  const sourceRank = GEOMETRY_DISPOSITION_EVIDENCE_SOURCES.indexOf(evidence.source);
  // Gate diagnostics keep the gate's own emission order; coverage subjects keep the closed kind order; everything else is code-unit order.
  const diagnosticRank = evidence.source === "GATE_DIAGNOSTIC" ? (DIAGNOSTIC_RULE_BY_CODE.get(evidence.code)?.index ?? Number.MAX_SAFE_INTEGER) : 0;
  const subject = evidence.subject ?? "";
  const subjectRank = evidence.source === "GATE_COVERAGE" && isOneOf(GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS, subject) ? coverageKindIndex(subject) : 0;
  return [sourceRank, diagnosticRank, evidence.code, subjectRank, subject];
}

function compareEvidence(left: GeometryDispositionSourceEvidence, right: GeometryDispositionSourceEvidence): number {
  const a = evidenceRank(left);
  const b = evidenceRank(right);
  return a[0] - b[0] || a[1] - b[1] || compareCodeUnits(a[2], b[2]) || a[3] - b[3] || compareCodeUnits(a[4], b[4]);
}

/** Sorted by the canonical key and de-duplicated: the result never depends on the order the facts were supplied in. */
function canonicalizeEvidence(list: readonly GeometryDispositionSourceEvidence[]): GeometryDispositionSourceEvidence[] {
  const sorted = [...list].sort(compareEvidence);
  return sorted.filter((entry, index) => {
    const previous = sorted[index - 1];
    return previous === undefined || compareEvidence(previous, entry) !== 0;
  });
}

// ---------------------------------------------------------------------------
// the evaluation
// ---------------------------------------------------------------------------

interface CoverageRecord {
  readonly required: readonly GeometryPreservationGateCoverageKind[];
  readonly missing: readonly GeometryPreservationGateCoverageKind[];
  readonly unmeasured: readonly GeometryPreservationGateCoverageKind[];
  readonly warningCodes: readonly string[];
}
const NO_COVERAGE: CoverageRecord = { required: [], missing: [], unmeasured: [], warningCodes: [] };

function evaluateGenerated(execution: NormalizedGenerated, reasons: Set<GeometryCandidateDispositionReasonCode>, evidence: GeometryDispositionSourceEvidence[]): CoverageRecord {
  pushEvidence(evidence, "EXECUTION", "CANDIDATE_GENERATED", execution.origin);

  // Integrity: the existing structured stage outcomes only (classified by the adapter); there is no second integrity algorithm here.
  for (const condition of execution.integrity) {
    pushEvidence(evidence, "INTEGRITY", condition.sourceCode, `${condition.stage}:${condition.standing}`);
    if (condition.standing === "UNSATISFIED") reasons.add("CANDIDATE_INTEGRITY_UNSATISFIED");
  }

  // Preservation: measured damage, missing coverage and unmeasured evidence are kept strictly apart.
  const required = findRequiredGateCoverageKinds({ attributeQuantizationRequested: execution.attributeQuantizationRequested });
  let missing: readonly GeometryPreservationGateCoverageKind[] = [];
  let unmeasured: readonly GeometryPreservationGateCoverageKind[] = [];
  const warnings: { readonly order: number; readonly code: string }[] = [];
  const preservation = execution.preservation;
  if (preservation.kind === "NO_EVALUATION") {
    reasons.add("NO_PRESERVATION_EVALUATION");
    pushEvidence(evidence, "PRESERVATION_EVALUATION", preservation.sourceCode);
  } else {
    const gate = preservation.gate;
    pushEvidence(evidence, "PRESERVATION_EVALUATION", gate.overallStatus);
    const configured = new Set<GeometryPreservationGateCoverageKind>(gate.configuredKinds);
    missing = required.filter((kind) => !configured.has(kind));
    unmeasured = gate.unmeasuredKinds;
    if (gate.isEmpty) reasons.add("NO_GATE_CONSTRAINTS_CONFIGURED");
    else if (missing.length > 0) reasons.add("INCOMPLETE_GATE_COVERAGE");
    if (unmeasured.length > 0) reasons.add("REQUIRED_EVIDENCE_UNMEASURED");
    for (const kind of missing) pushEvidence(evidence, "GATE_COVERAGE", "MISSING_REQUIRED_KIND", kind);
    for (const kind of unmeasured) pushEvidence(evidence, "GATE_COVERAGE", "UNMEASURED_KIND", kind);
    for (const diagnostic of gate.diagnostics) {
      pushEvidence(evidence, "GATE_DIAGNOSTIC", diagnostic.rule.code, diagnostic.disposition);
      // Only a MEASURED violation contributes a preservation reason: an `*_EVIDENCE_INCOMPLETE` diagnostic is missing evidence, already
      // carried by the unmeasured coverage above, and never becomes damage whatever status the policy's incompleteEvidenceAction gave it.
      if (diagnostic.rule.diagnosticClass === "VIOLATION") {
        reasons.add(REASON_BY_VIOLATION_DISPOSITION[diagnostic.disposition]);
        if (diagnostic.disposition === "WARN") warnings.push({ order: diagnostic.order, code: diagnostic.rule.code });
      }
    }
  }

  // Scale risk: position quantization with scale evidence that is not proven safe (or not supplied at all) calls for human review.
  const scaleRisk = execution.scaleRisk;
  if (scaleRisk.kind === "NOT_SUPPLIED") {
    reasons.add("MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED");
    pushEvidence(evidence, "SCALE_RISK", "SCALE_EVIDENCE_NOT_SUPPLIED");
  } else if (scaleRisk.kind === "EVIDENCE") {
    pushEvidence(evidence, "SCALE_RISK", scaleRisk.evidence.status);
    if (scaleRisk.evidence.diagnostics.length > 0) reasons.add("MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED");
    for (const diagnostic of scaleRisk.evidence.diagnostics) {
      for (const reason of diagnostic.reasons) pushEvidence(evidence, "SCALE_RISK", reason, diagnostic.code);
    }
  }

  // Calibrated policy: an ACTIVE catalog number without sufficient calibration evidence is insufficient evidence, never a safe value.
  if (execution.catalog.kind === "SUPPLIED") {
    for (const number of execution.catalog.numbers) {
      if (number.status === "INSUFFICIENT_EVIDENCE") {
        reasons.add("CATALOG_EVIDENCE_INSUFFICIENT");
        pushEvidence(evidence, "CATALOG_NUMBER", number.status, number.parameterId);
      } else if (number.status === "REVIEW_REQUIRED") {
        reasons.add("CATALOG_NUMBER_REVIEW_REQUIRED");
        pushEvidence(evidence, "CATALOG_NUMBER", number.status, number.parameterId);
      }
    }
  }

  // Information budget: context only. A NOT_MEASURED channel is recorded as such -- never zero-filled, never a rejection, never a requirement.
  if (execution.informationBudget.kind === "SUPPLIED") {
    for (const kind of execution.informationBudget.missingEvidence) pushEvidence(evidence, "INFORMATION_BUDGET", kind);
  }

  const warningCodes = [...warnings].sort((left, right) => left.order - right.order).map((warning) => warning.code);
  return { required, missing, unmeasured, warningCodes: warningCodes.filter((code, index) => warningCodes.indexOf(code) === index) };
}

function assemble(
  disposition: GeometryCandidateDisposition,
  reasons: ReadonlySet<GeometryCandidateDispositionReasonCode>,
  evidence: readonly GeometryDispositionSourceEvidence[],
  coverage: CoverageRecord,
): GeometryCandidateDispositionEvaluation {
  return {
    candidateDispositionVersion: GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
    dispositionRulesVersion: GEOMETRY_DISPOSITION_RULES_VERSION,
    disposition,
    reasonCodes: GEOMETRY_DISPOSITION_REASON_ORDER.filter((code) => reasons.has(code)),
    sourceEvidence: canonicalizeEvidence(evidence),
    requiredCoverageKinds: [...coverage.required],
    missingCoverageKinds: [...coverage.missing],
    unmeasuredCoverageKinds: [...coverage.unmeasured],
    warningCodes: [...coverage.warningCodes],
  };
}

function evaluateNormalized(admission: GeometryDispositionAdmissionFacts, execution: NormalizedExecution): GeometryCandidateDispositionEvaluation {
  const reasons = new Set<GeometryCandidateDispositionReasonCode>();
  const evidence: GeometryDispositionSourceEvidence[] = [];

  // Admission is context for the slot: it never names a disposition by itself. A stopped admission (defer / reject) can only accompany a
  // NOT_EVALUATED execution (see `parseInput`); no subset is chosen and nothing is retried here.
  pushEvidence(evidence, "ADMISSION_OUTCOME", admission.outcome);
  for (const code of admission.reasonCodes) pushEvidence(evidence, "ADMISSION_REASON", code);
  if (admission.outcome === "DEFER_TO_SUBSET") reasons.add("FULL_SOURCE_DEFERRED_TO_SUBSET");
  if (admission.outcome === "REJECT_WITH_DIAGNOSTIC") reasons.add("FULL_SOURCE_ADMISSION_REJECTED");
  if (admission.outcome === "PROCESS_REDUCED_EVIDENCE") reasons.add("REDUCED_EVIDENCE_ADMISSION");

  if (execution.kind === "NOT_EVALUATED") {
    reasons.add(execution.cause === "PREPARED_BASIS_MISMATCH" ? "PREPARED_BASIS_MISMATCH" : "EXECUTION_NOT_EVALUATED");
    pushEvidence(evidence, "EXECUTION", execution.sourceCode, execution.stage);
    return assemble("NOT_EVALUATED", reasons, evidence, NO_COVERAGE);
  }
  if (execution.kind === "NO_TRANSFORM_RESOLVED") {
    // Only the exact DF-1 resolution "no reduction needed" with NO transform requested reaches here; a generated precision-only candidate is a real candidate.
    pushEvidence(evidence, "RESOLUTION", execution.sourceCode);
    return assemble("NO_REDUCTION_NEEDED", reasons, evidence, NO_COVERAGE);
  }
  if (execution.kind === "CANDIDATE_ABSENT") {
    reasons.add("CANDIDATE_NOT_GENERATED");
    pushEvidence(evidence, "EXECUTION", execution.sourceCode, execution.stage);
    return assemble("CANDIDATE_ABSENT", reasons, evidence, NO_COVERAGE);
  }

  const coverage = evaluateGenerated(execution, reasons, evidence);
  const rule = GEOMETRY_GENERATED_DISPOSITION_RULES.find((candidate) => candidate.anyOf.some((reason) => reasons.has(reason)));
  return assemble(rule === undefined ? "RECOMMENDABLE" : rule.disposition, reasons, evidence, coverage);
}

/**
 * Evaluates the standing of ONE candidate slot. Pure and total: any input -- including a malformed or contradictory one -- yields
 * either an `EVALUATED` outcome or an explicit `INVALID_INPUT` (never a thrown exception). The input is never mutated.
 */
export function evaluateGeometryCandidateDisposition(input: GeometryCandidateDispositionInput): GeometryCandidateDispositionOutcome {
  const parsed = parseInput(input);
  if (!parsed.ok) return { kind: "INVALID_INPUT", code: parsed.code, path: parsed.path };
  return { kind: "EVALUATED", evaluation: evaluateNormalized(parsed.value.admission, parsed.value.execution) };
}
