/**
 * Worker-result adoption safety (RSP-2F, Source 17 SS8/SS18, Source 14).
 *
 * "Worker completion" and "canonical adoption" are different things. This
 * module makes that rule explicit and mechanical: no terminal worker
 * outcome represented here can ever directly produce
 * ADOPTED_PREPARED_OUTPUT. Canonical adoption belongs to future
 * project-domain logic (RSP-3+).
 *
 * The four terminal outcomes below are intentionally the same vocabulary
 * as `packages/processing-jobs`'s `ProcessingJobTerminalState`
 * (SUCCEEDED/FAILED/CANCELLED/TIMED_OUT) so this package's adoption policy
 * stays aligned with current RSP-2D runner behavior -- but this module
 * defines its own local type rather than importing processing-jobs, to
 * avoid creating package-to-package runtime coupling in this slice (see
 * `index.ts`'s boundary notes).
 */

const WORKER_TERMINAL_OUTCOME_VALUES = ["SUCCEEDED", "FAILED", "CANCELLED", "TIMED_OUT"] as const;

export type WorkerTerminalOutcome = (typeof WORKER_TERMINAL_OUTCOME_VALUES)[number];

export const WORKER_TERMINAL_OUTCOMES: readonly WorkerTerminalOutcome[] = WORKER_TERMINAL_OUTCOME_VALUES;

export function isWorkerTerminalOutcome(value: unknown): value is WorkerTerminalOutcome {
  return typeof value === "string" && (WORKER_TERMINAL_OUTCOME_VALUES as readonly string[]).includes(value);
}

const CANDIDATE_ADOPTION_STATUS_VALUES = ["CANDIDATE_REVIEW_REQUIRED", "UNADOPTED"] as const;

/**
 * What a terminal worker outcome may ever imply about adoption.
 * `CANDIDATE_REVIEW_REQUIRED` is the ONLY status a worker result can reach
 * through this package -- never `"ADOPTED"` or equivalent. Actual adoption
 * is a distinct future project-domain command.
 */
export type CandidateAdoptionStatus = (typeof CANDIDATE_ADOPTION_STATUS_VALUES)[number];

export const CANDIDATE_ADOPTION_STATUSES: readonly CandidateAdoptionStatus[] =
  CANDIDATE_ADOPTION_STATUS_VALUES;

/**
 * Resolves what a terminal worker outcome implies for adoption. SUCCEEDED
 * -> CANDIDATE_REVIEW_REQUIRED (may proceed to later validated domain
 * review; NOT automatically adopted). FAILED/CANCELLED/TIMED_OUT ->
 * UNADOPTED (partial output must remain unadopted).
 */
export function resolveCandidateAdoptionStatus(
  outcome: WorkerTerminalOutcome,
): CandidateAdoptionStatus {
  return outcome === "SUCCEEDED" ? "CANDIDATE_REVIEW_REQUIRED" : "UNADOPTED";
}
