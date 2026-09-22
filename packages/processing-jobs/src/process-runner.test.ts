/**
 * RSP-5 -- real child-process tests for the process-isolated backend
 * (process-runner.ts). Spawns genuine `child_process.fork()`ed OS
 * processes via the test-fixtures/ modules, exactly as RSP-2D's own
 * runner.test.ts spawns genuine Worker threads -- no
 * Promise.resolve()/setTimeout() main-thread fakes standing in for real
 * child execution. Timing-sensitive tests use generous margins and only
 * assert relative outcomes, never millisecond-perfect timing. Real OS
 * process spawn is slower than a worker thread, so timeouts here are more
 * generous than RSP-2D's own worker_threads suite.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

import { ProcessIsolatedJobRunner, ProcessIsolatedJobSlotBusyError } from "./process-runner.ts";
import { createTrustedWorkerEntrypoints } from "./trusted-worker-entrypoints.ts";
import type { ProcessingJobProgressEvent } from "./protocol.ts";

function fixtureUrl(name: string): URL {
  return new URL(`./test-fixtures/${name}`, import.meta.url);
}

const GENEROUS_TIMEOUT_MS = 15_000;
const SHORT_TIMEOUT_MS = 500;
const SHORT_GRACE_MS = 500;

const trustedEntrypoints = createTrustedWorkerEntrypoints({
  success: fixtureUrl("process-success-worker.ts"),
  throwing: fixtureUrl("process-throwing-worker.ts"),
  "hard-crash": fixtureUrl("process-hard-crash-worker.ts"),
  "silent-exit": fixtureUrl("process-silent-exit-worker.ts"),
  stalling: fixtureUrl("process-stalling-worker.ts"),
  "malformed-message": fixtureUrl("process-malformed-message-worker.ts"),
  "wrong-job-id": fixtureUrl("process-wrong-job-id-worker.ts"),
  "scratch-writer": fixtureUrl("process-scratch-writer-worker.ts"),
});

// --- (RSP-5-PROC #1) -----------------------------------------------------
void test("(RSP-5-PROC #1) successful child execution completes and resolves SUCCEEDED, as candidate/evidence", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: { greeting: "hello" },
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  assert.equal(outcome.jobId, handle.jobId);
  if (outcome.state !== "SUCCEEDED") throw new Error("unreachable");
  assert.equal(outcome.result.kind, "candidate-evidence");
  const value = outcome.result.value as { echoedPayload: unknown; pid: number };
  assert.deepEqual(value.echoedPayload, { greeting: "hello" });
});

// --- (RSP-5-PROC #2) -----------------------------------------------------
void test("(RSP-5-PROC #2) the child runs as a genuinely separate OS process (distinct pid from the host)", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  if (outcome.state !== "SUCCEEDED") throw new Error("unreachable");
  const value = outcome.result.value as { pid: number };
  assert.notEqual(value.pid, process.pid, "the child must run in its own OS process, not the host's");
});

// --- (RSP-5-PROC #3) -----------------------------------------------------
void test("(RSP-5-PROC #3) the child is given a real, writable, job-owned scratch directory (its own cwd), removed once the job terminates", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "scratch-writer",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  if (outcome.state !== "SUCCEEDED") throw new Error("unreachable");
  const value = outcome.result.value as { cwd: string; readBack: string };
  assert.equal(value.readBack, "rsp5-process-isolated-scratch-proof");
  assert.notEqual(value.cwd, process.cwd(), "the child's scratch cwd must not be the host's own cwd");
  assert.equal(existsSync(value.cwd), false, "the scratch directory must be removed once the job has terminated");
});

// --- (RSP-5-PROC #4) -----------------------------------------------------
void test("(RSP-5-PROC #4) a genuine, uncatchable child crash (process.abort()) resolves FAILED and does not affect the host -- proof of host-process failure containment", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "hard-crash",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  // The host (this very test process) is provably unharmed: it keeps
  // executing further assertions, and the runner's slot was correctly
  // released so a genuinely NEW, unrelated job can start and succeed
  // immediately afterward on the SAME runner instance -- directly proving
  // "a normal import succeeds after a deliberately crashed large-source
  // child" (no orphaned slot, no lingering damage).
  assert.equal(runner.isActive, false);
  const recoveryHandle = runner.startJob({
    workerEntrypoint: "success",
    payload: { afterCrash: true },
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const recoveryOutcome = await recoveryHandle.outcome;
  assert.equal(recoveryOutcome.state, "SUCCEEDED");
});

// --- (RSP-5-PROC #5) -----------------------------------------------------
void test("(RSP-5-PROC #5) a stalled (event-loop-blocking) child is terminated by timeout, and the slot/outcome wait for actual physical exit", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "stalling",
    payload: {},
    resourceBudget: { timeoutMs: SHORT_TIMEOUT_MS, killGracePeriodMs: SHORT_GRACE_MS },
  });
  assert.equal(runner.isActive, true);
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "TIMED_OUT");
  // By the time `outcome` resolves at all, physical exit is already
  // confirmed (finalize() is only ever reachable after the child's own
  // "exit" event) -- so isActive must already be false here.
  assert.equal(runner.isActive, false);
});

// --- (RSP-5-PROC #6) -----------------------------------------------------
void test("(RSP-5-PROC #6) cancelling a stalled child resolves CANCELLED once it has physically exited, and a second startJob during shutdown throws SlotBusyError", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "stalling",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS, killGracePeriodMs: SHORT_GRACE_MS },
  });
  handle.cancel();
  // Cancellation has been requested but physical exit is not yet
  // confirmed: the slot must still be held.
  assert.throws(() => {
    runner.startJob({ workerEntrypoint: "success", payload: {}, resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS } });
  }, ProcessIsolatedJobSlotBusyError);
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
  assert.equal(runner.isActive, false);
});

// --- (RSP-5-PROC #7) -----------------------------------------------------
void test("(RSP-5-PROC #7) a handler that throws inside the child resolves FAILED via the normal protocol, not a raw crash", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "throwing",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state !== "FAILED") throw new Error("unreachable");
  assert.equal(outcome.failure.code, "WORKER_HANDLER_THREW");
});

// --- (RSP-5-PROC #8) -----------------------------------------------------
void test("(RSP-5-PROC #8) a child that exits silently without posting a result resolves FAILED (CHILD_EXITED_WITHOUT_RESULT)", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "silent-exit",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state !== "FAILED") throw new Error("unreachable");
  assert.equal(outcome.failure.code, "CHILD_EXITED_WITHOUT_RESULT");
});

// --- (RSP-5-PROC #9) -----------------------------------------------------
void test("(RSP-5-PROC #9) a malformed IPC message from the child is safely ignored; the genuine result still succeeds", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "malformed-message",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
});

// --- (RSP-5-PROC #10) ----------------------------------------------------
void test("(RSP-5-PROC #10) a message tagged with a foreign jobId is ignored; the message for the real job is accepted", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "wrong-job-id",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  if (outcome.state !== "SUCCEEDED") throw new Error("unreachable");
  const value = outcome.result.value as { shouldBeAccepted?: boolean; shouldBeIgnored?: boolean };
  assert.equal(value.shouldBeAccepted, true);
  assert.equal(value.shouldBeIgnored, undefined);
});

// --- (RSP-5-PROC #11) ----------------------------------------------------
void test("(RSP-5-PROC #11) an unknown worker entrypoint resolves FAILED without ever occupying the slot or spawning a child", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "not-a-registered-entrypoint",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  assert.equal(runner.isActive, false);
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state !== "FAILED") throw new Error("unreachable");
  assert.equal(outcome.failure.code, "UNKNOWN_WORKER_ENTRYPOINT");
});

// --- (RSP-5-PROC #12) ----------------------------------------------------
void test("(RSP-5-PROC #12) an uncloneable payload resolves FAILED without ever occupying the slot or spawning a child", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  // A function value is genuinely rejected by the structured-clone
  // algorithm (unlike a merely cyclic object, which structuredClone
  // supports natively) -- this is a real DataCloneError case, matching
  // RSP-2D's own runner.test.ts precedent for this exact check.
  const uncloneablePayload = { fn: (): void => undefined };
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: uncloneablePayload,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  assert.equal(runner.isActive, false);
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state !== "FAILED") throw new Error("unreachable");
  assert.equal(outcome.failure.code, "UNCLONEABLE_PAYLOAD");
});

// --- (RSP-5-PROC #13) ----------------------------------------------------
void test("(RSP-5-PROC #13) an invalid resource budget (non-positive timeoutMs) resolves FAILED without ever occupying the slot", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: {},
    resourceBudget: { timeoutMs: -1 },
  });
  assert.equal(runner.isActive, false);
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state !== "FAILED") throw new Error("unreachable");
  assert.equal(outcome.failure.code, "INVALID_TIMEOUT_MS");
});

// --- (RSP-5-PROC #14) ----------------------------------------------------
void test("(RSP-5-PROC #14) progress events are forwarded to the caller, tagged with the real jobId", async () => {
  const runner = new ProcessIsolatedJobRunner(trustedEntrypoints);
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: {},
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    onProgress: (event) => {
      progressEvents.push(event);
    },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  assert.equal(progressEvents.length, 2);
  for (const event of progressEvents) {
    assert.equal(event.jobId, handle.jobId);
  }
  assert.equal(progressEvents[1]?.phase, "done");
});
