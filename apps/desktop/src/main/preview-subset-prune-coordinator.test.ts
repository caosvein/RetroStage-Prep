/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10, §17 ("required tests") for
 * `PreviewSubsetPruneCoordinator` -- mirrors
 * `heavy-job-coordinator.test.ts`'s own established discipline exactly:
 * deterministic coordinator-only unit tests against injected fakes
 * (`StageSubsetPrunePayloadFn`/`StartSubsetPruneJobFn`, this module's
 * own equivalent of that file's `StartCandidateFn` injection point) for
 * admission/busy/cancel/outcome-translation behavior, PLUS one real
 * end-to-end integration test through the unmodified production
 * constructor (`new PreviewSubsetPruneCoordinator()`, exactly as
 * `apps/desktop/src/main/main.ts` constructs it) -- a real file on disk,
 * a real re-verified `sourceGraphHash`, and a real worker thread, never
 * only a unit test of the coordination logic alone.
 */

import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { resolveGltfResourceGraph } from "@retrostage-prep/intake";
import type { PreviewSubsetPruneJobOutcome, PreviewSubsetPruneWorkerPayload } from "@retrostage-prep/intake";

import {
  isPreviewSubsetPruneRequestId,
  isRendererPreviewSubsetPruneMessage,
  PreviewSubsetPruneCoordinator,
} from "./preview-subset-prune-coordinator.ts";
import type {
  StageSubsetPrunePayloadFn,
  StartSubsetPruneJobFn,
} from "./preview-subset-prune-coordinator.ts";
import type { BuildPreviewSubsetPrunePayloadOutcome } from "./preview-subset-prune-staging.ts";

// ---------------------------------------------------------------------------
// Shared test helpers
// ---------------------------------------------------------------------------

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "rsp5-preview-subset-prune-coordinator-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * A controllable fake `StageSubsetPrunePayloadFn` for coordinator-only
 * (no real filesystem/worker) unit tests -- mirrors
 * `heavy-job-coordinator.test.ts`'s own `makeFakeStartCandidate`
 * discipline: each call is recorded and left unresolved until the test
 * itself resolves it, so busy/race/cancel-while-staging behavior can be
 * exercised deterministically.
 */
interface FakeStageCall {
  readonly rootFilePath: string;
  readonly sourceGraphHash: string;
  readonly selectedNodeIndices: readonly number[];
  resolve(outcome: BuildPreviewSubsetPrunePayloadOutcome): void;
}

function makeFakeStagePayload(): { stage: StageSubsetPrunePayloadFn; calls: FakeStageCall[] } {
  const calls: FakeStageCall[] = [];
  const stage: StageSubsetPrunePayloadFn = (rootFilePath, sourceGraphHash, selectedNodeIndices) => {
    let resolveFn!: (outcome: BuildPreviewSubsetPrunePayloadOutcome) => void;
    const promise = new Promise<BuildPreviewSubsetPrunePayloadOutcome>((resolve) => {
      resolveFn = resolve;
    });
    calls.push({ rootFilePath, sourceGraphHash, selectedNodeIndices, resolve: resolveFn });
    return promise;
  };
  return { stage, calls };
}

/** A controllable fake `StartSubsetPruneJobFn`, mirroring {@link makeFakeStagePayload} above. */
interface FakeJobCall {
  readonly payload: PreviewSubsetPruneWorkerPayload;
  readonly timeoutMs: number | undefined;
  readonly cancelCalls: number[];
  resolve(outcome: PreviewSubsetPruneJobOutcome): void;
}

function makeFakeStartJob(): { startJob: StartSubsetPruneJobFn; calls: FakeJobCall[] } {
  const calls: FakeJobCall[] = [];
  const startJob: StartSubsetPruneJobFn = (_runner, payload, timeoutMs) => {
    let resolveFn!: (outcome: PreviewSubsetPruneJobOutcome) => void;
    const outcome = new Promise<PreviewSubsetPruneJobOutcome>((resolve) => {
      resolveFn = resolve;
    });
    let cancelCount = 0;
    const cancelCalls: number[] = [];
    calls.push({ payload, timeoutMs, cancelCalls, resolve: resolveFn });
    return {
      jobId: "fake-job-id" as never,
      outcome,
      cancel: (): void => {
        cancelCount += 1;
        cancelCalls.push(cancelCount);
      },
    };
  };
  return { startJob, calls };
}

function fakePayload(sourceGraphHash: string, selectedNodeIndices: readonly number[]): PreviewSubsetPruneWorkerPayload {
  return {
    format: "glb",
    sourceGraphHash,
    glbBytes: new Uint8Array(),
    gltfJson: {},
    resourceMap: {},
    selectedNodeIndices,
  };
}

// ---------------------------------------------------------------------------
// Admission / active-slot occupancy
// ---------------------------------------------------------------------------

void test("submit(): an unregistered sourceGraphHash resolves UNKNOWN_SOURCE without ever staging, and never occupies the active slot", async () => {
  const { stage, calls } = makeFakeStagePayload();
  const { startJob } = makeFakeStartJob();
  const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });

  const admission = coordinator.submit("never-registered-hash", [0]);
  assert.equal(admission.accepted, true);
  if (!admission.accepted) return;

  const outcome = await admission.outcome;
  assert.equal(outcome.kind, "UNKNOWN_SOURCE");
  assert.equal(calls.length, 0, "staging must never run for an unknown source");
  assert.equal(coordinator.isBusy, false, "an UNKNOWN_SOURCE request must never occupy the active slot");
});

void test("submit(): occupies the active slot synchronously, before staging resolves -- a second submit arriving while staging is still in flight is rejected BUSY", () => {
  const { stage } = makeFakeStagePayload();
  const { startJob } = makeFakeStartJob();
  const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });
  coordinator.registerOpenSource("hash1", "/fake/root.glb");

  const first = coordinator.submit("hash1", [0, 1]);
  assert.equal(first.accepted, true);
  assert.equal(coordinator.isBusy, true);

  const second = coordinator.submit("hash1", [2]);
  assert.equal(second.accepted, false);
  if (!second.accepted) {
    assert.equal(second.reason, "BUSY");
  }
});

// ---------------------------------------------------------------------------
// Full run: staging -> job -> outcome translation -> slot release
// ---------------------------------------------------------------------------

void test("submit(): a full PRUNED run stages the payload, starts the job through the shared runner with the given timeoutMs, and translates the outcome; the active slot is released afterward", async () => {
  const { stage, calls: stageCalls } = makeFakeStagePayload();
  const { startJob, calls: jobCalls } = makeFakeStartJob();
  const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });
  coordinator.registerOpenSource("hash1", "/fake/root.glb");

  const admission = coordinator.submit("hash1", [0, 2], 5_000);
  assert.equal(admission.accepted, true);
  if (!admission.accepted) return;

  assert.equal(stageCalls.length, 1);
  assert.equal(stageCalls[0]?.rootFilePath, "/fake/root.glb");
  assert.equal(stageCalls[0]?.sourceGraphHash, "hash1");
  assert.deepEqual(stageCalls[0]?.selectedNodeIndices, [0, 2]);

  const payload = fakePayload("hash1", [0, 2]);
  stageCalls[0]?.resolve({ ok: true, payload });
  await Promise.resolve();
  await Promise.resolve();

  assert.equal(jobCalls.length, 1);
  assert.equal(jobCalls[0]?.payload, payload);
  assert.equal(jobCalls[0]?.timeoutMs, 5_000);

  jobCalls[0]?.resolve({
    state: "PRUNED",
    glbBytes: new Uint8Array([9]),
    keptSelectedNodeCount: 2,
    passthroughAncestorNodeCount: 1,
    removedNodeCount: 3,
    buffersConsolidated: true,
  });

  const outcome = await admission.outcome;
  assert.equal(outcome.kind, "PRUNED");
  if (outcome.kind === "PRUNED") {
    assert.equal(outcome.keptSelectedNodeCount, 2);
    assert.equal(outcome.passthroughAncestorNodeCount, 1);
    assert.equal(outcome.removedNodeCount, 3);
    assert.deepEqual(Array.from(outcome.glbBytes), [9]);
    assert.equal(outcome.buffersConsolidated, true, "buffersConsolidated must be threaded through translateJobOutcome, not dropped");
  }
  assert.equal(coordinator.isBusy, false, "the active slot must be released once the request settles");
});

void test("submit(): a staging failure resolves STAGING_FAILED and never starts a job", async () => {
  const { stage, calls: stageCalls } = makeFakeStagePayload();
  const { startJob, calls: jobCalls } = makeFakeStartJob();
  const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });
  coordinator.registerOpenSource("hash1", "/fake/root.glb");

  const admission = coordinator.submit("hash1", [0]);
  assert.equal(admission.accepted, true);
  if (!admission.accepted) return;

  stageCalls[0]?.resolve({ ok: false, reason: "could not re-verify the source graph hash" });
  const outcome = await admission.outcome;
  assert.equal(outcome.kind, "STAGING_FAILED");
  if (outcome.kind === "STAGING_FAILED") {
    assert.equal(outcome.reason, "could not re-verify the source graph hash");
  }
  assert.equal(jobCalls.length, 0);
  assert.equal(coordinator.isBusy, false);
});

// ---------------------------------------------------------------------------
// Cancellation
// ---------------------------------------------------------------------------

void test("cancel(): cancelling while still staging (no job handle yet) resolves CANCELLED and the job is never started", async () => {
  const { stage, calls: stageCalls } = makeFakeStagePayload();
  const { startJob, calls: jobCalls } = makeFakeStartJob();
  const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });
  coordinator.registerOpenSource("hash1", "/fake/root.glb");

  const admission = coordinator.submit("hash1", [0]);
  assert.equal(admission.accepted, true);
  if (!admission.accepted) return;

  const cancelled = admission.cancel();
  assert.equal(cancelled, true);

  stageCalls[0]?.resolve({ ok: true, payload: fakePayload("hash1", [0]) });

  const outcome = await admission.outcome;
  assert.equal(outcome.kind, "CANCELLED");
  assert.equal(jobCalls.length, 0, "a request cancelled during staging must never reach startJob");
  assert.equal(coordinator.isBusy, false);
});

void test("cancel(): cancelling an ACTIVE job (a job handle already exists) delegates to that job handle's own cancel()", async () => {
  const { stage, calls: stageCalls } = makeFakeStagePayload();
  const { startJob, calls: jobCalls } = makeFakeStartJob();
  const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });
  coordinator.registerOpenSource("hash1", "/fake/root.glb");

  const admission = coordinator.submit("hash1", [0]);
  assert.equal(admission.accepted, true);
  if (!admission.accepted) return;

  stageCalls[0]?.resolve({ ok: true, payload: fakePayload("hash1", [0]) });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(jobCalls.length, 1);

  const cancelled = coordinator.cancel(admission.requestId);
  assert.equal(cancelled, true);
  assert.equal(jobCalls[0]?.cancelCalls.length, 1, "the real job handle's own cancel() must have been invoked exactly once");

  jobCalls[0]?.resolve({ state: "CANCELLED" });
  const outcome = await admission.outcome;
  assert.equal(outcome.kind, "CANCELLED");
});

void test("cancel(): an unknown or already-settled requestId is a safe no-op (returns false)", () => {
  const { stage } = makeFakeStagePayload();
  const { startJob } = makeFakeStartJob();
  const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });
  assert.equal(coordinator.cancel("not-a-real-request-id" as never), false);
});

// ---------------------------------------------------------------------------
// Outcome translation -- every PreviewSubsetPruneJobOutcome state
// ---------------------------------------------------------------------------

void test("submit(): translates every non-PRUNED PreviewSubsetPruneJobOutcome state to its matching PreviewSubsetPruneRequestOutcome kind", async () => {
  const cases: ReadonlyArray<{ readonly job: PreviewSubsetPruneJobOutcome; readonly expectedKind: string }> = [
    { job: { state: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: "KHR_example" }, expectedKind: "BLOCKED_MISSING_REQUIRED_EXTENSION" },
    { job: { state: "READ_FAILED", reason: "bad glb" }, expectedKind: "READ_FAILED" },
    { job: { state: "MALFORMED_WORKER_RESULT" }, expectedKind: "MALFORMED_WORKER_RESULT" },
    { job: { state: "FAILED", failure: { message: "boom" } as never }, expectedKind: "FAILED" },
    { job: { state: "TIMED_OUT", timeoutMs: 30_000 }, expectedKind: "TIMED_OUT" },
  ];

  for (const [index, testCase] of cases.entries()) {
    const { stage, calls: stageCalls } = makeFakeStagePayload();
    const { startJob, calls: jobCalls } = makeFakeStartJob();
    const coordinator = new PreviewSubsetPruneCoordinator({ stagePayload: stage, startJob });
    const hash = `hash-${String(index)}`;
    coordinator.registerOpenSource(hash, "/fake/root.glb");

    const admission = coordinator.submit(hash, [0]);
    assert.equal(admission.accepted, true);
    if (!admission.accepted) continue;

    stageCalls[0]?.resolve({ ok: true, payload: fakePayload(hash, [0]) });
    await Promise.resolve();
    await Promise.resolve();
    jobCalls[0]?.resolve(testCase.job);

    const outcome = await admission.outcome;
    assert.equal(outcome.kind, testCase.expectedKind, `case ${String(index)} (${testCase.job.state}) must translate to ${testCase.expectedKind}`);
  }
});

// ---------------------------------------------------------------------------
// IPC boundary validation
// ---------------------------------------------------------------------------

void test("isRendererPreviewSubsetPruneMessage: accepts the two authorized shapes", () => {
  assert.equal(
    isRendererPreviewSubsetPruneMessage({
      type: "preview-subset-prune/request",
      sourceGraphHash: "abc",
      selectedNodeIndices: [0, 1, 2],
    }),
    true,
  );
  const requestId = "11111111-1111-1111-1111-111111111111";
  assert.equal(isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/cancel", requestId }), true);
});

void test("isRendererPreviewSubsetPruneMessage: rejects malformed/unknown shapes", () => {
  assert.equal(isRendererPreviewSubsetPruneMessage(null), false);
  assert.equal(isRendererPreviewSubsetPruneMessage(undefined), false);
  assert.equal(isRendererPreviewSubsetPruneMessage("preview-subset-prune/request"), false);
  assert.equal(isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/unknown" }), false);
  assert.equal(
    isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/request", sourceGraphHash: "", selectedNodeIndices: [] }),
    false,
    "an empty sourceGraphHash is rejected",
  );
  assert.equal(
    isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/request", sourceGraphHash: "abc", selectedNodeIndices: "not-an-array" }),
    false,
  );
  assert.equal(
    isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/request", sourceGraphHash: "abc", selectedNodeIndices: [0, -1] }),
    false,
    "a negative index is rejected",
  );
  assert.equal(
    isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/request", sourceGraphHash: "abc", selectedNodeIndices: [0, 1.5] }),
    false,
    "a non-integer index is rejected",
  );
  assert.equal(isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/cancel" }), false, "cancel without a requestId is rejected");
  assert.equal(isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/cancel", requestId: 42 }), false);
  assert.equal(isRendererPreviewSubsetPruneMessage({ type: "preview-subset-prune/cancel", requestId: "" }), false);
});

void test("isPreviewSubsetPruneRequestId: structural check", () => {
  assert.equal(isPreviewSubsetPruneRequestId("abc"), true);
  assert.equal(isPreviewSubsetPruneRequestId(""), false);
  assert.equal(isPreviewSubsetPruneRequestId(123), false);
  assert.equal(isPreviewSubsetPruneRequestId(undefined), false);
});

// ---------------------------------------------------------------------------
// Real end-to-end integration: the unmodified production wiring, a real
// file on disk, a real re-verified sourceGraphHash, and a real worker
// thread -- never a fake stage/startJob. Mirrors
// heavy-job-coordinator.test.ts's own "integration:" tests and
// preview-subset-prune-job.test.ts's own real-hierarchy fixture (a
// selected leaf node under an unselected sibling and a kept
// pass-through ancestor).
// ---------------------------------------------------------------------------

function buildTwoNodeHierarchyGltfJson(): Record<string, unknown> {
  const triangleA = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const triangleB = new Float32Array([0, 0, 1, 1, 0, 1, 0, 1, 1]);
  const combined = new Float32Array(triangleA.length + triangleB.length);
  combined.set(triangleA, 0);
  combined.set(triangleB, triangleA.length);
  const combinedBytes = new Uint8Array(combined.buffer, combined.byteOffset, combined.byteLength);
  const bufferUri = `data:application/octet-stream;base64,${Buffer.from(combinedBytes).toString("base64")}`;
  const byteLengthEach = triangleA.byteLength;

  return {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0, name: "NodeA" }, { children: [2], name: "Group" }, { mesh: 1, name: "NodeB" }],
    meshes: [
      { name: "TriA", primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] },
      { name: "TriB", primitives: [{ attributes: { POSITION: 1 }, mode: 4 }] },
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 0, byteOffset: byteLengthEach, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 1], max: [1, 1, 1] },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: combinedBytes.byteLength }],
    buffers: [{ uri: bufferUri, byteLength: combinedBytes.byteLength }],
  };
}

void test(
  "integration: the REAL production wiring (unmodified `new PreviewSubsetPruneCoordinator()`, exactly as apps/desktop/src/main/main.ts constructs it) prunes a registered, real source down to a real, smaller GLB through a REAL worker thread -- never a fake stage/startJob",
  () =>
    withTempDir(async (dir) => {
      const gltfJson = buildTwoNodeHierarchyGltfJson();
      const gltfPath = join(dir, "hierarchy.gltf");
      await writeFile(gltfPath, JSON.stringify(gltfJson), "utf8");
      const expected = await resolveGltfResourceGraph(gltfJson, gltfPath, dir);
      assert.equal(expected.unsafeReferences.length, 0);
      const sourceGraphHash = String(expected.sourceGraphHash);

      // No fake, no injected stagePayload/startJob -- the exact
      // production construction main.ts uses.
      const coordinator = new PreviewSubsetPruneCoordinator();
      coordinator.registerOpenSource(sourceGraphHash, gltfPath);

      const admission = coordinator.submit(sourceGraphHash, [2], 20_000);
      assert.equal(admission.accepted, true);
      if (!admission.accepted) return;

      const outcome = await admission.outcome;
      assert.equal(outcome.kind, "PRUNED", outcome.kind === "PRUNED" ? "" : JSON.stringify(outcome));
      if (outcome.kind !== "PRUNED") return;
      assert.equal(outcome.keptSelectedNodeCount, 1, "only the selected leaf node (\"NodeB\") is kept");
      assert.equal(outcome.passthroughAncestorNodeCount, 1, "the unselected \"Group\" ancestor is kept as a transform pass-through");
      assert.equal(outcome.removedNodeCount, 1, "the unselected sibling (\"NodeA\") and its own mesh are fully removed");
      assert.ok(outcome.glbBytes instanceof Uint8Array);
      assert.ok(outcome.glbBytes.byteLength > 0);
      assert.equal(coordinator.isBusy, false, "the active slot must be released once the real request settles");
    }),
);

void test(
  "integration: submitting for a sourceGraphHash the coordinator never registered (never opened whole-source first) refuses UNKNOWN_SOURCE, never touching the filesystem",
  () =>
    withTempDir(async (dir) => {
      const gltfJson = buildTwoNodeHierarchyGltfJson();
      const gltfPath = join(dir, "hierarchy.gltf");
      await writeFile(gltfPath, JSON.stringify(gltfJson), "utf8");

      const coordinator = new PreviewSubsetPruneCoordinator();
      // Deliberately never call registerOpenSource for this hash -- this
      // is the "renderer names a source by a hash this process never
      // opened" case the FILESYSTEM-AUTHORITY BOUNDARY doc comment
      // describes.
      const admission = coordinator.submit("a-hash-this-process-never-opened", [0]);
      assert.equal(admission.accepted, true);
      if (!admission.accepted) return;
      const outcome = await admission.outcome;
      assert.equal(outcome.kind, "UNKNOWN_SOURCE");
    }),
);
