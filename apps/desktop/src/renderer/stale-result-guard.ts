/**
 * RSP-5 correction §5/§6: the two guard predicates `App.tsx`'s
 * `onOutcome` handler uses to prevent a late, superseded async result
 * from ever overwriting the currently-displayed selection -- extracted
 * into small, named, directly-testable functions rather than left as
 * inline `!==` checks, so RSP-5 correction §6's "stale-result
 * suppression" regression scenario has real automated coverage (a race
 * condition is easy to get subtly wrong -- e.g. inverting the
 * comparison, or comparing the wrong pair of values -- so the predicate
 * itself, not just its call sites, is worth testing directly).
 *
 * Two distinct staleness checks exist because two distinct kinds of
 * "supersession" can happen:
 *
 *  1. A `HeavyJobOutcomeEvent` arrives for a job the UI is no longer
 *     tracking (e.g. the user started a second import before the
 *     first's event arrived, or cancelled and started again) --
 *     {@link isStaleHeavyJobOutcomeEvent}.
 *  2. A `loadSourceForPreview` promise resolves after a NEWER
 *     `PreviewSceneHandle` has already replaced the one it was loading
 *     into (the single-canvas constraint means every `PREVIEW_READY`
 *     event disposes the previous scene and creates a fresh handle
 *     before awaiting the load) -- {@link isSupersededPreviewLoad}.
 *
 * A third, composed predicate -- {@link shouldApplyPreviewLoadOutcome} --
 * adds RSP-5 consolidated prompt §4A's own terminal-render-failure gate
 * on top of (2): even a load that was never superseded must still be
 * discarded once ITS OWN viewport's render loop has already failed
 * terminally while the load was in flight (a `PreviewViewportHandle`
 * whose `hasRenderFailed` is `true` can never become genuinely Ready
 * again). `App.tsx`'s own `.then()` success/failure branches AND its
 * `.catch()` rejection handler both call this ONE function rather than
 * duplicating the two-check gate inline, so both paths -- an expected
 * `PreviewLoadResult` and an unexpected thrown/rejected promise alike --
 * are governed by the identical, single-source-of-truth decision.
 */

/**
 * True when `eventJobId` does not match the job the UI is currently
 * tracking (`activeJobId`) -- this event is a straggler from a previous
 * request and must be ignored.
 */
export function isStaleHeavyJobOutcomeEvent(eventJobId: string, activeJobId: string | undefined): boolean {
  return eventJobId !== activeJobId;
}

/**
 * True when the `PreviewSceneHandle` a `loadSourceForPreview` call was
 * started against (`loadedForHandle`) is no longer the one the UI
 * currently holds (`currentHandle`) -- a newer import has already
 * disposed it and created a fresh one, so this load's result must be
 * discarded rather than applied.
 */
export function isSupersededPreviewLoad<T>(currentHandle: T | undefined, loadedForHandle: T): boolean {
  return currentHandle !== loadedForHandle;
}

/**
 * True when a settled `loadSourceForPreview(...)` outcome for
 * `loadedForViewport` -- its resolved result OR an unexpected rejection
 * alike -- should actually be applied to the UI right now, given the
 * viewport the UI currently holds (`currentViewport`, `undefined` once
 * disposed with no replacement). False whenever EITHER this load has
 * been superseded by a newer attempt ({@link isSupersededPreviewLoad})
 * OR this exact viewport's own render loop has already failed
 * terminally (RSP-5 consolidated prompt §4A) while the load was still
 * in flight -- see this module's own top doc comment for the full
 * rationale. `App.tsx` calls this ONE function identically before every
 * branch of its `.then()`/`.catch()` chain, so none of them can ever
 * silently overwrite a newer or already-terminal state.
 */
export function shouldApplyPreviewLoadOutcome<T extends { readonly hasRenderFailed: boolean }>(
  currentViewport: T | undefined,
  loadedForViewport: T,
): boolean {
  if (isSupersededPreviewLoad(currentViewport, loadedForViewport)) {
    return false;
  }
  return !loadedForViewport.hasRenderFailed;
}
