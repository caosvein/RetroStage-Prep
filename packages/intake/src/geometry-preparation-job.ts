/**
 * RSP-6B CORR1 blocker 1 (2026-09-24): host-side adapter that runs RSP-6B
 * geometry normalization/safe-technical-repair through
 * `@retrostage-prep/processing-jobs`'s bounded worker isolation
 * (`geometry-preparation-worker.ts` is the actual worker-thread module,
 * selected only by trusted-entrypoint name -- never a raw URL) and
 * reconstructs a fully-typed, real `GeometryPreparationResult` from the
 * worker's wire-safe result before ever handing it back to this module's
 * caller.
 *
 * This is a dedicated, small, 5th job/worker/protocol trio -- following
 * the exact shape already established four times in this package
 * (`validator-job`/`validator-worker`, `gltf-transform-job`/
 * `gltf-transform-worker`, `large-source-job`/`large-source-worker`,
 * `preview-subset-prune-job`/`preview-subset-prune-worker`) -- rather
 * than extending the large, already-reviewed `gltf-transform-worker.ts`
 * (over 1600 lines) or inventing a new execution runner. It reuses
 * `@retrostage-prep/processing-jobs`'s existing `ProcessingJobRunner`/
 * `runProcessingWorker`/`createTrustedWorkerEntrypoints` infrastructure
 * completely unmodified -- no third runner, no Piscina.
 *
 * A worker thread is treated as an untrusted peer, exactly as this
 * package's other job adapters document: this module re-validates every
 * plain-data value the worker returns with the real
 * `isGeometryPreparationWorkerResult` guard before trusting any of it,
 * and reconstructs a real `ReadonlyMap<number, number>` for
 * `vertexRemapPlan.newIndexOfOriginal` from the worker's wire-safe plain
 * array of entries -- see `geometry-preparation-worker-protocol.ts`'s
 * doc comment, "MAP-SERIALIZATION CORRECTION", for why that field cannot
 * cross the boundary as a real Map in the first place. This
 * reconstruction happens entirely on the HOST side, after the
 * worker_threads boundary has already been crossed as plain data -- the
 * public `GeometryPreparationJobOutcome` a caller of
 * {@link startGeometryPreparationJob} observes carries the exact same
 * `GeometryPreparationResult` type (real Map included) that every other
 * in-process caller of `@retrostage-prep/geometry` already sees.
 */
import {
  createTrustedWorkerEntrypoints,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type ProcessingJobRunner,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";
import type { GeometryPreparationResult, GeometryRepairKind, VertexStreamKnowledge } from "@retrostage-prep/geometry";

import {
  isGeometryPreparationWorkerResult,
  type GeometryPreparationResultWire,
  type GeometryPreparationWorkerPayload,
} from "./geometry-preparation-worker-protocol.ts";

/** Registered entrypoint name for the geometry-preparation worker module. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const GEOMETRY_PREPARATION_WORKER_ENTRYPOINT = "geometry-preparation" as const;

/** Implementation-owned default, mirroring `DEFAULT_PREVIEW_SUBSET_PRUNE_JOB_TIMEOUT_MS`'s own precedent: this job prepares exactly one primitive (never a whole document), so its own execution-safety budget is bounded well below a full-source parse/inspection job's own generous timeout. */
export const DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS = 30_000;

export interface StartGeometryPreparationJobInput {
  /** An already-constructed `ProcessingJobRunner` carrying (at least) the `"geometry-preparation"` trusted entrypoint -- see {@link createGeometryPreparationOnlyTrustedWorkerEntrypoints}, or add this entrypoint to a shared runner via `createIntakeTrustedWorkerEntrypoints()` (validator-job.ts). */
  readonly runner: ProcessingJobRunner;
  readonly payload: GeometryPreparationWorkerPayload;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export type GeometryPreparationJobOutcome =
  | {
      readonly state: "PREPARED";
      readonly preparationResult: GeometryPreparationResult;
      readonly mutationApplied: boolean;
      readonly appliedRepairKinds: readonly GeometryRepairKind[];
      readonly vertexStreamKnowledge: VertexStreamKnowledge;
    }
  | { readonly state: "PRIMITIVE_NOT_FOUND"; readonly reason: string }
  | { readonly state: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly state: "READ_FAILED"; readonly reason: string }
  /** RSP-6B CORR3 (2026-09-24): preserved verbatim from the worker's own `IDENTITY_MISMATCH` outcome -- see `geometry-preparation-worker-protocol.ts`'s doc comment on it. */
  | { readonly state: "IDENTITY_MISMATCH"; readonly reason: string }
  | { readonly state: "MALFORMED_WORKER_RESULT" }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface GeometryPreparationJobHandle {
  readonly jobId: ProcessingJobId;
  readonly outcome: Promise<GeometryPreparationJobOutcome>;
  cancel(): void;
}

/** Reconstructs a real `ReadonlyMap<number, number>` from the wire's plain array-of-entries -- the host-side inverse of `geometry-preparation-worker.ts`'s `toVertexRemapPlanWire`. */
function fromVertexRemapPlanWire(wire: GeometryPreparationResultWire["vertexRemapPlan"]): GeometryPreparationResult["vertexRemapPlan"] {
  if (wire === undefined) {
    return undefined;
  }
  return {
    originalVertexCount: wire.originalVertexCount,
    survivingOriginalVertexIndices: wire.survivingOriginalVertexIndices,
    newIndexOfOriginal: new Map(wire.newIndexOfOriginalEntries),
    remappedTriangleIndices: wire.remappedTriangleIndices,
  };
}

function fromPreparationResultWire(wire: GeometryPreparationResultWire): GeometryPreparationResult {
  return {
    ...wire,
    vertexRemapPlan: fromVertexRemapPlanWire(wire.vertexRemapPlan),
  };
}

/**
 * Starts one geometry-preparation job through the given (already
 * constructed, trusted-entrypoint-bound) `ProcessingJobRunner` and
 * validates its outcome. Never touches the filesystem itself -- every
 * byte is already in `input.payload`.
 */
export function startGeometryPreparationJob(input: StartGeometryPreparationJobInput): GeometryPreparationJobHandle {
  const rawHandle = input.runner.startJob({
    workerEntrypoint: GEOMETRY_PREPARATION_WORKER_ENTRYPOINT,
    payload: input.payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): GeometryPreparationJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        if (!isGeometryPreparationWorkerResult(rawValue)) {
          return { state: "MALFORMED_WORKER_RESULT" };
        }
        if (rawValue.outcome === "PRIMITIVE_NOT_FOUND") {
          return { state: "PRIMITIVE_NOT_FOUND", reason: rawValue.reason };
        }
        if (rawValue.outcome === "BLOCKED_MISSING_REQUIRED_EXTENSION") {
          return { state: "BLOCKED_MISSING_REQUIRED_EXTENSION", extensionName: rawValue.extensionName };
        }
        if (rawValue.outcome === "READ_FAILED") {
          return { state: "READ_FAILED", reason: rawValue.reason };
        }
        if (rawValue.outcome === "IDENTITY_MISMATCH") {
          return { state: "IDENTITY_MISMATCH", reason: rawValue.reason };
        }
        return {
          state: "PREPARED",
          preparationResult: fromPreparationResultWire(rawValue.preparation),
          mutationApplied: rawValue.mutationApplied,
          appliedRepairKinds: rawValue.appliedRepairKinds,
          vertexStreamKnowledge: rawValue.vertexStreamKnowledge,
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
export function geometryPreparationWorkerEntrypointUrl(): URL {
  return new URL(
    import.meta.url.endsWith(".ts") ? "./geometry-preparation-worker.ts" : "./geometry-preparation-worker.js",
    import.meta.url,
  );
}

/**
 * Builds a dedicated, single-purpose `TrustedWorkerEntrypoints` registry
 * for this job alone -- for a focused test, mirroring
 * `createGltfTransformOnlyTrustedWorkerEntrypoints`'s and
 * `createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints`'s own precedent.
 * Real orchestration code adds this entrypoint to the single shared
 * registry instead -- see `createIntakeTrustedWorkerEntrypoints()`
 * (validator-job.ts).
 */
export function createGeometryPreparationOnlyTrustedWorkerEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [GEOMETRY_PREPARATION_WORKER_ENTRYPOINT]: geometryPreparationWorkerEntrypointUrl(),
  });
}
