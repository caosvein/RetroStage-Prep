/**
 * Ambient type declarations for the narrow `window.retrostagePrep` API
 * this app's preload script (`../main/preload.cts`) exposes via
 * `contextBridge.exposeInMainWorld` (RSP-5 step 6).
 *
 * The small request/response ENVELOPE shapes below (`RetrostagePrep*`)
 * are deliberately duplicated (structurally, not imported) from
 * `../main/preview-ipc.ts`'s own `RequestImportResponse`/
 * `CancelImportResponse`/`HeavyJobOutcomeEvent` types, rather than
 * cross-imported: the renderer (`tsconfig.renderer.json`, DOM lib) and
 * the main process (`tsconfig.main.json`, Node lib) are two separate
 * TypeScript programs with different `rootDir`/`include` boundaries --
 * mirrors `apps/desktop/src/main/untrusted-input-policy.ts`'s own
 * documented duplication precedent for an analogous cross-boundary
 * constraint. Keep these envelope shapes in sync with `../main/preview-
 * ipc.ts` by hand.
 *
 * `InspectionResult`/`PreviewSourceSnapshot` themselves are NOT
 * duplicated -- the renderer has a real, direct dependency on
 * `@retrostage-prep/inspection`/`@retrostage-prep/preview-babylon`
 * (for calling `loadSourceForPreview` etc.), so their real types are
 * imported here, resolved as ordinary workspace packages through
 * `node_modules` (unaffected by the main/renderer `rootDir` split above).
 */
import type { InspectionResult } from "@retrostage-prep/inspection";
import type { PreviewSourceSnapshot } from "@retrostage-prep/preview-babylon";
import type { GeometrySemanticReport } from "@retrostage-prep/geometry";

export {};

type RetrostagePrepJobId = string;

export type RetrostagePrepRequestImportResponse =
  | { readonly kind: "NO_FILE_SELECTED" }
  | {
      readonly kind: "REJECTED";
      readonly reason: "QUEUE_FULL";
      readonly queueDepth: number;
      readonly maxQueueDepth: number;
    }
  | {
      readonly kind: "ACCEPTED";
      readonly jobId: RetrostagePrepJobId;
      readonly queuePosition: number;
      readonly fileName: string;
    };

export interface RetrostagePrepCancelImportResponse {
  readonly cancelled: boolean;
}

/**
 * RSP-5 correction §2 (2026-09-20): mirrors `../main/preview-
 * outcome.ts`'s own `BlockedOutcomeDiagnosticSource`/
 * `BlockedOutcomeDiagnostic` by hand (same cross-boundary duplication
 * convention as this file's own top doc comment) -- so a `"BLOCKED"`
 * event's real underlying diagnostics (e.g. preflight's own exact
 * byte-count-vs-limit text for a `BLOCKED_RESOURCE_BUDGET` refusal) reach
 * the renderer instead of being collapsed into `reason` alone.
 */
export type RetrostagePrepBlockedOutcomeDiagnosticSource =
  | "PREFLIGHT"
  | "VALIDATOR"
  | "GLTF_TRANSFORM"
  | "RESOURCE_GRAPH"
  | "PREVIEW_STAGING";

export interface RetrostagePrepBlockedOutcomeDiagnostic {
  readonly severity: "error" | "warning" | "info";
  readonly code: string;
  readonly message: string;
  readonly source: RetrostagePrepBlockedOutcomeDiagnosticSource;
}

/**
 * RSP-6A CORR1: mirrors `../main/gltf-transform-worker-protocol.ts`'s
 * `PrimitiveGeometrySemanticsEntry` by hand (same cross-boundary
 * duplication convention as this file's own top doc comment) -- but
 * `report`'s own type, `GeometrySemanticReport`, IS imported directly
 * (not duplicated): it is a plain, portable `@retrostage-prep/geometry`
 * type the renderer already has a real, direct dependency on (this
 * package computes nothing itself -- see `inspection-inventory.tsx`,
 * which only ever READS a precomputed report, never calls
 * `analyzeGeometrySemantics`).
 */
export interface RetrostagePrepPrimitiveGeometrySemanticsEntry {
  readonly primitiveLocatorValue: string;
  readonly meshLocatorValue: string;
  readonly report: GeometrySemanticReport;
}

export type RetrostagePrepHeavyJobOutcomeEvent =
  | {
      readonly jobId: RetrostagePrepJobId;
      readonly kind: "PREVIEW_READY";
      readonly result: InspectionResult;
      readonly snapshot: PreviewSourceSnapshot;
      /** RSP-6A CORR1: precomputed off the renderer thread -- see `RetrostagePrepPrimitiveGeometrySemanticsEntry`'s own doc comment. */
      readonly geometrySemantics: readonly RetrostagePrepPrimitiveGeometrySemanticsEntry[];
    }
  | {
      readonly jobId: RetrostagePrepJobId;
      readonly kind: "BLOCKED";
      readonly reason: string;
      readonly diagnostics: readonly RetrostagePrepBlockedOutcomeDiagnostic[];
    }
  | { readonly jobId: RetrostagePrepJobId; readonly kind: "STALLED_NO_PROGRESS"; readonly stallMs: number };

// ---------------------------------------------------------------------------
// Tier 2 ("preview-subset-prune") envelope shapes
// ---------------------------------------------------------------------------
//
// Same hand-kept-in-sync duplication discipline as this file's own top doc
// comment describes for the heavy-import shapes above -- mirrored
// (structurally, not imported) from `../main/preview-outcome.ts`'s own
// `RequestPreviewSubsetPruneResponse`/`CancelPreviewSubsetPruneResponse`/
// `PreviewSubsetPruneOutcomeEvent`. `PreviewSubsetPruneRequestId` is a
// branded string on the main-process side (see `../main/preview-subset-
// prune-coordinator.ts`); the brand is erased here, same as
// `RetrostagePrepJobId` above discards `HeavyJobId`'s own brand.

type RetrostagePrepPreviewSubsetPruneRequestId = string;

export type RetrostagePrepRequestPreviewSubsetPruneResponse =
  | { readonly kind: "ACCEPTED"; readonly requestId: RetrostagePrepPreviewSubsetPruneRequestId }
  | { readonly kind: "BUSY" };

export interface RetrostagePrepCancelPreviewSubsetPruneResponse {
  readonly cancelled: boolean;
}

export type RetrostagePrepPreviewSubsetPruneOutcomeEvent =
  | {
      readonly requestId: RetrostagePrepPreviewSubsetPruneRequestId;
      readonly kind: "SUBSET_PREVIEW_READY";
      readonly snapshot: PreviewSourceSnapshot;
      readonly keptSelectedNodeCount: number;
      readonly passthroughAncestorNodeCount: number;
      readonly removedNodeCount: number;
    }
  | {
      readonly requestId: RetrostagePrepPreviewSubsetPruneRequestId;
      readonly kind: "SUBSET_PREVIEW_BLOCKED";
      readonly reason: string;
    };

declare global {
  interface Window {
    readonly retrostagePrep: {
      requestImport(): Promise<RetrostagePrepRequestImportResponse>;
      cancelImport(jobId: RetrostagePrepJobId): Promise<RetrostagePrepCancelImportResponse>;
      /** Subscribes to every job's final outcome; returns an unsubscribe function. */
      onOutcome(callback: (event: RetrostagePrepHeavyJobOutcomeEvent) => void): () => void;

      /**
       * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): requests a
       * bounded, real-bytes-reduced subset preview of the currently-open
       * source named only by `sourceGraphHash` (never a path -- see
       * `../main/preview-subset-prune-coordinator.ts`'s own "FILESYSTEM-
       * AUTHORITY BOUNDARY" doc comment), restricted to the given plain
       * glTF node indices (see `@retrostage-prep/preview-babylon`'s
       * `SubsetInventoryNodeEntry.nodeIndex`).
       */
      requestSubsetPrune(
        sourceGraphHash: string,
        selectedNodeIndices: readonly number[],
      ): Promise<RetrostagePrepRequestPreviewSubsetPruneResponse>;
      cancelSubsetPrune(
        requestId: RetrostagePrepPreviewSubsetPruneRequestId,
      ): Promise<RetrostagePrepCancelPreviewSubsetPruneResponse>;
      /** Subscribes to every subset-preview request's final outcome; returns an unsubscribe function. */
      onSubsetPruneOutcome(callback: (event: RetrostagePrepPreviewSubsetPruneOutcomeEvent) => void): () => void;
    };
  }
}
