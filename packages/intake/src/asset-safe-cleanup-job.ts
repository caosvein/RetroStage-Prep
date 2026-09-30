/**
 * RSP-6G-B1: host-side adapter that runs Asset-Safe Cleanup through
 * `@retrostage-prep/processing-jobs`'s bounded worker isolation
 * (`asset-safe-cleanup-worker.ts` is the actual worker-thread module,
 * selected only by trusted-entrypoint name -- never a raw URL).
 *
 * Mirrors `geometry-preparation-job.ts` exactly: the worker thread is
 * treated as an untrusted peer, so every plain-data value it returns is
 * re-validated with the real `isAssetSafeCleanupWorkerResult` guard before
 * anything is trusted; timeout/cancellation/terminal states
 * (SUCCEEDED/FAILED/CANCELLED/TIMED_OUT) come from the shared runner; there
 * is no in-process, unbounded fallback anywhere in this module. It reuses the
 * existing `ProcessingJobRunner`/`runProcessingWorker`/
 * `createTrustedWorkerEntrypoints` infrastructure unmodified -- no third
 * runner, no Piscina.
 */
import {
  createTrustedWorkerEntrypoints,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type ProcessingJobRunner,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";
import type { AssetSafeCleanupEvidence } from "@retrostage-prep/geometry";

import {
  isAssetSafeCleanupWorkerResult,
  type AssetSafeCleanupFailureCode,
  type AssetSafeCleanupWorkerPayload,
  type AssetSafeCleanupWorkerResult,
} from "./asset-safe-cleanup-protocol.ts";

/** Registered entrypoint name for the asset-safe-cleanup worker module. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT = "asset-safe-cleanup" as const;

/** Implementation-owned default, mirroring `DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS`'s precedent: this job hashes and rewires one Document's accessors/images/materials, so it is bounded well below a full-source parse job's own generous timeout. */
export const DEFAULT_ASSET_SAFE_CLEANUP_JOB_TIMEOUT_MS = 30_000;

export interface StartAssetSafeCleanupJobInput {
  readonly runner: ProcessingJobRunner;
  readonly payload: AssetSafeCleanupWorkerPayload;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export type AssetSafeCleanupJobOutcome =
  | { readonly state: "CLEANED"; readonly evidence: AssetSafeCleanupEvidence }
  | { readonly state: "CLEANUP_FAILED"; readonly failureCode: AssetSafeCleanupFailureCode; readonly reason: string }
  | { readonly state: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly state: "READ_FAILED"; readonly reason: string }
  | { readonly state: "MALFORMED_WORKER_RESULT" }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface AssetSafeCleanupJobHandle {
  readonly jobId: ProcessingJobId;
  readonly outcome: Promise<AssetSafeCleanupJobOutcome>;
  cancel(): void;
}

function outcomeFromWorkerResult(result: AssetSafeCleanupWorkerResult): AssetSafeCleanupJobOutcome {
  switch (result.outcome) {
    case "CLEANED":
      return { state: "CLEANED", evidence: result.evidence };
    case "CLEANUP_FAILED":
      return { state: "CLEANUP_FAILED", failureCode: result.failureCode, reason: result.reason };
    case "BLOCKED_MISSING_REQUIRED_EXTENSION":
      return { state: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: result.extensionName };
    case "READ_FAILED":
      return { state: "READ_FAILED", reason: result.reason };
  }
}

/** Starts one asset-safe-cleanup job through the given (already constructed, trusted-entrypoint-bound) `ProcessingJobRunner` and validates its outcome. Never touches the filesystem itself -- every byte is already in `input.payload`. */
export function startAssetSafeCleanupJob(input: StartAssetSafeCleanupJobInput): AssetSafeCleanupJobHandle {
  const rawHandle = input.runner.startJob({
    workerEntrypoint: ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT,
    payload: input.payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_ASSET_SAFE_CLEANUP_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): AssetSafeCleanupJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        return isAssetSafeCleanupWorkerResult(rawValue) ? outcomeFromWorkerResult(rawValue) : { state: "MALFORMED_WORKER_RESULT" };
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
export function assetSafeCleanupWorkerEntrypointUrl(): URL {
  return new URL(
    import.meta.url.endsWith(".ts") ? "./asset-safe-cleanup-worker.ts" : "./asset-safe-cleanup-worker.js",
    import.meta.url,
  );
}

/** A dedicated, single-purpose `TrustedWorkerEntrypoints` registry for this job alone (for a focused test); real orchestration adds this entrypoint to the shared registry -- see `createIntakeTrustedWorkerEntrypoints()` (validator-job.ts). */
export function createAssetSafeCleanupOnlyTrustedWorkerEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT]: assetSafeCleanupWorkerEntrypointUrl(),
  });
}
