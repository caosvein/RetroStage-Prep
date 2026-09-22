/**
 * RSP-2D — real worker-thread tests for the bounded single-job runner.
 * Updated under RSP-2D-CORR1 for the trusted worker-entrypoint boundary
 * and the physical-Worker-exit slot/outcome lifecycle.
 *
 * These tests spawn genuine `node:worker_threads` Worker instances (via
 * the test-fixtures/ modules) rather than faking background execution
 * with Promise.resolve()/setTimeout() on the main thread. Timing-sensitive
 * tests use generous margins and only assert relative outcomes (e.g.
 * "exactly one of CANCELLED/TIMED_OUT"), never millisecond-perfect timing.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { ProcessingJobRunner, ProcessingJobSlotBusyError } from "./runner.ts";
import { mapResourceBudgetToWorkerOptions } from "./resource-budget.ts";
import {
  createTrustedWorkerEntrypoints,
  validateTrustedWorkerEntrypointUrl,
} from "./trusted-worker-entrypoints.ts";
import type { ProcessingJobProgressEvent } from "./protocol.ts";
import type { ProcessingJobOutcome } from "./terminal-state.ts";

function fixtureUrl(name: string): URL {
  return new URL(`./test-fixtures/${name}`, import.meta.url);
}

const GENEROUS_TIMEOUT_MS = 3_000;

// Trusted worker entrypoint collection shared by these tests. Built once,
// by (test-)trusted code, exactly as production host code would build one
// via createTrustedWorkerEntrypoints() before constructing any
// ProcessingJobRunner or starting any job.
const trustedEntrypoints = createTrustedWorkerEntrypoints({
  success: fixtureUrl("success-worker.ts"),
  "long-running": fixtureUrl("long-running-worker.ts"),
  throwing: fixtureUrl("throwing-worker.ts"),
  "silent-exit": fixtureUrl("silent-exit-worker.ts"),
  "malformed-message": fixtureUrl("malformed-message-worker.ts"),
  "wrong-job-id": fixtureUrl("wrong-job-id-worker.ts"),
});

// --- (RSP-2D #1) --------------------------------------------------------
void test("(RSP-2D #1) successful worker execution completes and resolves SUCCEEDED", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: { greeting: "hello" },
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  assert.equal(outcome.jobId, handle.jobId);
});

// --- (RSP-2D #2) --------------------------------------------------------
void test("(RSP-2D #2) successful result is returned as candidate/evidence, not raw", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: { greeting: "hello" },
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "SUCCEEDED");
  if (outcome.state !== "SUCCEEDED") {
    throw new Error("unreachable");
  }
  assert.equal(outcome.result.kind, "candidate-evidence");
  const value = outcome.result.value as { fixture: string; echoedPayload: unknown };
  assert.equal(value.fixture, "success-worker");
  assert.deepEqual(value.echoedPayload, { greeting: "hello" });
});

// --- (RSP-2D #3) --------------------------------------------------------
void test("(RSP-2D #3) progress is delivered from the worker to the host", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    onProgress: (progress) => {
      progressEvents.push(progress);
    },
  });
  await handle.outcome;
  assert.ok(progressEvents.length >= 1);
  for (const event of progressEvents) {
    assert.equal(event.jobId, handle.jobId);
    assert.equal(typeof event.completed, "number");
    assert.equal(typeof event.total, "number");
  }
});

// --- (RSP-2D #4) / (RSP-2D #5) ------------------------------------------
void test("(RSP-2D #4) only one active job is permitted (slot is busy while a job runs)", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  assert.equal(runner.isActive, true);
  handle.cancel();
  await handle.outcome;
});

void test("(RSP-2D #5) a second concurrent start is explicitly rejected, never silently queued", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const first = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  assert.throws(
    () =>
      runner.startJob({
        workerEntrypoint: "success",
        payload: null,
        resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
      }),
    ProcessingJobSlotBusyError,
  );
  first.cancel();
  await first.outcome;
});

// --- (RSP-2D #6) ----------------------------------------------------------
void test("(RSP-2D #6) the active-job slot is released after success", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  await handle.outcome;
  assert.equal(runner.isActive, false);
});

// --- (RSP-2D #7) / (RSP-2D #8) --------------------------------------------
void test("(RSP-2D #7) cancellation produces CANCELLED", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
});

void test("(RSP-2D #8) cancellation releases the active-job slot", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  handle.cancel();
  await handle.outcome;
  assert.equal(runner.isActive, false);
});

// --- (RSP-2D #9) ----------------------------------------------------------
void test("(RSP-2D #9) repeated cancellation is deterministic and does not throw", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  handle.cancel();
  handle.cancel();
  handle.cancel();
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "CANCELLED");
  assert.equal(runner.isActive, false);
});

// --- (RSP-2D #10) / (RSP-2D #11) ------------------------------------------
void test("(RSP-2D #10) timeout produces TIMED_OUT", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: 75 },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "TIMED_OUT");
  if (outcome.state === "TIMED_OUT") {
    assert.equal(outcome.timeoutMs, 75);
  }
});

void test("(RSP-2D #11) timeout releases the active-job slot", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: 75 },
  });
  await handle.outcome;
  assert.equal(runner.isActive, false);
});

// --- (RSP-2D #12) -----------------------------------------------------------
void test("(RSP-2D #12) a genuine uncaught worker exception becomes FAILED", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "throwing",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state === "FAILED") {
    assert.equal(outcome.failure.code, "WORKER_ERROR");
  }
  assert.equal(runner.isActive, false);
});

// --- (RSP-2D #13) -----------------------------------------------------------
void test("(RSP-2D #13) an unexpected worker exit (no terminal result posted) becomes FAILED", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "silent-exit",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state === "FAILED") {
    assert.equal(outcome.failure.code, "WORKER_EXITED_WITHOUT_RESULT");
  }
});

// --- (RSP-2D #14) -----------------------------------------------------------
void test("(RSP-2D #14) a malformed protocol message is ignored safely, not treated as valid", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const handle = runner.startJob({
    workerEntrypoint: "malformed-message",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    onProgress: (progress) => {
      progressEvents.push(progress);
    },
  });
  const outcome = await handle.outcome;
  // The malformed message must never have been forwarded as progress, and
  // must not have crashed the host: the worker's subsequent natural exit
  // (having posted no valid terminal message) is what settles this job.
  assert.equal(progressEvents.length, 0);
  assert.equal(outcome.state, "FAILED");
  if (outcome.state === "FAILED") {
    assert.equal(outcome.failure.code, "WORKER_EXITED_WITHOUT_RESULT");
  }
});

// --- (RSP-2D #15) -----------------------------------------------------------
void test("(RSP-2D #15) a message tagged with the wrong job ID is not accepted", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const progressEvents: ProcessingJobProgressEvent[] = [];
  const handle = runner.startJob({
    workerEntrypoint: "wrong-job-id",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    onProgress: (progress) => {
      progressEvents.push(progress);
    },
  });
  const outcome = await handle.outcome;
  // The wrong-job-ID progress message must have been dropped, never
  // forwarded to the caller.
  assert.equal(progressEvents.length, 0);
  // The correctly-tagged final result message must still be accepted.
  assert.equal(outcome.state, "SUCCEEDED");
});

// --- (RSP-2D #16) -----------------------------------------------------------
void test("(RSP-2D #16) an uncloneable payload is rejected before any worker executes", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const uncloneablePayload = { handler: (): void => undefined };
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: uncloneablePayload,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  // Never occupies the slot — nothing was ever spawned.
  assert.equal(runner.isActive, false);
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state === "FAILED") {
    assert.equal(outcome.failure.code, "UNCLONEABLE_PAYLOAD");
  }
});

// --- (RSP-2D #17) -----------------------------------------------------------
void test("(RSP-2D #17) an invalid runtime budget is rejected before any worker executes", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "success",
    payload: null,
    resourceBudget: { timeoutMs: -5 },
  });
  assert.equal(runner.isActive, false);
  const outcome = await handle.outcome;
  assert.equal(outcome.state, "FAILED");
  if (outcome.state === "FAILED") {
    assert.equal(outcome.failure.code, "INVALID_TIMEOUT_MS");
  }
});

// --- (RSP-2D #18) -----------------------------------------------------------
void test("(RSP-2D #18) resource-limit option mapping is deterministic", () => {
  const fullBudget = {
    timeoutMs: 1_000,
    maxOldGenerationSizeMb: 256,
    maxYoungGenerationSizeMb: 64,
    codeRangeSizeMb: 16,
    stackSizeMb: 4,
  };
  const first = mapResourceBudgetToWorkerOptions(fullBudget);
  const second = mapResourceBudgetToWorkerOptions(fullBudget);
  assert.deepEqual(first, second);
  assert.deepEqual(first, {
    resourceLimits: {
      maxOldGenerationSizeMb: 256,
      maxYoungGenerationSizeMb: 64,
      codeRangeSizeMb: 16,
      stackSizeMb: 4,
    },
  });

  const minimalBudget = { timeoutMs: 1_000 };
  const mapped = mapResourceBudgetToWorkerOptions(minimalBudget);
  assert.deepEqual(mapped, {});
});

// --- (RSP-2D #19) -----------------------------------------------------------
void test("(RSP-2D #19) exactly one terminal outcome wins under a timeout/cancel race", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const handle = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: 15 },
  });
  setTimeout(() => {
    handle.cancel();
  }, 10);
  const outcome = await handle.outcome;
  assert.ok(outcome.state === "CANCELLED" || outcome.state === "TIMED_OUT");
  assert.equal(runner.isActive, false);

  // A new job can start on the same runner right after the race settles.
  const next = runner.startJob({
    workerEntrypoint: "success",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const nextOutcome = await next.outcome;
  assert.equal(nextOutcome.state, "SUCCEEDED");
});

// --- (RSP-2D #20) -----------------------------------------------------------
void test("(RSP-2D #20) a new job can run after a prior job failed", async () => {
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const failed = runner.startJob({
    workerEntrypoint: "throwing",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const failedOutcome: ProcessingJobOutcome<unknown> = await failed.outcome;
  assert.equal(failedOutcome.state, "FAILED");
  assert.equal(runner.isActive, false);

  const succeeded = runner.startJob({
    workerEntrypoint: "success",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const succeededOutcome = await succeeded.outcome;
  assert.equal(succeededOutcome.state, "SUCCEEDED");
});

// =====================================================================
// RSP-2D-CORR1 regression and trust-boundary tests
// =====================================================================

// --- (RSP-2D-CORR1 #1) -------------------------------------------------
void test(
  "(RSP-2D-CORR1 #1) the active-job slot remains held until the Worker physically exits after cancellation",
  async () => {
    const runner = new ProcessingJobRunner(trustedEntrypoints);
    const handle = runner.startJob({
      workerEntrypoint: "long-running",
      payload: null,
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });

    handle.cancel();

    // Immediately, in the same synchronous tick — before the cancelled
    // Worker can possibly have physically exited, and BEFORE awaiting
    // handle.outcome — a second start must still be rejected. Terminal
    // outcome SELECTION (CANCELLED) is not the same moment as physical
    // Worker shutdown, and the slot must not be reusable until the latter.
    assert.equal(runner.isActive, true);
    assert.throws(
      () =>
        runner.startJob({
          workerEntrypoint: "success",
          payload: null,
          resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
        }),
      ProcessingJobSlotBusyError,
    );

    const outcome = await handle.outcome;
    assert.equal(outcome.state, "CANCELLED");
    assert.equal(runner.isActive, false);

    // Only now, after the outcome has resolved (i.e. after physical exit
    // was confirmed), can a genuinely new job be started.
    const next = runner.startJob({
      workerEntrypoint: "success",
      payload: null,
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });
    const nextOutcome = await next.outcome;
    assert.equal(nextOutcome.state, "SUCCEEDED");
  },
);

// --- (RSP-2D-CORR1 #2) -------------------------------------------------
void test(
  "(RSP-2D-CORR1 #2) an unregistered worker entrypoint is rejected before any worker executes, and never occupies the slot",
  async () => {
    const runner = new ProcessingJobRunner(trustedEntrypoints);
    const handle = runner.startJob({
      workerEntrypoint: "not-a-registered-entrypoint",
      payload: null,
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });
    // Never occupies the slot — nothing was ever spawned.
    assert.equal(runner.isActive, false);
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "FAILED");
    if (outcome.state === "FAILED") {
      assert.equal(outcome.failure.code, "UNKNOWN_WORKER_ENTRYPOINT");
    }
    assert.equal(runner.isActive, false);
  },
);

// --- (RSP-2D-CORR1 #3) -------------------------------------------------
void test(
  "(RSP-2D-CORR1 #3) createTrustedWorkerEntrypoints rejects a data: worker URL before it could ever reach new Worker()",
  () => {
    assert.throws(() => {
      createTrustedWorkerEntrypoints({
        malicious: new URL("data:text/javascript,export default 1;"),
      });
    }, TypeError);
  },
);

// --- (RSP-2D-CORR1 #4) -------------------------------------------------
void test(
  "(RSP-2D-CORR1 #4) createTrustedWorkerEntrypoints rejects http/https worker URLs before execution",
  () => {
    assert.throws(() => {
      createTrustedWorkerEntrypoints({
        remoteHttps: new URL("https://example.invalid/worker.js"),
      });
    }, TypeError);
    assert.throws(() => {
      createTrustedWorkerEntrypoints({
        remoteHttp: new URL("http://example.invalid/worker.js"),
      });
    }, TypeError);
  },
);

// --- (RSP-2D-CORR1 #5) -------------------------------------------------
void test(
  "(RSP-2D-CORR1 #5) validateTrustedWorkerEntrypointUrl rejects non-local file hosts and other non-file schemes, and accepts a real local fixture",
  () => {
    assert.equal(
      validateTrustedWorkerEntrypointUrl(new URL("file://remote-host/share/worker.ts")).valid,
      false,
    );
    assert.equal(validateTrustedWorkerEntrypointUrl(new URL("javascript:alert(1)")).valid, false);
    assert.equal(validateTrustedWorkerEntrypointUrl(new URL("node:worker_threads")).valid, false);
    assert.equal(
      validateTrustedWorkerEntrypointUrl(fixtureUrl("success-worker.ts")).valid,
      true,
    );
  },
);

// =====================================================================
// RSP-2D-CORR2 regression tests — durable trusted entrypoint registry
// =====================================================================

// --- (RSP-2D-CORR2 #1) -------------------------------------------------
void test(
  "(RSP-2D-CORR2 #1) mutating the caller's URL object after registration to a rejected URL cannot change the registered worker",
  async () => {
    const mutableUrl = fixtureUrl("success-worker.ts");
    const scopedEntrypoints = createTrustedWorkerEntrypoints({ scoped: mutableUrl });

    // Mutate the SAME object the caller still holds a reference to, into
    // something that would never have passed registration validation.
    mutableUrl.href = "data:text/javascript,export default 1;";

    const runner = new ProcessingJobRunner(scopedEntrypoints);
    const handle = runner.startJob({
      workerEntrypoint: "scoped",
      payload: { greeting: "hello" },
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });
    const outcome = await handle.outcome;
    // If the registry had retained the caller's URL object by reference,
    // this mutation would have taken effect and the job would not resolve
    // to the originally validated local success-worker fixture. Instead,
    // it must still run exactly that fixture.
    assert.equal(outcome.state, "SUCCEEDED");
    if (outcome.state === "SUCCEEDED") {
      const value = outcome.result.value as { fixture: string };
      assert.equal(value.fixture, "success-worker");
    }
  },
);

// --- (RSP-2D-CORR2 #2) -------------------------------------------------
void test(
  "(RSP-2D-CORR2 #2) mutating the caller's URL object to a different valid local fixture after registration does not affect the stored registration",
  async () => {
    const mutableUrl = fixtureUrl("success-worker.ts");
    const scopedEntrypoints = createTrustedWorkerEntrypoints({ scoped: mutableUrl });

    // Mutate to a DIFFERENT, otherwise-valid local fixture. If the
    // registry had retained the caller's URL object (rather than an
    // independent immutable snapshot), this mutation would silently
    // redirect the registered entrypoint to a different worker module.
    mutableUrl.href = fixtureUrl("throwing-worker.ts").href;

    const runner = new ProcessingJobRunner(scopedEntrypoints);
    const handle = runner.startJob({
      workerEntrypoint: "scoped",
      payload: { greeting: "hello" },
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });
    const outcome = await handle.outcome;
    // Still the ORIGINAL success-worker fixture, not throwing-worker.ts —
    // proving the registry's stored representation is a genuinely
    // independent snapshot, not a reference to the caller's object.
    assert.equal(outcome.state, "SUCCEEDED");
    if (outcome.state === "SUCCEEDED") {
      const value = outcome.result.value as { fixture: string };
      assert.equal(value.fixture, "success-worker");
    }
  },
);

// --- (RSP-2D-CORR2 #3) -------------------------------------------------
void test(
  '(RSP-2D-CORR2 #3) an unregistered "toString" entrypoint is rejected and never occupies the slot',
  async () => {
    const runner = new ProcessingJobRunner(trustedEntrypoints);
    const handle = runner.startJob({
      workerEntrypoint: "toString",
      payload: null,
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });
    assert.equal(runner.isActive, false);
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "FAILED");
    if (outcome.state === "FAILED") {
      assert.equal(outcome.failure.code, "UNKNOWN_WORKER_ENTRYPOINT");
    }
    assert.equal(runner.isActive, false);
  },
);

// --- (RSP-2D-CORR2 #4) -------------------------------------------------
void test(
  '(RSP-2D-CORR2 #4) an unregistered "constructor" entrypoint is rejected and never occupies the slot',
  async () => {
    const runner = new ProcessingJobRunner(trustedEntrypoints);
    const handle = runner.startJob({
      workerEntrypoint: "constructor",
      payload: null,
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });
    assert.equal(runner.isActive, false);
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "FAILED");
    if (outcome.state === "FAILED") {
      assert.equal(outcome.failure.code, "UNKNOWN_WORKER_ENTRYPOINT");
    }
    assert.equal(runner.isActive, false);
  },
);

// --- (RSP-2D-CORR2 #5) -------------------------------------------------
void test(
  '(RSP-2D-CORR2 #5) an unregistered "__proto__" entrypoint is rejected and never occupies the slot',
  async () => {
    const runner = new ProcessingJobRunner(trustedEntrypoints);
    const handle = runner.startJob({
      workerEntrypoint: "__proto__",
      payload: null,
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
    });
    assert.equal(runner.isActive, false);
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "FAILED");
    if (outcome.state === "FAILED") {
      assert.equal(outcome.failure.code, "UNKNOWN_WORKER_ENTRYPOINT");
    }
    assert.equal(runner.isActive, false);
  },
);


// =====================================================================
// RSP-5 CORR1-D: additional failure-containment/bound evidence the
// existing RSP-2D/CORR1/CORR2 suite left as gaps -- see
// RSP-5_FULL_RECONCILIATION_AND_CORR1_PROMPT.md's CORR1-D section.
// =====================================================================

// --- (RSP-5 CORR1-D #1) -----------------------------------------------
void test("(RSP-5 CORR1-D #1) a new job can run and succeed after a prior job TIMED OUT", async () => {
  // (RSP-2D #11) already proves a timed-out job's slot is released;
  // (RSP-2D #20) already proves the same for a FAILED prior job. Neither
  // proves a genuinely NEW job started after a TIMEOUT actually reaches
  // SUCCEEDED -- only that the slot was nominally free. This closes that
  // gap directly.
  const runner = new ProcessingJobRunner(trustedEntrypoints);
  const timedOut = runner.startJob({
    workerEntrypoint: "long-running",
    payload: null,
    resourceBudget: { timeoutMs: 75 },
  });
  const timedOutOutcome: ProcessingJobOutcome<unknown> = await timedOut.outcome;
  assert.equal(timedOutOutcome.state, "TIMED_OUT");
  assert.equal(runner.isActive, false);

  const succeeded = runner.startJob({
    workerEntrypoint: "success",
    payload: null,
    resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
  });
  const succeededOutcome = await succeeded.outcome;
  assert.equal(succeededOutcome.state, "SUCCEEDED");
  assert.equal(runner.isActive, false);
});

// --- (RSP-5 CORR1-D #2) -----------------------------------------------
void test(
  "(RSP-5 CORR1-D #2) cancellation genuinely mid-work (after the worker has already begun executing and reported progress), not only immediate pre-start cancellation, still resolves CANCELLED and releases the slot",
  async () => {
    // (RSP-2D #7)/(#8)/(#9) all call handle.cancel() synchronously right
    // after startJob() returns, before there is any evidence the worker
    // thread has actually begun running its async work. This test instead
    // waits for the "long-running" fixture's own first reportProgress()
    // call (see test-fixtures/long-running-worker.ts: it reports
    // { phase: "started" } before its 10s sleep) as concrete proof real
    // work was already underway, and only then cancels.
    const runner = new ProcessingJobRunner(trustedEntrypoints);
    const progressEvents: ProcessingJobProgressEvent[] = [];
    let resolveStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      resolveStarted = resolve;
    });
    const handle = runner.startJob({
      workerEntrypoint: "long-running",
      payload: null,
      resourceBudget: { timeoutMs: GENEROUS_TIMEOUT_MS },
      onProgress: (progress) => {
        progressEvents.push(progress);
        resolveStarted?.();
      },
    });
    await started;
    // Concrete, non-timing-based evidence that this cancellation is not
    // the immediate-pre-start case: real progress was already observed,
    // and the runner still reports the job as active.
    assert.ok(progressEvents.length >= 1);
    assert.equal(runner.isActive, true);

    handle.cancel();
    const outcome = await handle.outcome;
    assert.equal(outcome.state, "CANCELLED");
    assert.equal(runner.isActive, false);
  },
);
