/**
 * RSP-5 test fixture: writes a small file into its own `process.cwd()`
 * (the runner's job-owned scratch directory) and reads it back, proving
 * the child actually received a real, writable, job-scoped scratch
 * directory as its working directory -- the runner then removes this
 * directory after the job terminates (`#cleanupScratch`); the test itself
 * verifies removal from the host side.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { runProcessingChildProcess } from "../process-runtime.ts";

runProcessingChildProcess(() => {
  const scratchFile = join(process.cwd(), "scratch-proof.txt");
  writeFileSync(scratchFile, "rsp5-process-isolated-scratch-proof");
  const readBack = readFileSync(scratchFile, "utf8");
  return { fixture: "process-scratch-writer-worker", cwd: process.cwd(), scratchFile, readBack };
});
