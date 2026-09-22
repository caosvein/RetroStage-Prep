/**
 * RSP-5 (Babylon.js source preview / desktop integration) — mandatory
 * first gate: app-wide heavy-job admission and resource coordination.
 *
 * WHY THIS MODULE EXISTS (host responsiveness / resource-control gate).
 * `@retrostage-prep/processing-jobs` (RSP-2D) already guarantees AT MOST
 * ONE PHYSICALLY LIVE WORKER *per `ProcessingJobRunner` instance* — see
 * docs/security/RSP-2D_BOUNDED_PROCESSING_JOBS_BASELINE.md §4. But
 * `@retrostage-prep/intake`'s `startIntakeInspectionCandidate()`
 * (packages/intake/src/intake-inspection-candidate.ts) constructs a
 * *fresh* `ProcessingJobRunner` on every call. That guarantees "at most
 * one live worker per candidate pipeline", never "at most one live heavy
 * import for the whole application". Two concurrent
 * `startIntakeInspectionCandidate()` calls — e.g. two renderer-triggered
 * import requests arriving close together, or a second request arriving
 * while the first is still running — would each get their own runner and
 * could each spawn a physically live worker thread at the same time. That
 * is exactly the app-wide resource condition this gate exists to prevent
 * (RSP-5 second-prompt step 2: "ONE app-wide admission/coordinator for
 * heavy intake work (bounded queue, initially one active heavy import)").
 *
 * This module is that coordinator. It does not reimplement worker
 * isolation, cancellation, or timeout handling — those already exist,
 * proven, at the `processing-jobs`/`intake` layer (RSP-2D, RSP-5 CORR1/
 * CORR2) and this module deliberately reuses them unchanged via
 * `StartCandidateFn` (production wiring passes
 * `@retrostage-prep/intake`'s real `startIntakeInspectionCandidate`; this
 * module never imports it directly, so tests can inject a fast/fake
 * candidate starter without spawning real worker threads while still
 * proving the coordinator's own admission/queueing/cancellation logic —
 * see heavy-job-coordinator.test.ts, which ALSO runs a real candidate
 * end-to-end for the "does not block the event loop" proof, per the
 * standing instruction that a budget predicate unit test alone is not
 * sufficient evidence for this gate).
 *
 * WHAT THIS MODULE OWNS:
 *  - a bounded FIFO queue of pending heavy-import admission requests
 *    (`DEFAULT_MAX_QUEUE_DEPTH`; a full queue is REJECTED synchronously
 *    and deterministically — `HeavyJobAdmissionResult.accepted === false`
 *    — never silently dropped and never grown unbounded);
 *  - the app-wide "at most one active heavy import" invariant: a
 *    candidate pipeline is started only when the previous one's full
 *    outcome has resolved (mirrors `ProcessingJobRunner`'s own
 *    single-active-job discipline, one level up);
 *  - full cancellation of an owned job at either queue stage: cancelling
 *    a still-QUEUED job removes it from the queue and resolves it to
 *    `CANCELLED` WITHOUT EVER calling `startCandidate` for it — zero
 *    validator/glTF-Transform worker jobs are ever started for a job
 *    cancelled before it became active (proven directly by
 *    heavy-job-coordinator.test.ts, in the same style as
 *    intake-inspection-candidate.ts's own CORR1-A
 *    zero-worker-invocation proof); cancelling the ACTIVE job delegates
 *    to that candidate's own `cancel()`, which already propagates through
 *    `ProcessingJobRunner.cancel()` down to a real `Worker#terminate()`
 *    and does not release the slot until the Worker has physically
 *    exited (RSP-2D §9-10) — this module adds no new termination
 *    mechanism, it only ensures the *right* job gets cancelled;
 *  - a TIMEOUT-vs-NO-PROGRESS distinction that does not otherwise exist
 *    at the processing-jobs layer: `ProcessingJobRunner`'s own
 *    `timeoutMs` is a single elapsed-wall-clock ceiling (RSP-2D §10) and
 *    RSP-2D §8 explicitly records that progress semantics are not
 *    otherwise policed. This module additionally tracks, per active job,
 *    the time since the last progress event was observed (or since the
 *    job started, if none has arrived yet) and — independently of the
 *    underlying job's own `timeoutMs` — proactively cancels a job that
 *    has produced no progress for `stallDetectionMs`, reporting that as
 *    a distinctly labeled `STALLED_NO_PROGRESS` outcome rather than an
 *    ordinary user-requested `CANCELLED`, so a caller/UI can tell "the
 *    user cancelled this" apart from "this appears stuck" (see
 *    `HeavyJobFinalOutcome`);
 *  - `isRendererHeavyJobMessage` — the IPC boundary validation this gate
 *    requires: a runtime type guard for the only two message shapes a
 *    renderer may legitimately send across the (still narrow, still
 *    typed) preload boundary. See that function's own doc comment for
 *    why the untrusted renderer message never carries a filesystem path.
 *
 * WHAT THIS MODULE DELIBERATELY DOES NOT DO (honesty boundary, matching
 * RSP-2D §11's own precedent):
 *  - for the ORDINARY worker_threads-backed pipeline (validator, glTF-
 *    Transform, and every admitted source that does not hit the one
 *    narrow large-source condition below), it still does not, and
 *    cannot, isolate the whole host OS process from out-of-memory
 *    conditions. `node:worker_threads` `resourceLimits` (which
 *    `processing-jobs` already applies — see resource-budget.ts) bound a
 *    worker thread's OWN V8 isolate; they are not a total-process memory
 *    sandbox, and a native-addon/off-heap allocation inside a worker, or
 *    memory pressure from the main process itself, is NOT covered. This
 *    module must not be read, and does not claim, to make the host
 *    process immune to OOM for that ordinary path. A general "separate
 *    OS process for every heavy import" scheduler/process pool remains
 *    explicitly out of this gate's scope (deferred, not built here).
 *    What HAS since changed (RSP-5, this same task, not RSP-13): this
 *    coordinator now always requests intake's narrow, additional
 *    process-isolated route (`allowLargeSourceRoute: true`, above) for
 *    the one specific high-risk condition it targets — a root glTF JSON
 *    block too large for the ordinary in-worker ceiling. THAT route runs
 *    in a real, disposable, least-privilege child OS process (see
 *    docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md), so a crash
 *    or OOM on that specific route cannot take down the host application.
 *    This does not retroactively make the ordinary worker_threads path
 *    process-isolated, and it is not a general process-per-import
 *    mechanism — see that route's own documentation for its exact scope;
 *  - it does not add a second, competing resource-budget system: every
 *    byte/time budget a heavy import actually runs under
 *    (`preflightBudget`, `resolvedResourceBytesBudget`,
 *    `totalResolvedResourceBytesBudget`, `maxDeclaredResourceReferences`,
 *    `validatorTimeoutMs`, `gltfTransformTimeoutMs`) is exactly
 *    `startIntakeInspectionCandidate`'s own existing, already-implemented
 *    input shape, passed through unchanged. This module's only new
 *    budget dimension is queue depth (how many *pending* requests may
 *    wait) and stall detection (see above).
 */

import { randomUUID } from "node:crypto";

import type {
  IntakeInspectionCandidateHandle,
  IntakeInspectionCandidateOutcome,
  StartIntakeInspectionCandidateInput,
} from "@retrostage-prep/intake";
import type { ProcessingJobProgressEvent } from "@retrostage-prep/processing-jobs";

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

declare const heavyJobIdBrand: unique symbol;

/**
 * Coordinator-level job identity. RUNTIME COORDINATION IDENTITY ONLY —
 * like `@retrostage-prep/processing-jobs`'s `ProcessingJobId` (whose own
 * doc comment this mirrors), it is never canonical asset/project identity
 * and must never be persisted as such. It exists so a renderer can name
 * "the import I just requested" in a later cancel message.
 */
export type HeavyJobId = string & { readonly [heavyJobIdBrand]: true };

function createHeavyJobId(): HeavyJobId {
  return randomUUID() as HeavyJobId;
}

/** Structural runtime check for {@link HeavyJobId}-shaped values (the compile-time brand cannot be checked at runtime — mirrors `isProcessingJobId`'s own precedent). */
export function isHeavyJobId(value: unknown): value is HeavyJobId {
  return typeof value === "string" && value.length > 0;
}

// ---------------------------------------------------------------------------
// Request / outcome shapes
// ---------------------------------------------------------------------------

/**
 * A trusted, already-resolved request to admit one heavy GLB/glTF intake
 * import.
 *
 * `rootFilePath` MUST already be a trusted, OS-native absolute path —
 * produced by a native file-open dialog in the main process (Electron's
 * `dialog.showOpenDialog`) or an equivalent trusted, main-process-owned
 * source. It must NEVER be taken directly from a renderer-originated IPC
 * message: Source 14 §3 ("Filesystem Boundary") requires that "Renderer
 * UI should not receive unrestricted filesystem authority" and that any
 * renderer request cross a "validated path/capability" boundary, not an
 * arbitrary caller-supplied path string. This is why
 * {@link isRendererHeavyJobMessage} below recognizes only a bare
 * "start an import" request with NO path field at all — the main process
 * is the one place a real filesystem path may originate for this flow.
 */
export interface HeavyJobRequest {
  readonly rootFilePath: string;
  readonly preflightBudget?: StartIntakeInspectionCandidateInput["preflightBudget"];
  readonly resolvedResourceBytesBudget?: number;
  readonly totalResolvedResourceBytesBudget?: number;
  readonly maxDeclaredResourceReferences?: number;
  readonly validatorTimeoutMs?: number;
  readonly gltfTransformTimeoutMs?: number;
  /**
   * Optional overrides for the RSP-5 large-source, process-isolated
   * admission route (see `#pump()`'s own comment for why this
   * coordinator always requests that route rather than leaving it to
   * each caller to opt in). Every field is passed straight through to
   * `startIntakeInspectionCandidate` unchanged when present; omitted
   * fields fall back to that function's own defaults
   * (`DEFAULT_MAX_LARGE_ROOT_JSON_BYTES`,
   * `DEFAULT_LARGE_SOURCE_JOB_TIMEOUT_MS`,
   * `DEFAULT_KILL_GRACE_PERIOD_MS`). Exists for tests and any future
   * caller that needs a non-default ceiling; ordinary production
   * requests from `preview-ipc.ts` never set these.
   */
  readonly largeSourceMaxRootJsonBytes?: number;
  readonly largeSourceTimeoutMs?: number;
  readonly largeSourceKillGracePeriodMs?: number;
}

/**
 * Injected "start one candidate pipeline" function. Production wiring
 * passes `@retrostage-prep/intake`'s real `startIntakeInspectionCandidate`
 * unchanged. Kept as an injected function (rather than importing that
 * package directly) so this module's own admission/queueing/cancellation
 * logic can be exercised deterministically, at unit-test speed, without
 * spawning real worker threads for every test case — while
 * heavy-job-coordinator.test.ts separately runs the real function at
 * least once, end-to-end, for the responsiveness/real-cancellation proof
 * this gate requires.
 */
export type StartCandidateFn = (
  input: StartIntakeInspectionCandidateInput,
) => IntakeInspectionCandidateHandle;

/**
 * The coordinator's own final outcome for one job — a thin wrapper around
 * `IntakeInspectionCandidateOutcome` that additionally distinguishes a
 * coordinator-initiated stall cancellation from every other outcome
 * (including an ordinary user-requested cancellation, which still surfaces
 * as `{ kind: "CANDIDATE_OUTCOME", outcome: { state: "CANCELLED" } }` —
 * unchanged, existing vocabulary). See the module doc comment's
 * "TIMEOUT-vs-NO-PROGRESS" paragraph for why this distinction exists.
 */
export type HeavyJobFinalOutcome =
  | { readonly kind: "CANDIDATE_OUTCOME"; readonly outcome: IntakeInspectionCandidateOutcome }
  | { readonly kind: "STALLED_NO_PROGRESS"; readonly stallMs: number };

export interface HeavyJobSubmission {
  readonly jobId: HeavyJobId;
  /** Resolves exactly once, once this job has left the coordinator entirely (queued-cancelled, active-cancelled, stalled, or a real candidate outcome). */
  readonly outcome: Promise<HeavyJobFinalOutcome>;
  /** Requests cancellation of this specific job. Idempotent; a no-op (returns `false`) once the job is no longer known to the coordinator. */
  cancel(): boolean;
}

export type HeavyJobAdmissionResult =
  | (HeavyJobSubmission & { readonly accepted: true; readonly queuePosition: number })
  | {
      readonly accepted: false;
      readonly reason: "QUEUE_FULL";
      readonly queueDepth: number;
      readonly maxQueueDepth: number;
    };

// ---------------------------------------------------------------------------
// Coordinator
// ---------------------------------------------------------------------------

/**
 * Implementation-owned default (no canonical source names a specific
 * figure, matching e.g. `DEFAULT_VALIDATOR_JOB_TIMEOUT_MS`'s own
 * precedent in packages/intake/src/validator-job.ts): small enough that a
 * burst of accidental double-clicks or a genuinely confused user cannot
 * accumulate unbounded pending work, generous enough not to reject a
 * normal creator queuing up a handful of sources back-to-back.
 */
export const DEFAULT_MAX_QUEUE_DEPTH = 4;

/**
 * Implementation-owned default stall-detection window: how long an ACTIVE
 * job may go without producing any progress event before this
 * coordinator proactively cancels it as `STALLED_NO_PROGRESS`, distinct
 * from (and always shorter than any sensible configuration of) the
 * underlying job's own hard `timeoutMs` ceilings. This is deliberately
 * independent of `DEFAULT_VALIDATOR_JOB_TIMEOUT_MS`/
 * `DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS` (packages/intake): a job can be
 * legitimately slow (large, complex, legitimate source) without ever
 * being *stalled* (still reporting progress), and a job can stall well
 * before its own timeout ceiling is reached.
 *
 * RSP-5 large-source correction (2026-09-21, found by a real GUI smoke
 * test against the owner's own 87,135,103-byte `.gltf`, not a synthetic
 * fixture): this value was originally 15 seconds, tuned around the
 * ordinary validator/glTF-Transform pipeline's own finer-grained
 * progress cadence. This coordinator now always requests the RSP-5
 * large-source route (`allowLargeSourceRoute: true`, see `#pump()`), and
 * that route's own progress reporting (`large-source-worker.ts`) is
 * necessarily coarse: `JSON.parse` of a large root JSON block (which can
 * itself embed sizeable base64-encoded buffer data) is one atomic,
 * unyieldable native operation with nothing meaningful to report
 * progress on partway through. Reproduced live: importing the owner's
 * real file through the actual production coordinator caused it to be
 * killed as `STALLED_NO_PROGRESS` well before the parse itself finished,
 * even though nothing was actually hung — the isolated child was doing
 * real, bounded, correctly-terminating work the whole time (its own hard
 * ceiling, `DEFAULT_LARGE_SOURCE_JOB_TIMEOUT_MS`, is 60 seconds).
 * Raised to comfortably cover one such atomic phase while staying
 * meaningfully below that 60-second child-level ceiling, so a job that
 * is truly hung (not merely between two coarse progress ticks) is still
 * caught well before relying on the child's own timeout alone.
 */
export const DEFAULT_STALL_DETECTION_MS = 45_000;

/** How often the stall watchdog re-checks the active job's last-progress timestamp. */
const STALL_CHECK_INTERVAL_MS = 1_000;

interface QueueEntry {
  readonly jobId: HeavyJobId;
  readonly request: HeavyJobRequest;
  readonly resolve: (outcome: HeavyJobFinalOutcome) => void;
}

interface ActiveEntry {
  readonly jobId: HeavyJobId;
  readonly handle: IntakeInspectionCandidateHandle;
  readonly resolve: (outcome: HeavyJobFinalOutcome) => void;
  lastProgressAt: number;
  stalled: boolean;
}

export interface HeavyJobCoordinatorOptions {
  readonly maxQueueDepth?: number;
  readonly stallDetectionMs?: number;
  /** Injected clock, for deterministic stall-detection tests. Defaults to `Date.now`. */
  readonly now?: () => number;
  /** Injected interval scheduler, for deterministic stall-detection tests. Defaults to `setInterval`/`clearInterval`. */
  readonly setStallCheckInterval?: (callback: () => void, ms: number) => unknown;
  readonly clearStallCheckInterval?: (handle: unknown) => void;
}

/**
 * The app-wide heavy-job admission coordinator. Exactly one instance
 * should exist for the whole application (constructed once by main-
 * process startup code and reused for every import request) — creating
 * more than one would silently reintroduce the very app-wide concurrency
 * gap this module exists to close.
 */
export class HeavyJobCoordinator {
  readonly #startCandidate: StartCandidateFn;
  readonly #maxQueueDepth: number;
  readonly #stallDetectionMs: number;
  readonly #now: () => number;
  readonly #setInterval: (callback: () => void, ms: number) => unknown;
  readonly #clearInterval: (handle: unknown) => void;
  readonly #queue: QueueEntry[] = [];
  #active: ActiveEntry | undefined;
  #stallWatchdog: unknown;

  constructor(startCandidate: StartCandidateFn, options: HeavyJobCoordinatorOptions = {}) {
    this.#startCandidate = startCandidate;
    this.#maxQueueDepth = options.maxQueueDepth ?? DEFAULT_MAX_QUEUE_DEPTH;
    this.#stallDetectionMs = options.stallDetectionMs ?? DEFAULT_STALL_DETECTION_MS;
    this.#now = options.now ?? Date.now;
    this.#setInterval = options.setStallCheckInterval ?? ((cb, ms) => setInterval(cb, ms));
    this.#clearInterval = options.clearStallCheckInterval ?? ((handle) => clearInterval(handle as NodeJS.Timeout));
  }

  /** Number of requests currently waiting (never includes the active job). */
  get queueDepth(): number {
    return this.#queue.length;
  }

  /** Whether a heavy import is currently occupying the single active slot. */
  get isBusy(): boolean {
    return this.#active !== undefined;
  }

  /**
   * Admits (or rejects) one heavy-import request. Synchronous and
   * deterministic: a full queue is rejected immediately with
   * `accepted: false` — this never blocks, never silently drops the
   * request, and never grows the queue past `maxQueueDepth`.
   */
  submit(request: HeavyJobRequest): HeavyJobAdmissionResult {
    if (this.#queue.length >= this.#maxQueueDepth) {
      return {
        accepted: false,
        reason: "QUEUE_FULL",
        queueDepth: this.#queue.length,
        maxQueueDepth: this.#maxQueueDepth,
      };
    }

    const jobId = createHeavyJobId();
    let resolveOutcome!: (outcome: HeavyJobFinalOutcome) => void;
    const outcome = new Promise<HeavyJobFinalOutcome>((resolve) => {
      resolveOutcome = resolve;
    });
    const entry: QueueEntry = { jobId, request, resolve: resolveOutcome };
    this.#queue.push(entry);
    const queuePosition = this.#queue.length;

    this.#pump();

    return {
      accepted: true,
      jobId,
      outcome,
      queuePosition,
      cancel: (): boolean => this.cancel(jobId),
    };
  }

  /**
   * Cancels a job this coordinator still knows about, wherever it
   * currently is:
   *  - still QUEUED: removed from the queue and resolved to `CANCELLED`
   *    WITHOUT EVER calling `startCandidate` — no worker job is ever
   *    started for it;
   *  - ACTIVE: delegates to that candidate's own, already-proven
   *    `cancel()` (see the module doc comment);
   *  - unknown (already resolved, or never existed): a safe no-op,
   *    returns `false`.
   * Idempotent: calling this more than once for the same `jobId` after
   * the first call is always a safe no-op.
   */
  cancel(jobId: HeavyJobId): boolean {
    const queuedIndex = this.#queue.findIndex((entry) => entry.jobId === jobId);
    if (queuedIndex !== -1) {
      const [entry] = this.#queue.splice(queuedIndex, 1) as [QueueEntry];
      entry.resolve({ kind: "CANDIDATE_OUTCOME", outcome: { state: "CANCELLED" } });
      return true;
    }
    if (this.#active !== undefined && this.#active.jobId === jobId) {
      this.#active.handle.cancel();
      return true;
    }
    return false;
  }

  /**
   * Starts the next queued job, if the coordinator is idle and the queue
   * is non-empty. This is the ONLY place `startCandidate` is ever called,
   * and it is only ever called once the previous active job's outcome has
   * fully resolved — the app-wide "at most one active heavy import"
   * invariant this whole module exists for.
   */
  #pump(): void {
    if (this.#active !== undefined) {
      return;
    }
    const next = this.#queue.shift();
    if (next === undefined) {
      return;
    }

    const startInput: StartIntakeInspectionCandidateInput = {
      rootFilePath: next.request.rootFilePath,
      ...(next.request.preflightBudget !== undefined ? { preflightBudget: next.request.preflightBudget } : {}),
      ...(next.request.resolvedResourceBytesBudget !== undefined
        ? { resolvedResourceBytesBudget: next.request.resolvedResourceBytesBudget }
        : {}),
      ...(next.request.totalResolvedResourceBytesBudget !== undefined
        ? { totalResolvedResourceBytesBudget: next.request.totalResolvedResourceBytesBudget }
        : {}),
      ...(next.request.maxDeclaredResourceReferences !== undefined
        ? { maxDeclaredResourceReferences: next.request.maxDeclaredResourceReferences }
        : {}),
      ...(next.request.validatorTimeoutMs !== undefined ? { validatorTimeoutMs: next.request.validatorTimeoutMs } : {}),
      ...(next.request.gltfTransformTimeoutMs !== undefined
        ? { gltfTransformTimeoutMs: next.request.gltfTransformTimeoutMs }
        : {}),
      // RSP-5 large-source route: this coordinator is the single trusted,
      // main-process-owned admission gate for every heavy import (see the
      // module doc comment), so it -- not the renderer, not an ad hoc
      // per-call opt-in -- is the right place to always request the
      // process-isolated large-source admission path. `intake`'s own
      // `allowLargeSourceRoute` still defaults to `false` for any OTHER
      // caller (e.g. a direct test or script invocation of
      // `startIntakeInspectionCandidate`), preserving that function's own
      // conservative default; this coordinator's production callers only
      // ever reach `startIntakeInspectionCandidate` through here, so
      // setting it unconditionally is what actually closes the real
      // oversized-.gltf-rejection bug end-to-end. The route only ever
      // engages for the one narrow preflight condition it targets
      // (`RSP5-INTAKE-PREFLIGHT-009` -- see intake-inspection-candidate.ts's
      // `isOversizedGltfRootJsonBlock`); every other admitted or blocked
      // source takes the exact same path it always did.
      allowLargeSourceRoute: true,
      ...(next.request.largeSourceMaxRootJsonBytes !== undefined
        ? { largeSourceMaxRootJsonBytes: next.request.largeSourceMaxRootJsonBytes }
        : {}),
      ...(next.request.largeSourceTimeoutMs !== undefined
        ? { largeSourceTimeoutMs: next.request.largeSourceTimeoutMs }
        : {}),
      ...(next.request.largeSourceKillGracePeriodMs !== undefined
        ? { largeSourceKillGracePeriodMs: next.request.largeSourceKillGracePeriodMs }
        : {}),
      onProgress: (_progress: ProcessingJobProgressEvent): void => {
        if (this.#active !== undefined && this.#active.jobId === next.jobId) {
          this.#active.lastProgressAt = this.#now();
        }
      },
    };

    const handle = this.#startCandidate(startInput);
    const active: ActiveEntry = {
      jobId: next.jobId,
      handle,
      resolve: next.resolve,
      lastProgressAt: this.#now(),
      stalled: false,
    };
    this.#active = active;
    this.#ensureStallWatchdog();

    void handle.outcome.then((outcome) => {
      // If this job was already cancelled for stalling, its own
      // candidate-level outcome (almost always CANCELLED, since stall
      // cancellation goes through the exact same real cancel() path) has
      // already been superseded by the STALLED_NO_PROGRESS resolution
      // below — do not resolve twice.
      if (this.#active === active) {
        this.#active = undefined;
      }
      if (!active.stalled) {
        active.resolve({ kind: "CANDIDATE_OUTCOME", outcome });
      }
      this.#pump();
    });
  }

  #ensureStallWatchdog(): void {
    if (this.#stallWatchdog !== undefined) {
      return;
    }
    this.#stallWatchdog = this.#setInterval(() => {
      this.#checkStall();
    }, STALL_CHECK_INTERVAL_MS);
  }

  #checkStall(): void {
    const active = this.#active;
    if (active === undefined) {
      if (this.#stallWatchdog !== undefined) {
        this.#clearInterval(this.#stallWatchdog);
        this.#stallWatchdog = undefined;
      }
      return;
    }
    if (active.stalled) {
      return;
    }
    const elapsedSinceProgress = this.#now() - active.lastProgressAt;
    if (elapsedSinceProgress < this.#stallDetectionMs) {
      return;
    }
    // Proactively cancel via the real, proven cancellation path (this
    // module introduces no second termination mechanism), but resolve
    // THIS job's outcome as STALLED_NO_PROGRESS rather than the
    // generic CANDIDATE_OUTCOME/CANCELLED the underlying candidate will
    // itself settle to — see #pump's `active.stalled` guard above.
    active.stalled = true;
    active.resolve({ kind: "STALLED_NO_PROGRESS", stallMs: elapsedSinceProgress });
    active.handle.cancel();
  }
}

// ---------------------------------------------------------------------------
// IPC boundary validation
// ---------------------------------------------------------------------------

/**
 * The only two message shapes a renderer may legitimately send across the
 * heavy-job IPC boundary. Deliberately minimal:
 *  - `"heavy-job/request-import"` carries NO filesystem path. Requesting
 *    an import means "show the native file-open dialog and, if the user
 *    picks a file, admit it" — the main process (never the renderer)
 *    supplies `HeavyJobRequest.rootFilePath` from that trusted dialog
 *    result. See `HeavyJobRequest`'s own doc comment and Source 14 §3.
 *  - `"heavy-job/cancel"` carries only a `jobId` — a coordinator-issued
 *    opaque identifier, never a path or arbitrary data.
 * Any other shape — including a well-intentioned but out-of-policy
 * `{ type: "heavy-job/request-import", rootFilePath: "..." }` message
 * that DOES try to carry a path — is rejected. This mirrors
 * apps/desktop/src/main/untrusted-input-policy.ts's own fail-closed
 * philosophy: ambiguity is always resolved towards rejection, never a
 * silent best-effort accept.
 */
export type RendererHeavyJobMessage =
  | { readonly type: "heavy-job/request-import" }
  | { readonly type: "heavy-job/cancel"; readonly jobId: HeavyJobId };

export function isRendererHeavyJobMessage(value: unknown): value is RendererHeavyJobMessage {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (record.type === "heavy-job/request-import") {
    return true;
  }
  if (record.type === "heavy-job/cancel") {
    return isHeavyJobId(record.jobId);
  }
  return false;
}
