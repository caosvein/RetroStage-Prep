/**
 * RSP-6G-E (Layer 1) test families DE (disposition evaluator), DT (truth table), DI (invalid input), DG (source guards) and
 * DC (active catalog numbers, with the real D catalog and resolver).
 *
 * Every limit below is a plain fact supplied by the test: the evaluator defines no threshold and no profile, and the facts here
 * are never reused outside this file.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  GEOMETRY_CANDIDATE_DISPOSITIONS,
  GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES,
  GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
  GEOMETRY_DISPOSITION_RULES_VERSION,
  type GeometryCandidateDisposition,
  type GeometryCandidateDispositionReasonCode,
} from "./geometry-candidate-disposition-vocabulary.ts";
import {
  GEOMETRY_DISPOSITION_INVALID_INPUT_CODES,
  type GeometryCandidateDispositionEvaluation,
  type GeometryCandidateDispositionInput,
  type GeometryCandidateExecutionFact,
  type GeometryCandidateGeneratedFact,
  type GeometryDispositionAdmissionFacts,
  type GeometryDispositionGateFacts,
  type GeometryDispositionInvalidInputCode,
  type GeometryDispositionScaleRiskEvidence,
} from "./geometry-candidate-disposition-types.ts";
import {
  GEOMETRY_DISPOSITION_REASON_ORDER,
  GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION,
  GEOMETRY_GENERATED_DISPOSITION_RULES,
  evaluateGeometryCandidateDisposition,
} from "./geometry-candidate-disposition.ts";
import { selectActiveGeometryPolicyNumbers } from "./geometry-candidate-catalog-evidence.ts";
import { findRequiredGateCoverageKinds } from "./geometry-full-coverage-gate-policy.ts";
import { GEOMETRY_POLICY_CATALOG_V1 } from "./geometry-policy-catalog.ts";
import { listGeometryPolicyProvenance, resolveGeometryPolicy } from "./geometry-policy-resolver.ts";
import { GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION } from "./geometry-policy-version.ts";
import { GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS, type GeometryPreservationGateCoverageKind } from "./geometry-preservation-gate-coverage.ts";
import type { GeometryPreservationConstraintViolationDisposition, GeometryPreservationGateStatus } from "./geometry-preservation-types.ts";

// ---------------------------------------------------------------------------
// builders (plain facts; the evaluator never sees a runtime object)
// ---------------------------------------------------------------------------

const BASE_REQUIRED = findRequiredGateCoverageKinds({ attributeQuantizationRequested: { normal: false, texcoord: false } });

function statusFor(dispositions: readonly GeometryPreservationConstraintViolationDisposition[]): GeometryPreservationGateStatus {
  if (dispositions.includes("BLOCKED")) return "BLOCKED";
  if (dispositions.includes("UNSAFE_TO_AUTO_TRANSLATE")) return "UNSAFE_TO_AUTO_TRANSLATE";
  if (dispositions.includes("REVIEW_REQUIRED")) return "REVIEW_REQUIRED";
  if (dispositions.includes("WARN")) return "READY_WITH_WARNINGS";
  return "READY";
}

interface GateOptions {
  readonly configured?: readonly GeometryPreservationGateCoverageKind[];
  readonly unmeasured?: readonly GeometryPreservationGateCoverageKind[];
  readonly diagnostics?: readonly { readonly code: string; readonly disposition: GeometryPreservationConstraintViolationDisposition }[];
}

/** A self-consistent gate fact: coverage lists in canonical kind order, status the strongest of the diagnostics. */
function gate(options: GateOptions = {}): GeometryDispositionGateFacts {
  const configuredKinds = GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => (options.configured ?? BASE_REQUIRED).includes(kind));
  const unmeasuredKinds = configuredKinds.filter((kind) => (options.unmeasured ?? []).includes(kind));
  const diagnostics = (options.diagnostics ?? []).map((diagnostic) => ({ code: diagnostic.code, message: "TEST_ONLY free-text message that must never be read", disposition: diagnostic.disposition }));
  return {
    overallStatus: statusFor(diagnostics.map((diagnostic) => diagnostic.disposition)),
    diagnostics,
    gateCoverage: { configuredKinds, evaluatedKinds: configuredKinds.filter((kind) => !unmeasuredKinds.includes(kind)), unmeasuredKinds, isEmpty: configuredKinds.length === 0 },
  };
}

function generated(overrides: Partial<GeometryCandidateGeneratedFact> = {}): GeometryCandidateGeneratedFact {
  return {
    kind: "CANDIDATE_GENERATED",
    origin: "SIMPLIFICATION",
    integrity: [
      { stage: "TANGENT_REPAIR", standing: "SATISFIED", sourceCode: "NOT_REQUIRED" },
      { stage: "CANDIDATE_VALIDATION", standing: "SATISFIED", sourceCode: "GENERATED" },
    ],
    preservation: { kind: "EVALUATED", gate: gate() },
    positionQuantizationRequested: false,
    attributeQuantizationRequested: { normal: false, texcoord: false },
    scaleRisk: { kind: "NOT_APPLICABLE" },
    catalog: { kind: "NOT_SUPPLIED" },
    informationBudget: { kind: "NOT_SUPPLIED" },
    ...overrides,
  };
}

const PROCESS: GeometryDispositionAdmissionFacts = { outcome: "PROCESS", reasonCodes: ["WITHIN_FULL_EVIDENCE_BOUNDS"] };
const NOT_CONSULTED: GeometryDispositionAdmissionFacts = { outcome: "NOT_CONSULTED", reasonCodes: [] };

function input(execution: GeometryCandidateExecutionFact, admission: GeometryDispositionAdmissionFacts = PROCESS): GeometryCandidateDispositionInput {
  return { admission, execution };
}

function evaluate(value: GeometryCandidateDispositionInput): GeometryCandidateDispositionEvaluation {
  const outcome = evaluateGeometryCandidateDisposition(value);
  assert.equal(outcome.kind, "EVALUATED", outcome.kind === "INVALID_INPUT" ? `${outcome.code} at ${outcome.path}` : "");
  return outcome.kind === "EVALUATED" ? outcome.evaluation : (undefined as never);
}

function scaleEvidence(status: GeometryDispositionScaleRiskEvidence["status"], reasons: readonly string[], positionPrecisionRequested = true): GeometryDispositionScaleRiskEvidence {
  return {
    evidenceVersion: GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION,
    status,
    positionPrecisionRequested,
    diagnostics: reasons.length === 0 ? [] : [{ code: "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED", reasons }],
  };
}

const NOT_EVALUATED_STATE: GeometryCandidateExecutionFact = { kind: "NOT_EVALUATED", cause: "EXECUTION_STATE", stage: "JOB", sourceCode: "TIMED_OUT" };

// ---------------------------------------------------------------------------
// DT: the disposition truth table (also the table printed in the architecture document)
// ---------------------------------------------------------------------------

interface TruthRow {
  readonly id: string;
  readonly input: GeometryCandidateDispositionInput;
  readonly disposition: GeometryCandidateDisposition;
  readonly reasons: readonly GeometryCandidateDispositionReasonCode[];
}

const UV_MISSING = "UV_SEAM_EDGES_MISSING";
const UV_INCOMPLETE = "UV_SEAM_EVIDENCE_INCOMPLETE";

const TRUTH_TABLE: readonly TruthRow[] = [
  { id: "DT-01 job did not run (timed out / failed / cancelled / read failed ...)", input: input(NOT_EVALUATED_STATE), disposition: "NOT_EVALUATED", reasons: ["EXECUTION_NOT_EVALUATED"] },
  {
    id: "DT-02 prepared-basis mismatch (DF-1, terminal)",
    input: input({ kind: "NOT_EVALUATED", cause: "PREPARED_BASIS_MISMATCH", stage: "JOB", sourceCode: "PREPARED_BASIS_MISMATCH" }),
    disposition: "NOT_EVALUATED",
    reasons: ["PREPARED_BASIS_MISMATCH"],
  },
  {
    id: "DT-03 admission DEFER_TO_SUBSET (no subset is chosen)",
    input: input({ kind: "NOT_EVALUATED", cause: "EXECUTION_STATE", stage: "SLOT", sourceCode: "NOT_DISPATCHED" }, { outcome: "DEFER_TO_SUBSET", reasonCodes: ["SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"] }),
    disposition: "NOT_EVALUATED",
    reasons: ["EXECUTION_NOT_EVALUATED", "FULL_SOURCE_DEFERRED_TO_SUBSET"],
  },
  {
    id: "DT-04 admission REJECT_WITH_DIAGNOSTIC (nothing is retried)",
    input: input({ kind: "NOT_EVALUATED", cause: "EXECUTION_STATE", stage: "SLOT", sourceCode: "NOT_DISPATCHED" }, { outcome: "REJECT_WITH_DIAGNOSTIC", reasonCodes: ["SOURCE_BYTES_ABOVE_SAFE_BOUND"] }),
    disposition: "NOT_EVALUATED",
    reasons: ["EXECUTION_NOT_EVALUATED", "FULL_SOURCE_ADMISSION_REJECTED"],
  },
  {
    id: "DT-05 exact prepared topology already satisfies the target, no transform requested",
    input: input({ kind: "NO_TRANSFORM_RESOLVED", sourceCode: "PREPARED_TOPOLOGY_WITHIN_TARGET" }),
    disposition: "NO_REDUCTION_NEEDED",
    reasons: [],
  },
  {
    id: "DT-06 simplifier produced an empty result",
    input: input({ kind: "CANDIDATE_ABSENT", stage: "TOPOLOGY", sourceCode: "SIMPLIFIER_EMPTY_RESULT" }),
    disposition: "CANDIDATE_ABSENT",
    reasons: ["CANDIDATE_NOT_GENERATED"],
  },
  { id: "DT-07 generated simplification candidate, full coverage, nothing violated", input: input(generated()), disposition: "RECOMMENDABLE", reasons: [] },
  { id: "DT-08 generated PRECISION-ONLY candidate, full coverage, nothing violated", input: input(generated({ origin: "PRECISION_ONLY" })), disposition: "RECOMMENDABLE", reasons: [] },
  {
    id: "DT-09 required integrity condition unsatisfied",
    input: input(
      generated({
        integrity: [
          { stage: "TANGENT_REPAIR", standing: "UNSATISFIED", sourceCode: "VERTEX_DOMAIN_SPLIT_REQUIRED" },
          { stage: "CANDIDATE_VALIDATION", standing: "SATISFIED", sourceCode: "GENERATED" },
        ],
      }),
    ),
    disposition: "INTEGRITY_REJECTED",
    reasons: ["CANDIDATE_INTEGRITY_UNSATISFIED"],
  },
  {
    id: "DT-10 measured violation, UNSAFE_TO_AUTO_TRANSLATE",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ diagnostics: [{ code: UV_MISSING, disposition: "UNSAFE_TO_AUTO_TRANSLATE" }] }) } })),
    disposition: "PRESERVATION_REJECTED",
    reasons: ["PRESERVATION_CONSTRAINT_VIOLATED"],
  },
  {
    id: "DT-11 measured violation, BLOCKED",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ diagnostics: [{ code: "SILHOUETTE_LOST_RATIO_EXCEEDED", disposition: "BLOCKED" }] }) } })),
    disposition: "PRESERVATION_REJECTED",
    reasons: ["PRESERVATION_CONSTRAINT_VIOLATED"],
  },
  {
    id: "DT-12 measured violation, REVIEW_REQUIRED, evidence sufficient",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ diagnostics: [{ code: UV_MISSING, disposition: "REVIEW_REQUIRED" }] }) } })),
    disposition: "NEEDS_HUMAN_REVIEW",
    reasons: ["PRESERVATION_REVIEW_REQUIRED"],
  },
  {
    id: "DT-13 measured violation, WARN, full coverage (warning recorded, still offerable)",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ diagnostics: [{ code: UV_MISSING, disposition: "WARN" }] }) } })),
    disposition: "RECOMMENDABLE",
    reasons: ["GATE_WARNINGS_PRESENT"],
  },
  {
    id: "DT-14 legacy gate policy that configures nothing (READY carries no information)",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ configured: [] }) } })),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["NO_GATE_CONSTRAINTS_CONFIGURED"],
  },
  {
    id: "DT-15 gate policy configures only some required kinds",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ configured: ["SILHOUETTE_XOR_OVER_UNION", "LOST_SILHOUETTE_RATIO"] }) } })),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["INCOMPLETE_GATE_COVERAGE"],
  },
  {
    id: "DT-16 no preservation evaluation exists",
    input: input(generated({ preservation: { kind: "NO_EVALUATION", sourceCode: "INVALID_REQUEST" } })),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["NO_PRESERVATION_EVALUATION"],
  },
  {
    id: "DT-17 a configured required kind was not measured (policy action IGNORE: no diagnostic)",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ unmeasured: ["MISSING_UV_SEAM_EDGES"] }) } })),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["REQUIRED_EVIDENCE_UNMEASURED"],
  },
  {
    id: "DT-18 unmeasured evidence under a BLOCKED incompleteEvidenceAction (missing evidence is NOT damage)",
    input: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ unmeasured: ["MISSING_UV_SEAM_EDGES"], diagnostics: [{ code: UV_INCOMPLETE, disposition: "BLOCKED" }] }) } })),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["REQUIRED_EVIDENCE_UNMEASURED"],
  },
  {
    id: "DT-19 measured damage AND unmeasured evidence (both reason sets kept; damage wins)",
    input: input(
      generated({
        preservation: {
          kind: "EVALUATED",
          gate: gate({ unmeasured: ["MISSING_MATERIAL_BOUNDARY_EDGES"], diagnostics: [{ code: UV_MISSING, disposition: "BLOCKED" }, { code: "MATERIAL_BOUNDARY_EVIDENCE_INCOMPLETE", disposition: "BLOCKED" }] }),
        },
      }),
    ),
    disposition: "PRESERVATION_REJECTED",
    reasons: ["PRESERVATION_CONSTRAINT_VIOLATED", "REQUIRED_EVIDENCE_UNMEASURED"],
  },
  {
    id: "DT-20 reduced-evidence admission (never recommendable)",
    input: input(generated(), { outcome: "PROCESS_REDUCED_EVIDENCE", reasonCodes: ["SOURCE_TRIANGLES_ABOVE_FULL_EVIDENCE_BOUND"] }),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["REDUCED_EVIDENCE_ADMISSION"],
  },
  {
    id: "DT-21 position quantization with no scale-risk evidence supplied",
    input: input(generated({ positionQuantizationRequested: true, scaleRisk: { kind: "NOT_SUPPLIED" } })),
    disposition: "NEEDS_HUMAN_REVIEW",
    reasons: ["MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED"],
  },
  {
    id: "DT-22 position quantization, scale evidence proves the unit (calibrated) context",
    input: input(generated({ positionQuantizationRequested: true, scaleRisk: { kind: "EVIDENCE", evidence: scaleEvidence("SCALE_MEASURED_UNIT", []) } })),
    disposition: "RECOMMENDABLE",
    reasons: [],
  },
  {
    id: "DT-23 position quantization, scale evidence is non-unit / multiple contexts",
    input: input(
      generated({ positionQuantizationRequested: true, scaleRisk: { kind: "EVIDENCE", evidence: scaleEvidence("MULTIPLE_SCALE_CONTEXTS_MEASURED", ["NON_UNIT_SCALE_CONTEXT", "MULTIPLE_SCALE_CONTEXTS"]) } }),
    ),
    disposition: "NEEDS_HUMAN_REVIEW",
    reasons: ["MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED"],
  },
  {
    id: "DT-24 an active catalog number is INSUFFICIENT_EVIDENCE",
    input: input(generated({ catalog: { kind: "SUPPLIED", numbers: [{ parameterId: "TEST_ONLY.number.a", status: "INSUFFICIENT_EVIDENCE" }] } })),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["CATALOG_EVIDENCE_INSUFFICIENT"],
  },
  {
    id: "DT-25 an active catalog number is REVIEW_REQUIRED",
    input: input(generated({ catalog: { kind: "SUPPLIED", numbers: [{ parameterId: "TEST_ONLY.number.a", status: "REVIEW_REQUIRED" }] } })),
    disposition: "NEEDS_HUMAN_REVIEW",
    reasons: ["CATALOG_NUMBER_REVIEW_REQUIRED"],
  },
  {
    id: "DT-26 active catalog numbers calibrated / none-with-evidence / unchanged-with-evidence",
    input: input(
      generated({
        catalog: {
          kind: "SUPPLIED",
          numbers: [
            { parameterId: "TEST_ONLY.number.a", status: "CALIBRATED" },
            { parameterId: "TEST_ONLY.number.b", status: "NONE_WITH_EVIDENCE" },
            { parameterId: "TEST_ONLY.number.c", status: "UNCHANGED_FROM_EXISTING_WITH_EVIDENCE" },
            { parameterId: "TEST_ONLY.number.d", status: "NOT_APPLICABLE" },
          ],
        },
      }),
    ),
    disposition: "RECOMMENDABLE",
    reasons: [],
  },
  {
    id: "DT-27 information budget has NOT_MEASURED channels (context only, never zero-filled, never blocking)",
    input: input(generated({ informationBudget: { kind: "SUPPLIED", missingEvidence: ["SILHOUETTE", "SCALE_RISK"] } })),
    disposition: "RECOMMENDABLE",
    reasons: [],
  },
  {
    id: "DT-28 NORMAL quantization requested but the gate does not configure the NORMAL kind",
    input: input(generated({ attributeQuantizationRequested: { normal: true, texcoord: false } })),
    disposition: "EVIDENCE_INSUFFICIENT",
    reasons: ["INCOMPLETE_GATE_COVERAGE"],
  },
  {
    id: "DT-29 integrity + preservation damage + insufficient evidence + review: every reason kept, integrity wins",
    input: input(
      generated({
        integrity: [
          { stage: "TANGENT_REPAIR", standing: "UNSATISFIED", sourceCode: "INVALID_IMPLEMENTATION_OUTPUT" },
          { stage: "CANDIDATE_VALIDATION", standing: "SATISFIED", sourceCode: "GENERATED" },
        ],
        preservation: { kind: "EVALUATED", gate: gate({ diagnostics: [{ code: UV_MISSING, disposition: "BLOCKED" }, { code: "SILHOUETTE_XOR_OVER_UNION_EXCEEDED", disposition: "REVIEW_REQUIRED" }, { code: "THIN_REGION_COMPONENT_COUNT_EXCEEDED", disposition: "WARN" }], unmeasured: ["INTRODUCED_DEGENERACY"] }) },
        positionQuantizationRequested: true,
        scaleRisk: { kind: "NOT_SUPPLIED" },
        catalog: { kind: "SUPPLIED", numbers: [{ parameterId: "TEST_ONLY.number.a", status: "INSUFFICIENT_EVIDENCE" }] },
      }),
      { outcome: "PROCESS_REDUCED_EVIDENCE", reasonCodes: [] },
    ),
    disposition: "INTEGRITY_REJECTED",
    reasons: [
      "CANDIDATE_INTEGRITY_UNSATISFIED",
      "PRESERVATION_CONSTRAINT_VIOLATED",
      "REQUIRED_EVIDENCE_UNMEASURED",
      "REDUCED_EVIDENCE_ADMISSION",
      "CATALOG_EVIDENCE_INSUFFICIENT",
      "PRESERVATION_REVIEW_REQUIRED",
      "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED",
      "GATE_WARNINGS_PRESENT",
    ],
  },
  { id: "DT-30 admission NOT_CONSULTED asserts no restriction and none is implied", input: input(generated(), NOT_CONSULTED), disposition: "RECOMMENDABLE", reasons: [] },
  {
    id: "DT-31 reduced-evidence admission does not change a slot that has no candidate",
    input: input({ kind: "CANDIDATE_ABSENT", stage: "ATTRIBUTE", sourceCode: "ATTRIBUTE_UNAVAILABLE" }, { outcome: "PROCESS_REDUCED_EVIDENCE", reasonCodes: [] }),
    disposition: "CANDIDATE_ABSENT",
    reasons: ["CANDIDATE_NOT_GENERATED", "REDUCED_EVIDENCE_ADMISSION"],
  },
];

void test("DT1: the truth table yields exactly the stated disposition and reasons (reasons in the canonical group order)", () => {
  for (const row of TRUTH_TABLE) {
    const evaluation = evaluate(row.input);
    assert.equal(evaluation.disposition, row.disposition, row.id);
    assert.deepEqual([...evaluation.reasonCodes], [...row.reasons], row.id);
  }
});

void test("DT2: the truth table reaches every disposition and every reason code (nothing in the closed vocabularies is unreachable)", () => {
  const dispositions = new Set<string>();
  const reasons = new Set<string>();
  for (const row of TRUTH_TABLE) {
    const evaluation = evaluate(row.input);
    dispositions.add(evaluation.disposition);
    for (const reason of evaluation.reasonCodes) reasons.add(reason);
  }
  for (const disposition of GEOMETRY_CANDIDATE_DISPOSITIONS) assert.ok(dispositions.has(disposition), `no truth-table row reaches ${disposition}`);
  for (const reason of GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES) assert.ok(reasons.has(reason), `no truth-table row reaches ${reason}`);
});

// ---------------------------------------------------------------------------
// DE: evaluator behavior
// ---------------------------------------------------------------------------

function rowInput(prefix: string): GeometryCandidateDispositionInput {
  const row = TRUTH_TABLE.find((candidate) => candidate.id.startsWith(prefix));
  assert.ok(row !== undefined, prefix);
  return row.input;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

void test("DE1: the evaluation carries exactly the two version markers, one disposition, the reasons, the evidence and the coverage record (no economy field)", () => {
  const evaluation = evaluate(input(generated()));
  assert.deepEqual(Object.keys(evaluation).sort(), [
    "candidateDispositionVersion",
    "disposition",
    "dispositionRulesVersion",
    "missingCoverageKinds",
    "reasonCodes",
    "requiredCoverageKinds",
    "sourceEvidence",
    "unmeasuredCoverageKinds",
    "warningCodes",
  ]);
  assert.equal(evaluation.candidateDispositionVersion, GEOMETRY_CANDIDATE_DISPOSITION_VERSION);
  assert.equal(evaluation.dispositionRulesVersion, GEOMETRY_DISPOSITION_RULES_VERSION);
  assert.deepEqual([...evaluation.requiredCoverageKinds], [...BASE_REQUIRED]);
  assert.deepEqual([...evaluation.missingCoverageKinds], []);
});

void test("DE2: a reason list is canonical and never depends on the order the facts were supplied in", () => {
  const base = rowInput("DT-29");
  const expected = evaluate(base);
  const generatedFact = base.execution as GeometryCandidateGeneratedFact;
  assert.equal(generatedFact.preservation.kind, "EVALUATED");
  const gateFact = generatedFact.preservation.gate;
  const shuffled: GeometryCandidateGeneratedFact = {
    ...generatedFact,
    integrity: [...generatedFact.integrity].reverse(),
    preservation: { kind: "EVALUATED", gate: { ...gateFact, diagnostics: [...gateFact.diagnostics].reverse() } },
    catalog: {
      kind: "SUPPLIED",
      numbers: [
        { parameterId: "TEST_ONLY.number.z", status: "REVIEW_REQUIRED" },
        { parameterId: "TEST_ONLY.number.a", status: "INSUFFICIENT_EVIDENCE" },
        { parameterId: "TEST_ONLY.number.m", status: "INSUFFICIENT_EVIDENCE" },
      ],
    },
    informationBudget: { kind: "SUPPLIED", missingEvidence: ["SCALE_RISK", "SILHOUETTE"] },
  };
  const reordered: GeometryCandidateGeneratedFact = {
    ...shuffled,
    catalog: { kind: "SUPPLIED", numbers: [...(shuffled.catalog.kind === "SUPPLIED" ? shuffled.catalog.numbers : [])].reverse() },
    informationBudget: { kind: "SUPPLIED", missingEvidence: ["SILHOUETTE", "SCALE_RISK"] },
  };
  const first = evaluate(input(shuffled, { outcome: "PROCESS_REDUCED_EVIDENCE", reasonCodes: ["B_CODE", "A_CODE"] }));
  const second = evaluate(input(reordered, { outcome: "PROCESS_REDUCED_EVIDENCE", reasonCodes: ["A_CODE", "B_CODE"] }));
  assert.deepEqual(first, second);
  assert.ok(first.reasonCodes.includes("CATALOG_NUMBER_REVIEW_REQUIRED"), "the extra review-class catalog number is a reason too");
  for (const reason of expected.reasonCodes) assert.ok(first.reasonCodes.includes(reason), reason);
  assert.deepEqual([...first.reasonCodes], GEOMETRY_DISPOSITION_REASON_ORDER.filter((reason) => first.reasonCodes.includes(reason)), "reasons are listed in the fixed group order");
  // The warning codes follow the gate's own fixed emission order, not the input order.
  const warnings = evaluate(
    input(
      generated({
        preservation: {
          kind: "EVALUATED",
          gate: gate({
            diagnostics: [
              { code: "INTRODUCED_UV_DEGENERACY_EXCEEDED", disposition: "WARN" },
              { code: "THIN_REGION_COMPONENT_COUNT_EXCEEDED", disposition: "WARN" },
              { code: UV_MISSING, disposition: "WARN" },
            ],
            configured: [...BASE_REQUIRED, "INTRODUCED_UV_DEGENERACY"],
          }),
        },
        attributeQuantizationRequested: { normal: false, texcoord: true },
      }),
    ),
  );
  assert.deepEqual([...warnings.warningCodes], ["THIN_REGION_COMPONENT_COUNT_EXCEEDED", "UV_SEAM_EDGES_MISSING", "INTRODUCED_UV_DEGENERACY_EXCEEDED"]);
});

void test("DE3: structured source evidence is machine codes in canonical source order (admission, execution, integrity, gate, coverage, catalog, scale risk, budget)", () => {
  const evaluation = evaluate(rowInput("DT-29"));
  const keys = evaluation.sourceEvidence.map((entry) => `${entry.source}|${entry.code}|${entry.subject ?? ""}`);
  for (const expected of [
    "ADMISSION_OUTCOME|PROCESS_REDUCED_EVIDENCE|",
    "EXECUTION|CANDIDATE_GENERATED|SIMPLIFICATION",
    "INTEGRITY|INVALID_IMPLEMENTATION_OUTPUT|TANGENT_REPAIR:UNSATISFIED",
    "INTEGRITY|GENERATED|CANDIDATE_VALIDATION:SATISFIED",
    "PRESERVATION_EVALUATION|BLOCKED|",
    "GATE_DIAGNOSTIC|SILHOUETTE_XOR_OVER_UNION_EXCEEDED|REVIEW_REQUIRED",
    "GATE_DIAGNOSTIC|THIN_REGION_COMPONENT_COUNT_EXCEEDED|WARN",
    "GATE_DIAGNOSTIC|UV_SEAM_EDGES_MISSING|BLOCKED",
    "GATE_COVERAGE|UNMEASURED_KIND|INTRODUCED_DEGENERACY",
    "SCALE_RISK|SCALE_EVIDENCE_NOT_SUPPLIED|",
    "CATALOG_NUMBER|INSUFFICIENT_EVIDENCE|TEST_ONLY.number.a",
  ]) {
    assert.ok(keys.includes(expected), `missing evidence ${expected}\n${keys.join("\n")}`);
  }
  // Source order: every entry's source index is non-decreasing.
  const order = ["ADMISSION_OUTCOME", "ADMISSION_REASON", "EXECUTION", "RESOLUTION", "INTEGRITY", "PRESERVATION_EVALUATION", "GATE_DIAGNOSTIC", "GATE_COVERAGE", "CATALOG_NUMBER", "SCALE_RISK", "INFORMATION_BUDGET"];
  const indexes = evaluation.sourceEvidence.map((entry) => order.indexOf(entry.source));
  assert.deepEqual(indexes, [...indexes].sort((left, right) => left - right));
  for (const entry of evaluation.sourceEvidence) assert.match(entry.code, /^[A-Z][A-Z0-9_]*$/, "evidence codes are machine codes, never prose");
});

void test("DE4: a gate diagnostic's free-text message is never read (any, missing or code-like message gives the identical evaluation)", () => {
  const withMessage = (message: unknown): GeometryCandidateDispositionInput => {
    const gateFacts = gate({ diagnostics: [{ code: UV_MISSING, disposition: "UNSAFE_TO_AUTO_TRANSLATE" }] });
    const diagnostics = gateFacts.diagnostics.map((diagnostic) => (message === undefined ? { code: diagnostic.code, disposition: diagnostic.disposition } : { ...diagnostic, message }));
    return input(generated({ preservation: { kind: "EVALUATED", gate: { ...gateFacts, diagnostics: diagnostics as unknown as GeometryDispositionGateFacts["diagnostics"] } } }));
  };
  const reference = evaluate(withMessage("an ordinary sentence"));
  for (const message of [undefined, "", "BLOCKED", "RECOMMENDABLE", "READY", 42, null]) assert.deepEqual(evaluate(withMessage(message)), reference);
});

void test("DE5: the evaluator never mutates its input (a deeply frozen input evaluates, and equals its own clone afterwards)", () => {
  for (const row of TRUTH_TABLE) {
    const before = structuredClone(row.input);
    const frozen = deepFreeze(structuredClone(row.input));
    evaluate(frozen);
    assert.deepEqual(frozen, before, row.id);
  }
});

void test("DE6: evaluation is deterministic and plain serializable data (JSON round trip is the identity)", () => {
  for (const row of TRUTH_TABLE) {
    const first = evaluate(row.input);
    const second = evaluate(structuredClone(row.input));
    assert.deepEqual(first, second, row.id);
    assert.deepEqual(JSON.parse(JSON.stringify(first)), first, row.id);
  }
});

void test("DE7: economy is not an input and cannot change a disposition (extra size fields are ignored; no triangle field exists on the result)", () => {
  const base = input(generated());
  const withSize = { ...base, execution: { ...base.execution, candidateTriangleCount: 1, triangleCount: 1, retainedRatio: 0.0001 } } as unknown as GeometryCandidateDispositionInput;
  const huge = { ...base, execution: { ...base.execution, candidateTriangleCount: 10_000_000, triangleCount: 10_000_000, retainedRatio: 0.9999 } } as unknown as GeometryCandidateDispositionInput;
  assert.deepEqual(evaluate(withSize), evaluate(base));
  assert.deepEqual(evaluate(huge), evaluate(base));
  assert.equal(/triangle/i.test(JSON.stringify(evaluate(base))), false);
});

void test("DE8: NO_REDUCTION_NEEDED is reachable ONLY through the exact no-transform resolution (never for a generated precision-only candidate, never for an empty simplifier result)", () => {
  const precisionOnly = evaluate(input(generated({ origin: "PRECISION_ONLY" })));
  assert.equal(precisionOnly.disposition, "RECOMMENDABLE");
  const precisionOnlyUnsafe = evaluate(input(generated({ origin: "PRECISION_ONLY", preservation: { kind: "EVALUATED", gate: gate({ diagnostics: [{ code: UV_MISSING, disposition: "BLOCKED" }] }) } })));
  assert.equal(precisionOnlyUnsafe.disposition, "PRESERVATION_REJECTED");
  const empty = evaluate(input({ kind: "CANDIDATE_ABSENT", stage: "TOPOLOGY", sourceCode: "SIMPLIFIER_EMPTY_RESULT" }));
  assert.equal(empty.disposition, "CANDIDATE_ABSENT");
  const dispositionsReachedWithoutTransform = new Set<string>();
  for (const row of TRUTH_TABLE) {
    if (row.input.execution.kind !== "NO_TRANSFORM_RESOLVED") dispositionsReachedWithoutTransform.add(evaluate(row.input).disposition);
  }
  assert.equal(dispositionsReachedWithoutTransform.has("NO_REDUCTION_NEEDED"), false);
  const noTransform = evaluate(input({ kind: "NO_TRANSFORM_RESOLVED", sourceCode: "PREPARED_TOPOLOGY_WITHIN_TARGET" }));
  assert.equal(noTransform.disposition, "NO_REDUCTION_NEEDED");
  assert.deepEqual([...noTransform.requiredCoverageKinds], [], "a slot without a candidate has no coverage requirement");
});

void test("DE9: a precision-only candidate and a simplification candidate are evaluated by the SAME rules (only the execution evidence names the origin)", () => {
  for (const row of TRUTH_TABLE) {
    if (row.input.execution.kind !== "CANDIDATE_GENERATED") continue;
    const simplification = evaluate(row.input);
    const precisionOnly = evaluate({ ...row.input, execution: { ...row.input.execution, origin: "PRECISION_ONLY" } });
    assert.equal(precisionOnly.disposition, simplification.disposition, row.id);
    assert.deepEqual([...precisionOnly.reasonCodes], [...simplification.reasonCodes], row.id);
    const strip = (evaluation: GeometryCandidateDispositionEvaluation) => evaluation.sourceEvidence.filter((entry) => entry.source !== "EXECUTION");
    assert.deepEqual(strip(precisionOnly), strip(simplification), row.id);
  }
});

void test("DE10: measured damage is never confused with missing evidence (every `*_EVIDENCE_INCOMPLETE` diagnostic, whatever disposition the policy gave it, is evidence insufficiency)", () => {
  for (const rule of GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION) {
    const kind = rule.kinds[0];
    assert.ok(kind !== undefined);
    for (const disposition of ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED", "WARN"] as const) {
      const configured = [...BASE_REQUIRED, "NORMAL_QUANTIZATION_DEVIATION", "INTRODUCED_UV_DEGENERACY"] as const;
      const facts = generated({
        attributeQuantizationRequested: { normal: true, texcoord: true },
        preservation: {
          kind: "EVALUATED",
          gate: gate({ configured, unmeasured: rule.diagnosticClass === "INCOMPLETE_EVIDENCE" ? rule.kinds : [], diagnostics: [{ code: rule.code, disposition }] }),
        },
      });
      const evaluation = evaluate(input(facts));
      if (rule.diagnosticClass === "INCOMPLETE_EVIDENCE") {
        assert.equal(evaluation.disposition, "EVIDENCE_INSUFFICIENT", `${rule.code}/${disposition}`);
        assert.deepEqual([...evaluation.reasonCodes], ["REQUIRED_EVIDENCE_UNMEASURED"], `${rule.code}/${disposition}`);
      } else {
        const expected = { BLOCKED: "PRESERVATION_REJECTED", UNSAFE_TO_AUTO_TRANSLATE: "PRESERVATION_REJECTED", REVIEW_REQUIRED: "NEEDS_HUMAN_REVIEW", WARN: "RECOMMENDABLE" }[disposition];
        assert.equal(evaluation.disposition, expected, `${rule.code}/${disposition}`);
      }
    }
  }
});

void test("DE11: the disposition rule table is in precedence order, uses each reason at most once, only vocabulary reasons, and never lets a warning block", () => {
  const vocabulary = new Set<string>(GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES);
  assert.deepEqual(
    GEOMETRY_GENERATED_DISPOSITION_RULES.map((rule) => rule.disposition),
    ["INTEGRITY_REJECTED", "PRESERVATION_REJECTED", "EVIDENCE_INSUFFICIENT", "NEEDS_HUMAN_REVIEW"],
  );
  const seen = new Set<string>();
  for (const rule of GEOMETRY_GENERATED_DISPOSITION_RULES) {
    for (const reason of rule.anyOf) {
      assert.ok(vocabulary.has(reason), reason);
      assert.equal(seen.has(reason), false, `${reason} appears in two rows`);
      seen.add(reason);
    }
  }
  assert.equal(seen.has("GATE_WARNINGS_PRESENT"), false);
  // The fixed reason order is a permutation of the closed vocabulary.
  assert.deepEqual([...GEOMETRY_DISPOSITION_REASON_ORDER].sort(), [...GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES].sort());
  assert.equal(new Set(GEOMETRY_DISPOSITION_REASON_ORDER).size, GEOMETRY_DISPOSITION_REASON_ORDER.length);
});

void test("DE12: the gate-diagnostic classification is exactly the set of codes the preservation gate can emit (source scan of the gate module)", () => {
  const gateSource = readFileSync(fileURLToPath(new URL("./geometry-preservation-gate.ts", import.meta.url)), "utf8");
  const emitted = new Set([...gateSource.matchAll(/"([A-Z][A-Z0-9_]*(?:_EXCEEDED|_MISSING|_EVIDENCE_INCOMPLETE))"/g)].map((match) => match[1] ?? ""));
  const classified = new Set(GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION.map((rule) => rule.code));
  assert.equal(classified.size, GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION.length, "classification codes are unique");
  assert.deepEqual([...classified].sort(), [...emitted].sort(), "an unclassified or stale gate diagnostic code");
  for (const rule of GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION) {
    assert.equal(rule.diagnosticClass === "INCOMPLETE_EVIDENCE", rule.code.endsWith("_EVIDENCE_INCOMPLETE"), rule.code);
    assert.ok(rule.kinds.length >= 1);
    for (const kind of rule.kinds) assert.ok((GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS as readonly string[]).includes(kind), `${rule.code} -> ${kind}`);
  }
});

// ---------------------------------------------------------------------------
// DI: invalid or contradictory input is an explicit INVALID_INPUT, never a throw and never a disposition
// ---------------------------------------------------------------------------

const REMOVE = Symbol("remove");

/** A deep clone of `base` with each `a.b[0].c`-style path set (or removed). Test-only. */
function patch(base: unknown, edits: Readonly<Record<string, unknown>>): unknown {
  const root = structuredClone(base) as Record<string, unknown>;
  for (const [path, value] of Object.entries(edits)) {
    const tokens = [...path.matchAll(/[^.[\]]+/g)].map((match) => match[0]);
    let cursor: Record<string, unknown> = root;
    for (const token of tokens.slice(0, -1)) cursor = cursor[token] as Record<string, unknown>;
    const last = tokens[tokens.length - 1] ?? "";
    if (value === REMOVE) delete cursor[last];
    else cursor[last] = value;
  }
  return root;
}

const GENERATED_BASE = input(generated());
const GATE_PATH = "execution.preservation.gate";
const COVERAGE_PATH = `${GATE_PATH}.gateCoverage`;
const VIOLATION_BLOCKED = gate({ diagnostics: [{ code: UV_MISSING, disposition: "BLOCKED" }] });
const POSITION_BASE = input(generated({ positionQuantizationRequested: true, scaleRisk: { kind: "EVIDENCE", evidence: scaleEvidence("SCALE_MEASURED_UNIT", []) } }));

const INVALID_CASES: readonly { readonly code: GeometryDispositionInvalidInputCode; readonly path: string; readonly value: unknown }[] = [
  { code: "INPUT_NOT_AN_OBJECT", path: "", value: null },
  { code: "INPUT_NOT_AN_OBJECT", path: "", value: "RECOMMENDABLE" },
  { code: "INPUT_NOT_AN_OBJECT", path: "", value: [] },
  { code: "INVALID_ADMISSION", path: "admission", value: patch(GENERATED_BASE, { admission: REMOVE }) },
  { code: "INVALID_ADMISSION", path: "admission.outcome", value: patch(GENERATED_BASE, { "admission.outcome": "MAYBE" }) },
  { code: "INVALID_ADMISSION", path: "admission.reasonCodes", value: patch(GENERATED_BASE, { "admission.reasonCodes": "WITHIN_FULL_EVIDENCE_BOUNDS" }) },
  { code: "INVALID_MACHINE_CODE", path: "admission.reasonCodes[0]", value: patch(GENERATED_BASE, { "admission.reasonCodes[0]": "within bounds, free text" }) },
  { code: "UNKNOWN_EXECUTION_KIND", path: "execution.kind", value: patch(GENERATED_BASE, { "execution.kind": "CANDIDATE_ADOPTED" }) },
  { code: "INVALID_EXECUTION_FACTS", path: "execution", value: patch(GENERATED_BASE, { execution: REMOVE }) },
  { code: "INVALID_EXECUTION_FACTS", path: "execution.cause", value: patch(input(NOT_EVALUATED_STATE), { "execution.cause": "UNKNOWN_CAUSE" }) },
  { code: "INVALID_MACHINE_CODE", path: "execution.sourceCode", value: patch(input(NOT_EVALUATED_STATE), { "execution.sourceCode": "timed out after 5s" }) },
  { code: "UNKNOWN_EXECUTION_STAGE", path: "execution.stage", value: patch(input(NOT_EVALUATED_STATE), { "execution.stage": "MAGIC" }) },
  { code: "ADMISSION_EXECUTION_CONTRADICTION", path: "execution.kind", value: { ...GENERATED_BASE, admission: { outcome: "DEFER_TO_SUBSET", reasonCodes: [] } } },
  { code: "ADMISSION_EXECUTION_CONTRADICTION", path: "execution.kind", value: { ...input({ kind: "NO_TRANSFORM_RESOLVED", sourceCode: "X" }), admission: { outcome: "REJECT_WITH_DIAGNOSTIC", reasonCodes: [] } } },
  { code: "INVALID_GENERATED_FACTS", path: "execution.origin", value: patch(GENERATED_BASE, { "execution.origin": "ADOPTED" }) },
  { code: "INVALID_GENERATED_FACTS", path: "execution.integrity", value: patch(GENERATED_BASE, { "execution.integrity": [] }) },
  { code: "INVALID_GENERATED_FACTS", path: "execution.positionQuantizationRequested", value: patch(GENERATED_BASE, { "execution.positionQuantizationRequested": "yes" }) },
  { code: "INVALID_GENERATED_FACTS", path: "execution.attributeQuantizationRequested", value: patch(GENERATED_BASE, { "execution.attributeQuantizationRequested": { normal: true } }) },
  { code: "UNKNOWN_INTEGRITY_STANDING", path: "execution.integrity[0].standing", value: patch(GENERATED_BASE, { "execution.integrity[0].standing": "MOSTLY" }) },
  { code: "UNKNOWN_INTEGRITY_STAGE", path: "execution.integrity[1].stage", value: patch(GENERATED_BASE, { "execution.integrity[1].stage": "VIBES" }) },
  { code: "UNKNOWN_PRESERVATION_KIND", path: "execution.preservation.kind", value: patch(GENERATED_BASE, { "execution.preservation.kind": "ASSUMED_READY" }) },
  { code: "UNKNOWN_GATE_STATUS", path: `${GATE_PATH}.overallStatus`, value: patch(GENERATED_BASE, { [`${GATE_PATH}.overallStatus`]: "OK" }) },
  { code: "UNKNOWN_GATE_DIAGNOSTIC_CODE", path: `${GATE_PATH}.diagnostics[0].code`, value: patch(input(generated({ preservation: { kind: "EVALUATED", gate: VIOLATION_BLOCKED } })), { [`${GATE_PATH}.diagnostics[0].code`]: "SOMETHING_NEW_EXCEEDED" }) },
  { code: "UNKNOWN_GATE_DISPOSITION", path: `${GATE_PATH}.diagnostics[0].disposition`, value: patch(input(generated({ preservation: { kind: "EVALUATED", gate: VIOLATION_BLOCKED } })), { [`${GATE_PATH}.diagnostics[0].disposition`]: "FATAL" }) },
  { code: "GATE_STATUS_DIAGNOSTICS_CONTRADICTION", path: `${GATE_PATH}.overallStatus`, value: patch(input(generated({ preservation: { kind: "EVALUATED", gate: VIOLATION_BLOCKED } })), { [`${GATE_PATH}.overallStatus`]: "READY" }) },
  { code: "GATE_STATUS_DIAGNOSTICS_CONTRADICTION", path: `${GATE_PATH}.overallStatus`, value: patch(GENERATED_BASE, { [`${GATE_PATH}.overallStatus`]: "BLOCKED" }) },
  { code: "UNKNOWN_COVERAGE_KIND", path: `${COVERAGE_PATH}.configuredKinds[0]`, value: patch(GENERATED_BASE, { [`${COVERAGE_PATH}.configuredKinds[0]`]: "BOGUS_KIND" }) },
  { code: "GATE_COVERAGE_INCONSISTENT", path: `${COVERAGE_PATH}.isEmpty`, value: patch(GENERATED_BASE, { [`${COVERAGE_PATH}.isEmpty`]: true }) },
  { code: "GATE_COVERAGE_INCONSISTENT", path: `${COVERAGE_PATH}.configuredKinds[1]`, value: patch(GENERATED_BASE, { [`${COVERAGE_PATH}.configuredKinds`]: [...BASE_REQUIRED].reverse() }) },
  { code: "GATE_COVERAGE_INCONSISTENT", path: COVERAGE_PATH, value: patch(GENERATED_BASE, { [`${COVERAGE_PATH}.evaluatedKinds`]: [] }) },
  { code: "GATE_COVERAGE_INCONSISTENT", path: `${GATE_PATH}.diagnostics[0].code`, value: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ configured: ["LOST_SILHOUETTE_RATIO"], diagnostics: [{ code: UV_MISSING, disposition: "BLOCKED" }] }) } })) },
  { code: "GATE_COVERAGE_INCONSISTENT", path: `${GATE_PATH}.diagnostics[0].code`, value: input(generated({ preservation: { kind: "EVALUATED", gate: gate({ diagnostics: [{ code: UV_INCOMPLETE, disposition: "WARN" }] }) } })) },
  { code: "SCALE_RISK_CONTRADICTION", path: "execution.scaleRisk.kind", value: patch(POSITION_BASE, { "execution.scaleRisk": { kind: "NOT_APPLICABLE" } }) },
  { code: "SCALE_RISK_CONTRADICTION", path: "execution.scaleRisk.kind", value: patch(GENERATED_BASE, { "execution.scaleRisk": { kind: "NOT_SUPPLIED" } }) },
  { code: "SCALE_RISK_CONTRADICTION", path: "execution.scaleRisk.evidence.diagnostics", value: patch(POSITION_BASE, { "execution.scaleRisk.evidence.status": "MULTIPLE_SCALE_CONTEXTS_MEASURED" }) },
  { code: "SCALE_RISK_CONTRADICTION", path: "execution.scaleRisk.evidence.status", value: patch(POSITION_BASE, { "execution.scaleRisk.evidence.status": "NO_POSITION_QUANTIZATION_REQUESTED" }) },
  { code: "INVALID_SCALE_RISK", path: "execution.scaleRisk.evidence.evidenceVersion", value: patch(POSITION_BASE, { "execution.scaleRisk.evidence.evidenceVersion": "rsp6g.meshLocalPrecisionScaleEvidence.v0" }) },
  { code: "INVALID_SCALE_RISK", path: "execution.scaleRisk.kind", value: patch(POSITION_BASE, { "execution.scaleRisk.kind": "GUESSED_SAFE" }) },
  { code: "INVALID_CATALOG_FACTS", path: "execution.catalog.numbers[1].parameterId", value: patch(GENERATED_BASE, { "execution.catalog": { kind: "SUPPLIED", numbers: [{ parameterId: "x", status: "CALIBRATED" }, { parameterId: "x", status: "CALIBRATED" }] } }) },
  { code: "INVALID_CATALOG_FACTS", path: "execution.catalog.kind", value: patch(GENERATED_BASE, { "execution.catalog.kind": "ASSUMED" }) },
  { code: "UNKNOWN_CATALOG_STATUS", path: "execution.catalog.numbers[0].status", value: patch(GENERATED_BASE, { "execution.catalog": { kind: "SUPPLIED", numbers: [{ parameterId: "x", status: "PROBABLY_FINE" }] } }) },
  { code: "INVALID_INFORMATION_BUDGET_FACTS", path: "execution.informationBudget.missingEvidence[0]", value: patch(GENERATED_BASE, { "execution.informationBudget": { kind: "SUPPLIED", missingEvidence: ["VIBES"] } }) },
  { code: "INVALID_INFORMATION_BUDGET_FACTS", path: "execution.informationBudget.kind", value: patch(GENERATED_BASE, { "execution.informationBudget.kind": "ZERO_FILLED" }) },
];

void test("DI1: every invalid or contradictory input is an explicit INVALID_INPUT with the stated structured code and path (never a throw, never a disposition)", () => {
  for (const [index, entry] of INVALID_CASES.entries()) {
    const outcome = evaluateGeometryCandidateDisposition(entry.value as GeometryCandidateDispositionInput);
    assert.equal(outcome.kind, "INVALID_INPUT", `case ${String(index)} (${entry.code})`);
    if (outcome.kind !== "INVALID_INPUT") continue;
    assert.equal(outcome.code, entry.code, `case ${String(index)}`);
    assert.equal(outcome.path, entry.path, `case ${String(index)} (${entry.code})`);
    assert.equal("evaluation" in outcome, false);
    assert.equal("disposition" in outcome, false, "an invalid input has no fabricated disposition (and is never INTEGRITY_REJECTED)");
  }
});

void test("DI2: the invalid-input cases cover every closed invalid-input code", () => {
  assert.deepEqual([...new Set(INVALID_CASES.map((entry) => entry.code))].sort(), [...GEOMETRY_DISPOSITION_INVALID_INPUT_CODES].sort());
});

void test("DI3: reversed (non-canonical) coverage lists and unknown diagnostics are refused, not reconciled; a malformed outcome object never throws", () => {
  for (const hostile of [undefined, 0, "", true, Symbol("x"), () => undefined, { admission: {}, execution: {} }, { execution: { kind: "CANDIDATE_GENERATED" } }]) {
    assert.doesNotThrow(() => evaluateGeometryCandidateDisposition(hostile as unknown as GeometryCandidateDispositionInput));
    assert.equal(evaluateGeometryCandidateDisposition(hostile as unknown as GeometryCandidateDispositionInput).kind, "INVALID_INPUT");
  }
});

// ---------------------------------------------------------------------------
// DG: source-level guards (comments are stripped; these inspect CODE, not prose)
// ---------------------------------------------------------------------------

function codeOf(fileName: string): string {
  const source = readFileSync(fileURLToPath(new URL(`./${fileName}`, import.meta.url)), "utf8");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/\/\/.*$/, ""))
    .join("\n");
}

const E_PURE_FILES = [
  "geometry-candidate-disposition-vocabulary.ts",
  "geometry-candidate-disposition-types.ts",
  "geometry-candidate-disposition.ts",
  "geometry-candidate-catalog-evidence.ts",
  "geometry-candidate-suggestion-types.ts",
  "geometry-candidate-suggestion.ts",
] as const;

void test("DG1: the E modules are pure -- no I/O, clock, randomness, environment, network, UI, runtime or adoption/export imports", () => {
  const forbidden: readonly (readonly [string, RegExp])[] = [
    ["Math.random", /\bMath\.random\b/],
    ["Date.now / new Date", /\bDate\.now\b|\bnew Date\b/],
    ["performance.now", /\bperformance\.now\b/],
    ["process / env", /\bprocess\.(?:env|cwd|argv|hrtime)\b/],
    ["node: import", /from\s+"node:|require\(|import\(/],
    ["filesystem / network", /\b(?:readFileSync|writeFileSync|readFile|writeFile|createWriteStream|fetch)\s*\(|\bXMLHttpRequest\b|\bWebSocket\b/],
    ["Electron / React / Babylon", /electron|from\s+"react|babylon/i],
    ["workspace storage / export / project domain", /workspace-storage|@retrostage-prep\/export|project-domain|processing-ir/],
    ["adoption", /\badopt[A-Za-z]*\b|PreparedOutputManifest|createCanonicalVariant/],
  ];
  for (const file of E_PURE_FILES) {
    const code = codeOf(file);
    for (const [name, pattern] of forbidden) assert.equal(pattern.test(code), false, `${file} must not use ${name}`);
  }
});

void test("DG2: the evaluator does not call the D resolver, the preservation evaluator or a rasterizer, and reads no free text", () => {
  const code = codeOf("geometry-candidate-disposition.ts");
  assert.equal(/geometry-policy-resolver|resolveGeometryPolicy|findGeometryPolicyProvenance/.test(code), false, "the evaluator is fed catalog facts; it never calls the resolver");
  assert.equal(/evaluateGeometryCandidatePreservation|evaluatePreservationGate|rasterize|buildFullCoverageGatePolicy/.test(code), false, "the evaluator never re-evaluates a gate or re-rasterizes");
  assert.equal(/\.message\b|\["message"\]|\.detail\b|\.reason\b/.test(code), false, "no diagnostic message / detail / reason text is ever read");
  assert.equal(/JSON\.parse|new RegExp|\.match\(|\.search\(/.test(code.replace(/\/\^\[A-Z\]\[A-Z0-9_\]\{0,127\}\$\//g, "")), false, "no free-text parsing");
});

void test("DG3: no score field, weighted ranking, profile id or hidden default tier / intent exists in the E modules", () => {
  for (const file of E_PURE_FILES) {
    const code = codeOf(file);
    assert.equal(/\b(?:score|scores|weight|weights|weighted|ranking|rankScore)\b/i.test(code), false, `${file}: no score / weight field`);
    assert.equal(/\b(?:PS1|PS2|Brutalist|PSX|Survival|Early-PS2|profile|Profile)\b/.test(code), false, `${file}: no profile identifier`);
  }
  const suggestion = codeOf("geometry-candidate-suggestion.ts");
  assert.equal(/"(?:Conservative|Balanced|Aggressive)"/.test(suggestion), false, "the suggestion names no tier literal: the tier always comes from the caller or the ladder constant");
  assert.equal(/intent\s*(?:\?\?|\|\|)|requestedTier\s*(?:\?\?|\|\|)|input\.intent\s*=/.test(suggestion), false, "no hidden default intent or tier");
});

void test("DG4: the E version markers are provenance only -- no identity, recipe, hash or storage module references them", () => {
  const markers = /GEOMETRY_DISPOSITION_RULES_VERSION|GEOMETRY_CANDIDATE_DISPOSITION_VERSION|GEOMETRY_SELECTION_INTENT_VERSION|GEOMETRY_CANDIDATE_SUGGESTION_VERSION|rsp6g\.dispositionRules|rsp6g\.candidateDisposition\.|rsp6g\.geometrySelectionIntent|rsp6g\.candidateSuggestion/;
  const allowedBasenames = new Set([
    "index.ts",
    "geometry-candidate-disposition-vocabulary.ts",
    "geometry-candidate-disposition-types.ts",
    "geometry-candidate-disposition.ts",
    "geometry-candidate-suggestion-types.ts",
    "geometry-candidate-suggestion.ts",
    "geometry-candidate-disposition-adapter.ts",
    "geometry-candidate-ladder-disposition.ts",
  ]);
  const packagesRoot = fileURLToPath(new URL("../../", import.meta.url));
  const offenders: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      const full = join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) && !allowedBasenames.has(entry.name) && markers.test(readFileSync(full, "utf8"))) offenders.push(full);
    }
  };
  for (const name of readdirSync(packagesRoot)) {
    const sourceDirectory = join(packagesRoot, name, "src");
    if (existsSync(sourceDirectory)) walk(sourceDirectory);
  }
  assert.deepEqual(offenders, [], "an identity / recipe / storage / export module must not mention an E version marker");
});

void test("DG5: the E-owned function names avoid the identifiers the RSP-6G-C guard reserves", () => {
  // The reserved names are assembled from fragments so this file never contains one verbatim (the DV5 guard scans test files too).
  const reservedNames = [
    ["evaluate", "Candidate", "Disposition"],
    ["select", "Best", "Candidate"],
    ["recommend", "Candidate"],
    ["auto", "Choose", "Tier"],
    ["adopt", "Candidate"],
  ].map((parts) => parts.join(""));
  const reserved = new RegExp(`\\b(${reservedNames.join("|")})\\b`);
  for (const file of E_PURE_FILES) assert.equal(reserved.test(codeOf(file)), false, file);
  assert.equal(typeof evaluateGeometryCandidateDisposition, "function");
});

// ---------------------------------------------------------------------------
// DC: active catalog numbers, with the REAL D catalog and the REAL resolver (nothing in D moves)
// ---------------------------------------------------------------------------

const BOUNDS = { min: [0, 0, 0], max: [2, 3, 6] } as const;
const TIERS = ["Conservative", "Balanced", "Aggressive"] as const;

function resolveReal(role: "STATIC_PROP" | "ENVIRONMENT_MODULE" | "UNSPECIFIED", relevance: "CLOSE_VIEW" | "MID_VIEW" | "DISTANT" | "UNSPECIFIED", precisionLevel: "PRECISION_NONE" | "PRECISION_HIGH" | "PRECISION_MEDIUM" | "PRECISION_COARSE") {
  const outcome = resolveGeometryPolicy({ role, relevance, precisionLevel, preparedBounds: BOUNDS, preparedTriangleCount: 1000, attributePresence: { normal: true, texcoordSet0: true } }, GEOMETRY_POLICY_CATALOG_V1);
  assert.equal(outcome.kind, "RESOLVED");
  if (outcome.kind !== "RESOLVED") throw new Error("unreachable");
  return outcome.resolution;
}

function activeNumbers(resolution: ReturnType<typeof resolveReal>, tier: (typeof TIERS)[number] | null) {
  const outcome = selectActiveGeometryPolicyNumbers(GEOMETRY_POLICY_CATALOG_V1, resolution, { ladderTier: tier });
  assert.equal(outcome.kind, "SELECTED");
  if (outcome.kind !== "SELECTED") throw new Error("unreachable");
  return outcome.numbers;
}

void test("DC1: D is immutable for E -- the V1 catalog still holds 531 cells (453 CALIBRATED / 29 INSUFFICIENT_EVIDENCE / 24 NONE_WITH_EVIDENCE / 25 UNCHANGED_FROM_EXISTING_WITH_EVIDENCE)", () => {
  const records = listGeometryPolicyProvenance(GEOMETRY_POLICY_CATALOG_V1);
  assert.equal(records.length, 531);
  const count = (status: string) => records.filter((record) => record.status === status).length;
  assert.equal(count("CALIBRATED"), 453);
  assert.equal(count("INSUFFICIENT_EVIDENCE"), 29);
  assert.equal(count("NONE_WITH_EVIDENCE"), 24);
  assert.equal(count("UNCHANGED_FROM_EXISTING_WITH_EVIDENCE"), 25);
  assert.equal(GEOMETRY_POLICY_CATALOG_V1.catalogVersion, "rsp6g.geometryPolicyCatalog.v1");
});

void test("DC2: a STATIC_PROP / DISTANT slot has NO active insufficient number although its resolution carries the raster-edge cells that are INSUFFICIENT for other relevances", () => {
  for (const tier of TIERS) {
    const resolution = resolveReal("STATIC_PROP", "DISTANT", "PRECISION_COARSE");
    assert.ok(resolution.numbers.some((number) => number.status === "INSUFFICIENT_EVIDENCE"), "non-vacuity: the tier-agnostic resolution does carry INSUFFICIENT cells");
    const active = activeNumbers(resolution, tier);
    assert.deepEqual(active.filter((number) => number.status === "INSUFFICIENT_EVIDENCE"), [], `${tier}: the slot uses none of them`);
    assert.ok(active.length > 0 && active.length < resolution.numbers.length, "only the slot's own cells are active");
    for (const number of active) assert.ok(resolution.numbers.some((candidate) => candidate.parameterId === number.parameterId && candidate.status === number.status));
  }
});

void test("DC3: an ENVIRONMENT_MODULE slot carries EXACTLY its own tier's INSUFFICIENT material-boundary gate limit (never another tier's, never the raster edge of another relevance)", () => {
  const resolution = resolveReal("ENVIRONMENT_MODULE", "DISTANT", "PRECISION_COARSE");
  for (const tier of TIERS) {
    const insufficient = activeNumbers(resolution, tier).filter((number) => number.status === "INSUFFICIENT_EVIDENCE");
    assert.deepEqual(
      insufficient.map((number) => number.parameterId),
      [`rsp6g.geometry.gateLimit.MISSING_MATERIAL_BOUNDARY_EDGES.ENVIRONMENT_MODULE.${tier}.DISTANT`],
      tier,
    );
  }
});

void test("DC4: an UNSPECIFIED relevance slot carries the INSUFFICIENT UNSPECIFIED raster edge (D's honest 'not supplied' cell)", () => {
  const resolution = resolveReal("STATIC_PROP", "UNSPECIFIED", "PRECISION_MEDIUM");
  const insufficient = activeNumbers(resolution, "Balanced").filter((number) => number.status === "INSUFFICIENT_EVIDENCE").map((number) => number.parameterId);
  assert.ok(insufficient.includes("rsp6g.geometry.rasterEdge.UNSPECIFIED"), insufficient.join(", "));
});

void test("DC5: the selection never changes a status -- every active number carries exactly the catalog entry's own status (no INSUFFICIENT -> CALIBRATED upgrade), across every role / relevance / precision level / tier", () => {
  const statusById = new Map(listGeometryPolicyProvenance(GEOMETRY_POLICY_CATALOG_V1).map((record) => [record.parameterId, record.status] as const));
  for (const role of ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"] as const) {
    for (const relevance of ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"] as const) {
      for (const precisionLevel of ["PRECISION_NONE", "PRECISION_HIGH", "PRECISION_MEDIUM", "PRECISION_COARSE"] as const) {
        const resolution = resolveReal(role, relevance, precisionLevel);
        for (const tier of [...TIERS, null] as const) {
          for (const number of activeNumbers(resolution, tier)) {
            assert.equal(number.status, statusById.get(number.parameterId), number.parameterId);
          }
        }
      }
    }
  }
});

void test("DC6: end to end with the real catalog -- the same clean candidate is RECOMMENDABLE for STATIC_PROP / DISTANT and EVIDENCE_INSUFFICIENT (naming the parameter) for ENVIRONMENT_MODULE", () => {
  const catalogFacts = (role: "STATIC_PROP" | "ENVIRONMENT_MODULE") => {
    const resolution = resolveReal(role, "DISTANT", "PRECISION_COARSE");
    return { kind: "SUPPLIED", numbers: activeNumbers(resolution, "Balanced") } as const;
  };
  const prop = evaluate(input(generated({ catalog: catalogFacts("STATIC_PROP") })));
  assert.equal(prop.disposition, "RECOMMENDABLE");
  const environment = evaluate(input(generated({ catalog: catalogFacts("ENVIRONMENT_MODULE") })));
  assert.equal(environment.disposition, "EVIDENCE_INSUFFICIENT");
  assert.deepEqual([...environment.reasonCodes], ["CATALOG_EVIDENCE_INSUFFICIENT"]);
  assert.deepEqual(
    environment.sourceEvidence.filter((entry) => entry.source === "CATALOG_NUMBER"),
    [{ source: "CATALOG_NUMBER", code: "INSUFFICIENT_EVIDENCE", subject: "rsp6g.geometry.gateLimit.MISSING_MATERIAL_BOUNDARY_EDGES.ENVIRONMENT_MODULE.Balanced.DISTANT" }],
  );
});

void test("DC7: a resolution that disagrees with the catalog is an explicit mismatch outcome, never read as sufficient", () => {
  const resolution = resolveReal("STATIC_PROP", "DISTANT", "PRECISION_COARSE");
  const first = resolution.numbers[0];
  assert.ok(first !== undefined);
  const versionMismatch = selectActiveGeometryPolicyNumbers(GEOMETRY_POLICY_CATALOG_V1, { ...resolution, catalogVersion: "rsp6g.geometryPolicyCatalog.v0" as never }, { ladderTier: "Balanced" });
  assert.deepEqual(versionMismatch, { kind: "RESOLUTION_CATALOG_MISMATCH", code: "CATALOG_VERSION_MISMATCH", parameterId: null });
  const unknown = selectActiveGeometryPolicyNumbers(GEOMETRY_POLICY_CATALOG_V1, { ...resolution, numbers: [{ ...first, parameterId: "rsp6g.geometry.not.a.parameter" }] }, { ladderTier: "Balanced" });
  assert.deepEqual(unknown, { kind: "RESOLUTION_CATALOG_MISMATCH", code: "PARAMETER_UNKNOWN", parameterId: "rsp6g.geometry.not.a.parameter" });
  const upgraded = selectActiveGeometryPolicyNumbers(
    GEOMETRY_POLICY_CATALOG_V1,
    { ...resolution, numbers: [{ ...first, status: first.status === "CALIBRATED" ? "INSUFFICIENT_EVIDENCE" : "CALIBRATED" }] },
    { ladderTier: "Balanced" },
  );
  assert.deepEqual(upgraded, { kind: "RESOLUTION_CATALOG_MISMATCH", code: "STATUS_MISMATCH", parameterId: first.parameterId });
});
