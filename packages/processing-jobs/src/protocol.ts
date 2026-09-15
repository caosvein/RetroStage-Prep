/**
 * Host <-> worker wire protocol (RSP-2D).
 *
 * Deliberately small and DATA-ONLY: every message is a plain, JSON/
 * structured-clone-shaped record. No message ever carries a function, a
 * class instance, or executable code. Every message is validated with a
 * runtime type guard before it is trusted — a worker thread is treated as
 * an untrusted peer for protocol-shape purposes, even though it only ever
 * runs an internal, explicitly supplied module (see worker-runtime.ts).
 */

import { isProcessingJobId } from "./job-identity.ts";
import type { ProcessingJobId } from "./job-identity.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Host -> worker: the single message that starts a job's work. */
export interface WorkerStartMessage {
  readonly type: "processing-jobs/start";
  readonly jobId: ProcessingJobId;
  /** Already validated structured-clone-compatible by the host before spawn. */
  readonly payload: unknown;
}

export function isWorkerStartMessage(value: unknown): value is WorkerStartMessage {
  if (!isRecord(value)) {
    return false;
  }
  return value.type === "processing-jobs/start" && isProcessingJobId(value.jobId);
}

/** Worker -> host: a progress update for the job identified by `jobId`. */
export interface WorkerProgressMessage {
  readonly type: "processing-jobs/progress";
  readonly jobId: ProcessingJobId;
  readonly completed: number;
  readonly total: number;
  readonly phase?: string;
}

export function isWorkerProgressMessage(value: unknown): value is WorkerProgressMessage {
  if (!isRecord(value)) {
    return false;
  }
  if (value.type !== "processing-jobs/progress" || !isProcessingJobId(value.jobId)) {
    return false;
  }
  if (typeof value.completed !== "number" || !Number.isFinite(value.completed)) {
    return false;
  }
  if (typeof value.total !== "number" || !Number.isFinite(value.total)) {
    return false;
  }
  if (value.phase !== undefined && typeof value.phase !== "string") {
    return false;
  }
  return true;
}

/** Public, host-facing shape of a progress event (the wire discriminant is internal). */
export type ProcessingJobProgressEvent = Omit<WorkerProgressMessage, "type">;

/**
 * Worker -> host: the job's candidate/evidence result. This is NEVER
 * treated as canonical Prep state — see {@link ProcessingJobResultEnvelope}
 * in terminal-state.ts, which the runner wraps this in before exposing it.
 */
export interface WorkerResultMessage {
  readonly type: "processing-jobs/result";
  readonly jobId: ProcessingJobId;
  readonly result: unknown;
}

export function isWorkerResultMessage(value: unknown): value is WorkerResultMessage {
  if (!isRecord(value)) {
    return false;
  }
  return (
    value.type === "processing-jobs/result" && isProcessingJobId(value.jobId) && "result" in value
  );
}

/** Worker -> host: a structured, protocol-level failure report (not a thrown exception). */
export interface WorkerErrorMessage {
  readonly type: "processing-jobs/error";
  readonly jobId: ProcessingJobId;
  readonly code: string;
  readonly message: string;
}

export function isWorkerErrorMessage(value: unknown): value is WorkerErrorMessage {
  if (!isRecord(value)) {
    return false;
  }
  return (
    value.type === "processing-jobs/error" &&
    isProcessingJobId(value.jobId) &&
    typeof value.code === "string" &&
    typeof value.message === "string"
  );
}

export type WorkerToHostMessage = WorkerProgressMessage | WorkerResultMessage | WorkerErrorMessage;

/**
 * Validates that `value` is one of the known worker -> host message shapes.
 * Anything else (malformed, unrecognized, or otherwise not protocol-shaped)
 * must be safely ignored by the host rather than trusted.
 */
export function isWorkerToHostMessage(value: unknown): value is WorkerToHostMessage {
  return isWorkerProgressMessage(value) || isWorkerResultMessage(value) || isWorkerErrorMessage(value);
}
