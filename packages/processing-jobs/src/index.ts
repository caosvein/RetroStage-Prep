/**
 * `@retrostage-prep/processing-jobs` — public package exports (RSP-2D).
 *
 * Bounded single-job worker_threads execution foundation. See
 * docs/security/RSP-2D_BOUNDED_PROCESSING_JOBS_BASELINE.md and Source 03's
 * `processing-jobs` ownership boundary
 * (governance/frozen/rsp-1-v9-freeze1/03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md)
 * for this package's canonical scope. This package owns execution only —
 * it never mutates canonical project/domain state.
 */

export { createProcessingJobId, isProcessingJobId } from "./job-identity.ts";
export type { ProcessingJobId } from "./job-identity.ts";

export {
  isWorkerStartMessage,
  isWorkerProgressMessage,
  isWorkerResultMessage,
  isWorkerErrorMessage,
  isWorkerToHostMessage,
} from "./protocol.ts";
export type {
  WorkerStartMessage,
  WorkerProgressMessage,
  WorkerResultMessage,
  WorkerErrorMessage,
  WorkerToHostMessage,
  ProcessingJobProgressEvent,
} from "./protocol.ts";

export { PROCESSING_JOB_TERMINAL_STATES, isProcessingJobTerminalState } from "./terminal-state.ts";
export type {
  ProcessingJobTerminalState,
  ProcessingJobFailureInfo,
  ProcessingJobResultEnvelope,
  ProcessingJobOutcome,
} from "./terminal-state.ts";

export { validateResourceBudget, mapResourceBudgetToWorkerOptions } from "./resource-budget.ts";
export type {
  ProcessingJobResourceBudget,
  ResourceBudgetValidationResult,
} from "./resource-budget.ts";

export { checkPayloadCloneable } from "./payload.ts";
export type { PayloadCloneCheckResult } from "./payload.ts";

export { runProcessingWorker } from "./worker-runtime.ts";
export type {
  ProcessingWorkerContext,
  ProcessingWorkerHandler,
  ProcessingWorkerProgressInput,
} from "./worker-runtime.ts";

export { ProcessingJobRunner, ProcessingJobSlotBusyError } from "./runner.ts";
export type { StartProcessingJobOptions, ProcessingJobHandle } from "./runner.ts";

export {
  createTrustedWorkerEntrypoints,
  validateTrustedWorkerEntrypointUrl,
} from "./trusted-worker-entrypoints.ts";
export type {
  TrustedWorkerEntrypoints,
  TrustedWorkerEntrypointValidationResult,
} from "./trusted-worker-entrypoints.ts";

// RSP-5: the narrow, second process-isolated backend -- see
// process-runner.ts's own doc comment for why it exists alongside (never
// in place of) the worker_threads runner above.
export { isPositiveFiniteNumber } from "./resource-budget.ts";

export {
  DEFAULT_KILL_GRACE_PERIOD_MS,
  mapProcessResourceBudgetToExecArgv,
  validateProcessResourceBudget,
} from "./process-resource-budget.ts";
export type {
  ProcessIsolatedJobResourceBudget,
  ProcessResourceBudgetValidationResult,
} from "./process-resource-budget.ts";

export { runProcessingChildProcess } from "./process-runtime.ts";
export type {
  ProcessingChildContext,
  ProcessingChildHandler,
  ProcessingChildProgressInput,
} from "./process-runtime.ts";

export { ProcessIsolatedJobRunner, ProcessIsolatedJobSlotBusyError } from "./process-runner.ts";
export type { StartProcessIsolatedJobOptions, ProcessIsolatedJobHandle } from "./process-runner.ts";
