/**
 * RSP-6C §27: host-side adapter that runs the real RSP-6B -> RSP-6C
 * static-geometry-candidate pipeline through
 * `@retrostage-prep/processing-jobs`'s bounded worker isolation
 * (`geometry-candidate-worker.ts` is the actual worker-thread module,
 * selected only by trusted-entrypoint name -- never a raw URL) and
 * reconstructs a fully-typed `GeometryPreparationResult` (real `Map`
 * included) from the worker's wire-safe result before ever handing
 * anything back to this module's caller. Mirrors
 * `geometry-preparation-job.ts`'s own shape and discipline exactly.
 *
 * This is a dedicated, small, 6th job/worker/protocol trio -- following
 * the exact shape already established five times in this package -- not
 * an extension of the existing RSP-6B trio, and not a third execution
 * runner (reuses `ProcessingJobRunner`/`runProcessingWorker`/
 * `createTrustedWorkerEntrypoints` completely unmodified).
 *
 * A worker thread is treated as an untrusted peer, exactly as this
 * package's other job adapters document: this module re-validates every
 * plain-data value the worker returns with the real
 * `isGeometryCandidateWorkerResult` guard before trusting any of it.
 *
 * CORR1 (2026-09-24) items 2/7 -- HOST-SIDE FAIL-CLOSED IDENTITY CHECK
 * (RSP-6C §26 "keep CORR3 hardening", extended): even after
 * `isGeometryCandidateWorkerResult` confirms the WIRE SHAPE is well-
 * formed, this module additionally verifies, for a `GENERATED` outcome,
 * that the returned candidate's own `identity` AND `logicalOutputIdentity`
 * genuinely match `input.payload`'s -- never merely trusting that a
 * structurally valid worker result is also the CORRECT one for the
 * request that was actually sent. A mismatch fails closed as
 * `IDENTITY_MISMATCH`, the same outcome kind the worker's own §26 check
 * already uses, never silently adopted.
 *
 * RSP-6C §32 (never auto-adopt): a `GENERATED` outcome from this job is
 * DERIVED CANDIDATE EVIDENCE only. This module performs no
 * `PreparedOutputManifest` adoption, no canonical-project-state
 * modification, and no file write of any kind merely because a job
 * succeeded -- it returns evidence, and stops.
 */
import {
  createTrustedWorkerEntrypoints,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type ProcessingJobRunner,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";
import type { GeometryPreparationResult, GeometryRepairKind, StaticGeometryCandidateOutcome, VertexStreamKnowledge } from "@retrostage-prep/geometry";

import {
  geometryAnalysisIdentitiesMatch,
  isGeometryCandidateWorkerResult,
  type GeometryCandidateWorkerPayload,
} from "./geometry-candidate-worker-protocol.ts";
import type { GeometryPreparationResultWire } from "./geometry-preparation-worker-protocol.ts";

/** Registered entrypoint name for the geometry-candidate worker module. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT = "geometry-candidate" as const;

/** Implementation-owned default, mirroring `DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS`'s own precedent: this job prepares AND simplifies exactly one primitive (never a whole document). Kept generous relative to the pure preparation job's own 30s default because this job also runs a real WASM simplifier call (RSP-6C's own smoke-test observations put a single baseline `simplify()` call at low-hundreds-of-milliseconds even for a few-hundred-triangle mesh, but this default leaves ample headroom rather than tuning tightly against that one observation). */
export const DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS = 60_000;

export interface StartGeometryCandidateJobInput {
  /** An already-constructed `ProcessingJobRunner` carrying (at least) the `"geometry-candidate"` trusted entrypoint -- see {@link createGeometryCandidateOnlyTrustedWorkerEntrypoints}, or add this entrypoint to a shared runner via `createIntakeTrustedWorkerEntrypoints()` (validator-job.ts). */
  readonly runner: ProcessingJobRunner;
  readonly payload: GeometryCandidateWorkerPayload;
  readonly timeoutMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export type GeometryCandidateJobOutcome =
  | {
      readonly state: "CANDIDATE_OUTCOME";
      readonly preparationResult: GeometryPreparationResult;
      readonly mutationApplied: boolean;
      readonly appliedRepairKinds: readonly GeometryRepairKind[];
      readonly vertexStreamKnowledge: VertexStreamKnowledge;
      /** Reused directly from `@retrostage-prep/geometry` -- see `geometry-candidate-worker-protocol.ts`'s own doc comment on why this crosses the wire unchanged. */
      readonly candidateOutcome: StaticGeometryCandidateOutcome;
    }
  | { readonly state: "PRIMITIVE_NOT_FOUND"; readonly reason: string }
  | { readonly state: "BLOCKED_MISSING_REQUIRED_EXTENSION"; readonly extensionName: string }
  | { readonly state: "READ_FAILED"; readonly reason: string }
  | { readonly state: "IDENTITY_MISMATCH"; readonly reason: string }
  | { readonly state: "MALFORMED_WORKER_RESULT" }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface GeometryCandidateJobHandle {
  readonly jobId: ProcessingJobId;
  readonly outcome: Promise<GeometryCandidateJobOutcome>;
  cancel(): void;
}

/** Host-side inverse of `geometry-candidate-worker.ts`'s (duplicated) `toVertexRemapPlanWire` -- identical to `geometry-preparation-job.ts`'s own `fromVertexRemapPlanWire`, deliberately duplicated rather than imported (that module's own exports are its own; this file keeps its trio self-contained, mirroring the worker-side duplication discipline). */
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
 * CORR1 items 2/7: for a `GENERATED` candidate outcome, verifies the
 * returned candidate's own `identity` and `logicalOutputIdentity`
 * genuinely match what `payload` claimed -- see this module's own doc
 * comment. Returns `undefined` when they match (or when the outcome is
 * not `GENERATED`, which carries no candidate to check), else a
 * human-readable mismatch reason. Exported for direct unit-level proof
 * (mirroring this file's own test suite's "exercised directly" precedent
 * for `isGeometryCandidateWorkerResult`) -- the real worker only ever
 * echoes `payload.identity`/`payload.logicalOutputIdentity` through
 * unchanged (pure passthrough, RSP-6C CORR1), so a genuine mismatch can
 * never occur via the real end-to-end path; this guard is defense-in-
 * depth (mirrors RSP-6C §26's own worker-level identity-binding check,
 * which is tested the same direct way).
 */
export function findGeneratedCandidateIdentityMismatch(
  candidateOutcome: StaticGeometryCandidateOutcome,
  payload: GeometryCandidateWorkerPayload,
): string | undefined {
  if (candidateOutcome.kind !== "GENERATED") {
    return undefined;
  }
  const { candidate } = candidateOutcome;
  if (!geometryAnalysisIdentitiesMatch(candidate.identity, payload.identity)) {
    return (
      "host-side CORR1 fail-closed check: the returned GENERATED candidate's own identity does not match " +
      `the input payload's identity (candidate: ${JSON.stringify(candidate.identity)}, payload: ${JSON.stringify(payload.identity)}).`
    );
  }
  if (candidate.logicalOutputIdentity !== payload.logicalOutputIdentity) {
    return (
      "host-side CORR1 fail-closed check: the returned GENERATED candidate's own logicalOutputIdentity does not match " +
      `the input payload's logicalOutputIdentity (candidate: ${JSON.stringify(candidate.logicalOutputIdentity)}, payload: ${JSON.stringify(payload.logicalOutputIdentity)}).`
    );
  }
  return undefined;
}

/**
 * Starts one geometry-candidate job (real RSP-6B preparation, then real
 * RSP-6C candidate generation) through the given (already constructed,
 * trusted-entrypoint-bound) `ProcessingJobRunner` and validates its
 * outcome. Never touches the filesystem itself -- every byte is already
 * in `input.payload`.
 */
export function startGeometryCandidateJob(input: StartGeometryCandidateJobInput): GeometryCandidateJobHandle {
  const rawHandle = input.runner.startJob({
    workerEntrypoint: GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
    payload: input.payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): GeometryCandidateJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        if (!isGeometryCandidateWorkerResult(rawValue)) {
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
        // CORR1 items 2/7: host-side fail-closed check -- see this
        // module's own doc comment and `findGeneratedCandidateIdentityMismatch`.
        const identityMismatchReason = findGeneratedCandidateIdentityMismatch(rawValue.candidateOutcome, input.payload);
        if (identityMismatchReason !== undefined) {
          return { state: "IDENTITY_MISMATCH", reason: identityMismatchReason };
        }
        return {
          state: "CANDIDATE_OUTCOME",
          preparationResult: fromPreparationResultWire(rawValue.preparation),
          mutationApplied: rawValue.mutationApplied,
          appliedRepairKinds: rawValue.appliedRepairKinds,
          vertexStreamKnowledge: rawValue.vertexStreamKnowledge,
          candidateOutcome: rawValue.candidateOutcome,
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
export function geometryCandidateWorkerEntrypointUrl(): URL {
  return new URL(
    import.meta.url.endsWith(".ts") ? "./geometry-candidate-worker.ts" : "./geometry-candidate-worker.js",
    import.meta.url,
  );
}

/**
 * Builds a dedicated, single-purpose `TrustedWorkerEntrypoints` registry
 * for this job alone -- for a focused test, mirroring
 * `createGeometryPreparationOnlyTrustedWorkerEntrypoints`'s own precedent.
 * Real orchestration code adds this entrypoint to the single shared
 * registry instead -- see `createIntakeTrustedWorkerEntrypoints()`
 * (validator-job.ts).
 */
export function createGeometryCandidateOnlyTrustedWorkerEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT]: geometryCandidateWorkerEntrypointUrl(),
  });
}
