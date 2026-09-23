# RetroStage Prep — Current Project State

**Document ID:** `02_RSP_CURRENT_PROJECT_STATE`  
**Role:** Current-state snapshot and volatile implementation truth index  
**Project:** RetroStage Prep  
**As of:** 2026-09-23 (rewritten by the `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`
source-alignment task; supersedes in content, not in place, the V9 snapshot
frozen at `governance/frozen/rsp-1-v9-freeze1/02_RSP_CURRENT_PROJECT_STATE.md`,
which remains byte-identical and untouched; identity finalized and
promotion-state language corrected 2026-09-23 by final V10 promotion
preparation)  
**Source-set revision:** `RSP-SOURCES-V10-FREEZE1` (final accepted revision,
prepared for promotion — not yet canonical; current canonical authority
remains `RSP-SOURCES-V9-FREEZE1` until verified promotion of this revision
completes; see this folder's `README.md`)  
**State:** `RSP-0: CLOSED / PASS / FROZEN` · `RSP-1: CLOSED / PASS / PUSHED` ·
`RSP-2: CLOSED / PASS / PUSHED` · `RSP-3: CLOSED / PASS / PUSHED` ·
`RSP-4: CLOSED / PASS / PUSHED` · `RSP-5: CLOSED / PASS / PUSHED` ·
`RSP-6: NOT YET AUTHORIZED`  
**State (upon verified promotion of this revision — NOT YET EFFECTIVE):**
`RSP-0`–`RSP-5` unchanged (already closed under V9, carried forward) ·
`RSP-6: AUTHORIZED / NOT YET IMPLEMENTED`  
**Current canonical source-set authority (until verified promotion completes):** `RSP-SOURCES-V9-FREEZE1`
(`governance/frozen/rsp-1-v9-freeze1/`; promotion to V9 was verified pushed —
see AGENTS.md §1 — and remains unaffected by this promotion-prep revision)  
**Current milestone:** the RSP-6/RSP-7 canonical source-alignment task that
produced this revision (change-control work, not RSP-6 implementation).
**Upon verified promotion**, RSP-6 implementation becomes authorized (still
not implemented) — see Source 08 §13-§17.  
**Repository:** `PROVEN TO EXIST AND ADVANCED THROUGH RSP-5 — see §1`

---

## 1. Current Truth

As of this candidate revision, from real repository evidence (not expectation):

```text
Product concept: DEFINED
Canonical source set: RSP-SOURCES-V9-FREEZE1, CANONICAL (verified-push promotion
  gate completed; frozen at governance/frozen/rsp-1-v9-freeze1/, unaffected
  by this candidate)
GitHub repository: PROVEN — https://github.com/caosvein/RetroStage-Prep.git
Branch: main
Remote-converged HEAD (this candidate's baseline): 1c10176da18de33f4bf485e0696ddcec5ab0f83e
  (independently confirmed: local HEAD == origin/main at candidate-authoring time)
Package manager: pnpm 12.3.4
Node runtime: v24.21.0 (admitted 24.21.x baseline)
RSP-0 — Canonical Source Foundation: CLOSED / PASS / FROZEN (RSP-SOURCES-V8-FREEZE1)
RSP-1 — Repository Bootstrap: CLOSED / PASS / PUSHED (V9 promotion-gate verified)
RSP-2 — Dependency Admission and Security Baseline: CLOSED / PASS / PUSHED
RSP-3 — Prep Canonical Data Foundation: CLOSED / PASS / PUSHED
RSP-4 — Source Identity and Non-Destructive Recipe Foundation: CLOSED / PASS / PUSHED
RSP-5 — GLB/glTF Intake, Inspection, and Minimal Source Preview: CLOSED / PASS / PUSHED
RSP-6 — Static Geometry Translation: NOT YET AUTHORIZED — no RSP-6 scope,
  package, or implementation exists in the repository
RSP-7 — Texture and Color Translation: NOT YET AUTHORIZED — no RSP-7 scope,
  package, or implementation exists in the repository
Implemented translation engine: NONE (RSP-5 delivered intake/inspection/preview
  only; no geometry, texture, color, or material translation exists)
Implemented export format: NONE
RetroStage Maker bridge: NOT IMPLEMENTED / NOT AUTHORIZED
current_implementation_task (repository evidence): none
```

No source document may be interpreted as proof that RSP-6/RSP-7 product/domain
code exists. This candidate is itself change-control/source-alignment work; it
does not open, start, or authorize RSP-6 or RSP-7 implementation (Source 08
§13; AGENTS.md §2).

---

## 2. RSP-2 Through RSP-5 — Physical Implementation Summary

Full evidence for each of these closed milestones is recorded in
`/AGENTS.md` §2, `/PROJECT-STATE.md`, and the `docs/architecture/`,
`docs/security/`, and `docs/dependency-admission/` records each milestone
produced; it is not duplicated here. This section records only the
current-state facts this source is responsible for indexing.

- **RSP-2 — Dependency Admission and Security Baseline:** `CLOSED / PASS /
  PUSHED`. Sub-milestones RSP-2A (Electron security boundary), RSP-2B
  (dependency/native admission baseline), RSP-2C (untrusted-input boundary),
  RSP-2D (bounded worker foundation), RSP-2E (asset-semantics/preservation
  baseline), RSP-2F (cache/invalidation/workspace-storage baseline) are all
  closed. Babylon.js remains **not** physically admitted (still a
  source-level candidate only, Source 06 §20) — RSP-2 did not change that.
  CSP hardening for the Electron boundary is explicitly deferred as
  non-blocking (Source 14 §2 says "evaluate and prefer," not "implement");
  this is not an open RSP-2 item.
- **RSP-3 — Prep Canonical Data Foundation:** `CLOSED / PASS / PUSHED`.
  `packages/project-domain` owns the canonical `PrepProject` aggregate
  (`SourceAssetRecord`/`SourceResourceGraph`, `Recipe`, `Variant`,
  `ProjectDiagnostic`, `ProvenanceRecord`, `PreparedOutputManifest`) with
  deterministic serialization, schema versioning, and round-trip
  parsing/validation. `packages/contracts` owns the shared opaque canonical
  ID domains. Implementation commit `79b846460946f50962abd740aa3d0d5ac7711eb4`.
- **RSP-4 — Source Identity and Non-Destructive Recipe Foundation:**
  `CLOSED / PASS / PUSHED`. `packages/translation-core` owns source
  resource-graph hashing, logical content-selection identity, recipe
  identity, immutable source/reference (freshness/relink-candidate) policy,
  and operation classification. `packages/processing-ir` owns deterministic
  processing stages, the precondition model, capability resolution,
  invalidation tags, technical-repair insertion, toolchain identity, and
  logical output identity, and resolves `AssetTranslationPlan`/
  `PreviewPlan`/`DownstreamSuggestionSet`. Implementation commit
  `21ec98a77462e62efff6a4c89ebbdf671f1341ec`.
- **RSP-5 — GLB/glTF Intake, Inspection, and Minimal Source Preview:**
  `CLOSED / PASS / PUSHED`. `packages/inspection` owns GLB/glTF structural
  inspection (scene graph, mesh/material/texture/skin/animation inventories,
  multi-dimensional resource budget estimation). `packages/intake` owns
  source identity/immutability and the large-source admission job pipeline
  (ancestor/skin/joint/skeleton-preserving subset extraction, the GLB
  multi-buffer consolidation fix). `packages/preview-babylon` owns the
  Babylon.js preview viewport and `DEFAULT_PREVIEW_RESOURCE_BUDGET`
  (`maxTriangleCount` raised to 3,000,000 on real 2.76M-triangle benchmark
  evidence). `apps/desktop/src/main/preload.cts` exposes exactly one named,
  typed capability (`window.retrostagePrep`); no raw `ipcRenderer` is
  exposed. Implementation commit `8d7afa36d13ccc79689e72029021b1e20113f68f`
  plus scope-review correction `a27b799a4394c0fa24bad38c7785ce617c9bf525`.
  Final validation: 765/765 tests PASS, remote convergence PASS
  (`HEAD == origin/main`), a live Electron check against a real
  ~87 MB / 2,761,097-triangle production source PASSED.

RSP-3's own carry-forward alignment (Recipe/`PrepProject` JSON shape) and
RSP-4's carry-forward alignment (derived-identity format/material decisions)
were both already absorbed into the accepted V9 canonical text; neither
creates an open contradiction for this candidate.

---

## 3. Current Source-Alignment Task (this candidate)

`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` is the source-alignment /
pre-implementation task AGENTS.md §2 (RSP-6 entry) requires before any RSP-6
implementation task may be authorized. Its scope:

- align the canonical source set with what RSP-5 and subsequent research
  (`RSP6_RSP7_GITHUB_DEEP_SCAN_RESEARCH.md`, the private research package
  `RSP6_RSP7_V10_SOURCE_ALIGNMENT_PACKAGE_V2`) have established about
  geometry- and texture/color-translation scope for RSP-6/RSP-7;
- carry the frozen V9 canonical Sources 00-19 forward with the minimum
  necessary changes (Sources 01, 02 [this source], 05, 08, 09, 11, 15, 18);
- author the RSP-6 boundary that becomes valid once RSP-6 is separately
  authorized, and the RSP-7 forward boundary RSP-6 prepares for without
  implementing early (Source 08 §14-§17);
- leave `governance/frozen/rsp-1-v9-freeze1/` untouched and V9 canonical
  throughout.

This is change-control work. It does not implement geometry translation,
texture/color translation, or any other RSP-6/RSP-7 product code, and it
does not admit any new dependency (Source 06 remains unchanged; see Source
05 PD-051 through PD-057 for the specific decisions this task added).

---

## 4. Durable Decisions Carried Forward (unchanged since V8/V9)

Unchanged from `RSP-SOURCES-V9-FREEZE1` — this candidate implemented none of
these and contradicted none of them:

- separate RetroStage Prep product,
- separate repository (proven, RSP-1),
- PS1 / PS2-era asset-level aesthetic translation mission, with initial proof
  concentrated on PS1 and early-PS2 families,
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
- canonical profile-composition references separated from resolved recipe
  execution,
- baked/preview/downstream execution-domain separation,
- `Library → Translate → Review → Export` creator workflow direction,
- profiles coordinate geometry/texture/material/animation/presentation
  rather than acting as shader-only presets,
- meshoptimizer as the core geometry-translation technical direction/
  candidate (existing since V8/V9; V10 newly sharpens this into an explicit
  meshoptimizer-first policy — exhaust the current meshoptimizer capability
  surface before proposing a second production simplifier — see Source 05
  PD-057),
- prepared texture bake distinct from appearance-transfer bake (reinforced —
  see Source 05 PD-052, Source 11 §35, Source 18 §30),
- appearance transfer remains `DEFERRED / EXPLICITLY TRACKED` with an
  evidence-based promotion criterion (reinforced — see Source 11 §26).

---

## 5. Important Candidate Decisions Not Yet Physical

Unchanged from V9-FREEZE1 — none of these are installed or implemented by
this candidate or by any milestone through RSP-5:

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
- optional tinyexr/OpenColorIO/DirectXTex paths,
- `image-q` (`ibezkrovnyi/image-quantization`) — new RSP-7 research candidate
  identified by the GitHub deep-scan addendum; recorded in Source 09 §4 as a
  candidate technical need requiring future Source 06 admission, not
  installed or adopted here.

Source 06 defines their admission class; this candidate admitted none of
them, per §16 of the alignment task prompt.

---

## 6. Current Risks

Unchanged in substance from V9-FREEZE1, restated for the RSP-6/RSP-7
horizon:

1. RSP-6/RSP-7 collapsing into "decimate mesh + shrink texture + pixelate"
   instead of deliberate information-budget translation — this is the
   reason this candidate exists (Source 08 §14).
2. confusing preview effects with actual asset translation (Source 19 §15
   already governs this; reinforced by Source 01's V10 alignment notes).
3. making RetroStage Maker depend on Prep.
4. creating a second canonical RetroStage asset system.
5. over-supporting formats before the core GLB/glTF path is reliable.
6. native/WASM sprawl — specifically, admitting a second production mesh
   simplifier before meshoptimizer's existing capability surface is shown
   insufficient (Source 05 PD-057), or admitting a new palette/quantization
   dependency before the existing UPNG.js/Color.js/Pica candidates are shown
   insufficient (governed by Source 06's dependency-admission contract and
   the Source 09 §4A research/admission boundary — not a new product
   decision).
7. licensing assumptions based only on top-level repository licenses —
   specifically for the two proprietary research inputs this candidate's own
   research package supplied (Pixel8r, PSX Retro Tools); see §9 below and
   Source 09 §4A.
8. claiming authentic historical-console output without quality evidence.
9. turning the project into a general DCC.
10. losing reproducibility by storing only final files and not
    recipes/toolchain identity.
11. RSP-6 candidate ladders or RSP-7 candidate ladders being mistaken for, or
    silently becoming, a shadow aesthetic-profile system ahead of RSP-10
    (Source 05 PD-051; Source 11 §30).

None of the above are currently triggered; they remain forward-looking risks
this candidate's Source 05/08/11 changes are designed to guard against before
RSP-6 implementation is authorized.

---

## 7. Research Package Handling (this candidate)

Two research packages were supplied for this task and are treated strictly
as research/reference input, never as dependency admission or repository
source code:

- `RSP6_RSP7_V10_SOURCE_ALIGNMENT_PACKAGE_V2` (private): contains the task
  prompt, a research reference matrix, prior aesthetic-ideas discussion
  notes, and two proprietary third-party research artifacts — Pixel8r 2.72
  (`.sbsar`) and PSX Retro Tools for Blender v1.6.2 (`.zip`). Neither
  proprietary artifact was decompiled, reverse-engineered, embedded, or
  copied into the repository; only their public/observable feature
  descriptions were used as research input (see Source 09 §4A for the
  recorded licensing status of each).
- `RSP6_RSP7_GITHUB_DEEP_SCAN_RESEARCH.md` (public GitHub sweep, 2026-09-22):
  a broad survey of mesh-simplification, UV-seam-preservation,
  texel-density, palette-quantization, dithering, historical PS1/PS2
  texture-tooling, and appearance-transfer/bake reference projects. Findings
  are recorded as research references in Source 09 §4/§4A; none were
  admitted as dependencies (Source 05 PD-054, PD-057).

Neither package carries canonical authority. Both are recorded, per §16-§17
of the alignment task prompt, purely as research evidence behind the
decisions in Sources 05, 09, and 11.

---

## 8. Repository State Rule

Repository evidence as of this candidate's baseline
(`1c10176da18de33f4bf485e0696ddcec5ab0f83e`):

```text
repository:      https://github.com/caosvein/RetroStage-Prep.git
branch:          main
commit:          1c10176da18de33f4bf485e0696ddcec5ab0f83e
remote:          origin (HEAD == origin/main, independently confirmed)
clean/dirty:     working tree carries only pre-existing untracked
                 housekeeping (see PROJECT-STATE.md non_blocking_housekeeping)
                 plus this candidate's own new, untracked
                 governance/candidates/source-set-v10-rsp6-7-alignment-candidate/
                 directory; no tracked file was modified
package manager: pnpm 12.3.4
node runtime:    v24.21.0
validation:      RSP-5's own validated baseline (765/765 tests, build,
                 frozen-V9 verification, post-commit validation, remote
                 convergence) all PASS at this commit; this candidate does
                 not re-run product build/test suites because it changes no
                 product code (see Source 07 candidate-authoring validation
                 scope and this candidate's own
                 RSP-6-7-ALIGNMENT-MECHANICAL-VALIDATION.md)
active milestone:  RSP-6/RSP-7 source-alignment task (produced this
                   revision); RSP-6 implementation itself remains NOT YET
                   AUTHORIZED under current canonical authority
                   (RSP-SOURCES-V9-FREEZE1) — becomes AUTHORIZED / NOT YET
                   IMPLEMENTED only upon verified promotion of this
                   revision (RSP-SOURCES-V10-FREEZE1)
known blockers:    none — see this revision's own
                   RSP-6-7-ALIGNMENT-CHANGELOG.md "Contradiction Check"
```

Current-source statements must never substitute for repository inspection.
This snapshot is derived from `/PROJECT-STATE.md`, `/AGENTS.md`, and direct
`git`/`pnpm` command evidence gathered at candidate-authoring time, not from
expectation.
