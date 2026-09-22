/**
 * RSP-5 test fixture: sends a malformed, non-protocol-shaped IPC message
 * FIRST (bypassing `process-runtime.ts` entirely via a raw `process.send`),
 * then proceeds through the normal protocol. Proves the runner's
 * `isWorkerToHostMessage` guard drops the malformed message safely rather
 * than mistaking it for progress/a result -- mirrors RSP-2D's own
 * `malformed-message-worker.ts` fixture.
 */
import { runProcessingChildProcess } from "../process-runtime.ts";

process.send?.({ not: "a valid processing-jobs message" });

runProcessingChildProcess(() => {
  return { fixture: "process-malformed-message-worker", completed: true };
});
