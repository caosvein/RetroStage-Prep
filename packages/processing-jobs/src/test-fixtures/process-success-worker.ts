/**
 * RSP-5 test fixture: process-isolated backend, completes successfully
 * after reporting progress. Echoes the received payload back and reports
 * its own `process.pid`/`process.cwd()` so tests can assert genuine
 * OS-process separation and the scratch-directory contract.
 */
import { runProcessingChildProcess } from "../process-runtime.ts";

runProcessingChildProcess((context) => {
  context.reportProgress({ completed: 1, total: 2, phase: "halfway" });
  context.reportProgress({ completed: 2, total: 2, phase: "done" });
  return {
    fixture: "process-success-worker",
    echoedPayload: context.payload,
    pid: process.pid,
    cwd: process.cwd(),
  };
});
