/**
 * RSP-5 correction §6, scenario 6 (partial), extended by RSP-5
 * consolidated prompt §4: direct regression coverage for the guard
 * predicates `App.tsx` relies on to prevent a late, superseded, or
 * already-terminally-dead async result from overwriting the currently-
 * displayed selection. See ./stale-result-guard.ts's own doc comment for
 * why these are extracted and tested directly rather than only exercised
 * through the full rendered component (this repository has no renderer
 * component-testing infrastructure -- jsdom/React Testing Library --
 * and introducing one purely for this correction is out of scope; the
 * live, full UI expression of stale-result suppression is additionally
 * verified by RSP-5 correction §6's own required Electron smoke test:
 * cancel/retry and repeated imports, watched live).
 *
 * The four `"controlled async race"` tests below (RSP-5 consolidated
 * prompt §4's own explicit requirement: "deterministic async evidence
 * .. controlled/deferred-promise tests .. not GUI timing") exercise
 * `shouldApplyPreviewLoadOutcome` -- the exact composed predicate
 * `App.tsx`'s own `.then()`/`.catch()` chain calls -- through a small
 * `runAttempt` harness below that mirrors that chain's real shape
 * (await the settlement, then gate on the SAME shared predicate) using
 * genuine, manually-controlled `Promise`s (a {@link deferred} helper),
 * never real wall-clock timing or a mocked/simplified stand-in for the
 * actual gate.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { isStaleHeavyJobOutcomeEvent, isSupersededPreviewLoad, shouldApplyPreviewLoadOutcome } from "./stale-result-guard.ts";

void test("isStaleHeavyJobOutcomeEvent: an event for the currently-tracked job is NOT stale", () => {
  assert.equal(isStaleHeavyJobOutcomeEvent("job-1", "job-1"), false);
});

void test("isStaleHeavyJobOutcomeEvent: an event for a different (older/superseded) job IS stale", () => {
  assert.equal(isStaleHeavyJobOutcomeEvent("job-1", "job-2"), true);
});

void test("isStaleHeavyJobOutcomeEvent: an event arriving while no job is tracked (activeJobId undefined) IS stale", () => {
  assert.equal(isStaleHeavyJobOutcomeEvent("job-1", undefined), true);
});

void test("isSupersededPreviewLoad: a load result for the handle the UI still holds is NOT superseded", () => {
  const handle = { id: "scene-handle-1" };
  assert.equal(isSupersededPreviewLoad(handle, handle), false);
});

void test("isSupersededPreviewLoad: a load result for a handle the UI has since replaced (single-canvas dispose-and-recreate) IS superseded", () => {
  const olderHandle = { id: "scene-handle-1" };
  const currentHandle = { id: "scene-handle-2" };
  assert.equal(isSupersededPreviewLoad(currentHandle, olderHandle), true);
});

void test("isSupersededPreviewLoad: a load result arriving while the UI holds no handle at all (disposed, none created yet) IS superseded", () => {
  const olderHandle = { id: "scene-handle-1" };
  assert.equal(isSupersededPreviewLoad(undefined, olderHandle), true);
});

void test("isSupersededPreviewLoad: two structurally-identical-but-distinct handle objects are correctly told apart (reference identity, never accidental structural equality)", () => {
  // Guards against a regression that would compare by value instead of
  // by reference -- exactly the mistake that would make this predicate
  // silently accept a stale result whose handle happens to look the
  // same as the current one.
  const currentHandle = { id: "scene-handle-1" };
  const structurallyIdenticalOlderHandle = { id: "scene-handle-1" };
  assert.equal(isSupersededPreviewLoad(currentHandle, structurallyIdenticalOlderHandle), true);
});

void test("shouldApplyPreviewLoadOutcome: applies for the current, non-render-failed viewport", () => {
  const viewport = { hasRenderFailed: false };
  assert.equal(shouldApplyPreviewLoadOutcome(viewport, viewport), true);
});

void test("shouldApplyPreviewLoadOutcome: never applies once superseded, even when the stale viewport has not itself failed", () => {
  const current = { hasRenderFailed: false };
  const stale = { hasRenderFailed: false };
  assert.equal(shouldApplyPreviewLoadOutcome(current, stale), false);
});

void test("shouldApplyPreviewLoadOutcome: never applies for a viewport that is still current but whose OWN render loop has already failed terminally (RSP-5 consolidated prompt §4A) -- supersession alone is not the only reason to discard a late completion", () => {
  const viewport = { hasRenderFailed: true };
  // Still the CURRENT viewport (reference-equal) -- proves the
  // render-failed check is a genuinely independent second gate, not
  // merely folded into the supersession check.
  assert.equal(shouldApplyPreviewLoadOutcome(viewport, viewport), false);
});

/** Deferred-promise helper: lets a test control exactly when and how a promise settles, independent of real wall-clock timing. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void } {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface FakeViewport {
  readonly label: string;
  hasRenderFailed: boolean;
}

type FakeLoadResult = "LOADED" | "LOAD_FAILED";
type AttemptOutcome = "APPLIED_LOADED" | "APPLIED_LOAD_FAILED" | "APPLIED_REJECTED" | "IGNORED";

/**
 * A faithful mirror of `App.tsx`'s own `.then(loadResult => {...
 * shouldApplyPreviewLoadOutcome ...}).catch(error => {...
 * shouldApplyPreviewLoadOutcome ...})` chain shape, reduced to a return
 * value instead of `setState` calls, but calling the exact SAME shared
 * predicate the real code calls. `current` mirrors `viewportRef` (a
 * plain mutable box, read at settlement time -- never captured early),
 * `viewport` mirrors the `viewport` this one attempt closed over at
 * ACCEPT time (see {@link acceptAttempt}), and `pending` is the
 * caller-controlled deferred promise standing in for
 * `loadSourceForPreview(...)`.
 */
async function runAttempt(
  current: { viewport: FakeViewport | undefined },
  viewport: FakeViewport,
  pending: Promise<FakeLoadResult>,
): Promise<AttemptOutcome> {
  try {
    const loadResult = await pending;
    if (!shouldApplyPreviewLoadOutcome(current.viewport, viewport)) {
      return "IGNORED";
    }
    return loadResult === "LOADED" ? "APPLIED_LOADED" : "APPLIED_LOAD_FAILED";
  } catch {
    if (!shouldApplyPreviewLoadOutcome(current.viewport, viewport)) {
      return "IGNORED";
    }
    return "APPLIED_REJECTED";
  }
}

/**
 * Mirrors `App.tsx`'s own synchronous `viewportRef.current = viewport`
 * at ACCEPT time -- happening immediately, well before any `await`,
 * exactly like the real `PREVIEW_READY` handler. This is what makes
 * "the most recently ACCEPTED attempt wins" hold regardless of which
 * promise happens to settle first.
 */
function acceptAttempt(current: { viewport: FakeViewport | undefined }, label: string): FakeViewport {
  const viewport: FakeViewport = { label, hasRenderFailed: false };
  current.viewport = viewport;
  return viewport;
}

void test("controlled async race (1): a second attempt (B) accepted while the first (A) is still pending becomes authoritative, whichever of the two deferred promises actually settles first", async () => {
  const current: { viewport: FakeViewport | undefined } = { viewport: undefined };

  const viewportA = acceptAttempt(current, "A");
  const loadA = deferred<FakeLoadResult>();
  const attemptA = runAttempt(current, viewportA, loadA.promise);

  const viewportB = acceptAttempt(current, "B");
  const loadB = deferred<FakeLoadResult>();
  const attemptB = runAttempt(current, viewportB, loadB.promise);

  // B's own load settles FIRST here -- proving order of SETTLEMENT does
  // not decide the outcome; order of ACCEPTANCE does.
  loadB.resolve("LOADED");
  loadA.resolve("LOADED");

  const [resultA, resultB] = await Promise.all([attemptA, attemptB]);
  assert.equal(resultB, "APPLIED_LOADED", "B is the current attempt and must apply");
  assert.equal(resultA, "IGNORED", "A was superseded by B before either settled and must never apply");
});

void test("controlled async race (2): a stale attempt (A) that later FAILS can never overwrite a newer attempt (B) that already succeeded -- the shared gate runs before the success/failure branch, not only on the success path", async () => {
  const current: { viewport: FakeViewport | undefined } = { viewport: undefined };

  const viewportA = acceptAttempt(current, "A");
  const loadA = deferred<FakeLoadResult>();
  const attemptA = runAttempt(current, viewportA, loadA.promise);

  const viewportB = acceptAttempt(current, "B");
  const loadB = deferred<FakeLoadResult>();
  const attemptB = runAttempt(current, viewportB, loadB.promise);

  // B succeeds first...
  loadB.resolve("LOADED");
  assert.equal(await attemptB, "APPLIED_LOADED");

  // ...then A, already stale, finally settles as a FAILURE.
  loadA.resolve("LOAD_FAILED");
  assert.equal(await attemptA, "IGNORED", "a stale failure must never overwrite the newer success, exactly like a stale success would not");
});

void test("controlled async race (3): a viewport disposed with no replacement (current viewport becomes undefined, e.g. cancel) before its own pending load settles is never resurrected by that late settlement", async () => {
  const current: { viewport: FakeViewport | undefined } = { viewport: undefined };

  const viewportA = acceptAttempt(current, "A");
  const loadA = deferred<FakeLoadResult>();
  const attemptA = runAttempt(current, viewportA, loadA.promise);

  // The user cancels / the viewport is disposed with no replacement --
  // mirrors App.tsx's own unmount-cleanup `viewportRef.current = undefined`.
  current.viewport = undefined;

  loadA.resolve("LOADED");
  assert.equal(await attemptA, "IGNORED", "a load settling for a disposed viewport must never resurrect it");
});

void test("controlled async race (4): accepted-A, rejected-B (a genuine promise rejection, not just a LOAD_FAILED status), accepted-C -- only C's outcome is ever applied, whatever order the three settle in", async () => {
  const current: { viewport: FakeViewport | undefined } = { viewport: undefined };

  const viewportA = acceptAttempt(current, "A");
  const loadA = deferred<FakeLoadResult>();
  const attemptA = runAttempt(current, viewportA, loadA.promise);

  const viewportB = acceptAttempt(current, "B");
  const loadB = deferred<FakeLoadResult>();
  const attemptB = runAttempt(current, viewportB, loadB.promise);

  const viewportC = acceptAttempt(current, "C");
  const loadC = deferred<FakeLoadResult>();
  const attemptC = runAttempt(current, viewportC, loadC.promise);

  // Deliberately out-of-acceptance-order settlement: C (the newest)
  // settles first, then the genuinely-rejected B, then the stale A --
  // proving the final coherent state depends only on which viewport is
  // CURRENT at each settlement, never on settlement order.
  loadC.resolve("LOADED");
  const resultC = await attemptC;

  loadB.reject(new Error("simulated unexpected load rejection"));
  const resultB = await attemptB;

  loadA.resolve("LOADED");
  const resultA = await attemptA;

  assert.equal(resultC, "APPLIED_LOADED", "C is the current attempt when it settles and must apply");
  assert.equal(resultB, "IGNORED", "B was already superseded by C by the time its rejection settles");
  assert.equal(resultA, "IGNORED", "A was already superseded (by B, then C) by the time it settles");

  // Coherent final state: exactly one outcome was ever applied, and the
  // UI's own notion of "current" still points at C.
  assert.equal(current.viewport, viewportC);
});
