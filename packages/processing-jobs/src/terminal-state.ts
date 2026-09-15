/**
 * Terminal job states and the outcome/result contract (RSP-2D).
 *
 * A worker's terminal result is CANDIDATE/EVIDENCE DATA ONLY. Reaching
 * `SUCCEEDED` never implies canonical Prep mutation, variant adoption,
 * prepared-output adoption, cache adoption, or project persistence — this
 * package does not own those decisions. {@link ProcessingJobResultEnvelope}
 * exists specifically to make that separation visible in the API shape:
 * every successful outcome's payload is wrapped in it, so a caller cannot
 * reach the raw worker result without going through a field that is
 * explicitly named and documented as non-canonical.
 */

import type { ProcessingJobId } from "./job-identity.ts";

const PROCESSING_JOB_TERMINAL_STATE_VALUES = [
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
  "TIMED_OUT",
] as const;

export type ProcessingJobTerminalState = (typeof PROCESSING_JOB_TERMINAL_STATE_VALUES)[number];

export const PROCESSING_JOB_TERMINAL_STATES: readonly ProcessingJobTerminalState[] =
  PROCESSING_JOB_TERMINAL_STATE_VALUES;

export function isProcessingJobTerminalState(
  value: unknown,
): value is ProcessingJobTerminalState {
  return (
    typeof value === "string" &&
    (PROCESSING_JOB_TERMINAL_STATE_VALUES as readonly string[]).includes(value)
  );
}

/** A small, serializable failure record — deliberately data-only, no stack traces. */
export interface ProcessingJobFailureInfo {
  readonly code: string;
  readonly message: string;
}

/**
 * Wraps a worker's raw result so the API shape itself signals
 * "candidate/evidence, not canonical state". Callers must explicitly read
 * `.value` to reach the underlying data; there is no path that hands back
 * a bare, unwrapped result for a successful job.
 */
export interface ProcessingJobResultEnvelope<TResult> {
  readonly kind: "candidate-evidence";
  readonly value: TResult;
}

export type ProcessingJobOutcome<TResult> =
  | {
      readonly state: "SUCCEEDED";
      readonly jobId: ProcessingJobId;
      readonly result: ProcessingJobResultEnvelope<TResult>;
    }
  | {
      readonly state: "FAILED";
      readonly jobId: ProcessingJobId;
      readonly failure: ProcessingJobFailureInfo;
    }
  | {
      readonly state: "CANCELLED";
      readonly jobId: ProcessingJobId;
    }
  | {
      readonly state: "TIMED_OUT";
      readonly jobId: ProcessingJobId;
      readonly timeoutMs: number;
    };
