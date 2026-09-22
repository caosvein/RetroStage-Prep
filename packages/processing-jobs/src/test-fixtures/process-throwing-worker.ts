/**
 * RSP-5 test fixture: the handler throws a genuine JS error, caught by
 * `runProcessingChildProcess`'s own try/catch and reported as a normal
 * `processing-jobs/error` protocol message (never a raw process crash).
 */
import { runProcessingChildProcess } from "../process-runtime.ts";

runProcessingChildProcess(() => {
  throw new Error("process-throwing-worker: deliberate handler failure.");
});
