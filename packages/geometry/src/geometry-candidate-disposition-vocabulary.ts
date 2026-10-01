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
 * Version marker reserved for the disposition RULE SET that RSP-6G-E will
 * implement. In RSP-6G-C it names only the vocabulary contract: the closed
 * disposition set, the closed reason-code set, and the rule that the two
 * are disjoint from gate statuses. It does not version any behavior (there
 * is none yet).
 */
export const GEOMETRY_DISPOSITION_RULES_VERSION = "rsp6g.dispositionRules.v1" as const;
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
  "NO_GATE_CONSTRAINTS_CONFIGURED",
  "INCOMPLETE_GATE_COVERAGE",
  "NO_PRESERVATION_EVALUATION",
  "PREPARED_BASIS_MISMATCH",
] as const;
export type GeometryCandidateDispositionReasonCode = (typeof GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES)[number];
export function isGeometryCandidateDispositionReasonCode(value: unknown): value is GeometryCandidateDispositionReasonCode {
  return typeof value === "string" && (GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES as readonly string[]).includes(value);
}
