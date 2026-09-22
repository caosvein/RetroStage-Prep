/**
 * RSP-5 large-source route: host-side adapter that requests the bounded,
 * process-isolated large-root-JSON admission job through
 * `@retrostage-prep/processing-jobs`' narrow `ProcessIsolatedJobRunner`
 * contract (`startJob`) -- this module owns NO generic process
 * supervision of its own (no child_process/fork call anywhere in
 * `packages/intake`); every actual OS-process mechanic lives entirely
 * inside `processing-jobs`' `process-runner.ts`, exactly as the RSP-5
 * decision that authorized this route requires ("`packages/intake`
 * should request the bounded process-isolated job through a narrow
 * contract rather than owning generic process supervision itself").
 *
 * The worker's raw result is re-validated via
 * `isLargeSourceWorkerResult` before this module ever trusts it as a real
 * `PreflightAdmitted`/`PreflightBlocked` value -- the worker is an
 * untrusted peer, exactly like `validator-job.ts`/`gltf-transform-job.ts`
 * already treat their own worker_threads workers.
 */

import {
  createTrustedWorkerEntrypoints,
  type ProcessIsolatedJobRunner,
  type ProcessingJobFailureInfo,
  type ProcessingJobId,
  type ProcessingJobProgressEvent,
  type TrustedWorkerEntrypoints,
} from "@retrostage-prep/processing-jobs";

import type { IntakePreflightBudget, PreflightAdmitted, PreflightBlocked } from "./preflight.ts";
import { isLargeSourceWorkerResult } from "./large-source-worker-protocol.ts";
import type { LargeSourceWorkerPayload } from "./large-source-worker-protocol.ts";

/** Registered entrypoint name for the large-source worker. Never a raw path -- see `@retrostage-prep/processing-jobs`' trusted-worker-entrypoints.ts. */
export const LARGE_SOURCE_WORKER_ENTRYPOINT = "large-source-gltf-preflight" as const;

/**
 * Builds the trusted PROCESS entrypoint collection the large-source route
 * needs. Deliberately its OWN, separate `TrustedWorkerEntrypoints`
 * collection from `createIntakeTrustedWorkerEntrypoints()`
 * (validator-job.ts) -- that collection is used by the worker_threads
 * `ProcessingJobRunner`; this one is used by the process-isolated
 * `ProcessIsolatedJobRunner`. The two backends are independent isolation
 * domains by design (see process-runner.ts's own doc comment) and do not
 * share a registry.
 */
export function createLargeSourceTrustedProcessEntrypoints(): TrustedWorkerEntrypoints {
  return createTrustedWorkerEntrypoints({
    [LARGE_SOURCE_WORKER_ENTRYPOINT]: new URL(
      import.meta.url.endsWith(".ts") ? "./large-source-worker.ts" : "./large-source-worker.js",
      import.meta.url,
    ),
  });
}

/** Implementation-owned default: well above the ordinary 64 MiB `maxRootJsonBytes` ceiling, matching `DEFAULT_INTAKE_PREFLIGHT_BUDGET.maxRootContainerBytes` for symmetry with a GLB's own container ceiling -- a standalone `.gltf`'s JSON may now be admitted as large as a GLB's whole container may be, but ONLY through this isolated route. */
export const DEFAULT_MAX_LARGE_ROOT_JSON_BYTES = 256 * 1024 * 1024;

/** Implementation-owned default -- generous enough for a genuinely large legitimate asset's parse/traversal, bounded so a hostile source cannot occupy the process-isolated slot indefinitely (the runner terminates the child, escalating to SIGKILL, once this elapses). */
export const DEFAULT_LARGE_SOURCE_JOB_TIMEOUT_MS = 60_000;

export interface StartLargeSourcePreflightJobInput {
  /** An already-constructed `ProcessIsolatedJobRunner` carrying (at least) the `LARGE_SOURCE_WORKER_ENTRYPOINT` trusted entrypoint -- see {@link createLargeSourceTrustedProcessEntrypoints}. Never constructed by this function itself. */
  readonly runner: ProcessIsolatedJobRunner;
  readonly rootFilePath: string;
  /** The SAME structural/extension preflight budget the ordinary path enforces -- reused unchanged. */
  readonly preflightBudget: IntakePreflightBudget;
  readonly maxLargeRootJsonBytes?: number;
  readonly timeoutMs?: number;
  readonly killGracePeriodMs?: number;
  readonly onProgress?: (progress: ProcessingJobProgressEvent) => void;
}

export type LargeSourcePreflightJobOutcome =
  | { readonly state: "ADMITTED"; readonly preflight: PreflightAdmitted }
  | { readonly state: "BLOCKED"; readonly blocked: PreflightBlocked }
  | { readonly state: "FAILED"; readonly failure: ProcessingJobFailureInfo }
  | { readonly state: "CANCELLED" }
  | { readonly state: "TIMED_OUT"; readonly timeoutMs: number };

export interface LargeSourcePreflightJobHandle {
  readonly jobId: ProcessingJobId;
  readonly outcome: Promise<LargeSourcePreflightJobOutcome>;
  cancel(): void;
}

/**
 * Starts one large-source preflight admission job through the given
 * (already constructed, trusted-entrypoint-bound) `ProcessIsolatedJobRunner`
 * and normalizes its outcome. Never touches the filesystem itself on the
 * host side -- every byte is read by the isolated child
 * (large-source-worker.ts), never in the caller's own process.
 */
export function startLargeSourcePreflightJob(input: StartLargeSourcePreflightJobInput): LargeSourcePreflightJobHandle {
  const payload: LargeSourceWorkerPayload = {
    rootFilePath: input.rootFilePath,
    maxLargeRootJsonBytes: input.maxLargeRootJsonBytes ?? DEFAULT_MAX_LARGE_ROOT_JSON_BYTES,
    preflightBudget: input.preflightBudget,
  };

  const rawHandle = input.runner.startJob({
    workerEntrypoint: LARGE_SOURCE_WORKER_ENTRYPOINT,
    payload,
    resourceBudget: {
      timeoutMs: input.timeoutMs ?? DEFAULT_LARGE_SOURCE_JOB_TIMEOUT_MS,
      ...(input.killGracePeriodMs !== undefined ? { killGracePeriodMs: input.killGracePeriodMs } : {}),
    },
    ...(input.onProgress !== undefined ? { onProgress: input.onProgress } : {}),
  });

  const outcome = rawHandle.outcome.then((rawOutcome): LargeSourcePreflightJobOutcome => {
    switch (rawOutcome.state) {
      case "SUCCEEDED": {
        const rawValue: unknown = rawOutcome.result.value;
        // Untrusted-peer re-validation: never trust the child's own
        // result shape just because it used the same factories
        // internally -- see this module's own doc comment.
        if (!isLargeSourceWorkerResult(rawValue)) {
          return {
            state: "FAILED",
            failure: {
              code: "MALFORMED_WORKER_RESULT",
              message: "The large-source worker returned a result that did not match the expected worker-result contract.",
            },
          };
        }
        return rawValue.admitted ? { state: "ADMITTED", preflight: rawValue.preflight } : { state: "BLOCKED", blocked: rawValue.blocked };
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
