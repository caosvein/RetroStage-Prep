# RetroStage Prep — Source and Research Index

**Document ID:** `09_RSP_SOURCE_AND_RESEARCH_INDEX`  
**Role:** Canonical source map, historical-input index, research boundary, and terminology index  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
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
- `RSP-0-CORR1-MECHANICAL-VALIDATION.md` — V2 mechanical post-CORR1 checks.
- `RSP-0-CORR2-MECHANICAL-VALIDATION.md` — V3 mechanical post-CORR2 checks.
- `RSP-0-FINAL-ALIGNMENT-MECHANICAL-VALIDATION.md` — V4 freeze-candidate mechanical checks.
- `RSP-0-MASKED-MOTION-MECHANICAL-VALIDATION.md` — V5 masked-texture/motion-readiness mechanical checks.
- `RSP-0-MOTION-HANDOFF-HARDENING-MECHANICAL-VALIDATION.md` — V6 motion-handoff hardening mechanical checks.
- `RSP-0-FINAL-FREEZE-CLEANUP-MECHANICAL-VALIDATION.md` — V7 final freeze-cleanup mechanical checks.
- `README.md` — pack entrypoint.
- `historical/` — preserved pre-canonical and V1–V6 source-set history.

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
