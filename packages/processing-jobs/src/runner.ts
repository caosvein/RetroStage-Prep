/**
 * Single-active-job worker runner (RSP-2D, corrected under RSP-2D-CORR1;
 * trusted-entrypoint lookup hardened under RSP-2D-CORR2).
 *
 * Implements the AT MOST ONE PHYSICALLY LIVE PROCESSING WORKER invariant
 * required by Source 03's `processing-jobs` ownership boundary: there is
 * no hidden queue, and — as of CORR1 — the active-job slot is not reused,
 * and the job's public `outcome` does not resolve, until the previous
 * Worker thread has ACTUALLY exited. A second `startJob()` call while a
 * job is active (including while a prior job's Worker is merely in the
 * process of being terminated) throws {@link ProcessingJobSlotBusyError}
 * synchronously and deterministically. It never silently queues and never
 * runs two Worker threads concurrently.
 *
 * CORR1 separates two distinct moments that RSP-2D's first implementation
 * conflated:
 *   - TERMINAL OUTCOME SELECTED: the first cause (result, worker error,
 *     unexpected exit, timeout, or cancellation) that decides *what* the
 *     job's outcome will be. Selection is exactly-once and synchronous; it
 *     clears the timeout and, if the Worker has not already exited,
 *     initiates `worker.terminate()`.
 *   - WORKER PHYSICALLY EXITED / FINALIZATION COMPLETE: the Worker's own
 *     `"exit"` event, the only authoritative signal that the Worker thread
 *     has actually stopped. Only once this has happened does the runner
 *     release the active-job slot, resolve the public `outcome`, and
 *     remove its listeners.
 *
 * A worker module is never selected by raw, per-job URL. `startJob()`
 * selects an already-registered entry from this runner's trusted
 * entrypoint collection, built once by trusted host code via
 * `createTrustedWorkerEntrypoints()` (see trusted-worker-entrypoints.ts) —
 * job payload/input can never name arbitrary executable code. The lookup
 * itself is own-property-safe (RSP-2D-CORR2): an inherited
 * `Object.prototype` name can never be treated as a registered entrypoint,
 * and the URL actually used to construct the Worker is always freshly
 * reconstructed from an immutable canonical string, never a caller-owned
 * `URL` object.
 *
 * Uses `node:worker_threads` directly (no Piscina — see
 * docs/security/RSP-2D_BOUNDED_PROCESSING_JOBS_BASELINE.md for why Piscina
 * remains an unadmitted candidate for this slice).
 */

import { Worker } from "node:worker_threads";
import type { WorkerOptions } from "node:worker_threads";
import { createProcessingJobId } from "./job-identity.ts";
import type { ProcessingJobId } from "./job-identity.ts";
import { checkPayloadCloneable } from "./payload.ts";
import { mapResourceBudgetToWorkerOptions, validateResourceBudget } from "./resource-budget.ts";
import type { ProcessingJobResourceBudget } from "./resource-budget.ts";
import {
  isWorkerErrorMessage,
  isWorkerProgressMessage,
  isWorkerResultMessage,
  isWorkerToHostMessage,
} from "./protocol.ts";
import type { ProcessingJobProgressEvent, WorkerStartMessage } from "./protocol.ts";
import type { ProcessingJobOutcome } from "./terminal-state.ts";
import type { TrustedWorkerEntrypoints } from "./trusted-worker-entrypoints.ts";

/** Thrown by {@link ProcessingJobRunner.startJob} when a job is already active. */
export class ProcessingJobSlotBusyError extends Error {
  constructor() {
    super(
      "A processing job is already active (or its Worker has not yet physically exited); " +
        "at most one physically live processing worker is permitted per runner.",
    );
    this.name = "ProcessingJobSlotBusyError";
  }
}

export interface StartProcessingJobOptions {
  /**
   * Name of an entrypoint already present in this runner's trusted
   * worker-entrypoint collection. Never a raw URL: the job payload/caller
   * cannot select arbitrary executable code, only one of the entrypoints
   * trusted host code registered ahead of time via
   * `createTrustedWorkerEntrypoints()`.
   */
  readonly workerEntrypoint: string;
  /** Must be structured-clone compatible; validated before spawn. */
  readonly payload: unknown;
  readonly resourceBudget: ProcessingJobResourceBudget;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export interface ProcessingJobHandle {
  readonly jobId: ProcessingJobId;
  /**
   * Resolves exactly once, to the job's single terminal outcome — only
   * after the Worker thread (if one was ever spawned) has physically
   * exited. See the module doc comment for the outcome-selection vs.
   * physical-exit distinction.
   */
  readonly outcome: Promise<ProcessingJobOutcome<unknown>>;
  /** Requests cancellation. Idempotent; safe to call on an already-terminal job. */
  cancel(): void;
}

interface ResolvedJobExecution {
  readonly workerModuleUrl: URL;
  readonly payload: unknown;
  readonly resourceBudget: ProcessingJobResourceBudget;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export class ProcessingJobRunner {
  #active = false;
  readonly #trustedEntrypoints: TrustedWorkerEntrypoints;

  /**
   * @param trustedEntrypoints An immutable collection of pre-validated
   *   trusted worker module URLs, built once by trusted host/application
   *   code via `createTrustedWorkerEntrypoints()` before any job is
   *   started. `startJob()` can only select an entry already present here.
   */
  constructor(trustedEntrypoints: TrustedWorkerEntrypoints) {
    this.#trustedEntrypoints = trustedEntrypoints;
  }

  /**
   * Whether a job currently occupies the single active-job slot — i.e. a
   * Worker is live, or a terminal cause has been selected but the Worker
   * has not yet physically exited.
   */
  get isActive(): boolean {
    return this.#active;
  }

  /**
   * Starts a processing job. Throws {@link ProcessingJobSlotBusyError}
   * synchronously if a job is already active — including while a prior
   * job's Worker is still in the process of shutting down (see the module
   * doc comment). Entrypoint/payload/resource-budget validation failures
   * never occupy the slot and never spawn a worker — they resolve the
   * returned handle's `outcome` to a `FAILED` result.
   */
  startJob(options: StartProcessingJobOptions): ProcessingJobHandle {
    if (this.#active) {
      throw new ProcessingJobSlotBusyError();
    }

    const jobId = createProcessingJobId();

    // Own-property-safe lookup (RSP-2D-CORR2): the registry itself is
    // built on a null-prototype object (see trusted-worker-entrypoints.ts),
    // but this Object.hasOwn() guard is kept as a second, independent
    // layer — an inherited Object.prototype name ("toString",
    // "constructor", "__proto__", ...) must never be treated as a
    // registered entrypoint.
    const registeredEntrypointHref = Object.hasOwn(
      this.#trustedEntrypoints,
      options.workerEntrypoint,
    )
      ? this.#trustedEntrypoints[options.workerEntrypoint]
      : undefined;
    if (registeredEntrypointHref === undefined) {
      return preSettledHandle(jobId, {
        state: "FAILED",
        jobId,
        failure: {
          code: "UNKNOWN_WORKER_ENTRYPOINT",
          message: `"${options.workerEntrypoint}" is not a registered trusted worker entrypoint.`,
        },
      });
    }
    // Reconstruct a fresh, trusted URL from the immutable canonical string
    // snapshotted at registration time (RSP-2D-CORR2). Never reuse a
    // caller-owned URL object: this guarantees the entrypoint actually
    // spawned is exactly what passed registration validation, even if the
    // caller's original URL object was mutated afterward (see
    // trusted-worker-entrypoints.ts).
    const workerModuleUrl = new URL(registeredEntrypointHref);

    const budgetCheck = validateResourceBudget(options.resourceBudget);
    if (!budgetCheck.valid) {
      const firstDiagnostic = budgetCheck.diagnostics[0];
      return preSettledHandle(jobId, {
        state: "FAILED",
        jobId,
        failure:
          firstDiagnostic ?? {
            code: "INVALID_RESOURCE_BUDGET",
            message: "Resource budget failed validation.",
          },
      });
    }

    const cloneCheck = checkPayloadCloneable(options.payload);
    if (!cloneCheck.cloneable) {
      return preSettledHandle(jobId, {
        state: "FAILED",
        jobId,
        failure: cloneCheck.diagnostic,
      });
    }

    // Past this point we are committed to spawning a worker: occupy the
    // single-job slot before doing anything asynchronous. As of CORR1 the
    // slot is held not just until an outcome is *selected*, but until the
    // Worker (once constructed) has *physically exited* — see #runJob.
    this.#active = true;
    return this.#runJob(jobId, {
      workerModuleUrl,
      payload: options.payload,
      resourceBudget: options.resourceBudget,
      ...(options.onProgress !== undefined ? { onProgress: options.onProgress } : {}),
    });
  }

  #runJob(jobId: ProcessingJobId, execution: ResolvedJobExecution): ProcessingJobHandle {
    const workerOptions: WorkerOptions = {
      ...mapResourceBudgetToWorkerOptions(execution.resourceBudget),
    };

    let worker: Worker;
    try {
      worker = new Worker(execution.workerModuleUrl, workerOptions);
    } catch (error) {
      // Construction failed synchronously: no Worker thread was ever
      // created, so there is nothing to wait for physical exit on. The
      // slot must not remain permanently occupied.
      this.#active = false;
      return preSettledHandle(jobId, {
        state: "FAILED",
        jobId,
        failure: {
          code: "WORKER_CONSTRUCTION_FAILED",
          message: `Failed to construct the worker thread: ${
            error instanceof Error ? error.message : String(error)
          }`,
        },
      });
    }

    let outcomeSettled = false;
    let selectedOutcome: ProcessingJobOutcome<unknown> | undefined;
    let workerExited = false;
    let resolveOutcomeRef: ((outcome: ProcessingJobOutcome<unknown>) => void) | undefined;
    const outcome = new Promise<ProcessingJobOutcome<unknown>>((resolve) => {
      resolveOutcomeRef = resolve;
    });

    // Releases the slot, resolves the public outcome, and detaches
    // listeners — but ONLY once the Worker is confirmed to have physically
    // exited (`workerExited`). Never invoked directly except from
    // `selectOutcome` (when the Worker had already exited) and from the
    // "exit" listener itself.
    const finalize = (): void => {
      if (outcomeSettled || selectedOutcome === undefined) {
        return;
      }
      outcomeSettled = true;
      this.#active = false;
      worker.removeAllListeners();
      resolveOutcomeRef?.(selectedOutcome);
    };

    // Records the first terminal cause, exactly once. Clears the timeout
    // and, if the Worker has not already exited, initiates
    // `worker.terminate()` — but does NOT release the slot or resolve the
    // outcome itself; that only happens once the Worker's own "exit" event
    // confirms it has physically stopped (`finalize`, above). `settle`-
    // style closure over `timeoutHandle`, declared with `const` just below
    // it: safe, because `selectOutcome` is only ever invoked from async
    // callbacks (worker events, the timeout itself) registered further
    // down, all of which fire strictly after this synchronous setup —
    // including the `timeoutHandle` assignment — has completed.
    const selectOutcome = (result: ProcessingJobOutcome<unknown>): void => {
      if (selectedOutcome !== undefined) {
        return;
      }
      selectedOutcome = result;
      clearTimeout(timeoutHandle);
      if (workerExited) {
        finalize();
        return;
      }
      // Physical shutdown not yet confirmed: request it and wait for the
      // Worker's own "exit" event. Best-effort — the Worker may already be
      // exiting on its own for an unrelated reason; terminating an
      // already-exiting/exited Worker is a safe no-op.
      void worker.terminate().catch(() => undefined);
    };

    const timeoutHandle: NodeJS.Timeout = setTimeout(() => {
      selectOutcome({
        state: "TIMED_OUT",
        jobId,
        timeoutMs: execution.resourceBudget.timeoutMs,
      });
    }, execution.resourceBudget.timeoutMs);

    worker.on("message", (message: unknown) => {
      if (selectedOutcome !== undefined) {
        // A terminal cause has already been selected: ignore all further
        // result/progress/error state transitions from this Worker.
        return;
      }
      if (!isWorkerToHostMessage(message) || message.jobId !== jobId) {
        // Malformed, unrecognized, or mis-tagged (wrong job ID) message —
        // ignored safely rather than mutating state for the wrong job.
        return;
      }
      if (isWorkerProgressMessage(message)) {
        execution.onProgress?.({
          jobId: message.jobId,
          completed: message.completed,
          total: message.total,
          ...(message.phase !== undefined ? { phase: message.phase } : {}),
        });
        return;
      }
      if (isWorkerResultMessage(message)) {
        selectOutcome({
          state: "SUCCEEDED",
          jobId,
          result: { kind: "candidate-evidence", value: message.result },
        });
        return;
      }
      if (isWorkerErrorMessage(message)) {
        selectOutcome({
          state: "FAILED",
          jobId,
          failure: { code: message.code, message: message.message },
        });
      }
    });

    worker.on("error", (error: Error) => {
      selectOutcome({
        state: "FAILED",
        jobId,
        failure: { code: "WORKER_ERROR", message: error.message },
      });
    });

    worker.on("exit", (exitCode: number) => {
      // The ONLY authoritative signal that the Worker has physically
      // stopped.
      workerExited = true;
      if (selectedOutcome === undefined) {
        // No terminal cause had been selected yet: the Worker exited on
        // its own, unexpectedly, without ever posting a terminal result.
        // It is already known to be physically stopped, so `selectOutcome`
        // will finalize immediately below.
        selectOutcome({
          state: "FAILED",
          jobId,
          failure: {
            code: "WORKER_EXITED_WITHOUT_RESULT",
            message: `Worker exited (code ${String(exitCode)}) before posting a terminal result.`,
          },
        });
        return;
      }
      // A terminal cause was already selected (result/error/timeout/
      // cancel/start failure) and shutdown was in progress; it is now
      // physically confirmed complete.
      finalize();
    });

    const startMessage: WorkerStartMessage = {
      type: "processing-jobs/start",
      jobId,
      payload: execution.payload,
    };
    try {
      worker.postMessage(startMessage);
    } catch (error) {
      selectOutcome({
        state: "FAILED",
        jobId,
        failure: {
          code: "WORKER_START_MESSAGE_FAILED",
          message: `Failed to post the initial start message to the worker: ${
            error instanceof Error ? error.message : String(error)
          }`,
        },
      });
    }

    return {
      jobId,
      outcome,
      cancel: (): void => {
        selectOutcome({ state: "CANCELLED", jobId });
      },
    };
  }
}

function preSettledHandle(
  jobId: ProcessingJobId,
  outcome: ProcessingJobOutcome<unknown>,
): ProcessingJobHandle {
  return {
    jobId,
    outcome: Promise.resolve(outcome),
    cancel: (): void => {
      // Already terminal; cancellation of a terminal job is a no-op.
    },
  };
}
