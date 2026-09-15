/**
 * RSP-2D test fixture: completes successfully after reporting progress.
 * Echoes the received payload back so tests can assert on it.
 */
import { runProcessingWorker } from "../worker-runtime.ts";

runProcessingWorker((context) => {
  context.reportProgress({ completed: 1, total: 2, phase: "halfway" });
  context.reportProgress({ completed: 2, total: 2, phase: "done" });
  return { fixture: "success-worker", echoedPayload: context.payload };
});
