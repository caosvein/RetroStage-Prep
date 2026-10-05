/**
 * RSP-6G-C (H): the candidate DISPOSITION vocabulary -- closed constants,
 * types and guards only.
 *
 * WHAT THIS IS NOT. There is no disposition evaluator here, no mapping from
 * a gate status / integrity result / preservation evidence to a disposition,
 * no ranking of candidates, no recommendation and no adoption. RSP-6G-E owns
 * the evaluator that will ASSIGN these values; RSP-6G-C only reserves the
 * closed names and identities so that later work (and the harness's
 * evidence) cannot drift on spelling, and so that a DISPOSITION can never be
 * confused with a preservation-gate STATUS.
 *
 * DISJOINT FROM GATE STATUS. `GeometryPreservationGateStatus`
 * (`READY`, `READY_WITH_WARNINGS`, `REVIEW_REQUIRED`, `UNSAFE_TO_AUTO_TRANSLATE`,
 * `BLOCKED`) answers "what did the preservation gate conclude for one
 * evaluated candidate". A disposition answers "what is the standing of the
 * candidate slot as a whole" -- including slots that were never evaluated,
 * never generated, or need no reduction at all. The two vocabularies share
 * no value; a mechanical test in this package fails if they ever do.
 *
 * Every member is a plain string; nothing here carries behavior.
 */

/** Version marker of the disposition VOCABULARY (the closed set of dispositions below). Provenance/evidence only -- never `ToolchainIdentity` or `RecipeHash` material. */
export const GEOMETRY_CANDIDATE_DISPOSITION_VERSION = "rsp6g.candidateDisposition.v1" as const;
export type GeometryCandidateDispositionVersion = typeof GEOMETRY_CANDIDATE_DISPOSITION_VERSION;

/**
 * Version marker of the disposition RULE SET.
 *
 * `rsp6g.dispositionRules.v1` (RSP-6G-C) named only the vocabulary contract
 * (the closed disposition set, the closed reason-code set, and the rule that
 * they are disjoint from gate statuses); it versioned no behavior.
 *
 * `rsp6g.dispositionRules.v2` (RSP-6G-E) is the first version that versions
 * BEHAVIOR: the pure evaluator in `geometry-candidate-disposition.ts` and its
 * fixed precedence, reason-code groups and required-coverage comparison. It is
 * bumped exactly once for RSP-6G-E. Provenance/evidence only -- never
 * `ToolchainIdentity`, `RecipeHash` or `LogicalOutputIdentity` material.
 */
export const GEOMETRY_DISPOSITION_RULES_VERSION = "rsp6g.dispositionRules.v2" as const;
export type GeometryDispositionRulesVersion = typeof GEOMETRY_DISPOSITION_RULES_VERSION;

/**
 * The closed candidate-disposition set, in canonical order.
 *
 *  - `NOT_EVALUATED`: no evaluation standing exists for the slot (the slot was
 *    not run, or its evaluation could not be bound to the intended basis).
 *  - `NO_REDUCTION_NEEDED`: the exact prepared topology already satisfies the
 *    resolved target; no topology reduction was (or should be) attempted.
 *  - `CANDIDATE_ABSENT`: a candidate was requested but none was generated.
 *  - `INTEGRITY_REJECTED`: the candidate failed final-integrity validation.
 *  - `PRESERVATION_REJECTED`: the preservation evidence rejects the candidate.
 *  - `EVIDENCE_INSUFFICIENT`: required evidence is missing or unmeasured.
 *  - `NEEDS_HUMAN_REVIEW`: the evidence calls for human review.
 *  - `RECOMMENDABLE`: the candidate passes every required check. This is a
 *    vocabulary word only; nothing in RSP-6G-C recommends or adopts anything.
 */
export const GEOMETRY_CANDIDATE_DISPOSITIONS = [
  "NOT_EVALUATED",
  "NO_REDUCTION_NEEDED",
  "CANDIDATE_ABSENT",
  "INTEGRITY_REJECTED",
  "PRESERVATION_REJECTED",
  "EVIDENCE_INSUFFICIENT",
  "NEEDS_HUMAN_REVIEW",
  "RECOMMENDABLE",
] as const;
export type GeometryCandidateDisposition = (typeof GEOMETRY_CANDIDATE_DISPOSITIONS)[number];
export function isGeometryCandidateDisposition(value: unknown): value is GeometryCandidateDisposition {
  return typeof value === "string" && (GEOMETRY_CANDIDATE_DISPOSITIONS as readonly string[]).includes(value);
}

/**
 * The closed reason-code set reserved at RSP-6G-C. These are the minimum
 * codes the mechanics in this milestone need to name; RSP-6G-E may extend
 * the set only under a new `GEOMETRY_DISPOSITION_RULES_VERSION`.
 *
 *  - `NO_GATE_CONSTRAINTS_CONFIGURED`: the evaluated gate policy configured no
 *    constraint at all, so a READY status carries no information.
 *  - `INCOMPLETE_GATE_COVERAGE`: required gate kinds were not configured or
 *    not measured (see `gateCoverage`).
 *  - `NO_PRESERVATION_EVALUATION`: no preservation evaluation exists for the
 *    candidate.
 *  - `PREPARED_BASIS_MISMATCH`: the exact prepared topology the candidate
 *    worker observed differs from the basis the target was resolved against
 *    (DF-1); the slot is terminal, never retried or clamped.
 */
export const GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES = [
  // --- reserved at RSP-6G-C (v1), unchanged and in their original order ---
  "NO_GATE_CONSTRAINTS_CONFIGURED",
  "INCOMPLETE_GATE_COVERAGE",
  "NO_PRESERVATION_EVALUATION",
  "PREPARED_BASIS_MISMATCH",
  // --- RSP-6G-E (rules v2): a small set of E-owned HIGH-LEVEL codes. Upstream machine codes (a job state, a gate
  // diagnostic code, an admission reason, a tangent/attribute outcome kind) are NOT mirrored here: they travel as
  // structured `sourceEvidence`. None of these equals a disposition value or a gate status (a mechanical test pins it). ---
  /** Execution/existence: the slot has no evaluation standing for a reason other than a basis mismatch (job not run, failed, cancelled, timed out, ...). */
  "EXECUTION_NOT_EVALUATED",
  /** Execution/existence: a candidate was requested but no usable final candidate exists. */
  "CANDIDATE_NOT_GENERATED",
  /** Integrity: a required, structured integrity condition is unsatisfied (for example a required tangent repair). */
  "CANDIDATE_INTEGRITY_UNSATISFIED",
  /** Coverage: a configured gate kind could not be measured (`UNAVAILABLE` or `SKIPPED_RESOURCE_LIMIT`). */
  "REQUIRED_EVIDENCE_UNMEASURED",
  /** Calibration: an active catalog number has no sufficient calibration evidence. */
  "CATALOG_EVIDENCE_INSUFFICIENT",
  /** Preservation: a measured, configured constraint was violated with a rejecting (`BLOCKED` / `UNSAFE_TO_AUTO_TRANSLATE`) disposition. */
  "PRESERVATION_CONSTRAINT_VIOLATED",
  /** Review: a measured, configured constraint was violated with a review-class disposition. */
  "PRESERVATION_REVIEW_REQUIRED",
  /** Warning: a measured, configured constraint was violated with a warn-level disposition (the candidate stays offerable with the warnings kept). */
  "GATE_WARNINGS_PRESENT",
  /** Review: position quantization is active and the mesh-local scale-risk evidence requires review (`rsp6g.meshLocalPrecisionScaleEvidence.v1`). */
  "MESH_LOCAL_PRECISION_SCALE_REVIEW_REQUIRED",
  /** Review: an active catalog number carries the calibration status `REVIEW_REQUIRED` (the V1 catalog holds none; the closed status set is still handled exhaustively). */
  "CATALOG_NUMBER_REVIEW_REQUIRED",
  /** Admission: the source was admitted for REDUCED evidence only (`PROCESS_REDUCED_EVIDENCE`). */
  "REDUCED_EVIDENCE_ADMISSION",
  /** Admission: whole-source processing was deferred to a subset (`DEFER_TO_SUBSET`); no subset is chosen here. */
  "FULL_SOURCE_DEFERRED_TO_SUBSET",
  /** Admission: whole-source admission was rejected (`REJECT_WITH_DIAGNOSTIC`); nothing is retried. */
  "FULL_SOURCE_ADMISSION_REJECTED",
] as const;
export type GeometryCandidateDispositionReasonCode = (typeof GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES)[number];
export function isGeometryCandidateDispositionReasonCode(value: unknown): value is GeometryCandidateDispositionReasonCode {
  return typeof value === "string" && (GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES as readonly string[]).includes(value);
}
