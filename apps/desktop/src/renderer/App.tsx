// RetroStage Prep — renderer shell, RSP-5 task 15 correction §3/§4, and
// the RSP-5 consolidated pass §3/§4A/§4B (2026-09-21): a functional
// source-preview workbench (compact toolbar, dominant resizable
// INTERACTIVE viewport with a real running render loop, automatic
// framing, and now selection-aware viewport picking; restrained
// inventory + inspector column; expandable diagnostics area) with
// coherent UI state across accepted/rejected imports. Deliberately NOT
// full recipe/export/A-B tooling -- that is later RSP scope, not this
// screen's.
//
// STATE-COHERENCE STRATEGY (RSP-5 task 15 correction §4 -- chosen and
// documented here, per that correction's explicit requirement to commit
// to exactly one strategy): "keep last, with explicit separate labels."
// A blocked or errored import NEVER silently clears already-rendered
// geometry or already-inspected data -- `viewportShowing` (the identity
// of what is actually live in the canvas right now) and `lastLoaded`
// (the last successfully inspected result, kept for the inspector
// column) both persist across a failed/blocked attempt, exactly as
// before this correction. What changes: every non-idle `PreviewStatus`
// now always carries the CURRENT ATTEMPT's own `identity` (tracked via
// `currentAttemptRef`, set the moment an import is accepted -- see
// `handleImportClick` -- and refreshed once a `PreviewSourceSnapshot`/
// `InspectionResult` resolves a possibly-different staged name and its
// real `sourceGraphHash`), so the toolbar's source name and status badge
// always describe the current attempt and never silently fall back to a
// stale, previously-loaded file's identity. Both the viewport and the
// inspector column separately compare what they are currently DISPLAYING
// against that current-attempt identity and render an explicit "showing
// a previous import" label whenever they differ.
//
// IDENTITY (RSP-5 consolidated prompt §4B, 2026-09-21): that comparison
// used to be bare `fileName` string equality, which cannot distinguish
// two different sources that happen to share a file name (e.g. two
// different "model.glb" imports). `AttemptIdentity` below replaces that
// with `jobId` -- a fresh `randomUUID()` minted once per import attempt
// by `apps/desktop/src/main/heavy-job-coordinator.ts`'s own
// `createHeavyJobId()`, already threaded through every
// `RetrostagePrepHeavyJobOutcomeEvent` variant -- as the sole,
// authoritative equality key (see `sameAttempt` below). `fileName` and
// `sourceGraphHash` are carried alongside it purely as human-readable/
// diagnostic labels, never used for equality themselves.
//
// RENDER-FAILURE TERMINALITY (RSP-5 consolidated prompt §4A,
// 2026-09-21): the old `isSupersededPreviewLoad` check below only ever
// covered a NEWER import replacing this one -- it did not cover a
// pending `loadSourceForPreview(...).then(...)` completion racing a
// render failure that has ALREADY made THIS SAME viewport terminally
// dead (see `PreviewViewportHandle.hasRenderFailed`'s own doc comment in
// `@retrostage-prep/preview-babylon`). `./stale-result-guard.ts`'s
// `shouldApplyPreviewLoadOutcome` now composes both checks into one
// shared, directly-tested predicate (RSP-5 consolidated prompt §4's own
// deterministic race-condition coverage lives in that module's own test
// file); every branch of that `.then()` (and its `.catch()`, and the
// `createPreviewViewport(...)` call itself) is gated on it, so a dead
// viewport's render-failure error status can never be silently
// overwritten by a late "loaded" (or any other) status.
import { useEffect, useRef, useState } from "react";
import {
  applySelectionHighlight,
  buildPreviewContentIndex,
  buildSubsetInventory,
  computeSubsetResourceBudgetEstimate,
  createPreviewViewport,
  initializePreviewDecoderPolicy,
  loadSourceForPreview,
  loadSubsetPreview,
  resolveMaterialUsers,
  resolveTextureUsers,
} from "@retrostage-prep/preview-babylon";
import type { PreviewContentIndex, PreviewLoadResult, PreviewViewportHandle } from "@retrostage-prep/preview-babylon";
import type { InspectionResult } from "@retrostage-prep/inspection";
import type {
  RetrostagePrepHeavyJobOutcomeEvent,
  RetrostagePrepPreviewSubsetPruneOutcomeEvent,
  RetrostagePrepPrimitiveGeometrySemanticsEntry,
} from "./preload-api";
import type { BlockedCategory } from "./blocked-category";
import { describePreviewLoadRefusal } from "./preview-load-result-description.ts";
import { DiagnosticsPanel, type DiagnosticsPanelDiagnostic } from "./diagnostics-panel";
import { InspectionInventory, type InventorySelection } from "./inspection-inventory";
import { SubsetPreviewPanel } from "./subset-preview-panel.tsx";
import { nodeIndicesForSelection } from "./subset-selection.ts";
import { isStaleHeavyJobOutcomeEvent, shouldApplyPreviewLoadOutcome } from "./stale-result-guard.ts";

/**
 * RSP-5 consolidated prompt §4B -- see this module's own top doc comment
 * ("IDENTITY") for the full rationale. `jobId` is the ONLY field
 * `sameAttempt` compares; `fileName`/`sourceGraphHash` are labels.
 */
interface AttemptIdentity {
  readonly jobId: string;
  readonly fileName: string;
  /** Known once this attempt's `InspectionResult` exists (from the `PREVIEW_READY` outcome event onward) -- `undefined` while still importing/inspecting. */
  readonly sourceGraphHash: string | undefined;
}

function sameAttempt(a: AttemptIdentity | undefined, b: AttemptIdentity | undefined): boolean {
  if (a === undefined || b === undefined) return false;
  return a.jobId === b.jobId;
}

/** Fallback identity for an error that occurs before any real attempt exists (e.g. a queue-full rejection) -- mirrors the previous build's own `"(unknown source)"` fallback label, now wrapped in `AttemptIdentity` shape. Never compared as genuinely `sameAttempt` as anything (its `jobId` is not a real job id). */
function placeholderIdentity(previous: AttemptIdentity | undefined): AttemptIdentity {
  return previous ?? { jobId: "(no attempt)", fileName: "(unknown source)", sourceGraphHash: undefined };
}

type PreviewStatus =
  | { readonly kind: "idle" }
  | { readonly kind: "importing"; readonly identity: AttemptIdentity }
  | { readonly kind: "loading"; readonly identity: AttemptIdentity }
  | {
      readonly kind: "loaded";
      readonly identity: AttemptIdentity;
      readonly result: InspectionResult;
      /** RSP-6A CORR1: precomputed off the renderer thread -- see `RetrostagePrepPrimitiveGeometrySemanticsEntry`'s own doc comment (`./preload-api.d.ts`). */
      readonly geometrySemantics: readonly RetrostagePrepPrimitiveGeometrySemanticsEntry[];
    }
  | {
      readonly kind: "blocked";
      readonly identity: AttemptIdentity;
      readonly category: BlockedCategory;
      readonly reason: string;
      readonly diagnostics: readonly DiagnosticsPanelDiagnostic[];
      /**
       * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the
       * whole-source `InspectionResult` behind this refusal, when known.
       * Populated only for a LOAD-stage refusal (`loadSourceForPreview`
       * already had it -- see the `.then()` branch below), never for an
       * INTAKE-stage refusal (before any `InspectionResult` existed).
       * Drives the `SubsetPreviewPanel` for the `"PREVIEW_BUDGET"` case
       * -- never used to bypass or reinterpret the refusal itself.
       */
      readonly sourceResult?: InspectionResult;
    }
  | { readonly kind: "error"; readonly identity: AttemptIdentity; readonly message: string };

interface LastLoaded {
  readonly identity: AttemptIdentity;
  readonly result: InspectionResult;
  /** RSP-6A CORR1: see `PreviewStatus`'s own `"loaded"` variant doc comment above. */
  readonly geometrySemantics: readonly RetrostagePrepPrimitiveGeometrySemanticsEntry[];
}

const MIN_INSPECTOR_WIDTH = 260;
const MAX_INSPECTOR_WIDTH = 560;
const DEFAULT_INSPECTOR_WIDTH = 320;

/**
 * Maps a non-LOADED/non-LOAD_FAILED `PreviewLoadResult` to its
 * {@link BlockedCategory}. RSP-5 task 15 correction (2026-09-21): takes
 * the full result, not just `.status`, because `REFUSED_BLOCKING_EXTENSION`
 * now carries a per-extension refusal reason (see
 * `@retrostage-prep/preview-babylon`'s `PreviewExtensionRefusalReason`) --
 * this build must never claim "no decoder" for a source blocked only by an
 * UNSUPPORTED_REQUIRED (recognized-feature-gap) extension. If a result
 * carries a genuine NO_DECODER entry at all, that takes priority (it is
 * the strictly more certain, never-fixable-by-a-future-build refusal).
 */
function previewCategoryFor(
  loadResult: Exclude<PreviewLoadResult, { readonly status: "LOADED" } | { readonly status: "LOAD_FAILED" }>,
): BlockedCategory {
  switch (loadResult.status) {
    case "REFUSED_BLOCKING_EXTENSION":
      return loadResult.blockingExtensions.some((entry) => entry.reason === "NO_DECODER")
        ? "PREVIEW_EXTENSION_NO_DECODER"
        : "PREVIEW_EXTENSION_UNSUPPORTED";
    case "REFUSED_BUDGET_EXCEEDED":
      return "PREVIEW_BUDGET";
    case "REFUSED_UNSAFE_RESOURCE_METADATA":
      return "PREVIEW_UNSAFE_METADATA";
    case "REFUSED_MALFORMED_SNAPSHOT":
      return "PREVIEW_MALFORMED";
  }
}

/**
 * The set of live Babylon objects a given inventory selection currently
 * resolves to, via the load's own {@link PreviewContentIndex} -- RSP-5
 * consolidated prompt §3. Returns `PreviewContentIndex["allMeshes"]`'s
 * own element type (an indexed-access type) rather than importing
 * `AbstractMesh` from `@babylonjs/core` directly, preserving this
 * module's own documented boundary of only depending on Babylon
 * indirectly, through the already-owned `@retrostage-prep/preview-babylon`
 * package. "image"-kind selections resolve to no meshes: this pass does
 * not model a direct image->mesh relationship (only material->texture
 * slots are resolved, per `resolveTextureUsers`'s own contract).
 */
function meshesForSelection(
  selection: InventorySelection | undefined,
  contentIndex: PreviewContentIndex | undefined,
  inspectionResult: InspectionResult | undefined,
): PreviewContentIndex["allMeshes"] {
  if (selection === undefined || contentIndex === undefined) return [];
  if (selection.kind === "mesh") return contentIndex.meshesByMeshLocator.get(selection.locatorValue) ?? [];
  if (selection.kind === "material") return resolveMaterialUsers(selection.locatorValue, contentIndex);
  if (selection.kind === "texture") {
    return inspectionResult !== undefined ? resolveTextureUsers(inspectionResult, selection.locatorValue, contentIndex).meshes : [];
  }
  return [];
}

const STATUS_BADGE: Readonly<Record<PreviewStatus["kind"], string>> = {
  idle: "○ No source",
  importing: "◌ Inspecting…",
  loading: "◌ Loading…",
  loaded: "✓ Ready",
  blocked: "⛔ Blocked",
  error: "⛔ Error",
};

// Runs exactly once for the whole renderer process lifetime -- must be
// called before any `createPreviewViewport`/`loadSourceForPreview`, per
// `@retrostage-prep/preview-babylon`'s own documented requirement.
initializePreviewDecoderPolicy();

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<PreviewViewportHandle | undefined>(undefined);
  const activeJobIdRef = useRef<string | undefined>(undefined);
  // The current attempt's own identity -- see this module's top doc
  // comment ("IDENTITY"/"STATE-COHERENCE STRATEGY"). Set the moment an
  // import is accepted (`handleImportClick`) and refreshed once a
  // `PreviewSourceSnapshot`/`InspectionResult` resolves a (possibly
  // different) staged name and real `sourceGraphHash`; every non-idle
  // `PreviewStatus` below carries this same value as its own `identity`.
  const currentAttemptRef = useRef<AttemptIdentity | undefined>(undefined);
  // The per-load identity index mapping this load's own inspection
  // structural locators to the live Babylon objects actually in the
  // scene right now -- RSP-5 consolidated prompt §3. Mirrored into a
  // ref (alongside the `contentIndex` state used for rendering) so the
  // `onMeshPicked` viewport callback -- created once per
  // `createPreviewViewport` call, before this index exists -- can always
  // read the CURRENT index rather than a stale one captured at creation
  // time. Cleared to `undefined` at the exact moment the live viewport
  // it was built from is disposed (see the `PREVIEW_READY` branch
  // below), even though `lastLoaded` (inspector display data) is kept --
  // this is what lets a "Frame selected"/"Frame users" action correctly
  // disable itself once the underlying geometry is gone, without losing
  // the inspector's own last-known data.
  const contentIndexRef = useRef<PreviewContentIndex | undefined>(undefined);
  // The meshes this handle most recently applied `showBoundingBox` to --
  // so the selection-highlight effect below can un-highlight exactly
  // those before highlighting a new selection's meshes.
  const previouslyHighlightedRef = useRef<PreviewContentIndex["allMeshes"]>([]);
  // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the requestId
  // of the subset-preview request currently in flight (or most recently
  // resolved) -- mirrors `activeJobIdRef`'s own role for the whole-source
  // heavy-import flow, reused through the same generic
  // `isStaleHeavyJobOutcomeEvent` predicate (plain string comparison) so
  // a late outcome for a superseded/cancelled request is ignored rather
  // than applied.
  const activeSubsetRequestIdRef = useRef<string | undefined>(undefined);
  // The whole-source InspectionResult and exact selected-node-locator
  // Set a subset-preview request was actually submitted with -- captured
  // at request-submission time (`handlePreviewSubsetSelection`) so the
  // response handler recomputes `computeSubsetResourceBudgetEstimate`
  // for the SAME set that was actually pruned, never whatever
  // `subsetSelection` state happens to hold once the response arrives
  // (which could, in principle, have already changed while the request
  // was in flight).
  const pendingSubsetContextRef = useRef<
    { readonly wholeSourceResult: InspectionResult; readonly selectedNodeLocatorValues: ReadonlySet<string> } | undefined
  >(undefined);
  // The live Babylon meshes a successful Tier 2 subset-preview load most
  // recently produced -- the subset-preview counterpart to
  // `contentIndexRef`, needed because "Frame all" must keep working
  // while a bounded subset (never indexed by `buildPreviewContentIndex`
  // -- see `./subset-preview-panel.tsx`'s own top doc comment on why
  // mesh-picking/selection is deliberately not wired for this mode) is
  // what is actually live in the viewport.
  const subsetViewportMeshesRef = useRef<PreviewContentIndex["allMeshes"]>([]);
  const [status, setStatus] = useState<PreviewStatus>({ kind: "idle" });
  // The identity of what is currently, actually rendered live in the
  // viewport -- distinct from `lastLoaded` (inspector data) and from the
  // current attempt's own identity (`status.identity`): disposing the
  // old scene to attempt a new preview-stage load (see the
  // `PREVIEW_READY` branch below) really does empty the canvas even when
  // `lastLoaded` still holds the previous InspectionResult for the
  // inspector column, and an intake-level `BLOCKED`/stalled outcome for
  // a NEW file deliberately leaves this unchanged (the live scene was
  // never touched).
  const [viewportShowing, setViewportShowing] = useState<AttemptIdentity | undefined>(undefined);
  const [lastLoaded, setLastLoaded] = useState<LastLoaded | undefined>(undefined);
  const [contentIndex, setContentIndex] = useState<PreviewContentIndex | undefined>(undefined);
  // RSP-5 consolidated prompt §3: the current inventory selection,
  // lifted out of `InspectionInventory` so both list-click selection and
  // viewport click-picking (`onMeshPicked` below) stay in sync. Cleared
  // on a successful NEW load replacing the previous one ("clear/remap
  // safely on successful replacement"); deliberately NOT cleared when a
  // new attempt is merely accepted/blocked before replacing anything --
  // "a blocked attempt retains previous preview's selection ownership
  // clearly."
  const [selection, setSelection] = useState<InventorySelection | undefined>(undefined);
  // True when the most recent successful load produced zero meshes with
  // real geometry to frame (`FrameOutcome === "EMPTY_BOUNDS"`) -- an
  // honest, additive disclosure (RSP-5 task 15 correction §3/§6: "do not
  // declare all tasks complete with an empty viewport") distinct from an
  // actual load/render FAILURE: inspection and loading both genuinely
  // succeeded here, there is simply nothing with geometry in this
  // particular source to display.
  const [viewportEmpty, setViewportEmpty] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(DEFAULT_INSPECTOR_WIDTH);
  // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the creator's
  // current node-locator selection for a bounded subset preview -- see
  // `./subset-preview-panel.tsx`'s own top doc comment for why NODE
  // locator, never name/mesh asset. Reset to empty whenever a genuinely
  // NEW import attempt begins (`handleImportClick`'s ACCEPTED branch) --
  // a previous attempt's own subset-selection context is always stale
  // once a different source is being imported.
  const [subsetSelection, setSubsetSelection] = useState<ReadonlySet<string>>(new Set());
  const [subsetPreviewBusy, setSubsetPreviewBusy] = useState(false);
  const [subsetPreviewError, setSubsetPreviewError] = useState<string | undefined>(undefined);
  // Non-`undefined` for exactly as long as a Tier 2 bounded subset
  // render is what is actually live in the viewport canvas -- drives
  // this module's own always-visible "bounded preview, not the complete
  // source" banner (RSP-5 FINAL CORRECTION §5.3), never merely "a subset
  // was requested" (a still-in-flight or refused request leaves this
  // `undefined`).
  const [subsetPreviewLoaded, setSubsetPreviewLoaded] = useState<
    | {
        readonly keptSelectedNodeCount: number;
        readonly passthroughAncestorNodeCount: number;
        readonly removedNodeCount: number;
      }
    | undefined
  >(undefined);

  useEffect(() => {
    return () => {
      viewportRef.current?.dispose();
      viewportRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = window.retrostagePrep.onOutcome((event: RetrostagePrepHeavyJobOutcomeEvent) => {
      // Ignore a late event for a job this UI is no longer tracking
      // (e.g. a previous import's stragglers) -- only one import is
      // shown at a time in this minimal flow.
      if (isStaleHeavyJobOutcomeEvent(event.jobId, activeJobIdRef.current)) {
        return;
      }

      if (event.kind === "STALLED_NO_PROGRESS") {
        setStatus({
          kind: "error",
          identity: placeholderIdentity(currentAttemptRef.current),
          message: `import stalled after ${String(event.stallMs)}ms with no progress`,
        });
        return;
      }
      if (event.kind === "BLOCKED") {
        // Refused before ever reaching preview staging -- the live scene
        // (if any) was never touched, so `viewportShowing`/`contentIndex`
        // are unchanged and whatever was rendering (and whatever was
        // selected) is still genuinely rendering/selected. This status
        // still carries the CURRENT attempt's own identity (never the
        // previous load's), so the toolbar/inspector below can tell the
        // two apart -- see this module's top doc comment.
        setStatus({
          kind: "blocked",
          identity: { jobId: event.jobId, fileName: currentAttemptRef.current?.fileName ?? "(unknown source)", sourceGraphHash: undefined },
          category: "INTAKE_REFUSED",
          reason: event.reason,
          diagnostics: event.diagnostics,
        });
        return;
      }

      // "PREVIEW_READY" -- inspection is already complete (event.result
      // is a real InspectionResult, carrying its own sourceGraphHash) --
      // only the Babylon load/render of the actual meshes is still ahead.
      // No explicit `AttemptIdentity` annotation here: leaving `sourceGraphHash`
      // inferred as the definite `string` `event.result.sourceGraphHash` (an
      // `InspectionResult`'s own required field) already is -- rather than
      // widening it to `string | undefined` -- lets `buildPreviewContentIndex`
      // below be called directly, with no defensive fallback needed for a
      // value that is, in fact, always present by this point.
      const attemptIdentity = {
        jobId: event.jobId,
        fileName: event.snapshot.primaryFileName,
        sourceGraphHash: event.result.sourceGraphHash,
      };
      currentAttemptRef.current = attemptIdentity;
      setStatus({ kind: "loading", identity: attemptIdentity });
      const canvas = canvasRef.current;
      if (!canvas) {
        setStatus({ kind: "error", identity: attemptIdentity, message: "preview canvas is not mounted" });
        return;
      }
      // A single <canvas> can only host one live Babylon engine at a
      // time, so the previous viewport is disposed before attempting the
      // new one -- see ./App.tsx's own module doc comment. From this
      // point until a new LOADED result arrives, the viewport is
      // genuinely empty; `lastLoaded` (inspector data) and `selection`
      // are kept as-is so the "previous import" framing below stays
      // honest either way, while `contentIndex` (tied to the now-
      // disposed live meshes) is cleared -- it must not be used to frame
      // geometry that no longer exists.
      viewportRef.current?.dispose();
      setViewportShowing(undefined);
      setViewportEmpty(false);
      setContentIndex(undefined);
      contentIndexRef.current = undefined;

      // RSP-5 consolidated prompt §4A: a synchronous failure creating
      // the viewport (e.g. a WebGL context creation failure) must not be
      // left as an unhandled throw inside this event handler.
      let viewport: PreviewViewportHandle;
      try {
        viewport = createPreviewViewport(canvas, {
          onRenderFailure: (error) => {
            // Defense-in-depth staleness guard, matching
            // `isSupersededPreviewLoad`'s own discipline: this callback
            // can only ever fire for THIS viewport (its own render loop
            // stops itself on/after dispose -- see preview-viewport.ts),
            // but a newer import replacing `viewportRef.current` right
            // as this fires is still checked explicitly rather than
            // assumed away.
            if (viewportRef.current !== viewport) {
              return;
            }
            const message = error instanceof Error ? error.message : String(error);
            // A LOADED status must not keep claiming success once actual
            // rendering has genuinely failed -- clear the (now
            // untrustworthy) live viewport and its content index, and
            // report a recoverable error naming the source that failed.
            // `lastLoaded`/`selection` are deliberately left alone: the
            // earlier INSPECTION itself did not fail, only rendering.
            setViewportShowing(undefined);
            setContentIndex(undefined);
            contentIndexRef.current = undefined;
            setStatus({
              kind: "error",
              identity: attemptIdentity,
              message: `rendering failed after loading (${message}) -- try importing this source again`,
            });
          },
          onMeshPicked: (mesh) => {
            // RSP-5 consolidated prompt §3: viewport click picking ->
            // matching inventory entry. Reads the CURRENT content index
            // via the ref (never a value closed over at viewport-
            // creation time, which would be stale -- the index for THIS
            // load does not even exist yet when this callback is
            // created). A miss (empty space) clears the selection; a hit
            // on a Babylon object this index cannot identify (an editor
            // helper -- excluded from the index entirely, see
            // `buildPreviewContentIndex`) leaves the current selection
            // untouched rather than being treated as a deselect.
            if (mesh === undefined) {
              setSelection(undefined);
              return;
            }
            const locatorValue = contentIndexRef.current?.meshLocatorForBabylonMesh.get(mesh);
            if (locatorValue === undefined) {
              return;
            }
            setSelection({ kind: "mesh", locatorValue });
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setStatus({
          kind: "error",
          identity: attemptIdentity,
          message: `could not create the preview viewport (${message})`,
        });
        return;
      }
      viewportRef.current = viewport;

      void loadSourceForPreview(viewport.sceneHandle, event.snapshot, event.result)
        .then((loadResult) => {
          // RSP-5 consolidated prompt §4/§4A -- see `shouldApplyPreviewLoadOutcome`'s
          // own doc comment in ./stale-result-guard.ts: false whenever this
          // load was superseded by a newer import while in flight, OR this
          // viewport's render loop already failed terminally (and
          // `onRenderFailure` above already reported the definitive error
          // status) -- a late LOADED (or any other) completion for the
          // same dead/superseded viewport must never overwrite that state.
          if (!shouldApplyPreviewLoadOutcome(viewportRef.current, viewport)) {
            return;
          }
          if (loadResult.status === "LOADED") {
            const index = buildPreviewContentIndex(loadResult.result, attemptIdentity.sourceGraphHash);
            setContentIndex(index);
            contentIndexRef.current = index;
            setSelection(undefined); // successful replacement -- clear/remap safely
            const frameOutcome = viewport.frameToMeshes(index.allMeshes);
            setViewportEmpty(frameOutcome === "EMPTY_BOUNDS");
            setLastLoaded({ identity: attemptIdentity, result: event.result, geometrySemantics: event.geometrySemantics });
            setViewportShowing(attemptIdentity);
            setStatus({ kind: "loaded", identity: attemptIdentity, result: event.result, geometrySemantics: event.geometrySemantics });
          } else if (loadResult.status === "LOAD_FAILED") {
            setStatus({ kind: "error", identity: attemptIdentity, message: loadResult.message });
          } else {
            setStatus({
              kind: "blocked",
              identity: attemptIdentity,
              category: previewCategoryFor(loadResult),
              reason: describePreviewLoadRefusal(loadResult),
              diagnostics: [],
              // RSP-5 FINAL CORRECTION §4/§7/§9/§10: this refusal happened
              // at the LOAD stage, so the whole-source InspectionResult
              // that produced it is already known -- carried through so a
              // "PREVIEW_BUDGET" refusal can drive the SubsetPreviewPanel.
              sourceResult: event.result,
            });
          }
        })
        .catch((error: unknown) => {
          // RSP-5 consolidated prompt §4A: `loadSourceForPreview` itself
          // returns a result union for every EXPECTED outcome, but an
          // unexpected throw/rejection must still surface a visible,
          // recoverable error rather than becoming a silent unhandled
          // rejection. Same shared gate as the `.then()` branch above --
          // see `shouldApplyPreviewLoadOutcome`'s own doc comment.
          if (!shouldApplyPreviewLoadOutcome(viewportRef.current, viewport)) {
            return;
          }
          const message = error instanceof Error ? error.message : String(error);
          setStatus({
            kind: "error",
            identity: attemptIdentity,
            message: `loading the preview source failed unexpectedly (${message}) -- try importing this source again`,
          });
        });
    });
    return unsubscribe;
  }, []);

  // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): subscribes to
  // every Tier 2 subset-preview request's final outcome -- mirrors the
  // whole-source `onOutcome` effect above (single-canvas dispose/recreate
  // discipline, the same `shouldApplyPreviewLoadOutcome` staleness gate),
  // scoped to this narrower request kind. Deliberately does NOT build a
  // `PreviewContentIndex` (`buildPreviewContentIndex`) for the loaded
  // result -- see `./subset-preview-panel.tsx`'s own top doc comment for
  // why mesh-picking/selection is not wired for a bounded subset render.
  useEffect(() => {
    const unsubscribe = window.retrostagePrep.onSubsetPruneOutcome((event: RetrostagePrepPreviewSubsetPruneOutcomeEvent) => {
      if (isStaleHeavyJobOutcomeEvent(event.requestId, activeSubsetRequestIdRef.current)) {
        return;
      }
      activeSubsetRequestIdRef.current = undefined;
      setSubsetPreviewBusy(false);

      if (event.kind === "SUBSET_PREVIEW_BLOCKED") {
        setSubsetPreviewError(event.reason);
        return;
      }

      // "SUBSET_PREVIEW_READY"
      setSubsetPreviewError(undefined);
      const pendingContext = pendingSubsetContextRef.current;
      const canvas = canvasRef.current;
      if (!canvas || pendingContext === undefined) {
        setSubsetPreviewError("the preview canvas is not mounted");
        return;
      }

      // A single <canvas> can only host one live Babylon engine at a time
      // -- see the whole-source PREVIEW_READY branch above for the same
      // discipline. From this point until this subset load settles, the
      // viewport is genuinely empty; the ordinary whole-source content
      // index/selection highlighting no longer describe anything live.
      viewportRef.current?.dispose();
      setViewportShowing(undefined);
      setViewportEmpty(false);
      setContentIndex(undefined);
      contentIndexRef.current = undefined;
      subsetViewportMeshesRef.current = [];
      setSubsetPreviewLoaded(undefined);

      let viewport: PreviewViewportHandle;
      try {
        viewport = createPreviewViewport(canvas, {
          onRenderFailure: (error) => {
            if (viewportRef.current !== viewport) {
              return;
            }
            const message = error instanceof Error ? error.message : String(error);
            subsetViewportMeshesRef.current = [];
            setSubsetPreviewLoaded(undefined);
            setSubsetPreviewError(`rendering failed after loading (${message}) -- try previewing this selection again`);
          },
          // Mesh-picking is deliberately not wired here -- see this
          // effect's own top doc comment.
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setSubsetPreviewError(`could not create the preview viewport (${message})`);
        return;
      }
      viewportRef.current = viewport;

      const subsetBudget = computeSubsetResourceBudgetEstimate(
        pendingContext.wholeSourceResult,
        pendingContext.selectedNodeLocatorValues,
      );
      void loadSubsetPreview(viewport.sceneHandle, event.snapshot, pendingContext.wholeSourceResult.extensionUsage, subsetBudget)
        .then((loadResult) => {
          if (!shouldApplyPreviewLoadOutcome(viewportRef.current, viewport)) {
            return;
          }
          if (loadResult.status === "LOADED") {
            // Same zero-vertex-helper exclusion `buildPreviewContentIndex`
            // applies on its own -- never a real, pickable source
            // primitive.
            const meshes = loadResult.result.meshes.filter((mesh) => mesh.getTotalVertices() > 0);
            subsetViewportMeshesRef.current = meshes;
            const frameOutcome = viewport.frameToMeshes(meshes);
            setViewportEmpty(frameOutcome === "EMPTY_BOUNDS");
            setViewportShowing(currentAttemptRef.current);
            setSubsetPreviewLoaded({
              keptSelectedNodeCount: event.keptSelectedNodeCount,
              passthroughAncestorNodeCount: event.passthroughAncestorNodeCount,
              removedNodeCount: event.removedNodeCount,
            });
          } else if (loadResult.status === "LOAD_FAILED") {
            setSubsetPreviewError(loadResult.message);
          } else {
            setSubsetPreviewError(describePreviewLoadRefusal(loadResult));
          }
        })
        .catch((error: unknown) => {
          if (!shouldApplyPreviewLoadOutcome(viewportRef.current, viewport)) {
            return;
          }
          const message = error instanceof Error ? error.message : String(error);
          setSubsetPreviewError(`loading the bounded preview failed unexpectedly (${message}) -- try again`);
        });
    });
    return unsubscribe;
  }, []);

  // RSP-5 consolidated prompt §3: apply/clear the bounded selection
  // overlay (`AbstractMesh.showBoundingBox`) whenever the selection or
  // the live content index changes, un-highlighting whatever was
  // previously highlighted first (safe even if those meshes were since
  // disposed -- `applySelectionHighlight` guards `mesh.isDisposed()`).
  useEffect(() => {
    const activeResult = status.kind === "loaded" ? status.result : lastLoaded?.result;
    const nextMeshes = meshesForSelection(selection, contentIndex, activeResult);
    applySelectionHighlight(previouslyHighlightedRef.current, nextMeshes);
    previouslyHighlightedRef.current = nextMeshes;
    // Deliberately keyed on [selection, contentIndex] only: `status`/`lastLoaded`
    // are read via `activeResult` above, and including the whole objects here
    // would re-run this effect on every unrelated status transition carrying
    // the same result (this project's ESLint config does not enable
    // `react-hooks/exhaustive-deps`, so no disable directive is needed).
  }, [selection, contentIndex]);

  function handleImportClick(): void {
    // Cancellation is handled deliberately, not incidentally (RSP-5 task
    // 15 correction §4): a dialog the user cancels (`NO_FILE_SELECTED`)
    // never starts a new attempt at all -- no jobId, no
    // `currentAttemptRef` update, no status change -- so whatever the UI
    // was already showing (idle, or a previous loaded/blocked attempt)
    // is left completely untouched, exactly as if the button had never
    // been pressed.
    void window.retrostagePrep.requestImport().then((response) => {
      if (response.kind === "NO_FILE_SELECTED") {
        return;
      }
      if (response.kind === "REJECTED") {
        setStatus({
          kind: "error",
          identity: placeholderIdentity(currentAttemptRef.current),
          message: `too many imports queued (${String(response.queueDepth)}/${String(response.maxQueueDepth)})`,
        });
        return;
      }
      activeJobIdRef.current = response.jobId;
      currentAttemptRef.current = { jobId: response.jobId, fileName: response.fileName, sourceGraphHash: undefined };
      setStatus({ kind: "importing", identity: currentAttemptRef.current });
      // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): a genuinely
      // NEW attempt begins here -- any previous attempt's own Tier 2
      // subset-selection context (selection, in-flight request, rendered
      // bounded preview) is stale regardless of how this new attempt
      // resolves.
      activeSubsetRequestIdRef.current = undefined;
      pendingSubsetContextRef.current = undefined;
      subsetViewportMeshesRef.current = [];
      setSubsetSelection(new Set());
      setSubsetPreviewBusy(false);
      setSubsetPreviewError(undefined);
      setSubsetPreviewLoaded(undefined);
    });
  }

  function handleCancelClick(): void {
    const jobId = activeJobIdRef.current;
    if (jobId === undefined) return;
    void window.retrostagePrep.cancelImport(jobId);
  }

  /**
   * "Frame all" -- the whole currently-live source, via the content
   * index's own already-geometry-filtered `allMeshes`. RSP-5 FINAL
   * CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): when a bounded subset
   * preview is what is actually live instead (no `PreviewContentIndex`
   * exists for it -- see `subsetViewportMeshesRef`'s own doc comment),
   * frames those meshes instead.
   */
  function handleFrameAllClick(): void {
    const viewport = viewportRef.current;
    if (viewport === undefined) return;
    const index = contentIndexRef.current;
    if (index !== undefined) {
      const outcome = viewport.frameToMeshes(index.allMeshes);
      setViewportEmpty(outcome === "EMPTY_BOUNDS");
      return;
    }
    if (subsetViewportMeshesRef.current.length > 0) {
      const outcome = viewport.frameToMeshes(subsetViewportMeshesRef.current);
      setViewportEmpty(outcome === "EMPTY_BOUNDS");
    }
  }

  /** "Frame selected" -- RSP-5 consolidated prompt §3: the union of the selected mesh's own world-space bounds across ALL of its instances, never just the first one found. Only eligible for a "mesh"-kind selection. */
  function handleFrameSelectedClick(): void {
    const viewport = viewportRef.current;
    const index = contentIndexRef.current;
    if (viewport === undefined || index === undefined || selection === undefined || selection.kind !== "mesh") return;
    const meshes = index.meshesByMeshLocator.get(selection.locatorValue) ?? [];
    if (meshes.length === 0) return;
    viewport.frameToMeshes(meshes);
  }

  /** "Frame users" -- RSP-5 consolidated prompt §3: the union of every object actually using the selected material/texture, resolved through the source's own declared relationships. Only eligible for a "material"/"texture"-kind selection with at least one resolvable user. */
  function handleFrameUsersClick(): void {
    const viewport = viewportRef.current;
    const index = contentIndexRef.current;
    const activeResult = status.kind === "loaded" ? status.result : lastLoaded?.result;
    if (viewport === undefined || index === undefined || selection === undefined) return;
    if (selection.kind === "material") {
      const users = resolveMaterialUsers(selection.locatorValue, index);
      if (users.length === 0) return;
      viewport.frameToMeshes(users);
    } else if (selection.kind === "texture" && activeResult !== undefined) {
      const users = resolveTextureUsers(activeResult, selection.locatorValue, index);
      if (users.meshes.length === 0) return;
      viewport.frameToMeshes(users.meshes);
    }
  }

  function handleResetViewClick(): void {
    viewportRef.current?.resetView();
  }

  // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the
  // `SubsetPreviewPanel`'s own three callbacks -- see that component's
  // top doc comment for why it holds no selection state of its own.
  function handleToggleSubsetNode(nodeLocatorValue: string): void {
    setSubsetSelection((previous) => {
      const next = new Set(previous);
      if (next.has(nodeLocatorValue)) {
        next.delete(nodeLocatorValue);
      } else {
        next.add(nodeLocatorValue);
      }
      return next;
    });
    setSubsetPreviewError(undefined);
  }

  function handleClearSubsetSelection(): void {
    setSubsetSelection(new Set());
    setSubsetPreviewError(undefined);
  }

  function handlePreviewSubsetSelection(): void {
    if (status.kind !== "blocked" || status.sourceResult === undefined || status.identity.sourceGraphHash === undefined) {
      return;
    }
    const wholeSourceResult = status.sourceResult;
    const sourceGraphHash = status.identity.sourceGraphHash;
    const rows = buildSubsetInventory(wholeSourceResult);
    const selectedNodeIndices = nodeIndicesForSelection(rows, subsetSelection);
    if (selectedNodeIndices.length === 0) return;

    setSubsetPreviewBusy(true);
    setSubsetPreviewError(undefined);
    // Snapshot NOW -- see `pendingSubsetContextRef`'s own doc comment for
    // why the eventual response must be checked against exactly this
    // set, never whatever `subsetSelection` state holds once it arrives.
    const selectedNodeLocatorValuesSnapshot: ReadonlySet<string> = new Set(subsetSelection);
    void window.retrostagePrep.requestSubsetPrune(sourceGraphHash, selectedNodeIndices).then((response) => {
      if (response.kind === "BUSY") {
        setSubsetPreviewBusy(false);
        setSubsetPreviewError("another subset preview request is already in progress -- try again in a moment");
        return;
      }
      activeSubsetRequestIdRef.current = response.requestId;
      pendingSubsetContextRef.current = { wholeSourceResult, selectedNodeLocatorValues: selectedNodeLocatorValuesSnapshot };
    });
  }

  const activeResult = status.kind === "loaded" ? status.result : lastLoaded?.result;
  const canFrameSelected =
    contentIndex !== undefined && selection?.kind === "mesh" && (contentIndex.meshesByMeshLocator.get(selection.locatorValue)?.length ?? 0) > 0;
  const canFrameUsers =
    contentIndex !== undefined &&
    selection !== undefined &&
    activeResult !== undefined &&
    ((selection.kind === "material" && resolveMaterialUsers(selection.locatorValue, contentIndex).length > 0) ||
      (selection.kind === "texture" && resolveTextureUsers(activeResult, selection.locatorValue, contentIndex).meshes.length > 0));

  // RSP-5 consolidated prompt §3: the `F` shortcut frames whichever
  // Frame action currently applies to the selection (mesh -> Frame
  // selected; material/texture -> Frame users) -- only while the
  // viewport canvas itself is focused (never while typing in a text
  // input elsewhere on the page) and only when an eligible selection
  // exists; otherwise the keypress is a deliberate no-op (the reason is
  // already visible as the corresponding button's own disabled state/
  // title in the inspector column, not re-announced on every keypress).
  useEffect(() => {
    function onKeyDown(keyboardEvent: KeyboardEvent): void {
      if (keyboardEvent.key !== "f" && keyboardEvent.key !== "F") return;
      if (document.activeElement !== canvasRef.current) return;
      if (selection?.kind === "mesh" && canFrameSelected) {
        keyboardEvent.preventDefault();
        handleFrameSelectedClick();
      } else if ((selection?.kind === "material" || selection?.kind === "texture") && canFrameUsers) {
        keyboardEvent.preventDefault();
        handleFrameUsersClick();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // Deliberately keyed on [selection, canFrameSelected, canFrameUsers]:
    // `handleFrameSelectedClick`/`handleFrameUsersClick` close over current
    // `selection`/refs at call time via the outer component scope, so
    // re-subscribing on these three values alone already covers correctness
    // (this project's ESLint config does not enable
    // `react-hooks/exhaustive-deps`, so no disable directive is needed).
  }, [selection, canFrameSelected, canFrameUsers]);

  const isBusy = status.kind === "importing" || status.kind === "loading";
  // Always the CURRENT ATTEMPT's own identity -- never a silent fallback
  // to `lastLoaded`'s (possibly different, stale) identity. See this
  // module's top doc comment.
  const currentIdentity = status.kind === "idle" ? undefined : status.identity;
  // Whether what is actually live in the viewport right now belongs to a
  // DIFFERENT source than the current attempt/status describes -- the
  // exact coherence gap RSP-5 task 15 correction §4 closed, now driven
  // by real per-attempt `jobId` equality (§4B) instead of fragile
  // filename equality (e.g. an older file's geometry still rendering
  // while a newer, different file was just intake-blocked).
  const viewportShowingDiffersFromCurrentAttempt = viewportShowing !== undefined && !sameAttempt(viewportShowing, currentIdentity);
  // Whether the inspector's data belongs to a different source than the
  // current attempt/status describes. Deliberately excludes `"loaded"`:
  // in that state the inspector renders `status.result` directly (see
  // below), never `lastLoaded`, so the two are definitionally the same
  // source and no mismatch can exist.
  const inspectorShowingDiffersFromCurrentAttempt =
    status.kind !== "loaded" && lastLoaded !== undefined && !sameAttempt(lastLoaded.identity, currentIdentity);
  // RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): also true
  // while a bounded subset preview is live (`viewportShowing` itself is
  // set to `currentAttemptRef.current` for that case too -- see the
  // subset-prune outcome effect above -- but `subsetPreviewLoaded` is
  // checked explicitly here for clarity rather than relying on that
  // implementation detail alone).
  const canUseViewportControls = viewportShowing !== undefined || subsetPreviewLoaded !== undefined;
  // RSP-5 FINAL CORRECTION §12.2 (2026-09-22, item 8) -- root-caused via
  // live screenshots against the real running app: the toolbar's own top
  // status badge kept reading "⛔ Blocked" even once inspection had
  // genuinely succeeded and either (a) a bounded Tier 2 subset preview
  // was actually showing, or (b) the creator simply had not picked one
  // yet -- both are fundamentally different from a genuine failure
  // (INTAKE_REFUSED, a missing decoder, unsafe metadata, a malformed
  // snapshot), where nothing usable exists at all and "Blocked" is the
  // honest word. Deliberately derived HERE, as a display-only value, not
  // as a new `PreviewStatus["kind"]` member: every existing `status.kind
  // === "blocked"` gate elsewhere in this module (`SubsetPreviewPanel`'s
  // own render condition, `handlePreviewSubsetSelection`'s guard, the
  // `DiagnosticsPanel` below) stays exactly as it was -- this only
  // changes what the toolbar badge SHOWS, never the underlying state
  // machine those gates depend on.
  const statusBadgeLabel =
    status.kind === "blocked" && status.category === "PREVIEW_BUDGET"
      ? subsetPreviewLoaded !== undefined
        ? "✓ Bounded preview"
        : "◐ Inspected — full preview limited"
      : STATUS_BADGE[status.kind];

  return (
    <div className="workspace">
      <header className="toolbar">
        <button type="button" onClick={handleImportClick} disabled={isBusy}>
          Import glTF / GLB…
        </button>
        {isBusy && (
          <button type="button" onClick={handleCancelClick} className="toolbar__cancel">
            Cancel
          </button>
        )}
        <button type="button" onClick={handleFrameAllClick} disabled={!canUseViewportControls}>
          Frame all
        </button>
        <button type="button" onClick={handleResetViewClick} disabled={!canUseViewportControls}>
          Reset view
        </button>
        {/* RSP-5 FINAL CORRECTION §13 ("truncate/tooltip long names"): this
            label truncates with CSS ellipsis (`.toolbar__source-name` --
            index.css) once the toolbar is narrower than a long file name --
            the title tooltip keeps the full name reachable on hover. */}
        <span className="toolbar__source-name" title={currentIdentity?.fileName ?? "No source imported yet"}>
          {currentIdentity?.fileName ?? "No source imported yet"}
        </span>
        <span className="toolbar__status-badge" aria-live="polite">
          {statusBadgeLabel}
        </span>
      </header>

      <div className="workspace__main">
        <div className="viewport">
          {/* tabIndex makes the canvas a real keyboard-focus target -- RSP-5 consolidated prompt §3's own explicit "F shortcut when viewer focused" requirement. Clicking the canvas already focuses it natively once it is focusable. */}
          <canvas ref={canvasRef} className="viewport__canvas" tabIndex={0} />
          {status.kind === "idle" && (
            <div className="viewport__overlay">
              <p>No source imported yet.</p>
              <p className="viewport__overlay-hint">Click &quot;Import glTF / GLB…&quot; to choose a file.</p>
            </div>
          )}

          {viewportShowing === undefined &&
            subsetPreviewLoaded === undefined &&
            status.kind !== "idle" &&
            status.kind !== "loaded" && (
              <div className="viewport__overlay">
                {status.kind === "importing" && <p>Inspecting selected source…</p>}
                {status.kind === "loading" && <p>Loading preview…</p>}
                {status.kind === "blocked" && (
                  <p>
                    {lastLoaded !== undefined
                      ? `Nothing to show for "${status.identity.fileName}" — see the inspector for the previous import's data (${lastLoaded.identity.fileName}).`
                      : `Nothing to show for "${status.identity.fileName}" — import blocked, see details below.`}
                  </p>
                )}
                {status.kind === "error" && <p>{status.message}</p>}
              </div>
            )}
          {(status.kind === "loaded" || subsetPreviewLoaded !== undefined) && viewportEmpty && (
            <div className="viewport__overlay">
              <p>This source loaded successfully but contains no visible geometry to display.</p>
            </div>
          )}
          {viewportShowingDiffersFromCurrentAttempt && (
            <div className="viewport__stale-banner" role="status">
              Showing a previous import ({viewportShowing.fileName}) — the status below is about a different file (
              {currentIdentity?.fileName}).
            </div>
          )}
          {/* RSP-5 FINAL CORRECTION §5.3: never silently render a partial
              selection as if it were the complete source -- this banner
              is always visible, for as long as a bounded Tier 2 subset
              render (never the whole source) is what is actually live in
              the canvas. */}
          {subsetPreviewLoaded !== undefined && (
            <div className="viewport__subset-banner" role="status">
              Bounded preview: showing {subsetPreviewLoaded.keptSelectedNodeCount} selected object
              {subsetPreviewLoaded.keptSelectedNodeCount === 1 ? "" : "s"}
              {subsetPreviewLoaded.passthroughAncestorNodeCount > 0
                ? ` (+${String(subsetPreviewLoaded.passthroughAncestorNodeCount)} passthrough ancestor${subsetPreviewLoaded.passthroughAncestorNodeCount === 1 ? "" : "s"})`
                : ""}{" "}
              — NOT the complete source ({subsetPreviewLoaded.removedNodeCount} object
              {subsetPreviewLoaded.removedNodeCount === 1 ? "" : "s"} omitted).
            </div>
          )}
        </div>

        <div
          className="resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize inspector panel"
          onPointerDown={(downEvent) => {
            downEvent.preventDefault();
            const startX = downEvent.clientX;
            const startWidth = inspectorWidth;
            function onMove(moveEvent: PointerEvent): void {
              const delta = startX - moveEvent.clientX;
              const next = Math.min(MAX_INSPECTOR_WIDTH, Math.max(MIN_INSPECTOR_WIDTH, startWidth + delta));
              setInspectorWidth(next);
            }
            function onUp(): void {
              window.removeEventListener("pointermove", onMove);
              window.removeEventListener("pointerup", onUp);
            }
            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
          }}
        />

        <aside className="inspector-column" style={{ width: `${String(inspectorWidth)}px` }}>
          {status.kind === "blocked" && status.category === "PREVIEW_BUDGET" && status.sourceResult !== undefined ? (
            // RSP-5 FINAL CORRECTION §4/§7/§8/§10 ("Tier 2" wiring): this
            // source's own whole-aggregate preview was refused only for
            // exceeding the live preview budget (never for a blocking
            // extension/malformed snapshot/unsafe metadata -- those keep
            // showing the ordinary DiagnosticsPanel below, with no
            // subset workaround offered) -- let the creator pick a
            // bounded subset instead.
            <SubsetPreviewPanel
              result={status.sourceResult}
              selectedNodeLocatorValues={subsetSelection}
              onToggleNode={handleToggleSubsetNode}
              onClearSelection={handleClearSubsetSelection}
              onPreviewSelection={handlePreviewSubsetSelection}
              busy={subsetPreviewBusy}
              errorMessage={subsetPreviewError}
            />
          ) : status.kind === "loaded" ? (
            <InspectionInventory
              result={status.result}
              geometrySemantics={status.geometrySemantics}
              selection={selection}
              onSelect={setSelection}
              contentIndex={contentIndex}
              onFrameSelected={handleFrameSelectedClick}
              onFrameUsers={handleFrameUsersClick}
            />
          ) : lastLoaded !== undefined ? (
            <>
              {inspectorShowingDiffersFromCurrentAttempt && (
                <p className="inspector-column__previous-label">
                  Previous import ({lastLoaded.identity.fileName}) — the status above is about a different file (
                  {currentIdentity?.fileName ?? "no source"}); this inspector data no longer reflects it.
                </p>
              )}
              <InspectionInventory
                result={lastLoaded.result}
                geometrySemantics={lastLoaded.geometrySemantics}
                selection={selection}
                onSelect={setSelection}
                contentIndex={contentIndex}
                onFrameSelected={handleFrameSelectedClick}
                onFrameUsers={handleFrameUsersClick}
              />
            </>
          ) : (
            <p className="inspector-column__empty">Nothing inspected yet.</p>
          )}
        </aside>
      </div>

      {status.kind === "blocked" && (
        <DiagnosticsPanel category={status.category} reason={status.reason} diagnostics={status.diagnostics} />
      )}
    </div>
  );
}
