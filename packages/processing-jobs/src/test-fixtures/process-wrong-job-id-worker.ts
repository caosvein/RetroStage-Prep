/**
 * RSP-5 test fixture: posts a syntactically valid protocol message tagged
 * with a FABRICATED, incorrect `jobId` first, then the genuine result
 * under the real job's id. Proves the runner rejects a message whose
 * `jobId` does not match the currently active job -- mirrors RSP-2D's own
 * `wrong-job-id-worker.ts` fixture.
 */
import { isProcessingJobId } from "../job-identity.ts";
import { isWorkerStartMessage } from "../protocol.ts";
import type { WorkerResultMessage } from "../protocol.ts";

process.once("message", (message: unknown) => {
  if (!isWorkerStartMessage(message)) {
    process.exit(1);
  }
  const fabricatedJobId = `${message.jobId}-wrong`;
  if (!isProcessingJobId(fabricatedJobId)) {
    process.exit(1);
  }
  const wrongResult: WorkerResultMessage = {
    type: "processing-jobs/result",
    jobId: fabricatedJobId,
    result: { fixture: "process-wrong-job-id-worker", shouldBeIgnored: true },
  };
  process.send?.(wrongResult);

  const correctResult: WorkerResultMessage = {
    type: "processing-jobs/result",
    jobId: message.jobId,
    result: { fixture: "process-wrong-job-id-worker", shouldBeAccepted: true },
  };
  process.send?.(correctResult);
});
