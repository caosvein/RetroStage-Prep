/**
 * RSP-5 prompt §16 ("Khronos Validator integration"): host-side adapter
 * that runs the Khronos glTF Validator through
 * `@retrostage-prep/processing-jobs`'s bounded worker isolation
 * (validator-worker.ts is the actual worker-thread module, selected only
 * by trusted-entrypoint name -- never a raw URL, per that package's own
 * security boundary) and normalizes its result into
 * `@retrostage-prep/inspection`'s `InspectionDiagnostic[]` contract via
 * `translateValidatorReport`.
 *
 * This module is the ONLY place `packages/intake` constructs a validator
 * job payload; the worker module itself never reads a file or resolves a
 * network/filesystem reference (see validator-worker.ts's own doc
 * comment) -- every byte the validator may need is assembled by this
 * module's caller (RSP-5 prompt §6 step 6's future
 * `IntakeInspectionCandidate` orchestration), from bytes already admitted
 * by a bounded root read plus `resource-graph.ts`'s governed,
 * containment-checked resource map.
 */

import {
  createInspectionDiagnostic,
  translateValidatorReport,
  type InspectionDiagnostic,
} from "@retrostage-prep/inspection";
import {
  createTrustedWorkerEntrypoints,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type ProcessingJobRunner,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";

import { isValidatorWorkerResult, type ValidatorWorkerPayload } from "./validator-worker-protocol.ts";
import { GLTF_TRANSFORM_WORKER_ENTRYPOINT, gltfTransformWorkerEntrypointUrl } from "./gltf-transform-job.ts";
import { GEOMETRY_PREPARATION_WORKER_ENTRYPOINT, geometryPreparationWorkerEntrypointUrl } from "./geometry-preparation-job.ts";
import { GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT, geometryCandidateWorkerEntrypointUrl } from "./geometry-candidate-job.ts";
import { ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT, assetSafeCleanupWorkerEntrypointUrl } from "./asset-safe-cleanup-job.ts";

/** Registered entrypoint name `packages/intake` uses to select the validator worker module from a `ProcessingJobRunner`'s trusted entrypoint collection. Never a raw URL -- see `@retrostage-prep/processing-jobs`'s trusted-worker-entrypoints.ts. */
export const GLTF_VALIDATOR_WORKER_ENTRYPOINT = "gltf-validator" as const;

/**
 * Builds the trusted worker-entrypoint collection `packages/intake`
 * needs -- the Khronos Validator worker (this module), the
 * glTF-Transform structural-inspection worker (`gltf-transform-job.ts`),
 * and (RSP-6B CORR1 blocker 1, 2026-09-24) the geometry-preparation
 * worker (`geometry-preparation-job.ts`).
 * Intended to be called once by trusted host/orchestration code (this
 * package's own future `IntakeInspectionCandidate` orchestration) before
 * constructing any `ProcessingJobRunner` -- exactly the usage
 * `@retrostage-prep/processing-jobs` itself documents. Kept in this module
 * (rather than split per-worker) so exactly one `ProcessingJobRunner`
 * (single-active-job) can be constructed with every entrypoint intake
 * needs, in one place.
 */
export function createIntakeTrustedWorkerEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [GLTF_VALIDATOR_WORKER_ENTRYPOINT]: new URL(import.meta.url.endsWith(".ts") ? "./validator-worker.ts" : "./validator-worker.js", import.meta.url),
    [GLTF_TRANSFORM_WORKER_ENTRYPOINT]: gltfTransformWorkerEntrypointUrl(),
    // RSP-6B CORR1 blocker 1 (2026-09-24): the real production job/worker
    // path for `@retrostage-prep/geometry`'s normalization/safe-technical-
    // repair assessment -- see geometry-preparation-job.ts's own doc
    // comment.
    [GEOMETRY_PREPARATION_WORKER_ENTRYPOINT]: geometryPreparationWorkerEntrypointUrl(),
    // RSP-6C (2026-09-24): the real production job/worker path for
    // `@retrostage-prep/geometry`'s static-geometry-candidate core (real
    // RSP-6B preparation then real RSP-6C meshoptimizer-baseline
    // simplification) -- see geometry-candidate-job.ts's own doc comment.
    [GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT]: geometryCandidateWorkerEntrypointUrl(),
    // RSP-6G-B1: the real production job/worker path for Asset-Safe
    // Cleanup (proven-safe prune/dedup applied ONLY to a derived Document)
    // -- see asset-safe-cleanup-job.ts's own doc comment.
    [ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT]: assetSafeCleanupWorkerEntrypointUrl(),
  });
}

/**
 * Implementation-owned default (no canonical source names a specific
 * figure -- matches `preflight.ts`'s `DEFAULT_INTAKE_PREFLIGHT_BUDGET`
 * precedent): generous enough for legitimate small-to-moderate assets,
 * bounded so a hostile/pathological source cannot occupy the single
 * processing-jobs slot indefinitely -- `ProcessingJobRunner` terminates
 * the worker thread via `Worker#terminate()` once this elapses.
 */
export const DEFAULT_VALIDATOR_JOB_TIMEOUT_MS = 30_000;

/**
 * Implementation-owned default cap on the NORMALIZED diagnostic count
 * `translateValidatorReport` returns (distinct from
 * validator-worker-protocol.ts's `VALIDATOR_WORKER_MAX_INTERNAL_ISSUES`,
 * which bounds the validator's own internal accumulation before this
 * host-side cap is ever applied).
 */
export const DEFAULT_VALIDATOR_DIAGNOSTIC_BUDGET = 200;

export interface StartGltfValidatorJobInput {
  /** An already-constructed `ProcessingJobRunner` carrying (at least) the `"gltf-validator"` trusted entrypoint -- see {@link createIntakeTrustedWorkerEntrypoints}. Never constructed by this function itself (stays "trusted host/application code"'s responsibility, per RSP-2D's own documented usage). */
  readonly runner: ProcessingJobRunner;
  /** The complete root asset bytes -- a whole GLB file, or a whole `.gltf` JSON file's bytes -- already bounded by the caller's own preflight budget. */
  readonly rootBytes: Uint8Array;
  readonly format: "glb" | "gltf";
  /** Evidence-only label copied into the validator's own report. */
  readonly uri: string;
  /** Governed external-resource map: declared URI -> already-resolved, already-bounded bytes. Built by the caller from `resource-graph.ts`'s containment-checked resolution -- never from an unvalidated source. */
  readonly resourceMap: Readonly<Record<string, Uint8Array>>;
  readonly timeoutMs?: number;
  readonly maxDiagnostics?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export type ValidatorJobOutcome =
  | { readonly state: "SUCCEEDED"; readonly diagnostics: readonly InspectionDiagnostic[] }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface ValidatorJobHandle {
  readonly jobId: ProcessingJobId;
  /** Resolves exactly once, to the job's single normalized outcome -- mirrors `@retrostage-prep/processing-jobs`'s own `ProcessingJobHandle.outcome` contract. */
  readonly outcome: Promise<ValidatorJobOutcome>;
  /** Requests cancellation. Idempotent; safe to call on an already-terminal job. */
  cancel(): void;
}

function malformedWorkerResultDiagnostic(): InspectionDiagnostic {
  return createInspectionDiagnostic({
    severity: "error",
    code: "GLTF_VALIDATOR:MALFORMED_WORKER_RESULT",
    message: "The gltf-validator worker returned a result that did not match the expected worker-result contract.",
    source: "VALIDATOR",
  });
}

/**
 * Starts one Khronos glTF Validator job through the given (already
 * constructed, trusted-entrypoint-bound) `ProcessingJobRunner` and
 * normalizes its outcome. Never touches the filesystem itself -- every
 * byte is already in `input.rootBytes`/`input.resourceMap`.
 */
export function startGltfValidatorJob(input: StartGltfValidatorJobInput): ValidatorJobHandle {
  const payload: ValidatorWorkerPayload = {
    rootBytes: input.rootBytes,
    format: input.format,
    uri: input.uri,
    resourceMap: input.resourceMap,
  };
  const maxDiagnostics = input.maxDiagnostics ?? DEFAULT_VALIDATOR_DIAGNOSTIC_BUDGET;

  const rawHandle = input.runner.startJob({
    workerEntrypoint: GLTF_VALIDATOR_WORKER_ENTRYPOINT,
    payload,
    resourceBudget: { timeoutMs: input.timeoutMs ?? DEFAULT_VALIDATOR_JOB_TIMEOUT_MS },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): ValidatorJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        if (!isValidatorWorkerResult(rawValue)) {
          return { state: "SUCCEEDED", diagnostics: [malformedWorkerResultDiagnostic()] };
        }
        if (rawValue.outcome === "REPORT") {
          return { state: "SUCCEEDED", diagnostics: translateValidatorReport(rawValue.report, { maxDiagnostics }) };
        }
        return {
          state: "SUCCEEDED",
          diagnostics: [
            createInspectionDiagnostic({
              severity: "error",
              code: "GLTF_VALIDATOR:REJECTED",
              message: `The Khronos glTF Validator rejected this source: ${rawValue.reason}`,
              source: "VALIDATOR",
            }),
          ],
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
