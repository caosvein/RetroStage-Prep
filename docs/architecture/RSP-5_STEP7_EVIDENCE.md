# RSP-5 Step 7 — Required Evidence and Tests

Status as of RSP-5 step 7, 2026-09-20. This document collects the concrete,
real evidence for RSP-5 step 6 (minimal desktop UI flow) and confirms the
whole repository remains healthy with it in place. It is evidence, not a
narrative -- every number below comes from an actual tool-call result on
the real Windows repository, not from prior-turn narration or dist-file
inference.

**RSP-5-TASK15-CORR1 note (2026-09-21):** the "One honestly-carried-forward,
out-of-scope observation" at the end of this document (camera/light/
render-loop wiring, tracked there as "task #57") described the real state
of the viewport *as of this document's own date*, and is left completely
unedited below as an accurate historical record. That gap has since been
closed by RSP-5 correction task 15: `preview-viewport.ts` now wires a real
`ArcRotateCamera`, a hemispheric light, a render loop, orbit/zoom/reset/
frame controls, resize handling, disposal, and renderer-failure recovery,
and all five of this document's own fixture scenarios (plus rejection and
resize/cancellation scenarios) were re-verified live in the real Electron
GUI with an actually-visible, correctly-lit, correctly-framed 3D mesh --
not merely `Ready` status and correct counts. See
`Claude outputs\RSP5_CORRECTION_TASK15_FINAL_REPORT_TR.md` (repository
root, outside `docs/`) for the full evidence set: labelled screenshots, the two
independent camera-state root causes found and fixed, the three new
automated regression tests, and the final `pnpm run validate` result. This
note is additive only; nothing else in this document has been altered.

## 1. Focused evidence for step 6's new/changed files

Fresh, isolated run (post file-split fix) of exactly the files step 6
touched, via `tsc`/`eslint`/`node --test` directly (not the chained
`pnpm run` scripts, to isolate this step's own surface):

- `tsc -p apps/desktop/tsconfig.main.json --noEmit` -- exit 0.
- `tsc -p apps/desktop/tsconfig.renderer.json --noEmit` -- exit 0.
- `eslint apps/desktop/src eslint.config.mjs --max-warnings=0` -- exit 0.
- `node --test` on `preview-snapshot-staging.test.ts`,
  `preview-outcome.test.ts`, `heavy-job-coordinator.test.ts` -- **25/25
  pass**, 0 fail.

## 2. Full native `pnpm run validate`

Two real, sequential runs on the Windows repository (not simulated, not
inferred from dist output):

**Run 1** (before the Section E regression fix below was applied) --
`verify:frozen` PASS, `verify:dependency-baseline` PASS (after the
baseline update in §3), `typecheck` PASS, `lint` PASS, `test`: **583
tests, 582 pass, 1 fail** (`untrusted-input-policy.test.ts`'s old Section
E regression, asserting `preload.cts` stays capability-empty -- a stale
assumption from RSP-2C, not a real regression; see §4). Chain stopped
there with exit 1 (`ELIFECYCLE`).

**Run 2** (after the Section E regression test was updated to match the
now-intentional, narrow `retrostagePrep` capability) -- full chain
completed: `verify:frozen` PASS, `verify:dependency-baseline` PASS,
`typecheck` PASS (all 13 `tsc -p` invocations), `lint` PASS
(`--max-warnings=0`), `test`: **584 tests, 584 pass, 0 fail, 0 cancelled,
0 skipped**, then the full `build` chain (`tsc` x2 tools/main, `vite
build` for the renderer -- 3320 modules transformed, built in 5.83s --
plus `tsc -p` for all nine headless packages) -- all exit 0. Total wall
time 151s. **Overall script exit code: 0.**

## 3. Dependency-baseline update (required, not optional, for step 6)

Adding `@retrostage-prep/inspection` and `@retrostage-prep/preview-babylon`
as real `apps/desktop/package.json` dependencies (both required by the
new main-process/renderer wiring) is exactly the kind of change
`tools/governance/verify-dependency-baseline.ts` is designed to catch:
`pnpm run validate`'s first real failure after the wiring code was
written was `UNRECORDED_DEPENDENCY` (both packages) plus
`LOCKFILE_DIGEST_MISMATCH` (the resolved tree legitimately changed).
Both packages are pure, already-admitted internal workspace packages --
zero new license, zero new native/WASM, zero new external dependency --
so this was a mechanical baseline update following this repository's own
established pattern (the same two-line entry shape already used for
every other `@retrostage-prep/*` workspace dependency in this same
manifest and elsewhere in the baseline), not a new dependency-admission
decision. `third-party/dependency-baseline.json` gained the two manifest
entries and its recorded `pnpm-lock.yaml` SHA-256 digest was updated to
the freshly-computed one the validator itself reported. No entry was
added to `third-party/NATIVE_WASM_INVENTORY.md` or the `nativeComponents`
array -- correctly, since neither package introduces a native/WASM
component itself (they only re-export existing, already-reviewed types
and, transitively via `preview-babylon`, the already-flagged
`@babylonjs/core` WASM assets recorded in RSP-5 step 3).

## 4. Section E regression test: updated, not deleted or weakened

`untrusted-input-policy.test.ts`'s "Section E regression" originally
guarded RSP-2C's own scope claim ("this slice does not change the
renderer/preload security boundary... preload.cts remains
capability-empty"). RSP-5 step 6 is the first increment whose explicit,
reviewed job is to add exactly one narrow capability, so that guard's
literal assertion (`source.includes("contextBridge.exposeInMainWorld(")
=== false`) necessarily fails now -- correctly, since the code changed on
purpose. The fix replaces the single old assertion with two new ones that
preserve the guard's real intent (catch an *unreviewed widening* of the
renderer's capability surface) against the new, intentionally narrow
baseline:

1. **Exactly one** `contextBridge.exposeInMainWorld(` call exists, and it
   names exactly `"retrostagePrep"` -- a second call, or a differently-
   named one, still fails this test.
2. The raw `ipcRenderer` object is **never** exposed as a value (checked
   by stripping `//` comments, removing the one legitimate destructuring
   line, and asserting no bare `ipcRenderer` identifier remains outside a
   `.method()` call) -- handing the renderer the whole object (letting it
   send/listen on any IPC channel, not just this app's own two) still
   fails this test.

Both new tests were run in isolation first (52/52 pass in
`untrusted-input-policy.test.ts` alone) before being re-confirmed inside
the full 584-test suite in §2's Run 2. `docs/security/
RSP-2C_UNTRUSTED_INPUT_FILESYSTEM_BASELINE.md` §3 was corrected in place
(not rewritten) with a dated 2026-09-20 update explaining the same thing,
per this repository's established convention for stale prior-increment
claims.

## 5. Git scope audit

`git status --porcelain=v1` and `git diff --stat` confirm: no file is
staged (every changed tracked file shows unstaged `" M"`, never `"M "`),
nothing was committed, and no `git add`/`git commit`/`git push` was ever
run, per the standing constraint. Tracked modifications total 15 files /
1266 insertions / 32 deletions across the *entire* uncommitted RSP-5
working-tree state (this session's step 6/7 work plus everything from
earlier RSP-5 steps that also remains uncommitted by the same standing
constraint) -- consistent with every prior RSP-5 sub-effort in this
history. `git diff --check` reports zero whitespace errors. Untracked
paths are exactly the pre-existing RSP-5 packages (`packages/inspection/`,
`packages/intake/`, `packages/preview-babylon/`, from earlier steps),
this session's own `.claude/` scratch directory (containing only
`settings.local.json` after cleanup), and pre-existing review
artifacts/zips unrelated to this step.

## 6. Known, honestly-carried-forward limitations (not resolved by step 6/7)

- `@babylonjs/core`'s six bundled `.wasm` assets remain `reviewStatus:
  "flagged"` in `third-party/dependency-baseline.json`'s
  `nativeComponents` array, pending an explicit owner admission decision
  (RSP-5 step 3 finding, unchanged by this step). None is loaded or
  executed by any code path step 6 added.
- `buildPreviewSourceSnapshot` (`apps/desktop/src/main/
  preview-snapshot-staging.ts`) performs a **second**, independently
  hash-verified filesystem read to obtain preview bytes, rather than the
  single-read design `PreviewSourceSnapshot`'s own doc comment describes
  -- because `intake`'s own `IntakeInspectionCandidateOutcome` deliberately
  never carries raw bytes out of its worker-job boundary, and threading
  them out would be a `packages/intake` API change beyond this step's
  scope. This is a genuine, documented minimality trade-off, not an
  oversight; it is guarded by `buildPreviewSourceSnapshot`'s own
  `SourceGraphHash` re-check, which refuses (rather than silently
  staging stale bytes) whenever the file changed between the two reads.
- `apps/desktop/src/main/preview-ipc.ts`'s `registerPreviewIpc` (the
  genuinely Electron-dependent glue: `dialog.showOpenDialog`,
  `ipcMain.handle`) has no direct unit test of its own, matching this
  repository's established, unavoidable convention (`heavy-job-
  coordinator.ts`'s own "zero electron imports" pattern; `main.ts` itself
  is likewise untested) -- the real `electron` package does not provide
  `dialog`/`ipcMain`/`contextBridge` bindings outside an actual running
  Electron process, so it cannot be safely imported under `node --test`.
  Its pure logic (`preview-outcome.ts`'s `describeBlockedOutcome`/
  `toHeavyJobOutcomeEvent`) and its message-shape validation
  (`heavy-job-coordinator.ts`'s `isRendererHeavyJobMessage`, exercised in
  both `heavy-job-coordinator.test.ts` and `preview-outcome.test.ts`) are
  both fully tested; the Electron-only wiring itself is not, and cannot
  be, under this toolchain.

## 7. RSP-5 correction (regression coverage + real-world re-verification), 2026-09-21

A follow-up correction pass, independent of and later than step 6/7 above,
resumed from a prior handoff (`05_CLAUDE_RESUME_RSP5_CORRECTION_TASK15.md`)
whose own job was: add regression coverage for six specific acceptance
criteria already believed fixed by earlier work, re-verify two pieces of
owner-reported evidence, run a full focused + native `pnpm run validate`
pass, and perform a real (non-headless) Electron desktop smoke test. This
section records that pass's real findings -- it corrects nothing in §1-6
above (all of which remain accurate for step 6/7's own scope) and adds to
it.

**New regression coverage.** `packages/intake/src/intake.test.ts` gained
three new tests locking in the GLB-vs-`.gltf` root-JSON byte-accounting
split that `packages/intake/src/preflight.ts` already implemented
correctly (`RSP5-INTAKE-PREFLIGHT-009` uses the whole file's `stats.size`
for a standalone `.gltf`; `RSP5-INTAKE-PREFLIGHT-015` uses the GLB
container's own JSON-chunk-header length, `chunkLength`, for a `.glb` --
never the whole container's file size for the latter). This was a
verification of already-correct behavior, not a bug fix.
`apps/desktop/src/main/desktop-import-pipeline.test.ts` gained real
end-to-end coverage of a `.gltf` root with external buffer/image
companions actually reaching `PREVIEW_READY` with real decoded texture
data -- previously untestable under headless `node --test` because
Babylon's `FilesInputStore`-registered external resources unconditionally
require a `FileReader`, which a real Electron renderer has natively but
plain Node does not. A minimal, spec-behavior-preserving `FileReader`
polyfill, scoped to that one test file only, closes this gap; no
production code in `packages/preview-babylon` was changed to make this
possible. A second, unrelated test-only bug (three assertion messages
eagerly `JSON.stringify`-ing a successful result containing circular
Babylon `Mesh` objects, crashing on the success path) was fixed the same
way -- narrowing the stringify to the failure path only, without
loosening any assertion.

**Real-world re-verification (owner-reported evidence).** Both pieces of
evidence named in the handoff were independently confirmed, first via
code reading and the automated suite, then live in the real, running
desktop app (§8 below): (a) the `BLOCKED_RESOURCE_BUDGET` refusal
originally reported for an 87135103-byte root JSON reproduces exactly,
including against the owner's own real 85 MB source file (found on this
machine at `Desktop\RetroStage-Prep`'s sibling `İndirilenler\Telegram
Desktop\Sci-fi Pipes\8705771e8fd642238e2ff254eaeba33a` during the smoke
test below), confirming the original trigger file is a standalone
`.gltf`, not a `.glb`, and that `preflight.ts`'s byte accounting for that
branch was already correct. (b) The previously-reported "no decoder"
misattribution for `KHR_materials_specular` no longer occurs -- a
`.gltf` requiring that extension now loads and its material inspects
correctly as `PBR_METALLIC_ROUGHNESS`; see §8 for the live confirmation.

**Full native verification.** Fresh runs, this machine, this correction's
final state: `tsc` across all in-scope tsconfigs -- 0 errors;
`eslint ... --max-warnings=0` -- 0 errors/warnings; `node --test` (the
root script's full explicit file list) -- **627/627 pass, 0 fail**; full
`pnpm run build` (all packages, tools, main, `vite build` for the
renderer) -- exit 0; `git diff --check` -- clean, zero whitespace errors.
`pnpm run validate`'s single chained invocation still stops at
`verify:dependency-baseline` (`UNRECORDED_DEPENDENCY` for
`@babylonjs/core@9.26.2`, `LOCKFILE_DIGEST_MISMATCH`) -- confirmed via
`git status --porcelain=v1` to be pre-existing, already-uncommitted
working-tree state, untouched by this correction (no `pnpm install`/
`pnpm add` was run), and an explicit-owner-review-gated governance action
this correction's scope does not include. The remaining pipeline stages
`validate` would have chained were independently run in full above with
exit 0, so this gap does not leave any other stage unverified.

## 8. Real Electron desktop smoke test, 2026-09-21

Performed against a freshly-launched `pnpm run dev` instance (confirmed
clean startup, no stale port/process) of this correction's own fixed
source, via the real native file-open dialog (not a scripted/automated
harness). Four purpose-built fixtures
(`smoke-test-fixtures/build-fixtures.mjs`, kept outside version control)
plus the owner's own real 85 MB trigger file were imported in turn:

- An untextured, embedded-geometry `.glb` admitted and loaded: `Ready`,
  `Meshes(1)`/`Materials(0)`/`Textures(0)`, matching the fixture exactly.
- A `.gltf` with real external `.bin`/`.png` companions on disk admitted
  and loaded: `Ready`, `Meshes(1)`/`Materials(1)`/`Textures(1)`; the
  texture inspector reported the PNG's real decoded dimensions (4x3),
  format, and no alpha -- genuine end-to-end decoding from disk, not a
  stub.
- A `.gltf` requiring `KHR_materials_specular`: `Ready`,
  `Materials(1)` inspecting as `PBR_METALLIC_ROUGHNESS` -- **no "no
  decoder" refusal**, the live re-verification of the originally-reported
  bug.
- A `.gltf` requiring a fictional, genuinely unsupported extension:
  correctly refused, naming the exact extension
  (`RSP_SMOKE_TEST_NONEXISTENT_EXTENSION`) and the exact reason (RSP-5
  prompt §7's fail-safe extension-capability contract), coded
  `BLOCKED_UNSUPPORTED_SOURCE_FEATURE`, rejected during preflight before
  the Khronos Validator or glTF-Transform ever saw the source.
- The owner's own real 85 MB `.gltf` file: refused with
  `BLOCKED_RESOURCE_BUDGET`, message "Root JSON is 87135103 bytes,
  exceeding the 67108864-byte root-JSON budget." -- byte-for-byte the
  original report.

Also confirmed live: the UI stays fully responsive immediately after a
`BLOCKED_*` refusal (import dialog reopens and a subsequent import
succeeds normally); each new import cleanly replaces the previous one's
mesh/material/texture inspector state (no stale data observed across any
transition, including a deliberately fast back-to-back
successful-then-successful sequence); maximizing and restoring the
window mid-session preserves state with no layout or canvas corruption.
Genuine mid-load cancellation could not be meaningfully exercised through
the GUI, since every fixture (and the file-size-gated `BLOCKED_
RESOURCE_BUDGET` path, which rejects on `stat` size before reading
content) resolves in well under a second locally; cancellation
correctness itself remains covered by the automated suite's own explicit
cancellation-during-load regression tests (§1/§2 above and the broader
584/584-then-627/627 history), not by this manual pass.

**One honestly-carried-forward, out-of-scope observation:** none of the
five imports above produced a visible 3D render in the viewport, despite
`Ready` status and correct mesh/material/texture counts every time.
Reading `packages/preview-babylon/src/preview-scene.ts` confirms this is
expected, not a regression: `createPreviewScene` constructs a bare
Babylon `Engine`/`Scene` pair with no camera and no light, and neither
`apps/desktop`'s renderer nor any other file in this repository adds
one. This module's own doc comment, and this design document's own §0.1
task list (the `@retrostage-prep/preview-babylon` renderer-integration
bullet), already name this "task #57" and mark it explicitly out of
scope for RSP-5. The data layer (admission, parsing, mesh/material/
texture inspection) is fully correct and is what this correction and its
regression coverage verify; camera/light/render-loop wiring for an
actual visible viewport is separate, future work this correction did not
touch and does not claim to have completed.
