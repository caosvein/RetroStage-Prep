/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): the app-wide
 * admission gate for subset-preview requests, mirroring
 * `heavy-job-coordinator.ts`'s own "exactly one instance for the whole
 * application" discipline and single-active-job invariant, but scoped to
 * a genuinely different job: not "start a heavy import from a
 * dialog-chosen file", but "re-derive a smaller preview from a source
 * already open, restricted to a creator's chosen node subset."
 *
 * WHY A SEPARATE COORDINATOR, NOT A SECOND JOB KIND BOLTED ONTO
 * `HeavyJobCoordinator`: that class's own doc comment scopes it tightly
 * to the dialog-driven import pipeline (`StartCandidateFn`,
 * `IntakeInspectionCandidateOutcome`, a bounded FIFO queue sized for
 * "a creator queuing up a handful of sources back-to-back", a stall
 * watchdog tuned to that pipeline's own coarse progress cadence). A
 * subset-preview request needs none of that: no file dialog, no queue of
 * unrelated sources (a creator adjusts ONE already-open source's
 * selection at a time), and no stall watchdog (this job's own bounded
 * `timeoutMs` is enough -- see `preview-subset-prune-job.ts`'s own
 * default). Bolting a structurally different job onto
 * `HeavyJobCoordinator` would either weaken that class's own tight
 * scoping or force this job through machinery it does not need; a
 * second, equally single-purpose coordinator is the more honest fit,
 * exactly how `packages/intake` itself already gives the validator job,
 * the glTF-Transform job, and the large-source job each their own host
 * adapter rather than one do-everything module.
 *
 * FILESYSTEM-AUTHORITY BOUNDARY (Source 14 §3, mirrored from
 * `HeavyJobRequest.rootFilePath`'s own doc comment): a renderer never
 * supplies a filesystem path here either. `registerOpenSource` is called
 * by trusted main-process code (`preview-ipc.ts`) the moment a
 * whole-source `PREVIEW_READY` outcome is produced, recording that
 * source's own already-trusted `rootFilePath` keyed by the
 * `SourceGraphHash` the renderer already legitimately knows (it is
 * literally in the `InspectionResult` that outcome carried). A later
 * subset-preview request cites the source ONLY by that hash; this module
 * looks the path up itself and refuses (`UNKNOWN_SOURCE`) if the hash
 * does not name a source this process itself opened.
 */

import { randomUUID } from "node:crypto";

import {
  createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints,
  startPreviewSubsetPruneJob,
} from "@retrostage-prep/intake";
import type {
  PreviewSubsetPruneJobHandle,
  PreviewSubsetPruneJobOutcome,
  PreviewSubsetPruneWorkerPayload,
} from "@retrostage-prep/intake";
import { ProcessingJobRunner } from "@retrostage-prep/processing-jobs";

import { buildPreviewSubsetPrunePayload } from "./preview-subset-prune-staging.ts";
import type { BuildPreviewSubsetPrunePayloadOutcome } from "./preview-subset-prune-staging.ts";

/**
 * The staging half of `#run`, injectable for deterministic unit testing
 * (mirrors `heavy-job-coordinator.ts`'s own `StartCandidateFn` injection
 * point) -- the default, production value is `buildPreviewSubsetPrunePayload`
 * itself, unchanged.
 */
export type StageSubsetPrunePayloadFn = (
  rootFilePath: string,
  sourceGraphHash: string,
  selectedNodeIndices: readonly number[],
) => Promise<BuildPreviewSubsetPrunePayloadOutcome>;

/**
 * The job-starting half of `#run`, injectable for the same reason as
 * {@link StageSubsetPrunePayloadFn} above -- the default, production
 * value wraps `startPreviewSubsetPruneJob` itself, unchanged.
 */
export type StartSubsetPruneJobFn = (
  runner: ProcessingJobRunner,
  payload: PreviewSubsetPruneWorkerPayload,
  timeoutMs: number | undefined,
) => PreviewSubsetPruneJobHandle;

const defaultStartSubsetPruneJob: StartSubsetPruneJobFn = (runner, payload, timeoutMs) =>
  startPreviewSubsetPruneJob({ runner, payload, ...(timeoutMs !== undefined ? { timeoutMs } : {}) });

export interface PreviewSubsetPruneCoordinatorOptions {
  /** Defaults to a freshly-constructed `ProcessingJobRunner` bound to this job's own trusted entrypoint -- see {@link createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints}. Injectable only so a unit test can construct a coordinator without ever touching real worker threads when it also injects `startJob`. */
  readonly runner?: ProcessingJobRunner;
  /** Defaults to the real {@link buildPreviewSubsetPrunePayload} (real filesystem reads). */
  readonly stagePayload?: StageSubsetPrunePayloadFn;
  /** Defaults to the real {@link startPreviewSubsetPruneJob} (a real worker thread). */
  readonly startJob?: StartSubsetPruneJobFn;
}

declare const previewSubsetPruneRequestIdBrand: unique symbol;

/** Coordinator-level request identity, mirroring `HeavyJobId`'s own "runtime coordination identity only, never canonical asset/project identity" discipline. */
export type PreviewSubsetPruneRequestId = string & { readonly [previewSubsetPruneRequestIdBrand]: true };

function createPreviewSubsetPruneRequestId(): PreviewSubsetPruneRequestId {
  return randomUUID() as PreviewSubsetPruneRequestId;
}

export function isPreviewSubsetPruneRequestId(value: unknown): value is PreviewSubsetPruneRequestId {
  return typeof value === "string" && value.length > 0;
}

export type PreviewSubsetPruneRequestOutcome =
  | {
      readonly kind: "PRUNED";
      readonly glbBytes: Uint8Array;
      readonly keptSelectedNodeCount: number;
      readonly passthroughAncestorNodeCount: number;
      readonly removedNodeCount: number;
      readonly buffersConsolidated: boolean;
    }
  | { readonly kind: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly kind: "READ_FAILED"; readonly reason: string }
  | { readonly kind: "STAGING_FAILED"; readonly reason: string }
  | { readonly kind: "UNKNOWN_SOURCE" }
  | { readonly kind: "MALFORMED_WORKER_RESULT" }
  | { readonly kind: "FAILED"; readonly message: string }
  | { readonly kind: "CANCELLED" }
  | { readonly kind: "TIMED_OUT"; readonly timeoutMs: number };

export interface PreviewSubsetPruneSubmission {
  readonly requestId: PreviewSubsetPruneRequestId;
  readonly outcome: Promise<PreviewSubsetPruneRequestOutcome>;
  /** Idempotent; a no-op (returns `false`) once this request is no longer known to the coordinator (already resolved, or superseded). */
  cancel(): boolean;
}

export type PreviewSubsetPruneAdmissionResult =
  | (PreviewSubsetPruneSubmission & { readonly accepted: true })
  | { readonly accepted: false; readonly reason: "BUSY" };

function translateJobOutcome(outcome: PreviewSubsetPruneJobOutcome): PreviewSubsetPruneRequestOutcome {
  switch (outcome.state) {
    case "PRUNED":
      return {
        kind: "PRUNED",
        glbBytes: outcome.glbBytes,
        keptSelectedNodeCount: outcome.keptSelectedNodeCount,
        passthroughAncestorNodeCount: outcome.passthroughAncestorNodeCount,
        removedNodeCount: outcome.removedNodeCount,
        buffersConsolidated: outcome.buffersConsolidated,
      };
    case "BLOCKED_MISSING_REQUIRED_EXTENSION":
      return { kind: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: outcome.extensionName };
    case "READ_FAILED":
      return { kind: "READ_FAILED", reason: outcome.reason };
    case "MALFORMED_WORKER_RESULT":
      return { kind: "MALFORMED_WORKER_RESULT" };
    case "FAILED":
      return { kind: "FAILED", message: outcome.failure.message };
    case "CANCELLED":
      return { kind: "CANCELLED" };
    case "TIMED_OUT":
      return { kind: "TIMED_OUT", timeoutMs: outcome.timeoutMs };
  }
}

/**
 * Exactly one instance should exist for the whole application (see this
 * module's own doc comment). Holds ONE `ProcessingJobRunner`, reused
 * sequentially across every subset-preview request this process ever
 * handles -- `ProcessingJobRunner` already supports exactly this
 * sequential-reuse pattern (confirmed by `intake-inspection-candidate.ts`
 * itself running the validator job and the glTF-Transform job, in
 * sequence, on one shared runner).
 */
export class PreviewSubsetPruneCoordinator {
  readonly #runner: ProcessingJobRunner;
  readonly #stagePayload: StageSubsetPrunePayloadFn;
  readonly #startJob: StartSubsetPruneJobFn;
  readonly #openSources = new Map<string, string>();
  #activeRequestId: PreviewSubsetPruneRequestId | undefined;
  #activeHandle: PreviewSubsetPruneJobHandle | undefined;
  #activeCancelRequested = false;

  constructor(options: PreviewSubsetPruneCoordinatorOptions = {}) {
    this.#runner = options.runner ?? new ProcessingJobRunner(createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints());
    this.#stagePayload = options.stagePayload ?? buildPreviewSubsetPrunePayload;
    this.#startJob = options.startJob ?? defaultStartSubsetPruneJob;
  }

  /** See this module's own doc comment, "FILESYSTEM-AUTHORITY BOUNDARY". */
  registerOpenSource(sourceGraphHash: string, rootFilePath: string): void {
    this.#openSources.set(sourceGraphHash, rootFilePath);
  }

  /** Whether a subset-preview request currently occupies the single active slot. */
  get isBusy(): boolean {
    return this.#activeRequestId !== undefined;
  }

  /**
   * Admits (or rejects) one subset-preview request. Synchronous and
   * deterministic: occupies the single active slot IMMEDIATELY, before
   * any `await`, so a second `submit()` call arriving while this one is
   * still resolving its own file-staging read is correctly rejected as
   * `BUSY` rather than racing it onto the same `ProcessingJobRunner`
   * (which itself only tolerates one active job at a time and would
   * otherwise throw).
   */
  submit(
    sourceGraphHash: string,
    selectedNodeIndices: readonly number[],
    timeoutMs?: number,
  ): PreviewSubsetPruneAdmissionResult {
    if (this.#activeRequestId !== undefined) {
      return { accepted: false, reason: "BUSY" };
    }

    const requestId = createPreviewSubsetPruneRequestId();
    const rootFilePath = this.#openSources.get(sourceGraphHash);
    if (rootFilePath === undefined) {
      return {
        accepted: true,
        requestId,
        outcome: Promise.resolve({ kind: "UNKNOWN_SOURCE" }),
        cancel: (): boolean => false,
      };
    }

    this.#activeRequestId = requestId;
    this.#activeCancelRequested = false;
    const outcome = this.#run(requestId, rootFilePath, sourceGraphHash, selectedNodeIndices, timeoutMs);

    return {
      accepted: true,
      requestId,
      outcome,
      cancel: (): boolean => this.cancel(requestId),
    };
  }

  /**
   * Cancels a request this coordinator still knows about -- callable
   * either through the `PreviewSubsetPruneSubmission.cancel()` closure
   * `submit()` returned, or independently by `requestId` alone (the shape
   * a later, separate IPC "cancel" message arrives as -- mirrors
   * `HeavyJobCoordinator.cancel(jobId)`'s own top-level-method precedent,
   * for exactly the same reason: the IPC handler for a cancel message has
   * no closure from the original request in scope). Idempotent; a no-op
   * (returns `false`) once the request is no longer known.
   */
  cancel(requestId: PreviewSubsetPruneRequestId): boolean {
    if (this.#activeRequestId !== requestId) {
      return false;
    }
    if (this.#activeHandle !== undefined) {
      this.#activeHandle.cancel();
    } else {
      // Still staging (no job started yet): remember the request so
      // #run refuses to start the job once staging completes.
      this.#activeCancelRequested = true;
    }
    return true;
  }

  async #run(
    requestId: PreviewSubsetPruneRequestId,
    rootFilePath: string,
    sourceGraphHash: string,
    selectedNodeIndices: readonly number[],
    timeoutMs: number | undefined,
  ): Promise<PreviewSubsetPruneRequestOutcome> {
    try {
      const staged = await this.#stagePayload(rootFilePath, sourceGraphHash, selectedNodeIndices);
      if (this.#activeCancelRequested) {
        return { kind: "CANCELLED" };
      }
      if (!staged.ok) {
        return { kind: "STAGING_FAILED", reason: staged.reason };
      }

      const handle = this.#startJob(this.#runner, staged.payload, timeoutMs);
      this.#activeHandle = handle;
      const jobOutcome = await handle.outcome;
      return translateJobOutcome(jobOutcome);
    } finally {
      if (this.#activeRequestId === requestId) {
        this.#activeRequestId = undefined;
        this.#activeHandle = undefined;
        this.#activeCancelRequested = false;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// IPC boundary validation
// ---------------------------------------------------------------------------

/**
 * The only two message shapes a renderer may legitimately send across the
 * preview-subset-prune IPC boundary -- mirrors `isRendererHeavyJobMessage`'s
 * own discipline (`heavy-job-coordinator.ts`). Deliberately minimal:
 * `"preview-subset-prune/request"` carries the already-known
 * `sourceGraphHash` (never a filesystem path -- see this module's own
 * doc comment) plus the creator's chosen plain glTF node indices;
 * `"preview-subset-prune/cancel"` carries only a `requestId`, a
 * coordinator-issued opaque identifier.
 */
export type RendererPreviewSubsetPruneMessage =
  | {
      readonly type: "preview-subset-prune/request";
      readonly sourceGraphHash: string;
      readonly selectedNodeIndices: readonly number[];
    }
  | { readonly type: "preview-subset-prune/cancel"; readonly requestId: PreviewSubsetPruneRequestId };

function isNodeIndexArray(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "number" && Number.isInteger(entry) && entry >= 0);
}

export function isRendererPreviewSubsetPruneMessage(value: unknown): value is RendererPreviewSubsetPruneMessage {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (record.type === "preview-subset-prune/request") {
    return (
      typeof record.sourceGraphHash === "string" &&
      record.sourceGraphHash.length > 0 &&
      isNodeIndexArray(record.selectedNodeIndices)
    );
  }
  if (record.type === "preview-subset-prune/cancel") {
    return isPreviewSubsetPruneRequestId(record.requestId);
  }
  return false;
}
