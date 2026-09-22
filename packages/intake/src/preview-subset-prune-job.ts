/**
 * RSP-5 FINAL CORRECTION §4/§7/§9/§10 ("Tier 2" wiring): host-side adapter
 * that runs `preview-subset-prune-worker.ts` through
 * `@retrostage-prep/processing-jobs`'s bounded worker isolation (selected
 * only by trusted-entrypoint name -- never a raw URL, mirroring
 * `gltf-transform-job.ts`'s own pattern exactly).
 *
 * DELIBERATELY RETURNS PLAIN BYTES, NEVER A `PreviewSourceSnapshot`:
 * `packages/intake` is Node-only and does not depend on
 * `packages/preview-babylon` (see this package's own `package.json`
 * description: "no Electron, React, Babylon, DOM, or GPU APIs"), and
 * `PreviewSourceSnapshot` is a `preview-babylon`-owned type. The caller
 * (`apps/desktop`'s main process, which already imports both packages
 * together for the whole-source case in `preview-outcome.ts`) wraps this
 * job's `glbBytes` into a `PreviewSourceSnapshot` itself -- exactly the
 * same layering the existing whole-source path already uses, never a new
 * parallel type.
 *
 * A worker thread is treated as an untrusted peer: this module only
 * accepts a `PreviewSubsetPruneWorkerResult` that passes
 * `isPreviewSubsetPruneWorkerResult`'s own runtime guard before trusting
 * any of it.
 */

import {
  createTrustedWorkerEntrypoints,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type ProcessingJobRunner,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";

import {
  isPreviewSubsetPruneWorkerResult,
  type PreviewSubsetPruneWorkerPayload,
} from "./preview-subset-prune-worker-protocol.ts";

/** Registered entrypoint name for the preview-subset-prune worker module. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const PREVIEW_SUBSET_PRUNE_WORKER_ENTRYPOINT = "preview-subset-prune" as const;

/** Implementation-owned default, mirroring `DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS`'s own precedent: a subset this job ever runs on has already passed Tier 1's own budget check (see `preview-subset-selection.ts`), so this is bounded well below a full-source parse's own generous timeout, while still allowing for a genuinely large kept subset. */
export const DEFAULT_PREVIEW_SUBSET_PRUNE_JOB_TIMEOUT_MS = 30_000;

export interface StartPreviewSubsetPruneJobInput {
  /** An already-constructed `ProcessingJobRunner` carrying (at least) the `"preview-subset-prune"` trusted entrypoint -- see {@link createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints}. */
  readonly runner: ProcessingJobRunner;
  readonly payload: PreviewSubsetPruneWorkerPayload;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export type PreviewSubsetPruneJobOutcome =
  | {
      readonly state: "PRUNED";
      readonly glbBytes: Uint8Array;
      readonly keptSelectedNodeCount: number;
      readonly passthroughAncestorNodeCount: number;
      readonly removedNodeCount: number;
      readonly buffersConsolidated: boolean;
    }
  | { readonly state: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly state: "READ_FAILED"; readonly reason: string }
  | { readonly state: "MALFORMED_WORKER_RESULT" }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface PreviewSubsetPruneJobHandle {
  readonly jobId: ProcessingJobId;
  readonly outcome: Promise<PreviewSubsetPruneJobOutcome>;
  cancel(): void;
}

/**
 * Starts one preview-subset-prune job through the given (already
 * constructed, trusted-entrypoint-bound) `ProcessingJobRunner` and
 * validates its outcome. Never touches the filesystem itself -- every
 * byte is already in `input.payload`.
 */
export function startPreviewSubsetPruneJob(input: StartPreviewSubsetPruneJobInput): PreviewSubsetPruneJobHandle {
  const rawHandle = input.runner.startJob({
    workerEntrypoint: PREVIEW_SUBSET_PRUNE_WORKER_ENTRYPOINT,
    payload: input.payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_PREVIEW_SUBSET_PRUNE_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): PreviewSubsetPruneJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        if (!isPreviewSubsetPruneWorkerResult(rawValue)) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }

        if (rawValue.outcome === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
          return { state: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: rawValue.extensionName };
        }
        if (rawValue.outcome === "READ_FAILED") {
          return { state: "READ_FAILED", reason: rawValue.reason };
        }
        return {
          state: "PRUNED",
          glbBytes: rawValue.glbBytes,
          keptSelectedNodeCount: rawValue.keptSelectedNodeCount,
          passthroughAncestorNodeCount: rawValue.passthroughAncestorNodeCount,
          removedNodeCount: rawValue.removedNodeCount,
          buffersConsolidated: rawValue.buffersConsolidated,
        };
      }
      case "FAILED":
        return { state: "FAILED", failure: rawOutcome.failure };
      case "CANCELLED":
        return { state: "CANCELLED" };
      case "TIMED_OUT":
        return { state: "TIMED_OUT", timeoutMs: rawOutcome.timeoutMs };
    }
  });

  return {
    jobId: rawHandle.jobId,
    outcome,
    cancel: (): void => {
      rawHandle.cancel();
    },
  };
}

/** Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export function previewSubsetPruneWorkerEntrypointUrl(): URL {
  return new URL(
    import.meta.url.endsWith(".ts") ? "./preview-subset-prune-worker.ts" : "./preview-subset-prune-worker.js",
    import.meta.url,
  );
}

/**
 * Builds a dedicated, single-purpose `TrustedWorkerEntrypoints` registry
 * for this job alone. Deliberately a SEPARATE registry from
 * `validator-job.ts`'s `createIntakeTrustedWorkerEntrypoints()` (the
 * import candidate pipeline's own registry): this job runs later, on its
 * own freshly-constructed `ProcessingJobRunner`, only after a creator has
 * already seen the whole-source inspection and chosen a subset -- it does
 * not share a `ProcessingJobRunner` instance with the import pipeline
 * (which, by the time a subset selection exists, has already finished and
 * its own runner is no longer needed).
 */
export function createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [PREVIEW_SUBSET_PRUNE_WORKER_ENTRYPOINT]: previewSubsetPruneWorkerEntrypointUrl(),
  });
}
