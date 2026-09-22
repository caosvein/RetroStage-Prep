# Large-Source glTF/GLB Support (RSP-5 Task 15)

## What changed

A legitimate, well-formed standalone `.gltf` file whose root JSON block
exceeds the ordinary 64 MiB admission ceiling — for example the
owner-reported 87,135,103-byte file that was previously rejected outright
— can now be admitted for inspection through a dedicated, more heavily
isolated code path, instead of being refused with a generic
"resource budget exceeded" diagnostic.

This does not raise the ordinary ceiling, and it does not relax any
existing safety check. Every other admission rule (unsupported/required
extension blocking, structural-entry budget, decoded-accessor budget,
container-size budget, unsafe external reference blocking, content-based
file-type identification) applies to a large source exactly as it always
has. What changed is *where* the oversized-root-JSON check itself runs:
in a disposable, sandboxed child OS process rather than in the same
worker thread every ordinary import uses, so that a crash or
out-of-memory condition triggered by an unusually large parse can never
take down the whole application.

## Why this exists

The prior behavior treated "root JSON too large to parse safely in this
worker" and "root JSON too large, full stop" as the same thing. They are
not: the ordinary 64 MiB ceiling exists because parsing untrusted JSON of
unbounded size inside the same worker thread every other job shares can,
in the worst case, exhaust that thread's memory badly enough to crash the
entire host process (this limitation is honestly documented in
`docs/security/RSP-2D_BOUNDED_PROCESSING_JOBS_BASELINE.md` §11, and
remains true for that ordinary path). A real, honest, oversized source
was being refused for a containment reason that a bigger in-process
ceiling cannot actually fix.

## How it works

1. The application's own heavy-import coordinator
   (`apps/desktop/src/main/heavy-job-coordinator.ts`) requests the
   large-source route for every import it starts.
2. If, and only if, the ordinary preflight check rejects a source
   specifically because its root JSON exceeds the ordinary ceiling (never
   for any other reason), the same admission check is re-run — unchanged,
   same rules — inside a fresh, disposable child OS process, bounded by
   its own memory ceiling and a hard timeout.
3. If that check passes, the source proceeds into the exact same
   inspection pipeline (validation, structural inspection) any ordinarily
   admitted source uses.
4. If the child process fails, crashes, or times out, the import is
   refused with a clear reason — it is never silently retried through an
   unprotected in-process parse.
5. The child process, and its temporary scratch directory, are always
   cleaned up — whether the check succeeds, is cancelled, times out, or
   the child crashes outright.

6. The application re-checks the source's identity and freshness a
   second time, immediately before actually handing it to Babylon for
   rendering — a deliberate defense-in-depth step, not a duplicate of
   step 2. This second check requests the exact same large-source route
   under the exact same one condition, so a source already admitted in
   step 2 is never rejected again here for the same reason.

See `docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md` for the full
technical record, including the specific safety properties proven by
automated tests (real OS-process separation, host-crash containment,
guaranteed cleanup, no orphaned processes, and more), §10 for the second
re-validation point above, and §11 for real-world acceptance evidence
(a generated >64 MiB source that renders visibly, and a real-world
87 MB source that is admitted and inspected successfully but is then
refused — for a distinct, unrelated, pre-existing reason — by the
separate triangle-count preview budget).

## What this does not change

- Files rejected for any other reason (unsupported required extensions,
  unsafe external references, structural or decoded-accessor budget
  limits, oversized containers) are refused exactly as before.
- No new third-party dependency was introduced; the isolated child
  process uses only Node.js built-in capabilities.
- This is not a general "run everything in its own process" change —
  ordinary imports continue to use the same bounded worker-thread
  pipeline they always have.
