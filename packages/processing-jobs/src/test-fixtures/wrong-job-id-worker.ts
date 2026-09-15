/**
 * RSP-2D test fixture: posts one progress message tagged with a
 * fabricated, WRONG job ID, then completes normally with the real job ID.
 * Used only to prove the runner ignores a message tagged for a job other
 * than the one it is currently waiting on. Never do this outside a test
 * fixture — normal workers always use the real jobId from the start
 * message (see worker-runtime.ts, which enforces this).
 */
import { parentPort } from "node:worker_threads";
import { isWorkerStartMessage } from "../protocol.ts";
import type { WorkerProgressMessage, WorkerResultMessage } from "../protocol.ts";
import type { ProcessingJobId } from "../job-identity.ts";

const port = parentPort;
if (port === null) {
  throw new Error("wrong-job-id-worker fixture must run inside a Worker thread.");
}

port.once("message", (message: unknown) => {
  if (!isWorkerStartMessage(message)) {
    return;
  }
  const jobId = message.jobId;

  const wrongProgress: WorkerProgressMessage = {
    type: "processing-jobs/progress",
    jobId: "not-the-real-job-id" as ProcessingJobId,
    completed: 1,
    total: 1,
  };
  port.postMessage(wrongProgress);

  const result: WorkerResultMessage = {
    type: "processing-jobs/result",
    jobId,
    result: { fixture: "wrong-job-id-worker", ok: true },
  };
  port.postMessage(result);
});
