/**
 * RSP-2D test fixture: deliberately long-running (10s) and NOT cooperative
 * with cancellation messages. Used to prove that timeout/cancellation rely
 * on Worker#terminate() for reliable termination, not on the worker
 * choosing to stop.
 */
import { runProcessingWorker } from "../worker-runtime.ts";

runProcessingWorker(async (context) => {
  context.reportProgress({ completed: 0, total: 1, phase: "started" });
  await new Promise((resolve) => {
    setTimeout(resolve, 10_000);
  });
  return { fixture: "long-running-worker", completed: true };
});
