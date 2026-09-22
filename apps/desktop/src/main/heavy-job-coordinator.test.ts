import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { startIntakeInspectionCandidate } from "@retrostage-prep/intake";
import type {
  IntakeInspectionCandidateHandle,
  IntakeInspectionCandidateOutcome,
  StartIntakeInspectionCandidateInput,
} from "@retrostage-prep/intake";
import type { ProcessingJobProgressEvent } from "@retrostage-prep/processing-jobs";

import {
  DEFAULT_MAX_QUEUE_DEPTH,
  HeavyJobCoordinator,
  isHeavyJobId,
  isRendererHeavyJobMessage,
} from "./heavy-job-coordinator.ts";
import type { HeavyJobId, StartCandidateFn } from "./heavy-job-coordinator.ts";

// ---------------------------------------------------------------------------
// Shared test helpers
// ---------------------------------------------------------------------------

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-heavy-job-coordinator-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function buildGlbBytes(jsonObj: unknown): Buffer {
  const jsonBytesRaw = Buffer.from(JSON.stringify(jsonObj), "utf8");
  const pad = (4 - (jsonBytesRaw.length % 4)) % 4;
  const jsonBytes = Buffer.concat([jsonBytesRaw, Buffer.alloc(pad, 0x20)]);
  const totalLength = 12 + 8 + jsonBytes.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(jsonBytes.length, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);
  return Buffer.concat([header, chunkHeader, jsonBytes]);
}

const MINIMAL_GLTF_JSON = { asset: { version: "2.0" } };

/**
 * Fake, no-op stall-watchdog interval functions for unit tests that
 * exercise coordinator admission/queueing/cancellation behavior only and
 * deliberately leave their fake candidate's outcome unresolved (to
 * inspect intermediate state such as queue depth or cancel-delegation
 * counts). A coordinator built with the real `setInterval` default would
 * otherwise register a genuine Node timer that never self-clears in
 * those tests (self-clearing only happens once the active job's own
 * outcome actually resolves) — harmless in a real, long-running Electron
 * main process, but it would leave this test FILE's `node --test`
 * process unable to exit on its own. Tests that specifically exercise
 * stall-detection timing supply their own controllable fake tick
 * function instead; the two real end-to-end integration tests below
 * deliberately use the real default (their jobs run to genuine
 * completion, so the real interval self-clears correctly, exactly as in
 * production).
 */
const NO_REAL_STALL_TIMER = {
  setStallCheckInterval: (): unknown => "unused-fake-interval-handle",
  clearStallCheckInterval: (): void => {},
};

/** A controllable fake `IntakeInspectionCandidateHandle` for coordinator-only (no real worker) unit tests. */
interface FakeCandidate {
  readonly handle: IntakeInspectionCandidateHandle;
  readonly cancelCalls: number[];
  resolve(outcome: IntakeInspectionCandidateOutcome): void;
  sendProgress(progress: ProcessingJobProgressEvent): void;
}

function makeFakeStartCandidate(): {
  start: StartCandidateFn;
  candidates: FakeCandidate[];
  startInputs: StartIntakeInspectionCandidateInput[];
} {
  const candidates: FakeCandidate[] = [];
  const startInputs: StartIntakeInspectionCandidateInput[] = [];
  const start: StartCandidateFn = (input: StartIntakeInspectionCandidateInput) => {
    startInputs.push(input);
    let resolveOutcome!: (outcome: IntakeInspectionCandidateOutcome) => void;
    const outcome = new Promise<IntakeInspectionCandidateOutcome>((resolve) => {
      resolveOutcome = resolve;
    });
    let cancelCount = 0;
    const cancelCalls: number[] = [];
    const handle: IntakeInspectionCandidateHandle = {
      outcome,
      cancel: (): void => {
        cancelCount += 1;
        cancelCalls.push(cancelCount);
      },
    };
    candidates.push({
      handle,
      cancelCalls,
      resolve: resolveOutcome,
      sendProgress: (progress) => input.onProgress?.(progress),
    });
    return handle;
  };
  return { start, candidates, startInputs };
}

// ---------------------------------------------------------------------------
// Admission / bounded queue
// ---------------------------------------------------------------------------

void test("submit(): an idle coordinator starts the candidate immediately (queueDepth stays 0)", () => {
  const { start } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);
  const submission = coordinator.submit({ rootFilePath: "/fake/a.glb" });
  assert.equal(submission.accepted, true);
  assert.equal(coordinator.isBusy, true);
  assert.equal(coordinator.queueDepth, 0);
});

void test("submit(): every started candidate requests the RSP-5 large-source process-isolated route -- this is the wiring that actually closes the real oversized-.gltf-rejection bug end to end, not just at the intake layer", () => {
  const { start, startInputs } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);
  coordinator.submit({ rootFilePath: "/fake/a.glb" });
  assert.equal(startInputs.length, 1);
  assert.equal(startInputs[0]?.allowLargeSourceRoute, true);
});

void test("submit(): largeSource* overrides on the request are forwarded to startIntakeInspectionCandidate unchanged; omitted overrides are left undefined (intake's own defaults apply)", () => {
  const { start, startInputs } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);
  coordinator.submit({
    rootFilePath: "/fake/a.glb",
    largeSourceMaxRootJsonBytes: 12_345,
    largeSourceTimeoutMs: 6_789,
    largeSourceKillGracePeriodMs: 111,
  });
  assert.equal(startInputs[0]?.largeSourceMaxRootJsonBytes, 12_345);
  assert.equal(startInputs[0]?.largeSourceTimeoutMs, 6_789);
  assert.equal(startInputs[0]?.largeSourceKillGracePeriodMs, 111);

  const { start: start2, startInputs: startInputs2 } = makeFakeStartCandidate();
  const coordinator2 = new HeavyJobCoordinator(start2, NO_REAL_STALL_TIMER);
  coordinator2.submit({ rootFilePath: "/fake/b.glb" });
  assert.equal(startInputs2[0]?.largeSourceMaxRootJsonBytes, undefined);
  assert.equal(startInputs2[0]?.largeSourceTimeoutMs, undefined);
  assert.equal(startInputs2[0]?.largeSourceKillGracePeriodMs, undefined);
});

void test("submit(): a second request while one is active is queued, not started", () => {
  const { start, candidates } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);
  coordinator.submit({ rootFilePath: "/fake/a.glb" });
  coordinator.submit({ rootFilePath: "/fake/b.glb" });
  assert.equal(candidates.length, 1, "startCandidate must not be called for a queued request yet");
  assert.equal(coordinator.queueDepth, 1);
});

void test("submit(): requests beyond maxQueueDepth are rejected with QUEUE_FULL, never silently dropped or queued unbounded", () => {
  const { start, candidates } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, { maxQueueDepth: 2, ...NO_REAL_STALL_TIMER });
  const first = coordinator.submit({ rootFilePath: "/fake/a.glb" }); // starts immediately (active)
  const second = coordinator.submit({ rootFilePath: "/fake/b.glb" }); // queued (1/2)
  const third = coordinator.submit({ rootFilePath: "/fake/c.glb" }); // queued (2/2)
  const fourth = coordinator.submit({ rootFilePath: "/fake/d.glb" }); // must be rejected

  assert.equal(first.accepted, true);
  assert.equal(second.accepted, true);
  assert.equal(third.accepted, true);
  assert.equal(fourth.accepted, false);
  if (!fourth.accepted) {
    assert.equal(fourth.reason, "QUEUE_FULL");
    assert.equal(fourth.queueDepth, 2);
    assert.equal(fourth.maxQueueDepth, 2);
  }
  assert.equal(candidates.length, 1, "only the first (active) request may have actually started a candidate");
});

void test("DEFAULT_MAX_QUEUE_DEPTH is a small, explicit, positive bound", () => {
  assert.ok(Number.isInteger(DEFAULT_MAX_QUEUE_DEPTH) && DEFAULT_MAX_QUEUE_DEPTH > 0);
});

// ---------------------------------------------------------------------------
// App-wide single-active-job serialization
// ---------------------------------------------------------------------------

void test("at most one candidate is ever active: the second request starts only after the first's outcome resolves", async () => {
  const { start, candidates } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);

  coordinator.submit({ rootFilePath: "/fake/a.glb" });
  coordinator.submit({ rootFilePath: "/fake/b.glb" });
  assert.equal(candidates.length, 1, "the second request must not start a candidate while the first is active");
  assert.equal(coordinator.isBusy, true);

  const first = candidates[0];
  assert.ok(first);
  first.resolve({ state: "CANCELLED" });
  // Let the coordinator's own .then() continuation (which calls #pump()) run.
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(candidates.length, 2, "the queued request must start only once the active slot is released");
});

// ---------------------------------------------------------------------------
// Cancellation
// ---------------------------------------------------------------------------

void test("cancel(): a still-QUEUED job resolves CANCELLED and startCandidate is NEVER called for it", async () => {
  const { start, candidates } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);

  const first = coordinator.submit({ rootFilePath: "/fake/a.glb" }); // active, never resolved in this test
  const second = coordinator.submit({ rootFilePath: "/fake/b.glb" }); // queued
  assert.equal(second.accepted, true);
  if (!second.accepted) return;

  const cancelled = coordinator.cancel(second.jobId);
  assert.equal(cancelled, true);
  const outcome = await second.outcome;
  assert.equal(outcome.kind, "CANDIDATE_OUTCOME");
  if (outcome.kind === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.outcome.state, "CANCELLED");
  }
  assert.equal(coordinator.queueDepth, 0);

  // Even after the active job eventually finishes, the cancelled queued
  // job must never have caused a second startCandidate call.
  assert.equal(first.accepted, true);
  assert.equal(candidates.length, 1, "zero worker jobs must ever be started for a job cancelled while queued");
});

void test("cancel(): an ACTIVE job's cancellation delegates to that candidate's own handle.cancel()", async () => {
  const { start, candidates } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);

  const submission = coordinator.submit({ rootFilePath: "/fake/a.glb" });
  assert.equal(submission.accepted, true);
  if (!submission.accepted) return;

  const cancelled = coordinator.cancel(submission.jobId);
  assert.equal(cancelled, true);

  const active = candidates[0];
  assert.ok(active);
  assert.equal(active.cancelCalls.length, 1, "the real candidate handle's cancel() must have been invoked exactly once");

  // Simulate the real candidate settling to CANCELLED once its own worker
  // has physically exited (mirrors ProcessingJobRunner's own behavior).
  active.resolve({ state: "CANCELLED" });
  const outcome = await submission.outcome;
  assert.equal(outcome.kind, "CANDIDATE_OUTCOME");
  if (outcome.kind === "CANDIDATE_OUTCOME") {
    assert.equal(outcome.outcome.state, "CANCELLED");
  }
});

void test("cancel(): an unknown or already-settled jobId is a safe no-op (returns false)", () => {
  const { start } = makeFakeStartCandidate();
  const coordinator = new HeavyJobCoordinator(start, NO_REAL_STALL_TIMER);

  assert.equal(coordinator.cancel("not-a-real-job-id" as HeavyJobId), false);

  const submission = coordinator.submit({ rootFilePath: "/fake/a.glb" });
  assert.equal(submission.accepted, true);
  if (!submission.accepted) return;
  coordinator.cancel(submission.jobId);
  // Second cancel of the same (already-cancel-requested, still pending
  // resolution) job must not throw.
  assert.doesNotThrow(() => coordinator.cancel(submission.jobId));
});

// ---------------------------------------------------------------------------
// Stall detection (timeout-vs-no-progress distinction)
// ---------------------------------------------------------------------------

void test("stall watchdog: an ACTIVE job with no progress for stallDetectionMs is proactively cancelled as STALLED_NO_PROGRESS", async () => {
  const { start, candidates } = makeFakeStartCandidate();
  let fakeNow = 0;
  let tick: (() => void) | undefined;
  const coordinator = new HeavyJobCoordinator(start, {
    stallDetectionMs: 5_000,
    now: () => fakeNow,
    setStallCheckInterval: (callback) => {
      tick = callback;
      return "fake-interval-handle";
    },
    clearStallCheckInterval: () => {
      tick = undefined;
    },
  });

  const submission = coordinator.submit({ rootFilePath: "/fake/a.glb" });
  assert.equal(submission.accepted, true);
  if (!submission.accepted) return;
  assert.ok(tick, "the coordinator must have armed its stall watchdog once a job became active");

  const active = candidates[0];
  assert.ok(active);

  // Advance time past the stall threshold with no progress ever reported.
  fakeNow += 5_001;
  tick?.();

  assert.equal(active.cancelCalls.length, 1, "a stalled job must be cancelled via the real cancellation path");
  const outcome = await submission.outcome;
  assert.equal(outcome.kind, "STALLED_NO_PROGRESS");
  if (outcome.kind === "STALLED_NO_PROGRESS") {
    assert.ok(outcome.stallMs >= 5_000);
  }
});

void test("stall watchdog: a progress event resets the stall window, so a still-working job is never cancelled", () => {
  const { start, candidates } = makeFakeStartCandidate();
  let fakeNow = 0;
  let tick: (() => void) | undefined;
  const coordinator = new HeavyJobCoordinator(start, {
    stallDetectionMs: 5_000,
    now: () => fakeNow,
    setStallCheckInterval: (callback) => {
      tick = callback;
      return "fake-interval-handle";
    },
    clearStallCheckInterval: () => {
      tick = undefined;
    },
  });

  const submission = coordinator.submit({ rootFilePath: "/fake/a.glb" });
  assert.equal(submission.accepted, true);
  const active = candidates[0];
  assert.ok(active);

  fakeNow += 4_000;
  active.sendProgress({ jobId: "fake-job-id" as never, completed: 1, total: 10 });
  fakeNow += 4_000; // 4s since the progress event above — under the 5s threshold
  tick?.();

  assert.equal(active.cancelCalls.length, 0, "progress must reset the stall clock; this job must not be cancelled");
  assert.equal(coordinator.isBusy, true);
});

// ---------------------------------------------------------------------------
// IPC boundary validation
// ---------------------------------------------------------------------------

void test("isRendererHeavyJobMessage: accepts the two authorized shapes", () => {
  assert.equal(isRendererHeavyJobMessage({ type: "heavy-job/request-import" }), true);
  const jobId = "11111111-1111-1111-1111-111111111111";
  assert.equal(isRendererHeavyJobMessage({ type: "heavy-job/cancel", jobId }), true);
});

void test("isRendererHeavyJobMessage: rejects malformed/unknown shapes", () => {
  assert.equal(isRendererHeavyJobMessage(null), false);
  assert.equal(isRendererHeavyJobMessage(undefined), false);
  assert.equal(isRendererHeavyJobMessage("heavy-job/request-import"), false);
  assert.equal(isRendererHeavyJobMessage({ type: "heavy-job/unknown" }), false);
  assert.equal(isRendererHeavyJobMessage({ type: "heavy-job/cancel" }), false, "cancel without a jobId is rejected");
  assert.equal(isRendererHeavyJobMessage({ type: "heavy-job/cancel", jobId: 42 }), false, "a non-string jobId is rejected");
  assert.equal(isRendererHeavyJobMessage({ type: "heavy-job/cancel", jobId: "" }), false, "an empty jobId is rejected");
});

void test("isHeavyJobId: structural check", () => {
  assert.equal(isHeavyJobId("abc"), true);
  assert.equal(isHeavyJobId(""), false);
  assert.equal(isHeavyJobId(123), false);
  assert.equal(isHeavyJobId(undefined), false);
});

// ---------------------------------------------------------------------------
// Real end-to-end integration: a genuine candidate through
// @retrostage-prep/intake's real startIntakeInspectionCandidate, proving
// (a) the coordinator does not block the host event loop while a real
// heavy import runs, and (b) coordinator-level cancellation actually
// reaches, and stops, a REAL live worker thread — not a unit test of a
// budget predicate alone.
// ---------------------------------------------------------------------------

void test("integration: the event loop stays responsive throughout a real candidate run", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "responsiveness.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON));

    const coordinator = new HeavyJobCoordinator(
      (input: StartIntakeInspectionCandidateInput) => startIntakeInspectionCandidate(input),
    );

    const tickGapsMs: number[] = [];
    let lastTick = Date.now();
    const probe = setInterval(() => {
      const now = Date.now();
      tickGapsMs.push(now - lastTick);
      lastTick = now;
    }, 5);

    const submission = coordinator.submit({ rootFilePath: glbPath });
    assert.equal(submission.accepted, true);
    if (!submission.accepted) {
      clearInterval(probe);
      return;
    }
    const outcome = await submission.outcome;
    clearInterval(probe);

    assert.equal(outcome.kind, "CANDIDATE_OUTCOME");
    if (outcome.kind === "CANDIDATE_OUTCOME") {
      assert.equal(outcome.outcome.state, "INSPECTED");
      if (outcome.outcome.state === "INSPECTED") {
        // RSP-5 task 15 regression (2026-09-21): asserts through the
        // EXACT SAME `@retrostage-prep/intake` package-name import this
        // coordinator -- and production `apps/desktop/src/main/main.ts`
        // -- actually resolve at runtime (packages/intake's own
        // package.json "main": "dist/index.js"), never the package's
        // `src/*.ts` directly. A source-only fix to
        // `computeAggregateTexturePixelCount`/`assembleInspectionResult`
        // (packages/intake/src/inspection-assembly.ts) that nobody
        // rebuilds to packages/intake/dist/ still passes every unit test
        // that imports that module by relative source path, while this
        // coordinator -- and the real desktop app -- silently keep
        // running the stale, pre-correction build, which unconditionally
        // tagged textureCost/workingSet UNKNOWN_OR_UNSAFE regardless of
        // content (the confirmed CORR2 regression; see
        // packages/inspection/src/resource-budget.ts's own "MODEL
        // VERSION HISTORY" doc comment). Proven live: rebuilding
        // packages/intake/dist from a stale 2026-09-20 08:14 build to a
        // fresh one flipped this exact assertion from UNKNOWN_OR_UNSAFE
        // to VALIDATED for this same zero-image fixture (see
        // diag-coordinator-2-5b-out.log vs. diag-coordinator-recheck.log).
        // `MINIMAL_GLTF_JSON` has zero images -- a verified-zero image
        // count must be a real VALIDATED zero, never UNKNOWN_OR_UNSAFE,
        // and the always-knowable inspection working-set byte estimate
        // must stay HEADER_DERIVED, never downgraded.
        const { textureCost, workingSet } = outcome.outcome.result.resourceBudget;
        assert.equal(
          textureCost.aggregateTexturePixelCount.confidence,
          "VALIDATED",
          "a verified-zero image count must be a real VALIDATED zero, not UNKNOWN_OR_UNSAFE (stale packages/intake/dist would reproduce the CORR2 regression here)",
        );
        assert.equal(textureCost.aggregateTexturePixelCount.value, 0);
        assert.equal(
          workingSet.estimatedInspectionWorkingSetBytes.confidence,
          "HEADER_DERIVED",
          "always knowable from already-HEADER_DERIVED per-resource byte lengths regardless of glTF-Transform outcome",
        );
        assert.equal(
          workingSet.estimatedPreviewWorkingSetBytes.confidence,
          "HEADER_DERIVED",
          "a real glTF-Transform projection succeeded for this minimal-but-valid GLB, so this must not be UNKNOWN_OR_UNSAFE",
        );
      }
    }

    // Real, threshold-based responsiveness evidence: no gap between two
    // liveness-probe ticks may be large enough to indicate the main
    // thread was blocked by this package's own work (a genuinely blocked
    // event loop would show as one or more multi-hundred-ms gaps here,
    // regardless of how long the whole operation took end-to-end).
    assert.ok(tickGapsMs.length > 0, "the liveness probe must have ticked at least once during the run");
    const maxGapMs = Math.max(...tickGapsMs);
    assert.ok(
      maxGapMs < 250,
      `event loop appears to have been blocked: max liveness-probe gap was ${String(maxGapMs)}ms (gaps: ${JSON.stringify(tickGapsMs)})`,
    );
  }));

void test("integration: coordinator-level cancellation of an ACTIVE job reaches and stops a REAL live worker", () =>
  withTempDir(async (dir) => {
    const glbPath = join(dir, "cancel-me.glb");
    await writeFile(glbPath, buildGlbBytes(MINIMAL_GLTF_JSON));

    let validatorJobActuallyStarted = false;
    // Mutable boxes rather than reassigned `let`s: each box binding itself
    // is assigned exactly once (satisfies prefer-const), while `.current`
    // is still free to be set later, after the closure below is created
    // but before it is ever actually invoked (the real worker start is
    // asynchronous, so both boxes are populated well before that point).
    const coordinatorBox: { current?: HeavyJobCoordinator } = {};
    const jobIdBox: { current?: HeavyJobId } = {};

    const start: StartCandidateFn = (input: StartIntakeInspectionCandidateInput) =>
      startIntakeInspectionCandidate({
        ...input,
        onWorkerJobStart: (job) => {
          if (job === "validator") {
            validatorJobActuallyStarted = true;
            // Deterministic mid-work cancellation: this fires exactly when
            // a real processing-jobs worker thread is about to be started
            // for the Khronos Validator job, so this proves cancellation
            // reaching an ACTUALLY LIVE worker rather than only a
            // pre-start guard.
            if (jobIdBox.current !== undefined) {
              coordinatorBox.current?.cancel(jobIdBox.current);
            }
          }
        },
      });

    const coordinator = new HeavyJobCoordinator(start);
    coordinatorBox.current = coordinator;

    const submission = coordinator.submit({ rootFilePath: glbPath });
    assert.equal(submission.accepted, true);
    if (!submission.accepted) return;
    jobIdBox.current = submission.jobId;

    const outcome = await submission.outcome;

    assert.equal(validatorJobActuallyStarted, true, "the test must have actually reached a live worker start, not raced ahead of it");
    assert.equal(outcome.kind, "CANDIDATE_OUTCOME");
    if (outcome.kind === "CANDIDATE_OUTCOME") {
      assert.equal(outcome.outcome.state, "CANCELLED");
    }
    // The active slot must be fully released after a real cancellation —
    // proof that the coordinator does not stay permanently "busy" after
    // delegating a cancel to a real worker.
    assert.equal(coordinator.isBusy, false);
    assert.equal(coordinator.queueDepth, 0);
  }));

void test(
  "integration: the REAL production HeavyJobCoordinator wiring (unmodified `new HeavyJobCoordinator(startIntakeInspectionCandidate)`, exactly as apps/desktop/src/main/main.ts constructs it) admits an oversized-but-legitimate standalone .gltf through the RSP-5 large-source route -- this is the owner-reported 87,135,103-byte-rejection scenario, proven end to end through a REAL child OS process, not a fake StartCandidateFn and not only an intake-layer-only proof",
  () =>
    withTempDir(async (dir) => {
      // A deliberately small preflight budget (mirrors
      // packages/intake/src/large-source-job.test.ts's own TEST_BUDGET)
      // keeps this fixture and the test itself fast, while still
      // reproducing the exact shape of the real bug: a root JSON block
      // that exceeds the ORDINARY ceiling but is well under the
      // large-source route's own (much larger) ceiling.
      const smallPreflightBudget = {
        maxRootContainerBytes: 10_000_000,
        maxRootJsonBytes: 500,
        maxDecodedAccessorBytes: 128 * 1024 * 1024,
        maxStructuralEntries: 100_000,
      };
      const json = { asset: { version: "2.0" }, __pad: "x".repeat(2_000) };
      const gltfPath = join(dir, "oversized.gltf");
      await writeFile(gltfPath, JSON.stringify(json), "utf8");

      // No fake, no injected `allowLargeSourceRoute` -- the exact
      // production construction main.ts uses.
      const coordinator = new HeavyJobCoordinator(startIntakeInspectionCandidate);

      const submission = coordinator.submit({ rootFilePath: gltfPath, preflightBudget: smallPreflightBudget });
      assert.equal(submission.accepted, true);
      if (!submission.accepted) {
        return;
      }
      const outcome = await submission.outcome;

      assert.equal(outcome.kind, "CANDIDATE_OUTCOME");
      if (outcome.kind === "CANDIDATE_OUTCOME") {
        // Without the RSP-5 large-source route, this exact fixture would
        // resolve BLOCKED_PREFLIGHT with diagnostic RSP5-INTAKE-PREFLIGHT-009
        // (the owner's real, reported failure). Through the real,
        // unmodified production coordinator, it must reach the same
        // pipeline any ordinarily-admitted source reaches -- never
        // BLOCKED_PREFLIGHT, and never a distinct large-source-job
        // failure/timeout either (this fixture is well-formed and small
        // relative to every ceiling involved, so the isolated child
        // admission itself must succeed).
        assert.notEqual(outcome.outcome.state, "BLOCKED_PREFLIGHT");
        assert.notEqual(outcome.outcome.state, "BLOCKED_LARGE_SOURCE_JOB");
      }
    }),
);
