/**
 * Child-process-side runtime helper for the RSP-5 process-isolated
 * backend. Parallels worker-runtime.ts's `runProcessingWorker` exactly,
 * but speaks Node's `child_process` IPC channel (`process.send` /
 * `process.on("message", ...)`) instead of `worker_threads`' `parentPort`.
 *
 * This is the ONLY supported way for a process-worker module to
 * participate in the protocol; it never evaluates arbitrary code and
 * never accepts a handler from outside the module that calls it. Reuses
 * the exact same wire-protocol types/guards as the worker_threads
 * backend (protocol.ts) -- the protocol itself is transport-agnostic data,
 * not worker_threads-specific.
 */

import { isWorkerStartMessage } from "./protocol.ts";
import type { WorkerErrorMessage, WorkerProgressMessage, WorkerResultMessage } from "./protocol.ts";
import type { ProcessingJobId } from "./job-identity.ts";

export interface ProcessingChildProgressInput {
  readonly completed: number;
  readonly total: number;
  readonly phase?: string;
}

export interface ProcessingChildContext {
  readonly jobId: ProcessingJobId;
  readonly payload: unknown;
  reportProgress(progress: ProcessingChildProgressInput): void;
}

export type ProcessingChildHandler = (context: ProcessingChildContext) => unknown;

/**
 * Runs `handler` as this child process's processing-jobs entry point.
 * Must be called from inside a Node `child_process.fork()`ed process
 * (i.e. a module whose `process.send` is a function -- Node only defines
 * it when an IPC channel exists, which `fork()` always establishes).
 */
export function runProcessingChildProcess(handler: ProcessingChildHandler): void {
  const send = process.send?.bind(process);
  if (send === undefined) {
    throw new Error(
      "runProcessingChildProcess() must run inside a child_process.fork()ed process (process.send is not a function).",
    );
  }

  process.once("message", (message: unknown) => {
    if (!isWorkerStartMessage(message)) {
      // A malformed/unexpected start message: there is no job ID we can
      // safely report an error against, so this deliberately exits rather
      // than guessing. The host observes this as an unexpected exit.
      process.exit(1);
    }
    const jobId = message.jobId;
    const payload = message.payload;

    const context: ProcessingChildContext = {
      jobId,
      payload,
      reportProgress(progress: ProcessingChildProgressInput): void {
        const progressMessage: WorkerProgressMessage = {
          type: "processing-jobs/progress",
          jobId,
          completed: progress.completed,
          total: progress.total,
          ...(progress.phase !== undefined ? { phase: progress.phase } : {}),
        };
        send(progressMessage);
      },
    };

    void (async (): Promise<void> => {
      try {
        const result: unknown = await handler(context);
        const resultMessage: WorkerResultMessage = {
          type: "processing-jobs/result",
          jobId,
          result,
        };
        send(resultMessage);
      } catch (error) {
        const errorMessage: WorkerErrorMessage = {
          type: "processing-jobs/error",
          jobId,
          code: "WORKER_HANDLER_THREW",
          message: error instanceof Error ? error.message : String(error),
        };
        send(errorMessage);
      }
    })();
  });
}
