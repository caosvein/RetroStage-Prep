# RetroStage Prep — Current Project State

**Document ID:** `02_RSP_CURRENT_PROJECT_STATE`  
**Role:** Current-state snapshot and volatile implementation truth index  
**Project:** RetroStage Prep  
**As of:** 2026-09-12 (updated by RSP-1F final V9 promotion preparation; promotion-gate semantics corrected by RSP-1F-CORR2)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision, prepared for promotion — not yet canonical; lineage: accepted from `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` after independent review PASS and explicit owner acceptance of the alignment basis on 2026-09-12 — acceptance of the alignment basis, not canonical promotion by itself; see
`governance/candidates/source-set-v9-freeze1-promotion-prep/README.md`)  
**State (upon verified promotion of this revision — NOT YET EFFECTIVE):** `RSP-0: CLOSED / PASS / FROZEN` / `RSP-1: CLOSED / PASS` / `RSP-2: AUTHORIZED / NOT YET IMPLEMENTED`  
**Current canonical authority (until verified promotion completes):** `RSP-SOURCES-V8-FREEZE1` — see `SOURCE-SET-IDENTITY.md` "Promotion Rule"  
**Repository:** `PROVEN TO EXIST — see §1`  
**Current milestone (until verified promotion completes):** `RSP-1 — Repository Bootstrap` remains open under `RSP-SOURCES-V8-FREEZE1`; **upon verified promotion**, current milestone becomes `RSP-2 — Dependency Admission and Security Baseline` (roadmap scope defined by Source 01; not yet started/implemented)  
**Closed milestone (upon verified promotion of this revision — NOT YET EFFECTIVE):** `RSP-1 — Repository Bootstrap` (CLOSED / PASS — see §5)

---

## 1. Current Truth

As of this final source-set revision, from real repository evidence (not expectation):

```text
Product concept: DEFINED
Foundational bootstrap: AVAILABLE AS HISTORICAL/PRE-CANONICAL INPUT
Canonical source set: V8-FREEZE1 FROZEN / RSP-0 CLOSED (unchanged, bit-for-bit)
GitHub repository: PROVEN — https://github.com/caosvein/RetroStage-Prep.git
Local repository: PROVEN — clean clone reproduced at HEAD 33e72f00e682e6ef16f4672026bd14f6864af071
Primary branch: main
Package manager: pnpm 12.3.4
Node runtime: v24.21.0 (admitted 24.21.x baseline)
Electron: 44.3.0 (apps/desktop, RSP-1B)
React: 19.3.0 (apps/desktop, RSP-1B)
Vite: 8.3.0 (apps/desktop build/dev, RSP-1B)
Headless contracts package: packages/contracts (@retrostage-prep/contracts), RSP-1C
Installed dependencies: apps/desktop + root tooling only — see Source 06 §RSP-1
Implemented UI: RSP-1B desktop application shell only (Electron main + isolated
  preload + React renderer); no product/domain UI
Implemented translation engine: NONE
Implemented export format: NONE
RetroStage Maker bridge: NOT IMPLEMENTED / NOT AUTHORIZED
Reproducible frozen install / validation / clean-clone desktop launch: PASS
  (RSP-1D FINAL, at 33e72f00e682e6ef16f4672026bd14f6864af071)
```

No source document may be interpreted as proof that product/domain code exists.
This source set records only what RSP-1 physically established: a repository,
toolchain baseline, desktop shell, and one headless contracts package.

---

## 2. Durable Decisions Already Carried Forward

Unchanged from `RSP-SOURCES-V8-FREEZE1` — RSP-1 implemented none of these yet
and contradicted none of them:

- separate RetroStage Prep product,
- separate repository recommended,
- PS1 / PS2-era asset-level aesthetic translation mission, with initial proof concentrated on PS1 and early-PS2 families,
- non-destructive source preservation,
- Prep-owned recipes and prepared outputs,
- RetroStage Maker remains canonical downstream authority,
- generic export must remain possible,
- future prepared-package path,
- Babylon.js 9 preview/animation direction,
- glTF-Transform + glTF Validator + meshoptimizer core direction,
- permissive-commercial dependency preference,
- controlled native/WASM admission,
- asset semantic normalization/preservation authority,
- explicit compressed-glTF intake-vs-cooking distinction,
- cache/derived/scratch/adopted-output lifecycle authority,
- processing-IR/stage/precondition/invalidation authority,
- Prep↔RetroStage TranslationReceipt/double-processing boundary,
- canonical profile-composition references separated from resolved recipe execution,
- baked/preview/downstream execution-domain separation,
- `Library → Translate → Review → Export` creator workflow direction,
- profiles coordinate geometry/texture/material/animation/presentation rather than acting as shader-only presets.

---

## 3. Important Candidate Decisions Not Yet Physical

Unchanged from V8-FREEZE1 — none of these were installed or implemented by RSP-1:

- Color.js,
- Piscina,
- Pica,
- UPNG.js,
- ufbx,
- MikkTSpace,
- node-addon-api,
- xatlas,
- Manifold,
- miniaudio,
- libsamplerate,
- libebur128,
- Electron Forge,
- optional tinyexr/OpenColorIO/DirectXTex paths.

Source 06 defines their admission class; RSP-1 admitted none of them.

---

## 4. Current Risks

Unchanged from V8-FREEZE1 (still forward-looking; RSP-1 has not triggered any of
these):

1. prematurely coding before source authority is aligned,
2. confusing preview effects with actual asset translation,
3. making RetroStage Maker depend on Prep,
4. creating a second canonical RetroStage asset system,
5. over-supporting formats before the core GLB/glTF path is reliable,
6. native/WASM sprawl,
7. licensing assumptions based only on top-level repository licenses,
8. claiming authentic historical-console output without quality evidence,
9. turning the project into a general DCC,
10. losing reproducibility by storing only final files and not recipes/toolchain identity.

None of the above are currently triggered; they remain forward-looking. The
formerly-open `packages/contracts` lockfile-importer gap is **not** a current
risk — see §7, "Resolved Reproducibility Regression", for its history.

---

## 5. Current Required Closure

RSP-1 physical implementation and reproducibility are PASS as of
`33e72f00e682e6ef16f4672026bd14f6864af071`:

- separate repository, primary branch, pnpm/Node baseline — PASS,
- Electron/React desktop shell (RSP-1B) — PASS,
- headless `packages/contracts` boundary (RSP-1C) — PASS,
- test/lint/typecheck/build — PASS (10/10 tests),
- remote backup on GitHub — PASS,
- clean-clone reproducibility (fresh clone, `--frozen-lockfile` install,
  `pnpm validate`, `pnpm dev` desktop launch) — PASS (RSP-1D FINAL).

RSP-1 **formal closure: PREPARED — effective only upon verified promotion of
this exact revision (`RSP-SOURCES-V9-FREEZE1`); NOT YET EFFECTIVE.** The
canonical alignment content RSP-1 closure needs was supplied by the accepted
`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`: Source 07 §7 (below, in this
source) records the real physical commands/validation state, superseding
the frozen placeholder in content only (not in place —
`governance/frozen/rsp-0-v8-freeze1/07_...md` remains unedited and
bit-for-bit preserved). That candidate then passed independent review
(PASS) and received the owner's explicit acceptance on 2026-09-12 as the
RSP-1 alignment basis, authorizing this final V9 promotion preparation —
**that acceptance did not, by itself, make the candidate (or this final
revision) canonical.** Per `SOURCE-SET-IDENTITY.md`'s "Promotion Rule",
`RSP-SOURCES-V9-FREEZE1` becomes current canonical authority, and RSP-1
closure becomes effective, only once this exact revision completes the
full verified promotion gate: independent review PASS → owner acceptance
of the alignment basis → final V9 promotion-prep → exact promotion-prep
review PASS → authorized frozen copy → strict `pnpm validate` PASS →
owner-authorized commit → post-commit validation PASS → verified push.
Until that gate completes, `RSP-SOURCES-V8-FREEZE1` remains current
canonical authority and RSP-1 remains open. `33e72f00e682e6ef16f4672026bd14f6864af071`
remains the RSP-1 physical-implementation/reproducibility evidence
baseline; no later promotion commit is invented or asserted here. The
finalized revision prepared to carry this closure is
`RSP-SOURCES-V9-FREEZE1`; its mechanical archival copy into
`governance/frozen/rsp-1-v9-freeze1/`, the strict `pnpm validate` re-run
against that frozen copy, the owner-authorized commit, post-commit
validation, and verified push are all part of that same promotion gate —
not a separate "repository-hygiene" step and not merely mechanical.

Upon verified promotion, RSP-2 — Dependency Admission and Security Baseline
becomes the authorized current/next milestone: its roadmap scope is
defined by Source 01; it has not yet started or been implemented, and no
RSP-2 implementation task is authorized by this source, before or after
promotion.

---

## 6. Repository State Rule

Repository evidence as of `33e72f00e682e6ef16f4672026bd14f6864af071`:

```text
repository:      https://github.com/caosvein/RetroStage-Prep.git
branch:          main
commit:          33e72f00e682e6ef16f4672026bd14f6864af071
remote:          origin (pushed)
clean/dirty:     clean at that commit (reproduced via independent clean clone)
package manager: pnpm 12.3.4
node runtime:    v24.21.0
installed baseline: root tooling (typescript, eslint, typescript-eslint,
  @types/node) + apps/desktop (electron, react, react-dom, vite,
  @vitejs/plugin-react, @types/react, @types/react-dom) + packages/contracts
  (zero dependencies)
validation result: pnpm run validate PASS (verify:frozen, typecheck, lint,
  test 10/10, build), reproduced from a clean clone
active milestone:  RSP-1 — Repository Bootstrap (still open under
  RSP-SOURCES-V8-FREEZE1, current canonical authority); upon verified
  promotion of RSP-SOURCES-V9-FREEZE1, becomes RSP-2 — Dependency
  Admission and Security Baseline (authorized, not yet started/
  implemented; scope defined by Source 01)
closed milestone:  RSP-1 — Repository Bootstrap (CLOSED / PASS effective
  only upon verified promotion of RSP-SOURCES-V9-FREEZE1 — NOT YET
  EFFECTIVE: physical criteria PASS, alignment basis accepted, independent
  review PASS, owner acceptance 2026-09-12 of the alignment basis)
known blockers:    none physical/implementation; full verified promotion
  gate (frozen copy into governance/frozen/rsp-1-v9-freeze1/, strict
  pnpm validate PASS, owner-authorized commit, post-commit validation,
  verified push) is prepared but not executed (RSP-1F/RSP-1F-CORR2) and
  requires explicit Git authorization — this IS the closure-authority
  gate, not mere repository hygiene
```

Current-source statements must never substitute for repository inspection.
This snapshot is itself derived from real command output, recorded directly
in Source 07 §7 of this final revision and in local working-tree evidence notes
(`docs/repository/RSP-1_PHYSICAL_COMMANDS.md` and
`docs/repository/RSP-1_CLOSURE.md`) that are untracked and not yet part of
the pushed baseline repository at `33e72f00e682e6ef16f4672026bd14f6864af071`,
not from expectation.

---

## 7. Resolved Reproducibility Regression (historical evidence, added by RSP-1E-CORR1)

This is history, not a current risk or open blocker.

During RSP-1D, a real defect was found: a workspace member with zero
declared dependencies (`packages/contracts`) could be silently unregistered
in `pnpm-lock.yaml` (a missing `importers` entry) without any local
`pnpm install` or `pnpm validate` run detecting it — only a
`--frozen-lockfile` install from a clean clone caught it
(`ERR_PNPM_PACKAGE_MANAGER_NO_IMPORTER`).

It was repaired by commit `33e72f00e682e6ef16f4672026bd14f6864af071`
(RSP-1D-CORR1, via `pnpm install --lockfile-only --fix-lockfile`, a narrow
2-line lockfile addition). It was then re-proven fixed twice over: once in
the RSP-1D-CORR1 dev-repo re-check, and again from an independent fresh
clean clone in RSP-1D FINAL, where `pnpm install --frozen-lockfile`,
`pnpm validate`, and a real `pnpm dev` Electron-window launch all PASSED at
that same commit.

This item is retained here only as reproducibility-regression evidence (a
lesson that an unchanged `pnpm-lock.yaml` byte-for-byte is not, by itself,
sufficient proof that no workspace-member registration is missing). It is
not an open item and does not affect the PASS status recorded in §1 and §5.
