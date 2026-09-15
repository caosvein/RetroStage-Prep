/**
 * Worker-side runtime helper (RSP-2D).
 *
 * An internal worker module (one that follows the processing-jobs
 * protocol — see protocol.ts) calls {@link runProcessingWorker} with a
 * handler function. This helper owns the worker side of the wire
 * protocol: it waits for the single `processing-jobs/start` message,
 * hands the handler a small, data-oriented context, and turns the
 * handler's return value (or thrown error) into a correctly shaped
 * `processing-jobs/result` or `processing-jobs/error` message.
 *
 * This is the ONLY supported way for a worker module to participate in
 * the protocol; it never evaluates arbitrary code and never accepts a
 * handler from outside the module that calls it.
 */

import { parentPort } from "node:worker_threads";
import { isWorkerStartMessage } from "./protocol.ts";
import type { WorkerErrorMessage, WorkerProgressMessage, WorkerResultMessage } from "./protocol.ts";
import type { ProcessingJobId } from "./job-identity.ts";

export interface ProcessingWorkerProgressInput {
  readonly completed: number;
  readonly total: number;
  readonly phase?: string;
}

export interface ProcessingWorkerContext {
  readonly jobId: ProcessingJobId;
  readonly payload: unknown;
  reportProgress(progress: ProcessingWorkerProgressInput): void;
}

export type ProcessingWorkerHandler = (context: ProcessingWorkerContext) => unknown;

/**
 * Runs `handler` as this worker thread's processing-jobs entry point.
 * Must be called from inside a `node:worker_threads` Worker (i.e. a
 * module whose `parentPort` is non-null).
 */
export function runProcessingWorker(handler: ProcessingWorkerHandler): void {
  const port = parentPort;
  if (port === null) {
    throw new Error(
      "runProcessingWorker() must run inside a worker_threads Worker (parentPort is null).",
    );
  }

  port.once("message", (message: unknown) => {
    if (!isWorkerStartMessage(message)) {
      // A malformed/unexpected start message: there is no job ID we can
      // safely report an error against, so this deliberately exits rather
      // than guessing. The host observes this as an unexpected exit.
      process.exit(1);
    }
    const jobId = message.jobId;
    const payload = message.payload;

    const context: ProcessingWorkerContext = {
      jobId,
      payload,
      reportProgress(progress: ProcessingWorkerProgressInput): void {
        const progressMessage: WorkerProgressMessage = {
          type: "processing-jobs/progress",
          jobId,
          completed: progress.completed,
          total: progress.total,
          ...(progress.phase !== undefined ? { phase: progress.phase } : {}),
        };
        port.postMessage(progressMessage);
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
        port.postMessage(resultMessage);
      } catch (error) {
        const errorMessage: WorkerErrorMessage = {
          type: "processing-jobs/error",
          jobId,
          code: "WORKER_HANDLER_THREW",
          message: error instanceof Error ? error.message : String(error),
        };
        port.postMessage(errorMessage);
      }
    })();
  });
}
