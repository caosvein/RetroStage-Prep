/**
 * Single-active-job PROCESS-ISOLATED runner (RSP-5, `packages/processing-jobs`
 * execution ownership boundary -- see
 * docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md).
 *
 * This is a SECOND, NARROW backend alongside the existing `worker_threads`
 * `ProcessingJobRunner` (runner.ts) -- it does not replace, weaken, or
 * reinterpret that baseline (see docs/security/
 * RSP-2D_BOUNDED_PROCESSING_JOBS_BASELINE.md, which remains accurate
 * historical evidence for the worker-thread foundation and is not
 * rewritten by this addition). `ProcessIsolatedJobRunner` exists
 * specifically for callers that need actual OS-process separation --
 * i.e. host-process failure containment a worker_threads Worker cannot
 * provide (RSP-2D baseline §11: an out-of-range `resourceLimits` value,
 * or certain fatal V8 isolate failures, can crash the entire host
 * process, not just the worker thread). A genuine child OS process
 * cannot, by construction, corrupt or crash the host's own address
 * space: `child.kill()`/an unhandled child crash only ever terminates
 * the CHILD, observed by this runner as an `"exit"`/`"error"` event, never
 * as a host-process failure.
 *
 * Mirrors runner.ts's own documented invariants as closely as the
 * transport allows (RSP-2D-CORR1's terminal-outcome-selection vs.
 * physical-exit split; RSP-2D-CORR2's trusted-entrypoint hardening,
 * reused UNCHANGED via the same `TrustedWorkerEntrypoints` type/factory --
 * a `file:` module URL is equally valid as a `child_process.fork()`
 * entrypoint as it is as a `new Worker()` entrypoint, so no new registry
 * type was needed):
 *
 *  - AT MOST ONE PHYSICALLY LIVE PROCESS-ISOLATED WORKER per runner
 *    instance: `startJob()` throws {@link ProcessIsolatedJobSlotBusyError}
 *    synchronously and deterministically if a job is already active --
 *    including while a prior job's child is merely in the process of
 *    being terminated. A `ProcessIsolatedJobRunner` and a (separate)
 *    `ProcessingJobRunner` are independent slots -- this package does not
 *    claim one shared cross-backend slot, since the two execute in
 *    entirely separate isolation domains by design.
 *  - The active-job slot is released, and the job's public `outcome`
 *    resolves, ONLY once the child process has ACTUALLY, PHYSICALLY
 *    exited (the child's own `"exit"` event) -- never merely once a
 *    terminal cause has been selected.
 *  - A worker module is never selected by raw, per-job URL/path -- only a
 *    name already present in this runner's trusted entrypoint collection.
 *
 * Departures from runner.ts, specific to genuine OS-process isolation:
 *
 *  - TIMEOUT/STALL ESCALATION: `child.kill()` (the Node default, roughly
 *    SIGTERM-equivalent) is not guaranteed to interrupt a child stuck
 *    inside a long CPU-bound synchronous operation (e.g. `JSON.parse` on
 *    a large/hostile payload) promptly on every platform. If the child
 *    has not physically exited within `resourceBudget.killGracePeriodMs`
 *    of the first `kill()` call, this runner escalates to a forceful
 *    `child.kill("SIGKILL")`. This has no worker_threads equivalent
 *    because `Worker#terminate()` already unconditionally tears down the
 *    isolate.
 *  - LEAST-PRIVILEGE SCRATCH DIRECTORY: before spawning, this runner
 *    creates a fresh, unique, job-owned scratch directory and sets it as
 *    the child's own `cwd`. It is removed once the job reaches ANY
 *    terminal state (success, failure, cancellation, timeout, or a
 *    genuine child crash) -- see `#cleanupScratch`. HONESTY: Node
 *    provides no OS-level filesystem sandbox -- this scratch directory is
 *    a convention (an unambiguous, disposable place for a trusted worker
 *    module to read/write its OWN incidental files) enforced by the
 *    worker module's own code discipline, not by an OS access-control
 *    boundary. A worker module remains trusted, reviewed code (selected
 *    only by registered entrypoint name, exactly like the worker_threads
 *    backend) -- it is expected, by convention, to touch only the exact
 *    input path(s) named in its own payload and files under its own
 *    `process.cwd()`, never to roam the filesystem.
 *  - BOUNDED CHILD STDIO: `stdout`/`stderr` are captured up to a small
 *    fixed byte cap (see `MAX_CAPTURED_STDIO_BYTES`) purely for
 *    diagnostic context on a `FAILED` outcome -- never trusted as
 *    protocol data, and never allowed to grow unbounded (a misbehaving or
 *    hostile child cannot use its own stdio as a host-memory exhaustion
 *    vector). Protocol messages themselves travel over the separate IPC
 *    channel (`serialization: "advanced"`, matching `worker_threads`'
 *    structured-clone algorithm) and are validated with the same
 *    `isWorkerToHostMessage` guard runner.ts uses -- a worker/child is
 *    treated as an untrusted peer for protocol-shape purposes here too.
 *
 * Uses only Node's built-in `node:child_process` -- no new third-party
 * dependency was added to implement this backend.
 */

import { fork, type ChildProcess, type ForkOptions } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { createProcessingJobId } from "./job-identity.ts";
import type { ProcessingJobId } from "./job-identity.ts";
import { checkPayloadCloneable } from "./payload.ts";
import {
  DEFAULT_KILL_GRACE_PERIOD_MS,
  mapProcessResourceBudgetToExecArgv,
  validateProcessResourceBudget,
} from "./process-resource-budget.ts";
import type { ProcessIsolatedJobResourceBudget } from "./process-resource-budget.ts";
import {
  isWorkerErrorMessage,
  isWorkerProgressMessage,
  isWorkerResultMessage,
  isWorkerToHostMessage,
} from "./protocol.ts";
import type { ProcessingJobProgressEvent, WorkerStartMessage } from "./protocol.ts";
import type { ProcessingJobOutcome } from "./terminal-state.ts";
import type { TrustedWorkerEntrypoints } from "./trusted-worker-entrypoints.ts";

/** Small, fixed cap on captured child stdout/stderr -- diagnostic context only, never protocol data. */
const MAX_CAPTURED_STDIO_BYTES = 8192;

/** Thrown by {@link ProcessIsolatedJobRunner.startJob} when a job is already active. */
export class ProcessIsolatedJobSlotBusyError extends Error {
  constructor() {
    super(
      "A process-isolated job is already active (or its child process has not yet physically exited); " +
        "at most one physically live process-isolated worker is permitted per runner.",
    );
    this.name = "ProcessIsolatedJobSlotBusyError";
  }
}

export interface StartProcessIsolatedJobOptions {
  /** Name of an entrypoint already present in this runner's trusted worker-entrypoint collection. Never a raw path. */
  readonly workerEntrypoint: string;
  /** Must be structured-clone compatible; validated before spawn. */
  readonly payload: unknown;
  readonly resourceBudget: ProcessIsolatedJobResourceBudget;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export interface ProcessIsolatedJobHandle {
  readonly jobId: ProcessingJobId;
  /** Resolves exactly once, only after the child process (if one was ever spawned) has physically exited. */
  readonly outcome: Promise<ProcessingJobOutcome<unknown>>;
  /** Requests cancellation. Idempotent; safe to call on an already-terminal job. */
  cancel(): void;
}

function bufferToBoundedString(chunks: readonly Buffer[]): string {
  return Buffer.concat(chunks).subarray(0, MAX_CAPTURED_STDIO_BYTES).toString("utf8");
}

export class ProcessIsolatedJobRunner {
  #active = false;
  readonly #trustedEntrypoints: TrustedWorkerEntrypoints;

  /**
   * @param trustedEntrypoints An immutable collection of pre-validated
   *   trusted worker module URLs -- the SAME `TrustedWorkerEntrypoints`
   *   type the worker_threads `ProcessingJobRunner` uses (built via
   *   `createTrustedWorkerEntrypoints()`); this runner selects entries
   *   from whichever collection its caller constructs and passes here.
   */
  constructor(trustedEntrypoints: TrustedWorkerEntrypoints) {
    this.#trustedEntrypoints = trustedEntrypoints;
  }

  get isActive(): boolean {
    return this.#active;
  }

  startJob(options: StartProcessIsolatedJobOptions): ProcessIsolatedJobHandle {
    if (this.#active) {
      throw new ProcessIsolatedJobSlotBusyError();
    }

    const jobId = createProcessingJobId();

    // Own-property-safe lookup -- identical discipline to runner.ts's own
    // RSP-2D-CORR2 lookup, reused verbatim against the same registry type.
    const registeredEntrypointHref = Object.hasOwn(this.#trustedEntrypoints, options.workerEntrypoint)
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
    const workerModulePath = new URL(registeredEntrypointHref);

    const budgetCheck = validateProcessResourceBudget(options.resourceBudget);
    if (!budgetCheck.valid) {
      const firstDiagnostic = budgetCheck.diagnostics[0];
      return preSettledHandle(jobId, {
        state: "FAILED",
        jobId,
        failure: firstDiagnostic ?? { code: "INVALID_RESOURCE_BUDGET", message: "Resource budget failed validation." },
      });
    }

    const cloneCheck = checkPayloadCloneable(options.payload);
    if (!cloneCheck.cloneable) {
      return preSettledHandle(jobId, { state: "FAILED", jobId, failure: cloneCheck.diagnostic });
    }

    // Past this point we are committed to spawning a child: occupy the
    // single-job slot before doing anything else. Released only once the
    // child (once constructed) has physically exited -- see #runJob.
    this.#active = true;
    return this.#runJob(jobId, {
      workerModulePath,
      payload: options.payload,
      resourceBudget: options.resourceBudget,
      ...(options.onProgress !== undefined ? { onProgress: options.onProgress } : {}),
    });
  }

  #runJob(
    jobId: ProcessingJobId,
    execution: {
      readonly workerModulePath: URL;
      readonly payload: unknown;
      readonly resourceBudget: ProcessIsolatedJobResourceBudget;
      readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
    },
  ): ProcessIsolatedJobHandle {
    // Least-privilege scratch directory (see module doc comment): created
    // synchronously before spawn so a creation failure never occupies the
    // slot permanently -- it resolves FAILED immediately, exactly like a
    // pre-spawn validation failure.
    let scratchDirectory: string;
    try {
      scratchDirectory = mkdtempSync(join(tmpdir(), "rsp5-proc-job-"));
    } catch (error) {
      this.#active = false;
      return preSettledHandle(jobId, {
        state: "FAILED",
        jobId,
        failure: {
          code: "SCRATCH_DIRECTORY_CREATION_FAILED",
          message: `Failed to create the job's scratch directory: ${error instanceof Error ? error.message : String(error)}`,
        },
      });
    }
    const cleanupScratch = (): void => {
      try {
        rmSync(scratchDirectory, { recursive: true, force: true, maxRetries: 3 });
      } catch {
        // Best-effort: a cleanup failure must never crash the host or
        // leave the job's outcome unresolved. Recorded evidence only via
        // this comment -- the scratch dir is disposable OS temp space,
        // not a source of canonical state.
      }
    };

    const forkOptions: ForkOptions = {
      cwd: scratchDirectory,
      execArgv: [...process.execArgv.filter((flag) => !flag.startsWith("--max-old-space-size")), ...mapProcessResourceBudgetToExecArgv(execution.resourceBudget)],
      stdio: ["ignore", "pipe", "pipe", "ipc"],
      serialization: "advanced",
    };

    let child: ChildProcess;
    try {
      child = fork(fileURLToPath(execution.workerModulePath), [], forkOptions);
    } catch (error) {
      this.#active = false;
      cleanupScratch();
      return preSettledHandle(jobId, {
        state: "FAILED",
        jobId,
        failure: {
          code: "CHILD_CONSTRUCTION_FAILED",
          message: `Failed to fork the isolated child process: ${error instanceof Error ? error.message : String(error)}`,
        },
      });
    }

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    child.stdout?.on("data", (chunk: Buffer) => {
      if (stdoutBytes < MAX_CAPTURED_STDIO_BYTES) {
        stdoutChunks.push(chunk);
        stdoutBytes += chunk.byteLength;
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderrBytes < MAX_CAPTURED_STDIO_BYTES) {
        stderrChunks.push(chunk);
        stderrBytes += chunk.byteLength;
      }
    });

    let outcomeSettled = false;
    let selectedOutcome: ProcessingJobOutcome<unknown> | undefined;
    let childExited = false;
    let resolveOutcomeRef: ((outcome: ProcessingJobOutcome<unknown>) => void) | undefined;
    const outcome = new Promise<ProcessingJobOutcome<unknown>>((resolve) => {
      resolveOutcomeRef = resolve;
    });

    let killGraceHandle: NodeJS.Timeout | undefined;

    // Releases the slot, cleans up scratch, resolves the public outcome,
    // and detaches listeners -- ONLY once the child is confirmed
    // physically exited. Mirrors runner.ts's own `finalize` exactly.
    const finalize = (): void => {
      if (outcomeSettled || selectedOutcome === undefined) {
        return;
      }
      outcomeSettled = true;
      this.#active = false;
      clearTimeout(killGraceHandle);
      child.removeAllListeners();
      child.stdout?.removeAllListeners();
      child.stderr?.removeAllListeners();
      cleanupScratch();
      resolveOutcomeRef?.(selectedOutcome);
    };

    // Records the first terminal cause, exactly once. Clears the timeout
    // and, if the child has not already exited, requests termination and
    // arms the SIGKILL escalation timer -- but does NOT release the slot
    // or resolve the outcome itself; that only happens once the child's
    // own "exit" event confirms physical termination (`finalize`, above).
    const selectOutcome = (result: ProcessingJobOutcome<unknown>): void => {
      if (selectedOutcome !== undefined) {
        return;
      }
      selectedOutcome = result;
      clearTimeout(timeoutHandle);
      if (childExited) {
        finalize();
        return;
      }
      // Physical shutdown not yet confirmed: request it and arm the
      // stall-escalation timer. Terminating an already-exiting/exited
      // child is a safe no-op.
      try {
        child.kill();
      } catch {
        // A synchronous kill() failure (rare) is not itself fatal --
        // the escalation timer below still fires and attempts SIGKILL.
      }
      const graceMs = execution.resourceBudget.killGracePeriodMs ?? DEFAULT_KILL_GRACE_PERIOD_MS;
      killGraceHandle = setTimeout(() => {
        if (!childExited) {
          try {
            child.kill("SIGKILL");
          } catch {
            // Best-effort escalation only.
          }
        }
      }, graceMs);
    };

    const timeoutHandle: NodeJS.Timeout = setTimeout(() => {
      selectOutcome({ state: "TIMED_OUT", jobId, timeoutMs: execution.resourceBudget.timeoutMs });
    }, execution.resourceBudget.timeoutMs);

    child.on("message", (message: unknown) => {
      if (selectedOutcome !== undefined) {
        return;
      }
      if (!isWorkerToHostMessage(message) || message.jobId !== jobId) {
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
        selectOutcome({ state: "SUCCEEDED", jobId, result: { kind: "candidate-evidence", value: message.result } });
        return;
      }
      if (isWorkerErrorMessage(message)) {
        selectOutcome({ state: "FAILED", jobId, failure: { code: message.code, message: message.message } });
      }
    });

    child.on("error", (error: Error) => {
      selectOutcome({ state: "FAILED", jobId, failure: { code: "CHILD_ERROR", message: error.message } });
    });

    // The ONLY authoritative signal that the child has physically
    // stopped -- fires for a normal exit, a signal-terminated exit, AND a
    // genuine crash (segfault, uncaught native abort, etc.): Node always
    // reports child termination through this event, never by taking the
    // host process down with it. This is the concrete, testable proof of
    // this backend's host-process failure containment.
    child.on("exit", (exitCode: number | null, signal: NodeJS.Signals | null) => {
      childExited = true;
      if (selectedOutcome === undefined) {
        selectOutcome({
          state: "FAILED",
          jobId,
          failure: {
            code: "CHILD_EXITED_WITHOUT_RESULT",
            message: `Child process exited (code ${String(exitCode)}, signal ${String(signal)}) before posting a terminal result. stdout: ${bufferToBoundedString(stdoutChunks)} stderr: ${bufferToBoundedString(stderrChunks)}`,
          },
        });
        return;
      }
      finalize();
    });

    const startMessage: WorkerStartMessage = { type: "processing-jobs/start", jobId, payload: execution.payload };
    try {
      child.send(startMessage);
    } catch (error) {
      selectOutcome({
        state: "FAILED",
        jobId,
        failure: {
          code: "CHILD_START_MESSAGE_FAILED",
          message: `Failed to send the initial start message to the child: ${error instanceof Error ? error.message : String(error)}`,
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

function preSettledHandle(jobId: ProcessingJobId, outcome: ProcessingJobOutcome<unknown>): ProcessIsolatedJobHandle {
  return {
    jobId,
    outcome: Promise.resolve(outcome),
    cancel: (): void => {
      // Already terminal; cancellation of a terminal job is a no-op.
    },
  };
}
