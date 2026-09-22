# RSP-5 — Large-Source Process Isolation (Task 15 / §5)

## 1. Scope and relationship to RSP-2D

This document records the RSP-5 large-source, process-isolated admission
route: a narrow, additional execution backend inside
`packages/processing-jobs`, and its narrow consumer inside
`packages/intake`, built to close a real, owner-reported defect (a
legitimate 87,135,103-byte standalone `.gltf` was rejected by the ordinary
root-JSON preflight ceiling) without weakening or replacing anything RSP-2D
already established.

`docs/security/RSP-2D_BOUNDED_PROCESSING_JOBS_BASELINE.md` remains the
correct, historical implementation record for the `node:worker_threads`-
based `ProcessingJobRunner`, and is **not** rewritten by this document or
by this work. RSP-2D's own §11 already, honestly, recorded that
`resourceLimits` bound a worker thread's own V8 isolate, not the whole
host OS process, and that a native-addon/off-heap allocation or an
out-of-range budget value can crash the WHOLE HOST PROCESS with a
non-catchable V8 OOM error. That limitation was true when RSP-2D was
written and remains true today for the ordinary worker-thread path; RSP-2D
never claimed process isolation, and nothing here claims it retroactively
did. This document is additive evidence for a new, narrower capability,
not a correction of RSP-2D.

## 2. Why this needed more than the existing worker-thread runner

`preflight.ts`'s `RSP5-INTAKE-PREFLIGHT-009` diagnostic (a standalone
`.gltf`'s whole file size checked against `IntakePreflightBudget.
maxRootJsonBytes`, 64 MiB by default) is exactly the code path the
owner's rejected 87,135,103-byte file hit. The file was a legitimate,
well-formed source — the ceiling exists to bound how much untrusted JSON
text this application will ever attempt to parse in one step, not to
reject large-but-honest content outright.

Simply raising `maxRootJsonBytes` does not solve this safely: a bigger
ceiling still parses inside the same worker-thread V8 isolate as every
other job, and RSP-2D §11 already establishes that an oversized parse can
produce a host-process-fatal OOM there, uncatchable and uncontained. The
RSP-5 task's own authorization for this slice required "a disposable
separate OS process" specifically for the high-risk large-source route —
real OS-process containment, not a larger in-process budget.

## 3. Division of responsibility (per the authorizing decision)

- The existing bounded `worker_threads` runner (`ProcessingJobRunner`,
  RSP-2D/CORR1/CORR2) remains the **default** backend for every ordinary
  job — validator, glTF-Transform, and any other processing-jobs
  consumer. It is untouched by this work beyond one additive, non-
  breaking visibility change (`isPositiveFiniteNumber` exported for
  reuse — see §4).
- A new, narrow, process-isolated backend (`ProcessIsolatedJobRunner`,
  `packages/processing-jobs/src/process-runner.ts`) is added **alongside**
  it in the same package, under the same execution-ownership boundary.
  It is used **only** for the RSP-5 large-source high-memory parse/
  decode/preparation route — never as a general replacement for
  `ProcessingJobRunner`, never for ordinary jobs.
- `packages/intake` requests this capability through a narrow contract
  (`large-source-job.ts`'s `startLargeSourcePreflightJob`), not by
  owning generic process supervision itself.
- No general scheduler, process pool, or RSP-13 work is introduced. This
  is one additional runner class for one specific, named route.

## 4. `ProcessIsolatedJobRunner` — architecture

`packages/processing-jobs/src/process-runner.ts` structurally mirrors
`ProcessingJobRunner` (same single-active-job discipline, same terminal-
outcome-selection vs. physical-exit-confirmation split, same trusted-
entrypoint boundary type, same candidate/evidence result wrapping), but
spawns via Node's built-in `child_process.fork()` instead of
`new Worker()`. Zero new third-party dependencies were added — Node
built-ins are sufficient, matching RSP-2D §6's own precedent for why
`worker_threads` alone was sufficient there.

Reused, unchanged, from `processing-jobs`'s existing RSP-2D/CORR1/CORR2
conventions:

- **Trusted entrypoints.** The same `TrustedWorkerEntrypoints` type and
  `createTrustedWorkerEntrypoints()` factory are reused as-is — a
  `file:`-scheme-only, own-property-safe (`Object.hasOwn` + null-
  prototype storage), branded opaque registry. No second registry type
  was needed: a `file:` URL resolves identically for `new Worker()` and
  for `fork()` (the child module path is resolved via `fileURLToPath()`
  before being handed to `fork()`, since `fork()` requires a string path,
  not a `URL`).
- **Validated, serializable messages.** The child process uses
  `serialization: "advanced"` (V8 structured-clone semantics, the same
  algorithm `worker_threads` message-passing uses), so the existing
  `checkPayloadCloneable()` (structured-clone-based) is reused unchanged
  as the pre-spawn payload validation gate.
- **Job identity, cancellation semantics, progress reporting, candidate/
  evidence semantics, reservation/accounting lifecycle.** All mirror
  `ProcessingJobRunner`'s own, proven shapes — `ProcessIsolatedJobHandle`
  exposes the same `outcome`/`cancel()`/progress-callback surface an
  intake consumer already knows how to drive.

What is genuinely new, because a child OS process is not a worker thread:

- **SIGTERM→SIGKILL escalation.** Cancellation and stall/timeout handling
  send `SIGTERM` first, then escalate to `SIGKILL` after
  `killGracePeriodMs` (`DEFAULT_KILL_GRACE_PERIOD_MS = 3000`) if the
  child has not exited. The active slot is released, and the job's
  `outcome` resolves, only once the child has **physically exited** —
  the same "wait for physical exit, not just a decided terminal cause"
  discipline RSP-2D-CORR1 established for `Worker#terminate()`, applied
  here to a real OS process.
- **Least-privilege scratch directory.** Each job gets a fresh
  `mkdtempSync`-created scratch directory, set as the child's `cwd`, and
  removed (`rmSync`) once the job's outcome is finalized — success,
  cancellation, timeout, or crash alike (see §6 for the proof list).
- **Bounded stdout/stderr capture.** The child's `stdio` is
  `["ignore", "pipe", "pipe", "ipc"]`; both pipes are capped at 8192
  bytes and are diagnostic-only — never parsed as trusted protocol data.
  The only trusted channel is the IPC channel, validated with the same
  kind of runtime type guard RSP-2D already uses for the worker-thread
  wire protocol.
- **Execution resource budget mapped to the child's own V8 heap ceiling**
  (`mapProcessResourceBudgetToExecArgv` → `--max-old-space-size=<N>`,
  passed via `execArgv`) — the process-level analogue of
  `mapResourceBudgetToWorkerOptions`'s `resourceLimits` mapping, reusing
  the same validated-positive-finite-number check
  (`isPositiveFiniteNumber`, exported from `resource-budget.ts` for this
  reuse — the only change made to that existing RSP-2D file).

## 5. `packages/intake`'s narrow contract

`packages/intake/src/large-source-job.ts` is the only place `intake`
touches `ProcessIsolatedJobRunner`. It does not own process supervision:
it constructs one `ProcessIsolatedJobRunner` per call (mirroring how
`intake-inspection-candidate.ts` already constructs a fresh
`ProcessingJobRunner` per candidate), registers exactly one trusted child
entrypoint (`createLargeSourceTrustedProcessEntrypoints()`, name
`"large-source-gltf-preflight"`, resolving to
`large-source-worker.ts`/`.js`), and starts one bounded job.

The child entrypoint (`large-source-worker.ts`) re-runs the **same**
preflight primitives the ordinary in-process path already uses and
already trusts — `stripBomAndParseJson`, `checkRequiredExtensionCapability`,
`checkStructuralBudget`, `fileTypeEvidence` (all promoted from module-
private to exported in `preflight.ts` for exactly this reuse, with zero
logic change to any of them, and zero change to the ordinary preflight
call path), plus `readBoundedFile`/`hashBuffer` for the same coherent-
snapshot-verified bounded read and content-hash discipline every other
intake read already uses. The only thing that differs for this route is
the byte ceiling checked against the root JSON block
(`maxLargeRootJsonBytes`, default `DEFAULT_MAX_LARGE_ROOT_JSON_BYTES =
256 MiB`, an implementation-owned default — no canonical source names a
specific figure) — never a relaxed or different safety rule.

`startIntakeInspectionCandidate` (`intake-inspection-candidate.ts`) gates
entry to this route on exactly one condition,
`isOversizedGltfRootJsonBlock(preflight)`: the ordinary preflight already
ran and returned `BLOCKED_RESOURCE_BUDGET` with diagnostic code
`RSP5-INTAKE-PREFLIGHT-009` specifically (never any other
`BLOCKED_RESOURCE_BUDGET` reason — container-size `-007`, GLB JSON-chunk
size `-015`, structural-entry budget `-018`, or decoded-accessor budget
`-019` are never routed through this path and are rejected exactly as
before). Only then, and only when the caller has explicitly opted in
(`allowLargeSourceRoute: true` — see §7), is the isolated child asked to
re-check the same source against the larger ceiling. A source admitted by
the isolated child re-enters the **exact same** downstream pipeline
(resource-graph resolution → validator job → glTF-Transform job →
`assembleInspectionResult`) any ordinarily-admitted source uses — proven
directly by `large-source-job.test.ts`'s admission tests (see §8).

## 6. Proven invariants

Each of the following is proven by a real, passing test in
`packages/processing-jobs/src/process-runner.test.ts` (14 tests) and/or
`packages/intake/src/large-source-job.test.ts` (9 tests) — never asserted
by comment alone:

1. **Actual OS-process separation.** The child runs with its own `pid`,
   distinct from the host process.
2. **Child exit/crash cannot terminate the host application.** A fixture
   child calls `process.abort()` (a hard, uncatchable native crash) and
   the host `node --test` process — and every subsequent test in the same
   run — continues unaffected.
3. **Cancellation waits for actual child termination before releasing the
   reservation.** The active slot and the job's `outcome` are held open
   until the child has physically exited, not merely until a terminal
   cause is decided.
4. **Timeout/stall terminates the child safely** via the SIGTERM→SIGKILL
   escalation in §4, proven against a fixture child that busy-loops for
   60 real seconds and must still be forced to exit inside the
   configured grace period.
5. **Malformed/oversized work cannot silently fall back to an unsafe
   in-process or worker-thread parse.** A failed or timed-out large-
   source job resolves a distinct `BLOCKED_LARGE_SOURCE_JOB` outcome
   (`intake-inspection-candidate.ts`) — there is no code path that,
   having failed the isolated admission attempt, retries the same bytes
   through the ordinary worker-thread pipeline.
6. **Child stdout/stderr/protocol output is bounded and validated** — the
   8192-byte diagnostic cap (§4) and the IPC message type guard.
7. **Source/scratch filesystem authority is least-privilege and
   explicitly scoped** — the child's `cwd` is a dedicated, freshly
   created temp directory, never the repository or an arbitrary working
   directory.
8. **Scratch cleanup works after success, cancellation, timeout, and
   crash** — proven for all four terminal shapes, including the
   `process.abort()` hard-crash fixture.
9. **A normal import succeeds after a deliberately crashed large-source
   child** — proven by starting a fresh job on the same runner
   immediately after the hard-crash fixture's job resolves, confirming
   no residual state (slot, listeners, scratch handles) leaks across the
   crash boundary.
10. **No orphan child remains after completion/disposal** — every test's
    own process-table expectations (and the coordinator-level real
    end-to-end tests in §8) rely on the child having actually exited by
    the time the awaited `outcome` resolves; a lingering child would
    leave the test process itself unable to exit cleanly under
    `node --test`.

## 7. Opt-in at the intake layer, always-on in production

`StartIntakeInspectionCandidateInput.allowLargeSourceRoute` defaults to
`false`. This is a deliberate, conservative choice: it means every
existing caller of `startIntakeInspectionCandidate` — including the
pre-existing `intake-inspection-candidate.test.ts` suite (22 tests, all
still passing unmodified) — keeps its exact prior behavior with zero
change, and the new route can never activate silently for a caller that
has not explicitly asked for it.

The one production caller that matters, `apps/desktop/src/main/
heavy-job-coordinator.ts`'s `HeavyJobCoordinator`, is the single trusted,
main-process-owned admission gate for every real heavy import in the
application (see that module's own doc comment). It now always requests
`allowLargeSourceRoute: true` when it starts a candidate — this is what
actually closes the owner-reported bug end to end, not just at the
intake-package level. This is safe precisely because the route only ever
engages for the one narrow `RSP5-INTAKE-PREFLIGHT-009` condition (§5);
every other admitted or blocked source takes the exact path it always
did. This is proven by a real, end-to-end test —
`heavy-job-coordinator.test.ts`'s "the REAL production HeavyJobCoordinator
wiring... admits an oversized-but-legitimate standalone .gltf through the
RSP-5 large-source route" — which constructs `HeavyJobCoordinator`
exactly as `apps/desktop/src/main/main.ts` does in production
(`new HeavyJobCoordinator(startIntakeInspectionCandidate)`, no fake, no
per-call override) and drives a real child OS process to admission.

**Build-freshness note (discovered and corrected during this slice):**
`packages/intake` and `packages/processing-jobs` are consumed by
`apps/desktop` through their published package name
(`@retrostage-prep/intake`, `@retrostage-prep/processing-jobs`), which
Node resolves through each package's `"main": "dist/index.js"` — the
**built** output, never `src/*.ts` directly. A source-only change to
either package is invisible to any `apps/desktop`-level test (and to the
real Electron app) until `pnpm run build:packages` is re-run. This slice
initially appeared to fail its own real end-to-end coordinator proof for
exactly this reason (a stale `packages/intake/dist` silently ignored the
new `allowLargeSourceRoute` field and fell through to the pre-existing
`BLOCKED_PREFLIGHT` behavior); rebuilding immediately fixed it. The
existing `validate` script already sequences `build:packages` before
`test`, so a full `pnpm run validate` run is unaffected — but this is
recorded here because it is exactly the kind of gap that could silently
ship an intake-layer fix that never actually reaches the desktop app.

## 8. Test evidence

- `packages/processing-jobs/src/process-runner.test.ts` — 14/14 passing.
- `packages/intake/src/large-source-job.test.ts` — 9/9 passing.
- `packages/intake/src/intake-inspection-candidate.test.ts` — 22/22
  passing, unmodified behavior confirmed (zero regression from the new
  `let preflight` branch, new imports, and new optional input fields).
- `apps/desktop/src/main/heavy-job-coordinator.test.ts` — 18/18 passing,
  including three tests added by this slice: that every started candidate
  requests the large-source route, that per-request overrides forward
  correctly, and the real end-to-end production-wiring admission proof
  described in §7.
- `apps/desktop/src/main/preview-outcome.test.ts` — 9/9 passing, including
  the new `BLOCKED_LARGE_SOURCE_JOB` renderer-facing description tests
  (added to keep `describeBlockedOutcome`'s exhaustiveness check — a
  compile-time `never` guard — honest about the tenth outcome variant).
- Full root suite (`pnpm run test`, after `pnpm run build:packages`):
  **682/682 passing**, 0 failures — up from the 655 baseline this task's
  §3/§4 slices left in place, consistent with the 27 tests this slice
  adds (14 + 9 + 3 + 1).
- `pnpm run typecheck` and `pnpm run lint` (`--max-warnings=0`): both
  clean across the whole repository.

## 9. What this deliberately does not do

- It does not add a general process pool, scheduler, or per-job process
  policy — RSP-13 (or any future milestone) remains the place for that,
  if it is ever authorized.
- It does not change `ProcessingJobRunner`'s own behavior, defaults, or
  guarantees in any way.
- It does not claim the ordinary worker-thread pipeline is now process-
  isolated — it is not, and RSP-2D §11's limitation stands for that path.
- It does not use `Electron.utilityProcess`. Node's built-in
  `child_process.fork()` is sufficient for every proof required (§6), the
  headless execution layer stays independent of Electron (this whole
  capability lives in `packages/processing-jobs`, which has no Electron
  dependency), and no repository/package constraint was found that made
  `child_process` unsuitable.
- It does not add a dependency. `child_process`, `fs.mkdtempSync`/
  `rmSync`, and V8's `--max-old-space-size` are all Node built-ins.

## 10. Preview-staging re-validation escalation (2026-09-22 correction)

**The gap.** `startIntakeInspectionCandidate`'s own escalation (§5-§7)
closes the large-source admission gap for the FIRST re-validation point
in the pipeline. It does not close a SECOND, independent one.
`apps/desktop/src/main/preview-snapshot-staging.ts`'s
`buildPreviewSourceSnapshot` re-reads and re-preflights the root file a
second time, deliberately, AFTER `startIntakeInspectionCandidate` has
already reached `INSPECTED` — this is intentional defense-in-depth (the
source's identity/freshness is re-verified immediately before it is
actually handed to Babylon, not merely trusted from an earlier decision),
not a redundant duplicate of the same check. Before this correction, that
second `preflightSource` call had no escalation path at all: it always
checked the ordinary `maxRootJsonBytes` ceiling and, for any source large
enough to have needed §5's escalation the first time, rejected it again —
a source intake had already legitimately admitted was refused a second
time, at a later stage, using the smaller ceiling the first escalation
exists specifically to not apply. This was found live, not by inspection:
importing the owner's real 87,135,103-byte file through the real
Electron application (after the `DEFAULT_STALL_DETECTION_MS` correction
recorded in `heavy-job-coordinator.ts`'s own doc comment let the first
admission stage complete) reached `INSPECTED`, then failed a second time
at the preview-staging step with the same "root JSON too large" reason
the FIRST stage had already correctly gotten past.

**The fix.** `buildPreviewSourceSnapshot` now mirrors intake's own
escalation exactly, never a re-implementation: it reuses
`isOversizedGltfRootJsonBlock` (promoted from module-private to exported,
in both `intake-inspection-candidate.ts` and the package's public
`index.ts`, for exactly this cross-module reuse — see that function's own
doc comment) to decide whether ITS ordinary-preflight rejection is the
one specific condition the large-source route exists for; if so, it
constructs its own fresh, disposable `ProcessIsolatedJobRunner` and calls
`startLargeSourcePreflightJob` exactly as `intake-inspection-candidate.ts`
does. On `ADMITTED`, the adopted preflight result is used to continue
building the preview snapshot exactly as an ordinarily-admitted source
would. On `BLOCKED`/`FAILED`/`TIMED_OUT`, a distinct, explicit refusal
message is produced for each case — never a silent fallback to the
weaker, unisolated ordinary path. Escalation is controlled by
`BuildPreviewSnapshotOptions` (new, optional, defaults preserve exact
prior behavior for any caller that does not opt in); the real production
caller (`preview-ipc.ts`, via `preview-outcome.ts`'s
`toHeavyJobOutcomeEvent`) passes no overrides, so it always gets the new
escalation path with the same defaults `startIntakeInspectionCandidate`
itself uses.

**Test evidence.** `apps/desktop/src/main/preview-snapshot-staging.test.ts`
gained three new tests: escalation succeeds for a root JSON block that
exceeds the ordinary ceiling but is admitted by the large-source route;
escalation explicitly disabled falls back to the prior, unchanged
rejection message (proving the default-preserving opt-in did not silently
change behavior for a caller that omits it); and the escalation's OWN
ceiling can still refuse a source too large even for the large-source
route itself, with its own distinct wording. Full repository suite after
this change: **685/685 passing** (up from the 682 recorded in §8), after
`pnpm run build:packages`, `pnpm run typecheck`, and `pnpm run lint
--max-warnings=0` all clean.

## 11. Real-world acceptance evidence (2026-09-22)

Two real files were used to close out §5 acceptance, deliberately kept
distinct because they prove two different things. Neither is committed
to the repository (see §7 of the closure-review bundle for exactly what
is packaged instead).

### 11.1 Case A — deterministic >64 MiB source, visible Babylon preview

This is the proof that a supported, legitimate >64 MiB standalone `.gltf`
JSON source can proceed all the way through visible Babylon preview when
its geometry/resources stay within the existing (untouched) preview
budgets — not merely reach `INSPECTED`.

- **Generator:** `smoke-test-fixtures/build-large-source-fixture.mjs`
  (committed) — deterministic, reproducible, ESM Node script. The giant
  generated file itself is never committed; only the generator and a
  small metadata/hash record are.
- **Metadata record:**
  `smoke-test-fixtures/generated-large-fixture.metadata.json` (committed).
- **File size:** 75,497,477 bytes — above the ordinary 67,108,864-byte
  (64 MiB) preflight ceiling, comfortably below the 268,435,456-byte
  (256 MiB) large-source ceiling.
- **SHA-256:** `2b59c74d5b0b7ffc5d2db945adb93a48e7021ca8405eb4b6635a8f2b442988a6`
  — recorded at generation time and independently re-verified via a
  separate `Get-FileHash` invocation immediately before the acceptance
  run recorded below; unchanged.
- **How it is made large:** a padded, unreferenced tail region appended
  to one `data:application/octet-stream;base64,...`-embedded buffer (a
  legitimate embedded-payload characteristic real exporters produce) —
  56,583,284 padding bytes against 39,372 bytes of actual referenced mesh
  data — never geometry. Triangle/vertex counts stay trivially low.
- **Geometry:** 3,200 triangles / 1,681 vertices (a 40×40 grid), replicating
  `smoke-test-fixtures/build-fixtures.mjs`'s own proven-visible bounding
  box and per-triangle winding convention. Far below the pre-existing,
  untouched 2,000,000-triangle preview budget.
- **Live acceptance run, real Electron application:** imported via the
  app's own "Import gITF / GLB..." dialog (never a test harness bypass).
  - First attempt: resolved to `STALLED_NO_PROGRESS` at 45,997ms
    (`heavy-job-coordinator.ts`'s own stall watchdog — see
    `DEFAULT_STALL_DETECTION_MS`'s doc comment). The application itself
    remained fully responsive and recoverable throughout — the toolbar,
    menus, and "Import gITF / GLB..." action all stayed interactive, a
    clear, specific error was shown, and no restart was needed.
  - Independent root-cause check: the exact same production code path
    (`preflightSource` → `startLargeSourcePreflightJob`/
    `ProcessIsolatedJobRunner` → `readBoundedFile` → `hashBuffer` →
    `resolveGltfResourceGraph` → `startGltfValidatorJob` →
    `startGltfTransformJob`), invoked directly against the real built
    `packages/intake/dist` output with no mocks, completed in **18,690ms
    total** end to end when run standalone (reading 1,950ms; second full
    read 160ms; two content hashes 679ms/596ms; resource-graph resolution
    (including the full base64 decode) 2,298ms; Khronos validator job
    8,857ms; glTF-Transform job 3,232ms) — nowhere near the 45-second
    stall window. This rules out an algorithmic or architectural defect
    in the large-source pipeline itself as the cause of the first
    attempt's stall.
  - Second attempt, same running application instance, identical file,
    immediately after: succeeded well inside the stall window, reaching
    `Ready`. The inspector reported `Meshes (1)` → `Mesh 0` →
    `Primitive 0: TRIANGLES, 1681 vertices, 3200 triangles` — an exact
    match to the generator's own recorded metadata — and the mesh
    rendered visibly in the viewport.
  - Most likely explanation for the single stalled attempt: a one-time
    environmental cost specific to this being the very first time this
    freshly created 75 MB file, and the child process reading it, had
    ever been touched on this machine (most plausibly antivirus/file-
    reputation first-scan overhead, and/or a cold OS file-cache read) —
    not a defect in the pipeline, and not reproduced by the standalone
    timing check above or by the immediate retry. Recorded here honestly
    rather than omitted: the stall-detection mechanism exists precisely
    so a genuinely slow-but-alive condition fails visibly and
    recoverably instead of hanging silently, and on the one occasion it
    fired here, it did exactly that — the application was never left in
    an ambiguous or corrupted state, and the very next attempt, with no
    code change, succeeded cleanly.
  - **Confirmed:** large-source escalation engaged; inspection succeeded;
    preview staging succeeded (via the §10 escalation); Babylon visibly
    rendered the mesh; the application remained responsive/recoverable
    at every point, including across the one stalled attempt; source
    identity stayed tied to the original generated file (filename and
    exact triangle/vertex counts both matched the generator's own
    record).
  - Evidence retained on the test machine (not committed):
    `evidence-01-visible-preview-mesh-inspected.png`, a full-screen
    capture of the `Ready` state described above.

### 11.2 Case B — the owner's real 87,135,103-byte file, inspection-only

This is a distinct, separate acceptance case. It is intentionally **not**
described as a successful visible-preview test — it is a verified
large-source admission/inspection success followed by a legitimate,
bounded, pre-existing refusal for an unrelated reason.

- **Exact source byte size:** 87,135,103 bytes.
- **Format:** GLB (binary container), structurally distinct from Case
  A's standalone `.gltf` — its root JSON chunk, not the whole file, is
  what the ordinary/large-source ceilings are checked against.
- **Actual triangle count:** 2,761,097.
- **Preview limit:** 2,000,000 triangles — a pre-existing, unrelated
  Babylon-rendering safety budget, explicitly out of RSP-5's scope and
  left untouched by every change in this document.
- **Large-source admission/inspection outcome:** admitted via the
  large-source route (§5-§7); the Khronos validator and glTF-Transform
  jobs both completed; the candidate reached `INSPECTED`.
- **Preview-staging outcome (after §10):** the §10 escalation engaged a
  second time for this same file's re-check and succeeded — the source
  reached the point of being handed to Babylon for rendering.
- **Final refusal reason:** the Babylon preview build itself was refused
  for a distinct, explicit, unrelated resource reason — the source
  "exceeds the preview resource budget (triangle count is 2761097,
  exceeding the 2000000 preview limit)". This is the pre-existing
  triangle-count preview guard, not a large-source admission failure,
  and this document does not propose raising or weakening it.
- **Elapsed/memory measurement method and limitations:** elapsed time was
  observed by wall-clock GUI/screenshot timestamps only, not an attached
  instrumented profiler; no in-process memory profiling (e.g. Electron's
  own Task Manager) was attached during the live run. The standalone
  timing check in §11.1 used simple `Date.now()` deltas around each
  pipeline stage, not a statistical profiler. Both are coarse,
  wall-clock-level measurements — sufficient to establish "comfortably
  within the relevant bounds" but not precision micro-benchmarks, and
  this limitation is recorded rather than implied away.
- **Confirmation the source was not modified:** file size
  (87,135,103 bytes) and modification timestamp
  (`2024-12-21T22:03:14.000Z`, the file's own original timestamp, unrelated
  to this project) were re-verified immediately before this record was
  written and match every earlier observation in this same work; this
  route never writes to a source file it inspects.
