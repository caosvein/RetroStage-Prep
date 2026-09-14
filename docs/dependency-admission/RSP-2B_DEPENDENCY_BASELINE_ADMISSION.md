# RSP-2B Dependency Baseline Admission

**Baseline commit:** `65d086398aad52754db0c4b0f569270706fc6d08` (RSP-2A
CLOSED / PASS / PUSHED). This task did not stage, commit, or push; the
commit above is the working-tree baseline RSP-2B's evidence was gathered
against.

**Scope:** Establish the repository-level dependency inventory and
third-party compliance foundation required by RSP-2 (Source 01 exit
conditions: third-party notices, exact dependency identities, native/WASM
inventory, dependency/security baseline validation). This is a foundation
task only -- it does not admit any new product dependency and does not
begin any later RSP-2 slice (CSP, custom protocol, etc.).

**Zero-new-dependency decision:** Confirmed. No package was added to any
manifest. `pnpm-lock.yaml` is unmodified. Every component named below
already existed, transitively, in the resolved tree before this task
began; RSP-2B only made that existing state explicit, evidenced, and
subject to automated drift detection.

## LightningCSS discovery and MPL-2.0 disposition

Direct inspection of `pnpm-lock.yaml` and the installed `node_modules/.pnpm`
tree (not a copy of prior admission evidence) found `lightningcss` 1.33.0 /
`lightningcss-win32-x64-msvc` 1.33.0 -- a native Rust Node binding -- as a
**direct, non-optional** dependency of `vite@8.3.0` (already-admitted
devDependency of `apps/desktop`). RSP-1B's native/WASM review covered only
Rolldown and the Electron runtime; LightningCSS was not reviewed.

License: **MPL-2.0**, confirmed from the package's own `package.json`.
Not in Source 06's default-rejection classes (GPL/AGPL/SSPL-like,
non-commercial, no-derivatives, ambiguous all-rights-reserved) -- MPL-2.0
is file-level weak-copyleft, distinct from both the permissive set
previously accepted (MIT/Apache-2.0/BSD/ISC/BlueOak-1.0.0) and from
whole-program copyleft. Per the owner/reviewer's explicit disposition:

> **ACCEPT FOR CURRENT BUILD/DEVELOPMENT USE, WITH EXPLICIT RSP-2B
> ADMISSION AND NOTICE/INVENTORY COVERAGE.** Not approval to introduce a
> new dependency -- LightningCSS already exists transitively through the
> currently admitted Vite 8.3.0 dependency.

Rationale: transitively required by the already-admitted Vite build/dev
toolchain; used for development/build-time CSS processing only; its native
binding is not part of the current application runtime/distributable
payload; MPL-2.0 does not require RetroStage Prep as a whole to become
MPL/open source; no modification of LightningCSS is being made. Release/
distribution obligations remain relevant if MPL-covered LightningCSS
material is later shipped as part of a distributable -- **this is not a
claim of final legal clearance**; release-level packaging/license review
remains required by Source 06 at that time.

Full native-binary evidence (package/version/upstream/binary identity/
SHA-256/platform/sandbox boundary) is recorded in
`third-party/NATIVE_WASM_INVENTORY.md` §3, machine-readably in
`third-party/dependency-baseline.json`, and human-readably in
`third-party/THIRD_PARTY_NOTICES.md` §4.

## Second discovery: `@electron-internal/extract-zip`

Continued inspection of the resolved tree for other previously-unreviewed
native/WASM components (per RSP-2B's own discovery rule) found
`@electron-internal/extract-zip` 1.0.5 -- a direct dependency of the
`electron` npm package itself, used only at `pnpm install` time to unzip
the downloaded Electron release archive. License BSD-2-Clause (already an
accepted permissive class per RSP-1A §3); official `electron` GitHub
organization upstream; install-time only, never invoked at dev/build/
runtime. Flagged and separately dispositioned: **accepted**, on the same
reasoning basis (permissive already-accepted license, official upstream,
narrower runtime exposure than LightningCSS). Full evidence in
`third-party/NATIVE_WASM_INVENTORY.md` §4.

No further previously-unreviewed native/WASM component or materially
conditional/rejected license was found in the resolved tree (see the
transitive-license inspection result in the RSP-2B implementation report
for the full command evidence).

## Current shipping boundary

Neither newly-admitted native component (LightningCSS, extract-zip) is
part of the current Electron application runtime or any
packaged/distributable payload -- both are build/install-time-only. This
mirrors Rolldown's already-accepted disposition from RSP-1B. The project
has not yet produced a packaged/distributable build; packaging remains
deferred to a later task.

## RSP-2B-CORR1: native platform scope correction

Independent review (ChatGPT) found that the validator's initial win32-x64
scoping fix, while correctly resolving the false-positive
`UNREVIEWED_NATIVE_COMPONENT` findings for other-OS/other-CPU
`optionalDependencies` variants of Rolldown/LightningCSS, implied a
canonical "RetroStage Prep is Windows-only" product claim in its rationale
comments -- which is not accurate. Per source 05 OD-004, Windows is
strongly aligned with RetroStage Maker, but RetroStage Prep's final
Windows-only vs. cross-platform product support is **not frozen**.

Correction applied: `tools/governance/verify-dependency-baseline.ts` now
exposes `CURRENT_VALIDATION_PLATFORM` (win32-x64) as explicit **validator
enforcement scope only**, distinct from any product-platform commitment,
via a new `classifyLockfilePlatformPackages()` helper that classifies
every cpu:/os:-tagged lockfile package into `currentPlatform` (subject to
native/WASM admission enforcement) or `otherPlatform` (lockfile-declared,
not observed on the current platform -- reported as a non-blocking,
visible `OTHER_PLATFORM_NATIVE_VARIANT_OBSERVED` summary finding rather
than silently dropped or treated as a blocker). See
`third-party/NATIVE_WASM_INVENTORY.md`'s "Native platform scope
(RSP-2B-CORR1)" section for the resulting evidence-boundary wording, and
`tools/governance/verify-dependency-baseline.test.ts` for the added
focused tests, including a live audit that no RSP-2B documentation or
source material asserts a canonical Windows-only product claim.

No dependency, `pnpm-lock.yaml`, or product-scope decision was changed by
this correction -- it is a validator classification/reporting and
documentation-wording correction only.

## Source-alignment note

This discovery is new material evidence that frozen `RSP-SOURCES-V9-FREEZE1`
Source 06's dependency/native record was incomplete with respect to the
actually-resolved Vite dependency tree. Per explicit instruction, this task
does **not** modify `governance/frozen/rsp-1-v9-freeze1/` or
`governance/frozen/rsp-0-v8-freeze1/`, does not reopen or rewrite RSP-1, and
does not create a new source-set revision. The physical truth is recorded
here and in the third-party baseline instead; reconciling it into a frozen
source revision is left as a source-alignment item for a future authorized
source revision.
