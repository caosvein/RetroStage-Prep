/**
 * RSP-6G-E (Layer 1): the plain-data contracts of the pure CANDIDATE DISPOSITION evaluator.
 *
 * A disposition answers ONE question about ONE candidate slot: "what is the safety/evidence standing of THIS
 * slot?" It never chooses another candidate, never ranks, never recommends in the sense of adopting, and
 * never touches the canonical project. The closed vocabulary (`rsp6g.candidateDisposition.v1`) lives in
 * `geometry-candidate-disposition-vocabulary.ts` and is not extended here.
 *
 * INPUT = FACTS, NOT RUNTIME OBJECTS. This package must not import the intake job/worker objects, so the
 * evaluator consumes plain facts that a thin intake adapter projects from the real runtime unions
 * (`GeometryCandidateJobOutcome`, the static/precision/attribute/tangent/preservation outcomes, the D
 * admission decision, the D catalog number references, the scale-risk evidence). Upstream machine codes
 * (a job state, a stage outcome kind, a gate diagnostic code, an admission reason) are carried as
 * `sourceCode` strings -- validated as machine codes, never parsed from free text, never mirrored as
 * E-owned reason codes.
 *
 * EVERY FIELD IS EXPLICIT. There is no hidden default: "no admission policy consulted", "no catalog
 * evidence supplied" and "no information-budget context" are each an explicit variant, never an absent
 * field read as "fine".
 *
 * OUTPUT = PLAIN, SERIALIZABLE, DETERMINISTIC. Reason codes, source evidence and coverage lists are in a
 * canonical order that never depends on input object/array order.
 */
import type { GeometryCandidateDisposition, GeometryCandidateDispositionReasonCode } from "./geometry-candidate-disposition-vocabulary.ts";
import type { GeometryCandidateDispositionVersion, GeometryDispositionRulesVersion } from "./geometry-candidate-disposition-vocabulary.ts";
import type { GeometryInformationBudgetMissingEvidenceKind } from "./geometry-information-budget.ts";
import type { GeometryPolicyCalibrationStatus } from "./geometry-policy-types.ts";
import type { GeometryMeshLocalPrecisionScaleEvidence } from "./geometry-precision-scale-risk.ts";
import type { GeometryPreservationGateCoverageKind } from "./geometry-preservation-gate-coverage.ts";
import type { GeometryCandidatePreservationEvaluation } from "./geometry-preservation-types.ts";

// ---------------------------------------------------------------------------
// admission context
// ---------------------------------------------------------------------------

/**
 * The outcome of the heavy-source admission policy (`rsp6g.heavySourceAdmission.v1`) as consumed here, plus the
 * explicit `NOT_CONSULTED` (no admission policy was consulted for this slot: no restriction is asserted AND none is
 * implied). Admission names are CONTEXT: they are never turned into dispositions by name.
 */
export const GEOMETRY_DISPOSITION_ADMISSION_OUTCOMES = ["NOT_CONSULTED", "PROCESS", "PROCESS_REDUCED_EVIDENCE", "DEFER_TO_SUBSET", "REJECT_WITH_DIAGNOSTIC"] as const;
export type GeometryDispositionAdmissionOutcome = (typeof GEOMETRY_DISPOSITION_ADMISSION_OUTCOMES)[number];

export interface GeometryDispositionAdmissionFacts {
  readonly outcome: GeometryDispositionAdmissionOutcome;
  /** The admission policy's own machine reason codes, preserved verbatim as structured evidence (canonicalized: unique and sorted). */
  readonly reasonCodes: readonly string[];
}

// ---------------------------------------------------------------------------
// execution / existence
// ---------------------------------------------------------------------------

/** Which stage an upstream machine code came from. Closed; used only to group structured evidence. */
export const GEOMETRY_DISPOSITION_EXECUTION_STAGES = [
  "SLOT",
  "JOB",
  "RESOLUTION",
  "TOPOLOGY",
  "PRECISION_ONLY_TOPOLOGY",
  "PRECISION",
  "ATTRIBUTE",
] as const;
export type GeometryDispositionExecutionStage = (typeof GEOMETRY_DISPOSITION_EXECUTION_STAGES)[number];

/** The state in which a slot has no evaluation standing at all (it was not run, or it could not be bound to the intended basis). */
export interface GeometryCandidateNotEvaluatedFact {
  readonly kind: "NOT_EVALUATED";
  /** `PREPARED_BASIS_MISMATCH` is its own cause (DF-1, terminal, never retried or clamped); every other not-run state is `EXECUTION_STATE`. */
  readonly cause: "PREPARED_BASIS_MISMATCH" | "EXECUTION_STATE";
  readonly stage: GeometryDispositionExecutionStage;
  /** The upstream machine code (a job state name, a stage outcome kind, ...). */
  readonly sourceCode: string;
}

/**
 * The exact DF-1 resolution said no topology reduction is needed AND no transform (no precision) was requested, so no
 * candidate was generated and none was needed. `sourceCode` is the DF-1 `GeometryNoReductionNeededReason`.
 */
export interface GeometryCandidateNoTransformFact {
  readonly kind: "NO_TRANSFORM_RESOLVED";
  readonly sourceCode: string;
}

/** A candidate was requested, ran to a terminal state, and no usable final candidate exists. */
export interface GeometryCandidateAbsentFact {
  readonly kind: "CANDIDATE_ABSENT";
  readonly stage: GeometryDispositionExecutionStage;
  readonly sourceCode: string;
}

// ---------------------------------------------------------------------------
// facts about a GENERATED final candidate
// ---------------------------------------------------------------------------

export const GEOMETRY_DISPOSITION_INTEGRITY_STANDINGS = ["SATISFIED", "UNSATISFIED"] as const;
export type GeometryDispositionIntegrityStanding = (typeof GEOMETRY_DISPOSITION_INTEGRITY_STANDINGS)[number];

/** Which already-structured integrity evidence a condition comes from. Closed. No second integrity algorithm exists: these are the existing stage outcomes, classified by the adapter. */
export const GEOMETRY_DISPOSITION_INTEGRITY_STAGES = ["TANGENT_REPAIR", "CANDIDATE_VALIDATION"] as const;
export type GeometryDispositionIntegrityStage = (typeof GEOMETRY_DISPOSITION_INTEGRITY_STAGES)[number];

export interface GeometryDispositionIntegrityCondition {
  readonly stage: GeometryDispositionIntegrityStage;
  readonly standing: GeometryDispositionIntegrityStanding;
  /** The upstream outcome kind (for example `REGENERATED`, `VERTEX_DOMAIN_SPLIT_REQUIRED`). */
  readonly sourceCode: string;
}

/** The slice of a preservation evaluation the disposition reads. Nothing is recomputed from it, and no `message` is ever read. */
export type GeometryDispositionGateFacts = Pick<GeometryCandidatePreservationEvaluation, "overallStatus" | "diagnostics" | "gateCoverage">;

export type GeometryDispositionPreservationFacts =
  /** No usable preservation evaluation exists: it was never produced, or its outcome was `INVALID_REQUEST` / `RESOURCE_LIMIT`. Never inferred from a tier, a triangle count, a hash or simplifier success. */
  | { readonly kind: "NO_EVALUATION"; readonly sourceCode: string }
  | { readonly kind: "EVALUATED"; readonly gate: GeometryDispositionGateFacts };

/** The scale-risk slice the disposition reads (`rsp6g.meshLocalPrecisionScaleEvidence.v1`). */
export type GeometryDispositionScaleRiskEvidence = Pick<GeometryMeshLocalPrecisionScaleEvidence, "evidenceVersion" | "status" | "positionPrecisionRequested"> & {
  readonly diagnostics: readonly { readonly code: string; readonly reasons: readonly string[] }[];
};

export type GeometryDispositionScaleRiskFacts =
  /** Position quantization is not requested: there is no mesh-local position step whose scale could matter. */
  | { readonly kind: "NOT_APPLICABLE" }
  /** Position quantization IS requested and no scale evidence was supplied: nothing is known, nothing is guessed (read as review-required, never as safe). */
  | { readonly kind: "NOT_SUPPLIED" }
  | { readonly kind: "EVIDENCE"; readonly evidence: GeometryDispositionScaleRiskEvidence };

/** One catalog number reference ACTIVE for this slot (see `selectActiveGeometryPolicyNumbers`). Only `parameterId` and `status` are read. */
export interface GeometryDispositionCatalogNumberFact {
  readonly parameterId: string;
  readonly status: GeometryPolicyCalibrationStatus;
}

export type GeometryDispositionCatalogFacts =
  /** The numbers were not resolved from the governed catalog (for example a hand-built recipe); no catalog standing is asserted either way. */
  | { readonly kind: "NOT_SUPPLIED" }
  | { readonly kind: "SUPPLIED"; readonly numbers: readonly GeometryDispositionCatalogNumberFact[] };

/** Information-budget context: RECORDED, never a rejection and never a requirement. A NOT_MEASURED channel is never zero-filled. */
export type GeometryDispositionInformationBudgetFacts =
  | { readonly kind: "NOT_SUPPLIED" }
  | { readonly kind: "SUPPLIED"; readonly missingEvidence: readonly GeometryInformationBudgetMissingEvidenceKind[] };

export interface GeometryCandidateGeneratedFact {
  readonly kind: "CANDIDATE_GENERATED";
  /** `SIMPLIFICATION`: a Stage-30 candidate (optionally with Stage 40 on top). `PRECISION_ONLY`: a DI-1 precision-only candidate over the unreduced prepared topology. Both are real candidates and are evaluated identically. */
  readonly origin: "SIMPLIFICATION" | "PRECISION_ONLY";
  readonly integrity: readonly GeometryDispositionIntegrityCondition[];
  readonly preservation: GeometryDispositionPreservationFacts;
  /** Whether POSITION quantization is active for this candidate (drives scale-risk applicability). */
  readonly positionQuantizationRequested: boolean;
  /** Which attribute channels the candidate quantizes (drives the REQUIRED gate coverage kinds). */
  readonly attributeQuantizationRequested: { readonly normal: boolean; readonly texcoord: boolean };
  readonly scaleRisk: GeometryDispositionScaleRiskFacts;
  readonly catalog: GeometryDispositionCatalogFacts;
  readonly informationBudget: GeometryDispositionInformationBudgetFacts;
}

export type GeometryCandidateExecutionFact =
  | GeometryCandidateNotEvaluatedFact
  | GeometryCandidateNoTransformFact
  | GeometryCandidateAbsentFact
  | GeometryCandidateGeneratedFact;

export interface GeometryCandidateDispositionInput {
  readonly admission: GeometryDispositionAdmissionFacts;
  readonly execution: GeometryCandidateExecutionFact;
}

// ---------------------------------------------------------------------------
// output
// ---------------------------------------------------------------------------

/** Where a piece of structured source evidence comes from, in the canonical order evidence is listed in. */
export const GEOMETRY_DISPOSITION_EVIDENCE_SOURCES = [
  "ADMISSION_OUTCOME",
  "ADMISSION_REASON",
  "EXECUTION",
  "RESOLUTION",
  "INTEGRITY",
  "PRESERVATION_EVALUATION",
  "GATE_DIAGNOSTIC",
  "GATE_COVERAGE",
  "CATALOG_NUMBER",
  "SCALE_RISK",
  "INFORMATION_BUDGET",
] as const;
export type GeometryDispositionEvidenceSource = (typeof GEOMETRY_DISPOSITION_EVIDENCE_SOURCES)[number];

/** One piece of structured upstream evidence. Machine codes only: `code` is an upstream code and `subject` is a coverage kind, a gate disposition, a parameter id or a stage -- never prose. */
export interface GeometryDispositionSourceEvidence {
  readonly source: GeometryDispositionEvidenceSource;
  readonly code: string;
  readonly subject?: string;
}

export interface GeometryCandidateDispositionEvaluation {
  readonly candidateDispositionVersion: GeometryCandidateDispositionVersion;
  readonly dispositionRulesVersion: GeometryDispositionRulesVersion;
  /** Exactly ONE disposition, chosen by the fixed precedence. */
  readonly disposition: GeometryCandidateDisposition;
  /** EVERY applicable reason, in canonical group order (execution, integrity, preservation rejection, evidence insufficiency, calibration insufficiency, review/context, warnings). */
  readonly reasonCodes: readonly GeometryCandidateDispositionReasonCode[];
  readonly sourceEvidence: readonly GeometryDispositionSourceEvidence[];
  /** The gate kinds the candidate's tier REQUIRES (from C's required-coverage helper), canonical order; empty when no candidate was generated. */
  readonly requiredCoverageKinds: readonly GeometryPreservationGateCoverageKind[];
  /** Required kinds the evaluated gate policy did not configure, canonical order (all of them for an empty policy). */
  readonly missingCoverageKinds: readonly GeometryPreservationGateCoverageKind[];
  /** Configured kinds whose evidence was `UNAVAILABLE` or `SKIPPED_RESOURCE_LIMIT`, canonical order. */
  readonly unmeasuredCoverageKinds: readonly GeometryPreservationGateCoverageKind[];
  /** The gate diagnostic codes that were measured WARN-level violations, in the gate's own fixed order. */
  readonly warningCodes: readonly string[];
}

/** Why an input could not be evaluated. Closed, structured; never free text. */
export const GEOMETRY_DISPOSITION_INVALID_INPUT_CODES = [
  "INPUT_NOT_AN_OBJECT",
  "INVALID_ADMISSION",
  "UNKNOWN_EXECUTION_KIND",
  "INVALID_MACHINE_CODE",
  "UNKNOWN_EXECUTION_STAGE",
  "ADMISSION_EXECUTION_CONTRADICTION",
  "INVALID_EXECUTION_FACTS",
  "INVALID_GENERATED_FACTS",
  "UNKNOWN_INTEGRITY_STANDING",
  "UNKNOWN_INTEGRITY_STAGE",
  "UNKNOWN_PRESERVATION_KIND",
  "UNKNOWN_GATE_STATUS",
  "UNKNOWN_GATE_DIAGNOSTIC_CODE",
  "UNKNOWN_GATE_DISPOSITION",
  "GATE_STATUS_DIAGNOSTICS_CONTRADICTION",
  "UNKNOWN_COVERAGE_KIND",
  "GATE_COVERAGE_INCONSISTENT",
  "SCALE_RISK_CONTRADICTION",
  "INVALID_SCALE_RISK",
  "INVALID_CATALOG_FACTS",
  "UNKNOWN_CATALOG_STATUS",
  "INVALID_INFORMATION_BUDGET_FACTS",
] as const;
export type GeometryDispositionInvalidInputCode = (typeof GEOMETRY_DISPOSITION_INVALID_INPUT_CODES)[number];

export type GeometryCandidateDispositionOutcome =
  | { readonly kind: "EVALUATED"; readonly evaluation: GeometryCandidateDispositionEvaluation }
  /** Invalid or contradictory input. NOT a fabricated disposition (and never `INTEGRITY_REJECTED`); `path` is a structured location (for example `execution.preservation.gate.diagnostics[2].code`). */
  | { readonly kind: "INVALID_INPUT"; readonly code: GeometryDispositionInvalidInputCode; readonly path: string };
