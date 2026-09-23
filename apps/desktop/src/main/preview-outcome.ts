/**
 * RSP-5 step 6 (minimal desktop UI flow): the pure, Electron-free half of
 * the heavy-import/preview IPC boundary -- message/event shapes, channel
 * names, and the translation from a finished heavy job's outcome into
 * either a stageable preview or a human-readable refusal reason.
 *
 * DELIBERATELY SEPARATE from `./preview-ipc.ts` (which holds
 * `registerPreviewIpc`, the `dialog`/`ipcMain`-dependent glue): the real
 * `electron` package, required outside an actual Electron process (e.g.
 * under plain `node --test`), does not provide `dialog`/`ipcMain` as
 * real exports at all -- it resolves to a path stub instead, and a
 * top-level `import { dialog, ipcMain } from "electron"` throws at
 * MODULE LOAD time, before any test in that module even runs. Keeping
 * everything below free of any `electron` import (directly OR
 * transitively) is what lets `describeBlockedOutcome`/
 * `toHeavyJobOutcomeEvent` be exercised directly under `node --test`,
 * matching `./heavy-job-coordinator.ts`'s own established "pure logic
 * separated from Electron glue" split (that module also imports nothing
 * from `electron`).
 */

import type { IntakeInspectionCandidateOutcome, PrimitiveGeometrySemanticsEntry } from "@retrostage-prep/intake";
import type { InspectionDiagnostic, InspectionDiagnosticSource, InspectionResult } from "@retrostage-prep/inspection";
import type { PreviewSourceSnapshot } from "@retrostage-prep/preview-babylon";

import type { HeavyJobFinalOutcome, HeavyJobId } from "./heavy-job-coordinator.ts";
import { buildPreviewSourceSnapshot } from "./preview-snapshot-staging.ts";
import type { PreviewSubsetPruneRequestId, PreviewSubsetPruneRequestOutcome } from "./preview-subset-prune-coordinator.ts";

/** The one channel the renderer sends `RendererHeavyJobMessage` requests on. */
export const HEAVY_JOB_MESSAGE_CHANNEL = "heavy-job/message";
/** The one channel the main process pushes {@link HeavyJobOutcomeEvent}s on. */
export const HEAVY_JOB_OUTCOME_CHANNEL = "heavy-job/outcome";

export type RequestImportResponse =
  | { readonly kind: "NO_FILE_SELECTED" }
  | { readonly kind: "REJECTED"; readonly reason: "QUEUE_FULL"; readonly queueDepth: number; readonly maxQueueDepth: number }
  | {
      readonly kind: "ACCEPTED";
      readonly jobId: HeavyJobId;
      readonly queuePosition: number;
      /**
       * RSP-5 correction §5: the picked file's own base name (never the
       * full path -- the renderer has no filesystem authority, per this
       * module's own top doc comment) -- so the toolbar can show a real
       * source name while a job is in flight, before any `HeavyJobOutcomeEvent`
       * (which only carries a name once staged into a `PreviewSourceSnapshot`)
       * has arrived.
       */
      readonly fileName: string;
    };

export type CancelImportResponse = { readonly cancelled: boolean };

/**
 * RSP-5 correction §2 (2026-09-20): `buildPreviewSourceSnapshot`
 * (./preview-snapshot-staging.ts) runs a stage of its own -- AFTER a
 * candidate already reached `INSPECTED`, re-reading the root file and its
 * resources for preview -- that is not one of
 * `@retrostage-prep/inspection`'s own four `InspectionDiagnosticSource`
 * values (`PREFLIGHT`/`VALIDATOR`/`GLTF_TRANSFORM`/`RESOURCE_GRAPH`). This
 * widened union lets one `BlockedOutcomeDiagnostic` shape describe a
 * refusal from either origin, honestly labelled, rather than forcing a
 * snapshot-staging failure to masquerade as one of intake's own stages.
 */
export type BlockedOutcomeDiagnosticSource = InspectionDiagnosticSource | "PREVIEW_STAGING";

/**
 * One real, underlying diagnostic behind a `"BLOCKED"` outcome -- reuses
 * `InspectionDiagnostic["diagnostic"]`'s own shape (severity/code/message)
 * rather than redeclaring it, plus which stage produced it. See
 * {@link describeBlockedOutcome}'s doc comment for why this module now
 * carries these through to the renderer instead of collapsing every
 * refusal into one generic templated string (RSP-5 correction §2 --
 * `BLOCKED_PREFLIGHT`'s prior generic template, `` `the source was not
 * admitted for inspection (${outcome.preflightKind})` ``, discarded
 * preflight's own already-computed exact-byte-count-vs-limit diagnostic
 * text, which is exactly what the owner's `BLOCKED_RESOURCE_BUDGET`
 * screenshot showed: only that generic sentence, no numbers).
 */
export type BlockedOutcomeDiagnostic = InspectionDiagnostic["diagnostic"] & {
  readonly source: BlockedOutcomeDiagnosticSource;
};

/**
 * The result of reducing a non-`"INSPECTED"` outcome to a renderer-facing
 * description: a short, always-non-empty headline (`reason` -- prefers a
 * real underlying diagnostic's own message over a generic template
 * wherever the outcome's prior text carried no per-instance detail) plus
 * every underlying diagnostic that produced it (`diagnostics`, possibly
 * empty only for an outcome that genuinely carries none, e.g.
 * `"CANCELLED"`). Never fabricated: a diagnostic here is always one intake
 * (or `buildPreviewSourceSnapshot`) itself already produced.
 */
export interface BlockedOutcomeDescription {
  readonly reason: string;
  readonly diagnostics: readonly BlockedOutcomeDiagnostic[];
}

/**
 * The one final, pushed outcome per job. `"PREVIEW_READY"` is the only
 * variant carrying an `InspectionResult`/`PreviewSourceSnapshot` pair --
 * every other candidate-level outcome (and every `buildPreviewSourceSnapshot`
 * failure for an otherwise-`INSPECTED` candidate) is reduced to one
 * `"BLOCKED"` event carrying both a human-readable `reason` headline AND
 * the full underlying `diagnostics` behind it; see
 * {@link describeBlockedOutcome} and {@link BlockedOutcomeDescription}.
 */
export type HeavyJobOutcomeEvent =
  | {
      readonly jobId: HeavyJobId;
      readonly kind: "PREVIEW_READY";
      readonly result: InspectionResult;
      readonly snapshot: PreviewSourceSnapshot;
      /**
       * RSP-6A CORR1: real, buffer-backed geometry-semantics evidence for
       * this source's primitives, computed inside `gltf-transform-job.ts`'s
       * own bounded worker_threads execution -- never on this (the
       * Electron main) thread and never on the renderer thread. Plain,
       * already-serializable Prep data; the renderer must read this
       * rather than computing it itself (see `inspection-inventory.tsx`).
       */
      readonly geometrySemantics: readonly PrimitiveGeometrySemanticsEntry[];
    }
  | {
      readonly jobId: HeavyJobId;
      readonly kind: "BLOCKED";
      readonly reason: string;
      readonly diagnostics: readonly BlockedOutcomeDiagnostic[];
    }
  | { readonly jobId: HeavyJobId; readonly kind: "STALLED_NO_PROGRESS"; readonly stallMs: number };

/** Flattens intake's `InspectionDiagnostic[]` into this module's renderer-facing `BlockedOutcomeDiagnostic[]` -- same severity/code/message/source, never re-derived or reworded. */
function toBlockedOutcomeDiagnostics(diagnostics: readonly InspectionDiagnostic[]): readonly BlockedOutcomeDiagnostic[] {
  return diagnostics.map((entry) => ({
    severity: entry.diagnostic.severity,
    code: entry.diagnostic.code,
    message: entry.diagnostic.message,
    source: entry.source,
  }));
}

/**
 * Reduces every non-`"INSPECTED"` {@link IntakeInspectionCandidateOutcome}
 * to a {@link BlockedOutcomeDescription} for the renderer's `"BLOCKED"`
 * event -- a headline `reason` plus the full `diagnostics` behind it,
 * never one generic templated string with the real evidence discarded
 * (RSP-5 correction §2; see this module's own doc comment above
 * {@link BlockedOutcomeDiagnostic}). Where the outcome's own prior text
 * carried no per-instance detail (`BLOCKED_RESOURCE_GRAPH`,
 * `INSPECTION_INCOMPLETE`, `BLOCKED_PREFLIGHT`, `BLOCKED_UNSAFE_REFERENCE`
 * below), `reason` now prefers the first real underlying diagnostic's own
 * message, falling back to the prior generic sentence only when
 * `diagnostics` is genuinely empty. Where the outcome's own text already
 * interpolates real per-instance data (`SOURCE_CHANGED_DURING_INTAKE`'s
 * `outcome.reason`, `BLOCKED_VALIDATION`'s `jobOutcomeState`,
 * `INSPECTION_JOB_UNSUCCESSFUL`'s `jobFailures`), that text is kept
 * unchanged -- `diagnostics` is still attached, carrying the FULL
 * evidence (e.g. every one of the validator's own blocking-error
 * diagnostics, not just a count) for a future "Details" affordance.
 * Exhaustive over the remaining nine variants, including RSP-5's
 * `BLOCKED_LARGE_SOURCE_JOB` (a `never` check below fails the typecheck,
 * not silently at runtime, if a tenth variant is ever added without
 * updating this function).
 */
export function describeBlockedOutcome(
  outcome: Exclude<IntakeInspectionCandidateOutcome, { readonly state: "INSPECTED" }>,
): BlockedOutcomeDescription {
  switch (outcome.state) {
    case "BLOCKED_RESOURCE_GRAPH": {
      const diagnostics = toBlockedOutcomeDiagnostics(outcome.diagnostics);
      return { reason: diagnostics[0]?.message ?? "the source's declared resource graph could not be resolved", diagnostics };
    }
    case "INSPECTION_INCOMPLETE": {
      const diagnostics = toBlockedOutcomeDiagnostics(outcome.diagnostics);
      return { reason: diagnostics[0]?.message ?? "inspection did not complete for this source", diagnostics };
    }
    case "BLOCKED_PREFLIGHT": {
      const diagnostics = toBlockedOutcomeDiagnostics(outcome.diagnostics);
      const detail = diagnostics[0]?.message;
      return {
        reason: detail !== undefined ? `${detail} (${outcome.preflightKind})` : `the source was not admitted for inspection (${outcome.preflightKind})`,
        diagnostics,
      };
    }
    case "BLOCKED_UNSAFE_REFERENCE": {
      const diagnostics = toBlockedOutcomeDiagnostics(outcome.diagnostics);
      return {
        reason: diagnostics[0]?.message ?? "the source declares an unsafe external resource reference (path traversal, an absolute/UNC path, or an unsupported URI scheme)",
        diagnostics,
      };
    }
    case "SOURCE_CHANGED_DURING_INTAKE":
      return {
        reason: `the source changed while it was being read: ${outcome.reason}`,
        diagnostics: toBlockedOutcomeDiagnostics(outcome.diagnostics),
      };
    case "BLOCKED_VALIDATION":
      return {
        reason: outcome.reason.kind === "JOB_UNSUCCESSFUL"
          ? `glTF validation did not complete (${outcome.reason.jobOutcomeState})`
          : "the source failed glTF validation with one or more blocking errors",
        diagnostics: toBlockedOutcomeDiagnostics(outcome.diagnostics),
      };
    case "INSPECTION_JOB_UNSUCCESSFUL":
      return {
        reason: `structural inspection did not complete (${outcome.jobFailures.map((f) => f.jobOutcomeState).join(", ")})`,
        diagnostics: toBlockedOutcomeDiagnostics(outcome.diagnostics),
      };
    case "BLOCKED_LARGE_SOURCE_JOB": {
      // RSP-5 large-source route: the oversized root JSON was admitted
      // past the ordinary preflight ceiling and handed to the
      // process-isolated child (see
      // docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md), but that
      // child itself failed or timed out (never a silent fallback to an
      // unsafe in-process/worker-thread parse -- see
      // intake-inspection-candidate.ts's own large-source branch). This
      // is a distinct refusal reason from an ordinary `BLOCKED_PREFLIGHT`:
      // the source was not rejected for being oversized, the bounded
      // large-source admission attempt itself did not succeed.
      const diagnostics = toBlockedOutcomeDiagnostics(outcome.diagnostics);
      return {
        reason:
          diagnostics[0]?.message ??
          (outcome.reason === "TIMED_OUT"
            ? "the large-source admission check timed out"
            : "the large-source admission check failed"),
        diagnostics,
      };
    }
    case "CANCELLED":
      return { reason: "the import was cancelled", diagnostics: [] };
    default: {
      const exhaustive: never = outcome;
      return { reason: `unrecognized candidate outcome: ${JSON.stringify(exhaustive)}`, diagnostics: [] };
    }
  }
}

/**
 * Translates one `HeavyJobCoordinator` job's final outcome into the
 * event pushed to the renderer -- staging a {@link PreviewSourceSnapshot}
 * (via `buildPreviewSourceSnapshot`) for a genuinely `"INSPECTED"`
 * candidate, or reducing every other outcome to one `"BLOCKED"` reason.
 */
export async function toHeavyJobOutcomeEvent(
  jobId: HeavyJobId,
  rootFilePath: string,
  finalOutcome: HeavyJobFinalOutcome,
): Promise<HeavyJobOutcomeEvent> {
  if (finalOutcome.kind === "STALLED_NO_PROGRESS") {
    return { jobId, kind: "STALLED_NO_PROGRESS", stallMs: finalOutcome.stallMs };
  }

  const outcome = finalOutcome.outcome;
  if (outcome.state !== "INSPECTED") {
    const description = describeBlockedOutcome(outcome);
    return { jobId, kind: "BLOCKED", reason: description.reason, diagnostics: description.diagnostics };
  }

  const snapshotOutcome = await buildPreviewSourceSnapshot(rootFilePath, outcome.result.sourceGraphHash);
  if (!snapshotOutcome.ok) {
    return {
      jobId,
      kind: "BLOCKED",
      reason: snapshotOutcome.reason,
      diagnostics: [
        { severity: "error", code: "RSP5-PREVIEW-SNAPSHOT-STAGING", message: snapshotOutcome.reason, source: "PREVIEW_STAGING" },
      ],
    };
  }

  return {
    jobId,
    kind: "PREVIEW_READY",
    result: outcome.result,
    snapshot: snapshotOutcome.snapshot,
    geometrySemantics: outcome.geometrySemantics,
  };
}


// ---------------------------------------------------------------------------
// Tier 2 ("preview-subset-prune") IPC event/response shapes
// ---------------------------------------------------------------------------
//
// Deliberately a SEPARATE channel pair and a SEPARATE outcome-event union
// from the heavy-import ones above -- see
// `preview-subset-prune-coordinator.ts`'s own doc comment for why this is a
// second, equally single-purpose coordinator rather than a second job kind
// bolted onto `HeavyJobCoordinator`. Kept in this same module (rather than a
// third file) because it is exactly the same kind of thing as the heavy-job
// shapes above: pure, Electron-free request/response/event types plus one
// translation function, following this module's own "pure logic separated
// from Electron glue" split.

/** The one channel the renderer sends `RendererPreviewSubsetPruneMessage` requests on. */
export const PREVIEW_SUBSET_PRUNE_MESSAGE_CHANNEL = "preview-subset-prune/message";
/** The one channel the main process pushes {@link PreviewSubsetPruneOutcomeEvent}s on. */
export const PREVIEW_SUBSET_PRUNE_OUTCOME_CHANNEL = "preview-subset-prune/outcome";

export type RequestPreviewSubsetPruneResponse =
  | { readonly kind: "ACCEPTED"; readonly requestId: PreviewSubsetPruneRequestId }
  | { readonly kind: "BUSY" };

export type CancelPreviewSubsetPruneResponse = { readonly cancelled: boolean };

/**
 * Synthetic file name for a Tier 2 pruned subset preview snapshot --
 * deliberately never the original source's own file name (which this
 * module never has to hand: the renderer cites a source only by its
 * `sourceGraphHash`, and `PreviewSubsetPruneRequestOutcome`'s own
 * `"PRUNED"` variant carries only `glbBytes` and counts -- see
 * `preview-subset-prune-coordinator.ts`'s own "FILESYSTEM-AUTHORITY
 * BOUNDARY" doc comment). A fixed synthetic name also keeps this pruned,
 * bytes-reduced GLB from ever being mistaken, anywhere in the renderer's
 * own UI, for the canonical whole-source file it was derived from (RSP-5
 * FINAL CORRECTION §5.3, §9, §11).
 */
const SUBSET_PREVIEW_SNAPSHOT_FILE_NAME = "subset-preview.glb";

/**
 * One final, pushed outcome per subset-preview request -- mirrors
 * `HeavyJobOutcomeEvent`'s own two-shape split (a ready preview vs. a
 * human-readable refusal), scoped down to this job's own narrower set of
 * concerns (no stall watchdog here -- see this coordinator's own doc
 * comment for why).
 */
export type PreviewSubsetPruneOutcomeEvent =
  | {
      readonly requestId: PreviewSubsetPruneRequestId;
      readonly kind: "SUBSET_PREVIEW_READY";
      readonly snapshot: PreviewSourceSnapshot;
      readonly keptSelectedNodeCount: number;
      readonly passthroughAncestorNodeCount: number;
      readonly removedNodeCount: number;
      /** See `preview-subset-prune.ts`'s `PruneDocumentToSelectedNodesResult.buffersConsolidated` doc comment -- carried through to the renderer as honest evidence of whether this request needed the GLB multi-buffer fix. */
      readonly buffersConsolidated: boolean;
    }
  | { readonly requestId: PreviewSubsetPruneRequestId; readonly kind: "SUBSET_PREVIEW_BLOCKED"; readonly reason: string };

/**
 * Reduces every non-`"PRUNED"` {@link PreviewSubsetPruneRequestOutcome} to
 * one human-readable reason string for the renderer's
 * `"SUBSET_PREVIEW_BLOCKED"` event. Exhaustive over the remaining eight
 * variants -- a `never` check below fails the typecheck, not silently at
 * runtime, if a ninth variant is ever added without updating this
 * function.
 */
function describePreviewSubsetPruneRequestOutcome(
  outcome: Exclude<PreviewSubsetPruneRequestOutcome, { readonly kind: "PRUNED" }>,
): string {
  switch (outcome.kind) {
    case "BLOCKED_MISSING_REQUIRED_EXTENSION":
      return `the selected subset requires an unsupported extension, "${outcome.extensionName}"`;
    case "READ_FAILED":
      return `the source could not be re-read for subset preview: ${outcome.reason}`;
    case "STAGING_FAILED":
      return `the source could not be staged for subset preview: ${outcome.reason}`;
    case "UNKNOWN_SOURCE":
      return "the source for this subset preview is not currently open";
    case "MALFORMED_WORKER_RESULT":
      return "the subset preview worker returned an unrecognized result";
    case "FAILED":
      return `the subset preview job failed: ${outcome.message}`;
    case "CANCELLED":
      return "the subset preview was cancelled";
    case "TIMED_OUT":
      return `the subset preview job timed out after ${String(outcome.timeoutMs)}ms`;
    default: {
      const exhaustive: never = outcome;
      return `unrecognized subset preview outcome: ${JSON.stringify(exhaustive)}`;
    }
  }
}

/**
 * Translates one `PreviewSubsetPruneCoordinator` request's final outcome
 * into the event pushed to the renderer -- wrapping a `"PRUNED"` outcome's
 * plain `glbBytes` into a `PreviewSourceSnapshot` (see
 * {@link SUBSET_PREVIEW_SNAPSHOT_FILE_NAME}'s own doc comment for why
 * `resolvedResources` is always empty here: the worker's own
 * `io.writeBinary(document)` -- see `preview-subset-prune-worker.ts` --
 * always emits a single self-contained GLB, never a `.gltf` with
 * separate resource files), or reducing every other outcome to one
 * `"SUBSET_PREVIEW_BLOCKED"` reason via
 * {@link describePreviewSubsetPruneRequestOutcome}.
 */
export function toPreviewSubsetPruneOutcomeEvent(
  requestId: PreviewSubsetPruneRequestId,
  outcome: PreviewSubsetPruneRequestOutcome,
): PreviewSubsetPruneOutcomeEvent {
  if (outcome.kind === "PRUNED") {
    return {
      requestId,
      kind: "SUBSET_PREVIEW_READY",
      snapshot: {
        primaryBytes: outcome.glbBytes,
        primaryFileName: SUBSET_PREVIEW_SNAPSHOT_FILE_NAME,
        resolvedResources: new Map(),
      },
      keptSelectedNodeCount: outcome.keptSelectedNodeCount,
      passthroughAncestorNodeCount: outcome.passthroughAncestorNodeCount,
      removedNodeCount: outcome.removedNodeCount,
      buffersConsolidated: outcome.buffersConsolidated,
    };
  }
  return { requestId, kind: "SUBSET_PREVIEW_BLOCKED", reason: describePreviewSubsetPruneRequestOutcome(outcome) };
}
