/**
 * RSP-6D §8.D: `startCandidateLadderJob` -- the host-side ladder
 * orchestrator that runs the EXISTING, unmodified
 * `startGeometryCandidateJob()` (RSP-6C's own real RSP-6B -> RSP-6C
 * job/worker path) sequentially, once per tier of an already-assembled
 * `CandidateLadderAssembly`. No new worker, no new runner, no new
 * meshoptimizer adapter, no worker-protocol duplication, no second
 * simplification path -- this module is a thin sequencing layer over the
 * existing, already-reviewed bounded job.
 *
 * AT MOST ONE ACTIVE HEAVY CHILD JOB (RSP-6D §8.D/§11): the three tiers
 * are run one at a time, in canonical order -- the next tier's
 * `startGeometryCandidateJob()` call is never made until the previous
 * tier's own `outcome` promise has settled. `Promise.all`/concurrent
 * dispatch is never used here.
 *
 * PER-TIER HONESTY (RSP-6D §9): every tier's own `GeometryCandidateJobOutcome`
 * -- including every `CANDIDATE_OUTCOME` state's own nested
 * `StaticGeometryCandidateOutcome.kind` (`GENERATED`, `NO_REDUCTION`,
 * `NOT_READY_FOR_SIMPLIFICATION`, `UNSUPPORTED_PRIMITIVE`,
 * `RESOURCE_LIMIT`, `SIMPLIFIER_UNSUPPORTED`, `INVALID_REQUEST`, or the
 * pure-core's own `IDENTITY_MISMATCH`) -- is recorded verbatim, attached
 * to the tier that produced it, in every case, with no exception: even
 * the one nested outcome kind that also stops the sequence (see below) is
 * still recorded exactly as the worker/job layer produced it, never
 * rewritten to a different kind. Most `CANDIDATE_OUTCOME` states are NOT
 * a stopping condition: a tier's `NO_REDUCTION` or `RESOURCE_LIMIT` is a
 * legitimate, honest per-tier result, not a ladder-level failure, and
 * later tiers still run.
 *
 * TERMINAL VS. NORMAL (RSP-6D §10; CORR1 BLOCKER 3 correction): a
 * `GeometryCandidateJobOutcome` stops the remaining sequence when either
 * (a) its OUTER `state` is one of `PRIMITIVE_NOT_FOUND`,
 * `BLOCKED_MISSING_REQUIRED_EXTENSION`, `READ_FAILED`, `IDENTITY_MISMATCH`
 * (the host-side, CORR1-added fail-closed transport-integrity check),
 * `MALFORMED_WORKER_RESULT`, `FAILED`, `CANCELLED`, or `TIMED_OUT`; OR (b)
 * its outer `state` is the normal `CANDIDATE_OUTCOME`, but its OWN nested
 * `candidateOutcome.kind` is `IDENTITY_MISMATCH` -- RSP-6C's own
 * fail-closed check that the candidate it just generated matches the
 * claimed identity of the SHARED, governed, prepared basis every tier is
 * supposed to be running against. Unlike `NO_REDUCTION`/`RESOURCE_LIMIT`/
 * etc., a nested `IDENTITY_MISMATCH` is not a per-tier simplification-
 * parameter difference -- it means the shared basis itself failed an
 * integrity check, so a later tier re-running against that same basis
 * could never do better. Every OTHER `CANDIDATE_OUTCOME` remains a
 * "normal", non-terminal outer state. See `isTerminalOutcome()` below for
 * the single, exact implementation of this rule.
 *
 * CANCELLATION / PARTIAL RESULTS (RSP-6D §10): `cancel()` requests a stop.
 * If a tier is currently running, its own child job is cancelled (via the
 * exact same `ProcessingJobRunner`-level cancellation `startGeometryCandidateJob`
 * already provides) and its outcome is recorded normally (typically
 * `CANCELLED`); if no tier is currently running (between tiers, or before
 * the first tier has started), the NEXT tier is prevented from starting.
 * Either way, every tier already recorded before the stop request is kept
 * in the returned evidence (`CandidateLadderRunResult.tiers`) --
 * "already completed tier evidence may be retained" -- and every tier
 * that never ran is explicitly represented as `{ state: "NOT_RUN" }`,
 * never fabricated as success or failure. No candidate is ever adopted by
 * this module (RSP-6D §13): it returns DERIVED CANDIDATE evidence only,
 * exactly like `startGeometryCandidateJob` itself.
 */
import type { ProcessingJobProgressEvent, ProcessingJobRunner } from "@retrostage-prep/processing-jobs";
import type { CandidateLadderAssembly, CandidateLadderTier, GeometryAnalysisIdentity } from "@retrostage-prep/geometry";

import { DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS, startGeometryCandidateJob, type GeometryCandidateJobOutcome } from "./geometry-candidate-job.ts";
import type { GeometryCandidateWorkerPayload } from "./geometry-candidate-worker-protocol.ts";

/**
 * The `GeometryCandidateWorkerPayload` fields that are IDENTICAL across
 * every tier of one ladder run -- everything except the per-tier
 * `identity` (shared, but sourced from `CandidateLadderAssembly.geometryAnalysisIdentity`
 * rather than this base payload -- see `buildTierPayload` below),
 * `logicalOutputIdentity`, and `simplification`. A distributive `Omit` so
 * the `"glb"` variant's `glbBytes` field is not accidentally dropped from
 * the resulting type (a plain, non-distributive `Omit` over a
 * discriminated union only keeps each member's COMMON keys).
 */
type DistributiveOmitPayloadFields<T, K extends keyof GeometryCandidateWorkerPayload> = T extends GeometryCandidateWorkerPayload ? Omit<T, K> : never;
/**
 * RSP-6E §40/CORR1 Blocker B: `preservationValidation` is now ALSO
 * omitted from the shared base payload, alongside `identity`/
 * `logicalOutputIdentity`/`simplification` -- it is this tier's own
 * resolved-recipe-owned policy (`CandidateLadderTierIntent.preservationValidation`),
 * not a value shared identically across every tier of one ladder run
 * (unlike `preservationResourceBudget`, which remains a genuine
 * orchestration-level constant and so stays part of the shared base
 * payload, exactly like `domainResourceBudget` already does).
 */
export type CandidateLadderBasePayload = DistributiveOmitPayloadFields<
  GeometryCandidateWorkerPayload,
  "identity" | "logicalOutputIdentity" | "simplification" | "preservationValidation"
>;

function buildTierPayload(
  basePayload: CandidateLadderBasePayload,
  identity: GeometryAnalysisIdentity,
  logicalOutputIdentity: GeometryCandidateWorkerPayload["logicalOutputIdentity"],
  simplification: GeometryCandidateWorkerPayload["simplification"],
  preservationValidation: GeometryCandidateWorkerPayload["preservationValidation"],
): GeometryCandidateWorkerPayload {
  if (basePayload.format === "glb") {
    return { ...basePayload, identity, logicalOutputIdentity, simplification, ...(preservationValidation !== undefined ? { preservationValidation } : {}) };
  }
  return { ...basePayload, identity, logicalOutputIdentity, simplification, ...(preservationValidation !== undefined ? { preservationValidation } : {}) };
}

/**
 * RSP-6D §10: outer job states that stop the ladder run -- see this
 * module's own doc comment for why each one qualifies. `CANDIDATE_OUTCOME`
 * is deliberately absent from this OUTER set: most nested
 * `candidateOutcome.kind` values (`GENERATED`, `NO_REDUCTION`,
 * `NOT_READY_FOR_SIMPLIFICATION`, `UNSUPPORTED_PRIMITIVE`,
 * `RESOURCE_LIMIT`, `SIMPLIFIER_UNSUPPORTED`, `INVALID_REQUEST`) are
 * normal, non-terminal, honest per-tier results.
 *
 * CORR1 BLOCKER 3 (exception): the pure-core's own NESTED
 * `candidateOutcome.kind === "IDENTITY_MISMATCH"` is different from those
 * -- it means RSP-6C's own fail-closed check found the candidate it just
 * generated does not match the claimed identity of the SHARED, governed
 * prepared basis every tier is supposed to be running against. That is an
 * integrity failure of the shared basis itself, not a per-tier
 * simplification-parameter difference -- a later tier re-running against
 * the same broken/misidentified basis could never do better. This is
 * checked separately from `TERMINAL_JOB_STATES` (see `isTerminalOutcome`
 * below) because it depends on the nested `candidateOutcome`, not just the
 * outer `state`; it is NEVER rewritten to a different outcome kind -- the
 * tier's real `CANDIDATE_OUTCOME`/`IDENTITY_MISMATCH` result is still
 * recorded verbatim, exactly like every other tier outcome.
 */
const TERMINAL_JOB_STATES: ReadonlySet<GeometryCandidateJobOutcome["state"]> = new Set([
  "PRIMITIVE_NOT_FOUND",
  "BLOCKED_MISSING_REQUIRED_EXTENSION",
  "READ_FAILED",
  "IDENTITY_MISMATCH",
  "MALFORMED_WORKER_RESULT",
  "FAILED",
  "CANCELLED",
  "TIMED_OUT",
]);

/**
 * CORR1 BLOCKER 3: true iff `outcome` should stop the ladder sequence --
 * either an outer, infrastructural terminal state (`TERMINAL_JOB_STATES`),
 * or a normal outer `CANDIDATE_OUTCOME` whose OWN nested
 * `candidateOutcome.kind` is `IDENTITY_MISMATCH` (see this module's own
 * doc comment above `TERMINAL_JOB_STATES` for why that nested case is the
 * one deliberate exception to "CANDIDATE_OUTCOME never stops the ladder").
 */
export function isTerminalOutcome(outcome: GeometryCandidateJobOutcome): boolean {
  if (TERMINAL_JOB_STATES.has(outcome.state)) {
    return true;
  }
  // RSP-6E §40/CORR1 Blocker B: `outcome.preservationEvaluation`'s own
  // `overallStatus` (READY/READY_WITH_WARNINGS/REVIEW_REQUIRED/
  // UNSAFE_TO_AUTO_TRANSLATE/BLOCKED -- RSP-6E's own gate precedence, a
  // DIFFERENT vocabulary from `candidateOutcome.kind`) is deliberately
  // NEVER inspected here, by design: a preservation gate verdict --
  // including the strongest disposition, `BLOCKED` -- is per-tier
  // ADVISORY evidence about that tier's own candidate, never a ladder-
  // level integrity failure of the shared prepared basis (unlike a
  // nested `candidateOutcome.kind === "IDENTITY_MISMATCH"`, which IS
  // such a failure -- see this module's own doc comment). A `BLOCKED`
  // tier is recorded verbatim, exactly like every other tier, and later
  // tiers still run (RSP-6D §9 "most CANDIDATE_OUTCOME states are NOT a
  // stopping condition", extended to RSP-6E gate status).
  return outcome.state === "CANDIDATE_OUTCOME" && outcome.candidateOutcome.kind === "IDENTITY_MISMATCH";
}

export type CandidateLadderTierExecutionResult =
  | { readonly tier: CandidateLadderTier; readonly state: "RAN"; readonly outcome: GeometryCandidateJobOutcome }
  | { readonly tier: CandidateLadderTier; readonly state: "NOT_RUN"; readonly reason: string };

export interface CandidateLadderRunResult {
  /** Always exactly `ladder.tiers.length` entries, in the ladder's own canonical order. */
  readonly tiers: readonly CandidateLadderTierExecutionResult[];
  /** True iff at least one tier is `NOT_RUN` -- the ladder did not reach every tier. */
  readonly terminatedEarly: boolean;
  /** Present iff the run stopped (cancelled or hit a terminal job state) at any point, even on the final tier. */
  readonly terminationReason?: string;
}

/** RSP-6D §12: ladder-level progress context layered over the real, honest, coarse child-job progress phases -- never a fabricated fine-grained meshoptimizer percentage. */
export interface CandidateLadderProgressEvent {
  readonly tier: CandidateLadderTier;
  /** 0-based index of `tier` within the ladder's own canonical order. */
  readonly tierIndex: number;
  readonly tierCount: number;
  /** The real, unmodified child-job progress event (RSP-6C's own `PARSING`/`PREPARING`/`SIMPLIFYING`/`CANDIDATE_READY` phases) -- never re-labelled or re-interpreted here. */
  readonly childPhase: ProcessingJobProgressEvent;
}

export interface StartCandidateLadderJobInput {
  readonly runner: ProcessingJobRunner;
  readonly ladder: CandidateLadderAssembly;
  readonly basePayload: CandidateLadderBasePayload;
  readonly timeoutMsPerTier?: number;
  readonly onProgress?: (event: CandidateLadderProgressEvent) => void;
}

export interface CandidateLadderRunHandle {
  readonly outcome: Promise<CandidateLadderRunResult>;
  /** Cancels the currently active tier's child job (if any) and prevents any later tier from starting (RSP-6D §10). Idempotent. */
  cancel(): void;
}

/**
 * Runs `input.ladder`'s three tiers sequentially through the real,
 * unmodified `startGeometryCandidateJob()`. See this module's own doc
 * comment for the full termination/cancellation/honesty contract.
 */
export function startCandidateLadderJob(input: StartCandidateLadderJobInput): CandidateLadderRunHandle {
  let stopReason: string | undefined;
  let activeChildCancel: (() => void) | undefined;

  const cancel = (): void => {
    if (stopReason === undefined) {
      stopReason = "cancelled by caller before the ladder run reached every tier.";
    }
    activeChildCancel?.();
  };

  const run = async (): Promise<CandidateLadderRunResult> => {
    const results: CandidateLadderTierExecutionResult[] = [];

    for (const tierIntent of input.ladder.tiers) {
      if (stopReason !== undefined) {
        results.push({ tier: tierIntent.tier, state: "NOT_RUN", reason: stopReason });
        continue;
      }

      const tierIndex = results.length;
      const payload = buildTierPayload(
        input.basePayload,
        input.ladder.geometryAnalysisIdentity,
        tierIntent.logicalOutputIdentity,
        tierIntent.simplification,
        tierIntent.preservationValidation,
      );

      const handle = startGeometryCandidateJob({
        runner: input.runner,
        payload,
        timeoutMs: input.timeoutMsPerTier ?? DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS,
        ...(input.onProgress === undefined
          ? {}
          : {
              onProgress: (childPhase: ProcessingJobProgressEvent): void => {
                input.onProgress?.({ tier: tierIntent.tier, tierIndex, tierCount: input.ladder.tiers.length, childPhase });
              },
            }),
      });
      // @typescript-eslint/unbound-method: wrap in a closure so the
      // call stays bound to `handle` rather than passing the bare method
      // reference (no behavior change; no lint-rule suppression).
      activeChildCancel = (): void => {
        handle.cancel();
      };

      const outcome = await handle.outcome;
      activeChildCancel = undefined;

      results.push({ tier: tierIntent.tier, state: "RAN", outcome });

      if (isTerminalOutcome(outcome)) {
        const terminalDescription =
          outcome.state === "CANDIDATE_OUTCOME"
            ? `a nested candidate-level IDENTITY_MISMATCH (an integrity failure of the shared governed/prepared basis, not a per-tier parameter difference -- CORR1 BLOCKER 3)`
            : `terminal job state "${outcome.state}"`;
        stopReason = `tier "${tierIntent.tier}" ended with ${terminalDescription}; later tiers are not run (RSP-6D §10).`;
      }
    }

    return {
      tiers: results,
      terminatedEarly: results.some((result) => result.state === "NOT_RUN"),
      ...(stopReason === undefined ? {} : { terminationReason: stopReason }),
    };
  };

  return { outcome: run(), cancel };
}
