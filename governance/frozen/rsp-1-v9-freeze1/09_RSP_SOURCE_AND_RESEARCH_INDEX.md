# RetroStage Prep — Source and Research Index

**Document ID:** `09_RSP_SOURCE_AND_RESEARCH_INDEX`  
**Role:** Canonical source map, historical-input index, research boundary, and terminology index  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10 (§§1-7 and the V1-V8 revision-history entries in
§8 are unchanged from V8-FREEZE1; the V9 entry in §8 and the note in §9 were
added 2026-09-11 by the V9 RSP-1-alignment candidate, corrected 2026-09-12 by
RSP-1E-CORR2, corrected again 2026-09-12 by RSP-1E-CORR3, and finalized
2026-09-12 by RSP-1F promotion preparation)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision;
lineage: accepted from `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` after
independent review PASS and explicit owner acceptance on 2026-09-12)  
**State:** `ACTIVE INDEX`

---

## 1. Canonical Sources

| Source | Authority |
|---|---|
| 00 | Product charter and invariants |
| 01 | Roadmap/gates/milestones |
| 02 | Current project/repository state |
| 03 | Architecture/package ownership |
| 04 | Engineering/review workflow |
| 05 | Durable decisions/deferred/open scope |
| 06 | Dependencies/licenses/native/WASM |
| 07 | Exact repository commands/validation |
| 08 | Active milestone |
| 09 | Source/research/historical index |
| 10 | Canonical Prep data and recipe semantics |
| 11 | Aesthetic profiles and quality |
| 12 | Workspace/UI/creator flow |
| 13 | Export/package/RetroStage interchange |
| 14 | Security/privacy/untrusted inputs |
| 15 | Comprehensive feature inventory/scope matrix |
| 16 | Asset semantics/normalization/preservation |
| 17 | Cache/derived/source-storage lifecycle |
| 18 | Processing IR/stage/order/capability resolution |
| 19 | Prep↔RetroStage aesthetic handoff/parity/double-processing prevention |

---

## 2. Pre-Canonical Historical Input

The earlier file:

`RETROSTAGE-PREP-PROJECT-BOOTSTRAP.md`

is preserved as historical/pre-canonical design input.

It established important direction including:

- product mission,
- non-destructive translation,
- dependency candidates,
- package direction,
- development stages,
- repository separation.

After Source 00–19 adoption, the bootstrap is no longer the highest authority where a canonical source defines the same subject more precisely.

Do not delete it; use it to trace original intent.

---

## 3. RetroStage Maker Sources

RetroStage Maker project sources are external governing context only where the Prep–RSM boundary is relevant.

RetroStage Prep must not copy volatile RetroStage Maker implementation status into its own durable contracts.

When future interchange work begins, use the then-current RetroStage Maker sources/repository, not old assumptions.

---

## 4. External Research Categories

Research used to shape the source foundation includes:

### 3D processing
- Babylon.js,
- Babylon.js 9 animation retargeting (`AnimatorAvatar` / retargeting options),
- glTF-Transform,
- Khronos glTF Validator,
- meshoptimizer,
- ufbx,
- MikkTSpace,
- xatlas,
- Manifold,
- Assimp.

### image/color
- Pica,
- UPNG.js,
- Color.js,
- optional tinyexr/OpenColorIO/DirectXTex,
- PSX-style shader/reference repositories.

### execution/infrastructure
- Piscina,
- node-addon-api,
- Electron Forge,
- fflate,
- file-type,
- Zod.

### audio
- miniaudio,
- libsamplerate,
- libebur128.

### license/provenance
- SPDX identifiers/expressions and provenance practices.

External research does not itself become product authority.

Source 05/06 records admitted decisions.

---

## 5. Research Evidence Rule

When an external library is actually admitted:

- record the exact upstream,
- record exact version/commit,
- preserve relevant license evidence,
- record package/binary identity,
- avoid relying on remembered summaries.

Research from 2026-09-10 is not a permanent substitute for release-time verification.

---

## 6. Terminology

### Source
Original external content supplied to Prep.

### Prepared Output
A translated/normalized downstream asset produced by Prep.

### Variant
A prepared interpretation of a source under a recipe/profile.

### Recipe
Ordered canonical description of requested translation operations.

### Hardware Constraint
Versioned hardware-inspired constraint policy that may participate in profile composition.

### Aesthetic Profile
Versioned visual-style policy that participates in profile composition and resolves into recipe intent.

### Genre / Art-Direction Policy
Optional versioned genre/art-direction policy that may participate in profile composition.

### Creator-Facing Preset
A usability-level combination that may select compatible hardware-constraint, aesthetic-profile, genre-policy, asset-class, and override defaults.

A preset is not automatically one canonical profile object.

### Translation
Asset-level preparation toward a chosen aesthetic target.

### Preview
Derived visualization; not automatically baked output.

### Provenance
Operational source/license/acquisition/evidence metadata.

### Prepared Package
Versioned transport package for prepared content and metadata.

### RetroStage Bridge
Future interoperability adapter between Prep output and RetroStage Maker intake.

### Canonical Prep Data
Persisted data whose meaning is owned by RetroStage Prep.

### RetroStage Canonical Data
Persisted data owned by RetroStage Maker; Prep does not create it directly.

---

## 7. “PS1 / PS2” Interpretation

In product sources, terms such as:

- PS1,
- PSX,
- early-PS2,
- survival-horror,
- atmospheric,

refer to aesthetic/production targets.

They must not be read as claims that every output reproduces exact original hardware behavior.

Historical-accuracy marketing wording remains an open decision.


---

## 8. Source-Set Revision History

### `RSP-SOURCES-V1`
Initial proposed canonical Sources 00–15.

Independent review identified blocking gaps around:

- asset semantics/preservation,
- multi-resource source identity,
- cache/derived lifecycle,
- compressed glTF intake,
- roadmap worker/preview ordering,
- deferred appearance transfer,
- undo/redo/supportability/storage open decisions.

### `RSP-SOURCES-V2-CORR1`
Corrected source set.

Adds:

- Source 16,
- Source 17,
- source-graph identity,
- compressed intake-vs-cooking distinction,
- roadmap corrections,
- expanded feature/open-decision inventory.

Status remains RSP-0 active until independent re-review and owner acceptance.

The prior V1 physical files are preserved under:

`historical/source-set-v1-pre-corr1/`


---

## 9. Supporting Source-Set Artifacts

These are not numbered canonical authorities, but are part of the governed source package:

- `SOURCE-SET-IDENTITY.md` — revision and canonical source digest.
- `SOURCE-MANIFEST.tsv` — distributed-file hashes/sizes/roles.
- `RSP_CANONICAL_SOURCES_MASTER_BUNDLE.md` — single-file reading copy.
- `RSP-0-CORR1-CHANGELOG.md` — first independent-review correction record.
- `RSP-0-CORR2-CHANGELOG.md` — second narrow architecture/aesthetic correction record.
- `RSP-0-FINAL-ALIGNMENT-CHANGELOG.md` — V4 semantic cleanup/freeze-candidate record.
- `RSP-0-MASKED-MOTION-ALIGNMENT-CHANGELOG.md` — V5 masked-texture/motion-readiness alignment record.
- `RSP-0-MOTION-HANDOFF-HARDENING-CHANGELOG.md` — V6 motion-handoff hardening record.
- `RSP-0-FINAL-FREEZE-CLEANUP-CHANGELOG.md` — V7 final freeze-cleanup record.
- `RSP-0-FREEZE1-CLOSURE-REPORT.md` — RSP-0 independent-review/owner-acceptance closure record.
- `RSP-1-FREEZE1-CLOSURE-REPORT.md` — RSP-1 independent-review/owner-acceptance closure record (added by RSP-1F).
- `RSP-0-CORR1-MECHANICAL-VALIDATION.md` — V2 mechanical post-CORR1 checks.
- `RSP-0-CORR2-MECHANICAL-VALIDATION.md` — V3 mechanical post-CORR2 checks.
- `RSP-0-FINAL-ALIGNMENT-MECHANICAL-VALIDATION.md` — V4 freeze-candidate mechanical checks.
- `RSP-0-MASKED-MOTION-MECHANICAL-VALIDATION.md` — V5 masked-texture/motion-readiness mechanical checks.
- `RSP-0-MOTION-HANDOFF-HARDENING-MECHANICAL-VALIDATION.md` — V6 motion-handoff hardening mechanical checks.
- `RSP-0-FINAL-FREEZE-CLEANUP-MECHANICAL-VALIDATION.md` — V7 final freeze-cleanup mechanical checks.
- `README.md` — pack entrypoint.
- `historical/` — inside the **frozen V8 pack**
  (`governance/frozen/rsp-0-v8-freeze1/historical/`), preserving
  pre-canonical and V1-V7 source-set history. This V9 candidate directory
  does **not** duplicate that tree; V9's own predecessor (the full
  V8-FREEZE1 pack itself) is preserved unchanged at
  `governance/frozen/rsp-0-v8-freeze1/` (see `SOURCE-SET-IDENTITY.md`).
- `RSP-1E-CHANGELOG.md` — RSP-1E/RSP-1E-CORR1/RSP-1E-CORR2 candidate change
  record. V9-candidate-specific; has no V8/`RSP-0-*` counterpart.
- `RSP-1E-MECHANICAL-VALIDATION.md` — RSP-1E/RSP-1E-CORR1/RSP-1E-CORR2
  candidate mechanical validation. V9-candidate-specific; has no
  V8/`RSP-0-*` counterpart.

**Note (added 2026-09-11 by the V9 RSP-1-alignment candidate; corrected
2026-09-12 by RSP-1E-CORR2):** the two `RSP-1E-*` files above exist only in
this V9 candidate. This candidate's own historical continuity is the
preserved, unchanged V8-FREEZE1 pack itself, not a duplicated `historical/`
subdirectory inside this candidate directory.

Supporting files do not override the numbered source responsible for a subject.


### `RSP-SOURCES-V3-CORR2`
Narrow second correction after independent architecture/aesthetic review.

Adds:

- Source 18 processing IR/stage/order contract,
- Source 19 Prep↔RetroStage aesthetic handoff/parity contract,
- TranslationReceipt/BakedDimensionLedger direction,
- product-specific profile identities,
- double-processing prevention,
- screen-space/information-budget aesthetic calibration,
- hardware-constraint vs aesthetic-profile vs genre-policy distinction.

V2-CORR1 physical files are preserved under:

`historical/source-set-v2-corr1/`

RSP-0 remains active until independent re-review and owner acceptance.


### `RSP-SOURCES-V4-FINAL-ALIGNMENT-CANDIDATE`
Final semantic alignment candidate after V3 independent re-review.

No new numbered source authority was added.

Alignments:

- profile composition resolves once into resolved recipe,
- `AssetTranslationPlan` no longer re-resolves profile semantics,
- baked/preview/downstream domains are separated,
- `translation-core` vs `processing-ir` ownership is de-overlapped,
- final encoded artifact receives post-encode validation,
- Gate-B profile calibration timing is aligned with the feature matrix,
- creator-facing `PS1 Survival Horror` terminology is clarified as a combined preset direction using distinct semantic layers,
- broader PS2 scope is aligned at charter level,
- source-container vs logical multi-content semantics are explicit.

V3-CORR2 physical files are preserved under:

`historical/source-set-v3-corr2/`

RSP-0 remains active until one final independent freeze review and owner acceptance.


### `RSP-SOURCES-V5-MASKED-MOTION-READINESS-CANDIDATE`
Targeted feature-contract alignment after the V4 freeze review.

No new numbered source authority was added.

Adds/aligns:

- bounded masked texture operations and bake semantics,
- deterministic mask descriptors/resampling,
- multi-clip locomotion/motion-set preparation,
- MotionReadinessManifest direction,
- retarget readiness vs preview vs bake distinction,
- Babylon 9 retarget preparation assumptions,
- target-skeleton identity binding,
- animation export relationship with GLB/glTF and package metadata,
- V4 stale source-text cleanup.

V4 physical source files are preserved under:

`historical/source-set-v4-final-alignment/`

RSP-0 remains active until independent V5 freeze review and owner acceptance.


### `RSP-SOURCES-V6-MOTION-HANDOFF-HARDENED-CANDIDATE`
Narrow hardening of the V5 motion-readiness design.

No new numbered authority was added.

Clarifies:

- three explicit motion delivery modes,
- role suggestion vs confirmed semantic assignment,
- vendor/filename independence,
- clean-motion validation criteria,
- RSM-specific target-bake gating,
- motion container vs semantic manifest separation,
- exact responsibility split between animation/export/processing/preview packages.

V5 physical source files are preserved under:

`historical/source-set-v5-masked-motion-readiness/`

RSP-0 remains open until independent V6 freeze review and owner acceptance.


### `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`
Final narrow cleanup after the independent V6 freeze review.

No new numbered source authority or feature family was added.

Resolves:

- invalid Source 25 authority reference in Source 13,
- canonical retarget-state enum alignment,
- MotionSet delivery/physical-target homogeneity,
- imported mask source identity/hashing,
- duplicate Source 15 authority-table row,
- stale `TranslationPlan` naming,
- Profile/Preset glossary ambiguity,
- current-state mission/history/currentness drift.

V6 physical source files are preserved under:

`historical/source-set-v6-motion-handoff-hardened/`

RSP-0 remains open until one independent V7 freeze verification and owner acceptance.


### `RSP-SOURCES-V8-FREEZE1`
First frozen/closed source-foundation revision.

Basis:

- V7 final-freeze cleanup,
- independent V7 freeze verification PASS,
- no new P0/P1 blocker,
- owner acceptance on 2026-09-10.

Status:

```text
RSP-0 CLOSED / PASS / FROZEN
RSP-1 REPOSITORY BOOTSTRAP AUTHORIZED
```

V7 physical source files are preserved under:

`historical/source-set-v7-final-freeze-cleanup-candidate/`

Freeze does not mean future implementation milestones can never align sources.

It means the source foundation is stable enough to stop reopening RSP-0.


### `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`

First candidate revision produced **after** the V8-FREEZE1/RSP-0 freeze,
during RSP-1 (not RSP-0). Unlike V1-V8 (which corrected the pre-repository
source foundation before anything physical existed), this candidate aligns
the frozen source foundation with real repository evidence established by
RSP-1B/1C/1D/1D-CORR1.

No numbered source authority was added or removed. Updates, each narrowly
scoped to physical-truth material only (product semantics, roadmap order,
architecture intent, and UI/processing/product contracts are unchanged):

- Source 02 — rewritten current-state snapshot from real repository evidence
  (repository, branch, commit, toolchain, packages, validation, closure
  status),
- Source 03 — additive physical-topology note (§3.1): `apps/desktop` and
  `packages/contracts` are physically established; every other candidate
  package remains uncreated; `docs/dependency-admission/` is physically
  established; non-package directory status is recorded by Source 03 §3.1;
  no change to ownership boundaries,
- Source 06 — additive physical-admission section (§20): exact admitted
  `apps/desktop`/`packages/contracts` dependency versions/licenses and the
  already-reviewed Electron/Rolldown native-runtime evidence; no change to
  the candidate dependency matrix or policy,
- Source 07 — §7's pre-repository placeholder replaced with the real
  physical repository-commands values it always anticipated; §§1-6, 8-17
  (forward-looking validation policy for later milestones) unchanged,
- Source 08 — added RSP-1's own objective/outputs/allowed-forbidden-work/
  closure-criteria/RSP-2-handoff sections and an RSP-1 Closure Record,
  mirroring the existing RSP-0 pattern; also restructured (RSP-1E-CORR1) so
  the pre-existing RSP-0 §§1-6 and RSP-0 Closure Record are unambiguously
  labeled historical/closed rather than read as current-milestone sections;
  records `RSP-1 physical implementation/validation criteria: PASS`,
  `RSP-1 canonical alignment content: COMPLETE IN THIS CANDIDATE`, and
  `RSP-1 formal closure: PENDING INDEPENDENT REVIEW AND OWNER ACCEPTANCE`
  (RSP-1E-CORR1 removed the earlier "BLOCKED ONLY BY SOURCE-07 ALIGNMENT"
  phrasing, since this candidate itself now supplies that alignment
  content — formal closure was never blocked by a missing source, only by
  this candidate's own not-yet-canonical status),
- Source 09 (this source) — this revision-history entry and the §9 note
  below.

Sources 00, 01, 04, 05, 10-19 are byte-identical to `RSP-SOURCES-V8-FREEZE1`
— no concrete contradiction required altering them.

V8-FREEZE1 physical source files are preserved unchanged, in place, under
their own frozen location:

`governance/frozen/rsp-0-v8-freeze1/`

(not copied into a `historical/` folder under this candidate — V8-FREEZE1 is
still the accepted canonical set; this candidate is additive and pending
review, per `governance/candidates/source-set-v9-rsp1-alignment-candidate/README.md`.)

Status:

```text
RSP-0 CLOSED / PASS / FROZEN (unaffected)
RSP-1 PHYSICAL IMPLEMENTATION/VALIDATION CRITERIA: PASS
RSP-1 CANONICAL ALIGNMENT CONTENT: COMPLETE IN THIS CANDIDATE
RSP-1 FORMAL CLOSURE: PENDING — this candidate is NOT automatically canonical
RSP-2: NOT STARTED
```

This candidate does not close RSP-1 and does not start RSP-2. It requires
independent review and explicit owner acceptance before it can supersede
`RSP-SOURCES-V8-FREEZE1` as the active canonical set.


### `RSP-SOURCES-V9-FREEZE1` (added by RSP-1F; promotion-gate-corrected by RSP-1F-CORR2)

Final accepted revision, prepared for promotion — **not yet canonical**.
Finalizes `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` (preserved unchanged
above as historical lineage) after it passed all corrections (RSP-1E-CORR1,
RSP-1E-CORR2, RSP-1E-CORR3) and was independently reviewed.

Basis for accepting this revision as the RSP-1 alignment basis (not, by
itself, canonical promotion — see `SOURCE-SET-IDENTITY.md`'s "Promotion
Rule"):

- RSP-1E final independent review (of `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`,
  aggregate digest `9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`): PASS,
- explicit owner acceptance of that reviewed candidate as the RSP-1
  alignment basis, and authorization to prepare final V9 promotion:
  2026-09-12,
- accepted candidate digest: `9e72f70ec0bc4d9fdcaf9e14738631440001635941fd4c5c5af2e5a691a3585b`.

In the six RSP-1-aligned numbered sources (02, 03, 06, 07, 08, 09), the
candidate revision identity/status was replaced with the final
`RSP-SOURCES-V9-FREEZE1` identity where necessary — Source 02 and Source 08
now state (as the state that becomes effective upon verified promotion,
not yet effective) `RSP-0: CLOSED / PASS / FROZEN`, `RSP-1: CLOSED / PASS`,
and `RSP-2: AUTHORIZED / NOT YET IMPLEMENTED`; Sources 03, 06, 07 carry the
final revision identity in their headers without further content change.
Sources 00, 01, 04, 05, 10-19 remain byte-identical to V8-FREEZE1 and were
not touched. No numbered source authority was added or removed, and no
product semantics, roadmap order, architecture intent, dependency choice,
or UI/processing contract was altered — this is a mechanical/current-state
identity transition only.

This final revision, **once it completes the full verified promotion gate**
defined in `SOURCE-SET-IDENTITY.md`'s "Promotion Rule" (independent review
PASS → owner acceptance of the alignment basis → final V9 promotion-prep →
exact promotion-prep review PASS → authorized frozen copy → strict
`pnpm validate` PASS → owner-authorized commit → post-commit validation
PASS → verified push), will close RSP-1 and authorize RSP-2 (`RSP-2 —
Dependency Admission and Security Baseline`, scope defined by Source 01;
not yet started/implemented; not redefined by this revision). Until that
gate completes, `RSP-SOURCES-V8-FREEZE1` remains current canonical
authority.

Status (target state upon verified promotion — NOT YET EFFECTIVE):

```text
RSP-0 CLOSED / PASS / FROZEN (unaffected)
RSP-1 CLOSED / PASS (effective only upon verified promotion)
RSP-2 AUTHORIZED / NOT YET IMPLEMENTED (effective only upon verified promotion)
```

Current status (until verified promotion completes):

```text
RSP-0 CLOSED / PASS / FROZEN (unaffected)
RSP-1 OPEN — alignment basis accepted, final V9 promotion-prepared, pending verified promotion gate
RSP-2 NOT AUTHORIZED YET — becomes authorized only upon verified promotion
Current canonical source set: RSP-SOURCES-V8-FREEZE1
```

The mechanical archival copy of this revision's 20 numbered sources into
`governance/frozen/rsp-1-v9-freeze1/` is prepared under RSP-1F (physically
located, pending that move, at
`governance/candidates/source-set-v9-freeze1-promotion-prep/`) and awaits
explicit Git authorization. `RSP-SOURCES-V8-FREEZE1` remains preserved
unchanged at `governance/frozen/rsp-0-v8-freeze1/` as immutable predecessor
evidence.
