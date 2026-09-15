# RSP-2D — Bounded Processing Jobs, Resource Budget, Progress and Cancellation Baseline

## 1. Scope

This is the RSP-2D implementation record for `packages/processing-jobs`,
the real ownership boundary for bounded background processing jobs
required by Source 03. It documents what physically exists, why, and what
it deliberately does not yet do. This document reflects the state after
**RSP-2D-CORR1** (a narrow correction that fixed three material defects
found by independent source-level review — see §9, §10, §13) and
**RSP-2D-CORR2** (a further narrow correction that fixed a
shallow-immutability defect in the trusted worker entrypoint registry
introduced by CORR1 — see §5).

## 2. Ownership boundary

`packages/processing-jobs` owns EXECUTION only:

- spawning and supervising a single bounded worker-thread job;
- the host/worker wire protocol (start, progress, result, error);
- the execution resource/timeout budget;
- cancellation;
- the trusted worker entrypoint boundary (§5);
- turning worker outcomes into one of four terminal states.

It does not own, and does not import: canonical project/domain models,
asset intake, GLB/glTF parsing, geometry/texture/material translation,
processing-ir, recipes, source identity, caching, workspace storage,
export, packaging, or any UI. See §13 for the candidate/evidence rule that
enforces this boundary at the API level.

## 3. Why the package now physically exists

Source 01 requires RSP-2 to establish a bounded single-job worker/resource
budget foundation sufficient for Gate B, and Source 03 assigns exactly this
ownership to `processing-jobs`. RSP-2D creates the real package —
`package.json`, `tsconfig.json`, `src/` — rather than only documentation,
because the task requires actual worker-thread execution proof, not an
interface/documentation exercise. `packages/processing-jobs` is now a real
pnpm workspace member (see §12 for the resulting lockfile consequence).

## 4. Single-active-job invariant: AT MOST ONE PHYSICALLY LIVE WORKER

`ProcessingJobRunner` enforces AT MOST ONE PHYSICALLY LIVE PROCESSING
WORKER, with no hidden queue: `startJob()` throws
`ProcessingJobSlotBusyError` synchronously and deterministically if a job
is already active. It never silently queues a second job and never runs
two Worker threads concurrently.

As of RSP-2D-CORR1, "active" means something stronger than it did in the
first RSP-2D implementation: the active-job slot is released, and the
job's public `outcome` resolves, **only after the previous job's Worker
thread has actually, physically exited** — not merely once a terminal
cause (result, error, timeout, or cancellation) has been decided. See §9
for the mechanism. Multi-job orchestration/batching remains explicitly out
of scope for this slice.

## 5. Trusted worker entrypoint boundary (added under RSP-2D-CORR1, hardened under RSP-2D-CORR2)

Before CORR1, `StartProcessingJobOptions` accepted an arbitrary,
per-job `workerModuleUrl: URL`, passed directly to `new Worker(...)` with
no boundary preventing an untrusted or unexpected executable module URL
from being selected. This has been corrected.

`ProcessingJobRunner` is now constructed with an immutable
`TrustedWorkerEntrypoints` collection (`trusted-worker-entrypoints.ts`),
built once, by trusted host/application code, via
`createTrustedWorkerEntrypoints({ name: url, ... })` — **before** any
`ProcessingJobRunner` is constructed or any job is started. A job's
`StartProcessingJobOptions.workerEntrypoint` is a **name**, not a URL: it
can only select an entry already present in that runner's trusted
collection. An unregistered name resolves the job to `FAILED` /
`UNKNOWN_WORKER_ENTRYPOINT` without ever spawning a worker or occupying
the active-job slot.

Every candidate URL is validated **once, at registration time**
(`validateTrustedWorkerEntrypointUrl()`), not at job-start time:

- only the `file:` scheme is accepted;
- `data:`, `http:`, `https:`, `javascript:`, `node:`, and every other
  scheme are rejected;
- a `file:` URL naming a non-local host (e.g. a UNC path) is rejected —
  only a local file module is accepted.

`createTrustedWorkerEntrypoints()` throws a `TypeError` immediately if ANY
candidate entry fails this validation, so a rejected URL can never enter
the trusted collection, and therefore can never reach `new Worker(...)`
under any code path — it is rejected before construction is even
possible, not merely before a particular call.

**RSP-2D-CORR2 — immutable canonical storage.** The original (CORR1)
implementation stored the validated `URL` objects directly and called
`Object.freeze()` on the containing record. That freezes only the
CONTAINING record: a `URL` instance's own internal state (`href`,
`protocol`, `host`, `pathname`, ...) remains mutable even once the object
holding it is frozen, and the registry retained the caller's own `URL`
object by reference. A URL could therefore pass registration validation
and later be mutated — through another reference the caller still held —
into something that was never validated, and the runner would hand that
mutated object straight to `new Worker(...)` without repeating validation.
**No wording in this document should be read as claiming that storing a
`URL` object itself, frozen or not, makes its internal state immutable —
it does not.**

This is fixed: the registry never retains a caller-owned `URL` object.
Every accepted URL is immediately snapshotted into its canonical `href`
**string** at registration time, and only that string — itself immutable,
as all JavaScript strings are — is stored. When a job starts, the runner
reconstructs a fresh `URL` from that stored string, never from a retained
object. Post-registration mutation of the caller's original `URL` object
therefore has **no effect whatsoever** on the registered entrypoint or on
which worker module a later job actually executes.

**RSP-2D-CORR2 — own-property-safe lookup.** The registry's internal
storage is a null-prototype object (`Object.create(null)`), so a lookup
for an inherited `Object.prototype` name (`"toString"`, `"constructor"`,
`"__proto__"`, ...) can never resolve to anything other than `undefined` —
there is no prototype chain to fall back to. `ProcessingJobRunner`
additionally guards every lookup with `Object.hasOwn()` before reading, as
a second, independent layer of the same guarantee. An inherited name is
always treated exactly like any other unregistered entrypoint
(`FAILED` / `UNKNOWN_WORKER_ENTRYPOINT`, no slot occupied, no Worker ever
constructed) — it can never be mistaken for a registered value.

The public `TrustedWorkerEntrypoints` type is intentionally opaque,
branded with a module-private `unique symbol`: an ordinary hand-crafted
`Record<string, string>` object literal does not satisfy it, however it is
shaped, so `createTrustedWorkerEntrypoints()` remains the only supported
way to produce a value of that type.

This is a small, explicit allowlist, not a general plugin system: there is
no dynamic registration after startup, no directory scanning, no `eval`,
and no execution of user-/job-supplied source text. Job payload/input
remains untrusted data; only trusted host/application startup code can
name new entrypoints.

## 6. `node:worker_threads`, and why Piscina remains unadmitted

This slice uses Node's built-in `node:worker_threads` directly. Piscina
remains a canonical ADOPT CANDIDATE, not a dependency of this repository:
RSP-2D's job is to prove a physically working bounded single-job
foundation with zero new third-party dependencies, which `worker_threads`
alone is sufficient for. Piscina's value (pooling, queuing, richer
scheduling) is aimed at multi-job/batch workloads, which are explicitly a
non-goal here. Adopting it remains a decision for whichever later slice
actually needs pooled/batched execution.

## 7. Worker-safe payload rule

`checkPayloadCloneable()` (src/payload.ts) validates that a job's payload
is structured-clone compatible — using the built-in `structuredClone`
global as the clonability proof, the same algorithm Node's
`worker_threads` message passing itself uses — BEFORE any worker is
spawned. An uncloneable payload never reaches `new Worker(...)`; it fails
explicitly with an `UNCLONEABLE_PAYLOAD` diagnostic and the active-job slot
is never occupied. The wire protocol (src/protocol.ts) is data-only: no
message ever carries a function or executable code, and nothing is forced
through the boundary via ad hoc `JSON.stringify`.

A worker's outgoing RESULT is not separately pre-validated by the host,
but `worker-runtime.ts`'s `runProcessingWorker()` posts that result from
**inside** its own `try` block, alongside the handler invocation itself:
an uncloneable result therefore throws synchronously inside
`port.postMessage(resultMessage)`, is caught by that same `try/catch`, and
is reported back to the host as a normal `processing-jobs/error` protocol
message (`WORKER_HANDLER_THREW`) rather than escaping as a native Worker
`"error"` event. No redesign was needed for this (confirmed during
RSP-2D-CORR1 review).

## 8. Progress contract

Worker progress is a small, serializable message: job ID, `completed`,
`total`, and an optional `phase` string (src/protocol.ts,
`WorkerProgressMessage`). The runner validates every incoming worker
message with a runtime type guard (`isWorkerToHostMessage`) and additionally
checks the message's `jobId` against the currently active job's ID before
forwarding anything to the caller's `onProgress` callback. A malformed or
wrongly-tagged message is dropped safely rather than mutating host state —
see §10 and RSP-2D test #14/#15. As of CORR1, once a terminal cause has
been selected (§9), all further messages — including progress — are
ignored, not just malformed ones.

Progress validation currently checks that `completed`/`total` are finite
numbers, but does not enforce relationships such as non-negative values or
`completed <= total`. This is a recorded non-blocking hardening item, not
a CORR1 blocker.

## 9. Terminal-outcome selection vs. physical Worker exit (corrected under RSP-2D-CORR1)

The first RSP-2D implementation released the active-job slot and resolved
the public outcome as soon as a terminal cause was decided, calling
`Worker#terminate()` without awaiting it. That allowed a subsequent job to
start while the previous Worker might still physically exist. RSP-2D-CORR1
corrects this by splitting the runner's internal state into two distinct
moments:

- **Terminal outcome selected** (`selectOutcome()`): the first cause —
  a `processing-jobs/result` message, a `processing-jobs/error` message, a
  native Worker `"error"` event, an unexpected `"exit"` with no prior
  result, a timeout, or a `cancel()` call — that decides *what* the job's
  outcome will be. Selection is exactly-once (guarded) and synchronous. It
  clears the timeout and, if the Worker has not already exited, initiates
  `worker.terminate()` (fire-and-forget; termination of an
  already-exiting/exited Worker is a safe no-op).
- **Worker physically exited / finalization complete** (`finalize()`):
  triggered only by the Worker's own `"exit"` event — the sole
  authoritative signal that the Worker thread has actually stopped. Only
  at this point does the runner set `#active = false`, resolve the public
  `outcome` promise, and call `worker.removeAllListeners()`.

Consequences that are now literally true:

- `ProcessingJobRunner.isActive` stays `true` from `startJob()` until the
  Worker has physically exited — including the entire window while
  `cancel()`/timeout-initiated `terminate()` is in flight.
- A second `startJob()` call during that window throws
  `ProcessingJobSlotBusyError`, even though a terminal outcome (e.g.
  `CANCELLED`) has already been selected internally and the caller has not
  yet awaited `handle.outcome`. This is proven directly by RSP-2D-CORR1
  test #1, which fails against the pre-CORR1 implementation.
- Listener cleanup (`removeAllListeners()`) happens only inside
  `finalize()` — i.e. only after physical exit is confirmed — so it can
  never remove the very listener needed to observe that exit.

## 10. Cancellation and timeout behavior (updated under RSP-2D-CORR1)

`ProcessingJobHandle.cancel()` is deterministic and idempotent: calling it
once, or many times, on a still-running job selects `CANCELLED` as the
job's terminal outcome exactly once; calling it on an already-terminal job
(including a job that failed pre-spawn validation) is a documented no-op.
Cancellation stops the worker via `Worker#terminate()` — it does not
depend on the worker cooperatively handling a "please stop" message,
because reliable termination of CPU-bound/uncooperative work must not
depend on cooperative scheduling (see RSP-2D test fixture
`long-running-worker.ts`, which is deliberately non-cooperative). As of
CORR1, cancellation releases the active-job slot and resolves the public
outcome **only once the Worker has physically exited** (§9) — not at the
moment `cancel()` is called or termination is merely requested.

Every job requires a `resourceBudget.timeoutMs`, validated as a positive,
finite number before spawn (`INVALID_TIMEOUT_MS` otherwise — see §12). A
job whose Worker has not reached a terminal result within `timeoutMs`
selects `TIMED_OUT` via the exact same `selectOutcome()` /
`Worker#terminate()` / physical-exit-confirmation path as cancellation
(§9): the outcome is `TIMED_OUT`, but slot release and outcome resolution
still wait for the Worker's `"exit"` event, and no partial output is ever
adopted. Timeout is enforced by a host-side timer, not by a Node/V8-native
execution-time limit.

## 11. Resource-limit scope (honesty statement)

`mapResourceBudgetToWorkerOptions()` (src/resource-budget.ts) deterministically
maps optional budget fields (`maxOldGenerationSizeMb`,
`maxYoungGenerationSizeMb`, `codeRangeSizeMb`, `stackSizeMb`) to Node
Worker `resourceLimits`. These bound the worker thread's own V8 isolate
(old/young generation heap, code range, stack). **They are NOT a total-process
hard memory sandbox**: native-addon/off-heap allocations and the rest of the
process are not covered by `resourceLimits`. RSP-2D does not claim
otherwise, and does not freeze any mesh/texture/triangle domain-specific
resource limits — those require real intake/inspection data from a later
slice and are explicitly out of scope here.

During RSP-2D-CORR1's review, empirical testing of Node's own Worker
construction found that `resourceLimits` values which bypass this
package's own `validateResourceBudget()` pre-check (e.g. a negative
`stackSizeMb`) are **not** safely rejected by Node itself with a catchable
exception — they can instead crash the entire host process with a fatal,
non-catchable V8 out-of-memory error during worker isolate creation. This
package's pre-spawn `validateResourceBudget()` check (§12) is therefore a
hard safety boundary, not merely a convenience: a `try/catch` around
`new Worker(...)` (§13) cannot protect against this class of failure. No
change was made to `validateResourceBudget()` itself under CORR1 (it
already rejects non-positive values before they can reach `new
Worker(...)`); this is recorded as a non-blocking future-hardening note
(e.g. also requiring integer values for the `resourceLimits`-mapped
fields), not a CORR1 blocker.

## 12. Failure isolation (updated under RSP-2D-CORR1)

The runner resolves every one of the following to a controlled terminal
outcome without crashing the host process:

- a worker's genuine uncaught exception (`Worker` `"error"` event) → `FAILED` (`WORKER_ERROR`);
- a worker's structured `processing-jobs/error` protocol message → `FAILED` (the worker's own code/message);
- an unexpected worker exit with no terminal message ever posted → `FAILED` (`WORKER_EXITED_WITHOUT_RESULT`);
- a malformed/unrecognized worker message → ignored safely, never treated as valid progress or a result;
- a message tagged with a job ID other than the currently active job's → ignored safely;
- timeout → `TIMED_OUT`;
- cancellation → `CANCELLED`;
- pre-spawn validation failure (unknown worker entrypoint, uncloneable
  payload, invalid resource budget) → `FAILED`, no worker ever spawned,
  slot never occupied;
- **(added under CORR1)** a synchronous `new Worker(...)` constructor
  failure → `FAILED` (`WORKER_CONSTRUCTION_FAILED`); the slot, already
  provisionally occupied at this point, is explicitly released — it does
  not remain permanently busy;
- **(added under CORR1)** a synchronous failure of the initial
  `worker.postMessage(startMessage)` call → `FAILED`
  (`WORKER_START_MESSAGE_FAILED`); handled through the same
  outcome-selection / physical-exit-confirmation path as every other
  in-flight terminal cause (§9), since the Worker was already
  successfully constructed by this point.

Exactly one terminal outcome wins races between these paths (e.g.
completion vs. timeout, completion vs. cancellation, timeout vs.
cancellation, exit vs. timeout, start-message failure vs. exit): an
internal `selectedOutcome` guard makes selection idempotent, so the job's
`outcome` promise resolves exactly once regardless of ordering (RSP-2D
test #19; RSP-2D-CORR1 test #1 additionally proves the slot itself stays
held across the full physical-shutdown window for the cancellation case,
which shares its selection/finalization code path with the timeout case).

Deterministic, non-injected tests for the synchronous `new Worker(...)`
constructor-throw path specifically were intentionally not added: the
production `try/catch` guard is present and reviewable (§ above, and
runner.ts directly), but reliably forcing that exact synchronous throw
without production-only test-injection machinery was not achievable
through the package's public API (see §11's empirical finding, which shows
the nearby but distinct case of an out-of-range `resourceLimits` value
crashing the process rather than throwing a catchable exception, rather
than yielding a safely testable synchronous throw).

## 13. Candidate/evidence, not canonical state

A successful job's result is never handed back as a bare value. It is
wrapped in `ProcessingJobResultEnvelope<TResult>` — `{ kind:
"candidate-evidence", value: TResult }` — so the API shape itself signals
that reaching `SUCCEEDED` never implies canonical Prep mutation, variant
adoption, prepared-output adoption, cache adoption, or project
persistence. `processing-jobs` does not own, and cannot make, those
decisions; no worker completion path in this package calls into any
canonical-state API (none exists here to call).

## 14. Job identity

Each job gets a fresh, branded `ProcessingJobId` (`crypto.randomUUID()`
under a compile-time-only brand) at `startJob()` time. It is RUNTIME
EXECUTION IDENTITY ONLY — never canonical asset identity, never persisted.
The runner rejects any worker message whose `jobId` does not match the
currently active job's ID (RSP-2D test #15), so a stale or foreign message
can never be mistaken for progress/completion of the current job.

## 15. Known limitations

- No multi-job queueing/batching (explicit non-goal for this slice).
- No domain-specific (mesh/texture/triangle) resource limits — execution
  budget only.
- `resourceLimits` bound the worker's V8 isolate, not the whole OS
  process (§11); an out-of-range value that bypasses this package's own
  pre-spawn validation can crash the whole host process rather than
  failing safely (§11) — this package's own `validateResourceBudget()`
  pre-check remains the load-bearing safeguard against that.
- Progress semantics do not enforce `completed <= total` or
  non-negativity (§8) — recorded as non-blocking future hardening.
- No production worker-entry module exists yet: `packages/processing-jobs`
  provides the runner, the trusted-entrypoint boundary, and the
  worker-side protocol helper (`runProcessingWorker`); a real
  translation/intake worker module is future RSP-3+ work that will be
  registered with this runner as an explicit trusted entrypoint.
- Test fixtures (`src/test-fixtures/`) are test-only scaffolding, not
  production workers; two of them (`malformed-message-worker.ts`,
  `wrong-job-id-worker.ts`) deliberately violate the protocol to prove the
  runner's defensive handling — they are not templates for real worker
  authors.
- No deterministic, non-injected test exists for the synchronous `new
  Worker(...)` constructor-throw path itself (§12) — the guard is present
  and reviewable, but a safe, non-contrived way to force that exact
  failure through the public API was not found.

## 16. Validation evidence

- Real `node:worker_threads` execution: `node --test src/runner.test.ts`
  covers all 20 original RSP-2D test cases, 5 RSP-2D-CORR1 regression/
  trust-boundary test cases, and 5 RSP-2D-CORR2 durable-registry test cases
  (30 total), each exercising a genuine Worker thread via the
  `src/test-fixtures/` modules where applicable — no
  `Promise.resolve()`/`setTimeout()`/`setImmediate()` main-thread fakes,
  no `child_process`, no `eval: true`.
- Native `pnpm run validate` (typecheck/lint/full test suite/build) is the
  authoritative validation gate; its result is recorded in the RSP-2D,
  RSP-2D-CORR1, and RSP-2D-CORR2 implementation reports, not duplicated
  here.
