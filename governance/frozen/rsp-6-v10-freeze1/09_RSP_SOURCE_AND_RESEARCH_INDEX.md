# RetroStage Prep — Source and Research Index

**Document ID:** `09_RSP_SOURCE_AND_RESEARCH_INDEX`  
**Role:** Canonical source map, historical-input index, research boundary, and terminology index  
**Project:** RetroStage Prep  
**Document date:** 2026-09-23 (§§1-7 and the V1-V9 revision-history entries in
§8 are unchanged from V9-FREEZE1; §4A, the `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`
entry in §8, and the two supporting-artifact bullets in §9 were added
2026-09-23 by the V10 RSP-6/RSP-7 alignment candidate; the
`RSP-SOURCES-V10-FREEZE1` revision-history entry was added to §8, and
identity finalized, 2026-09-23 by final V10 promotion preparation)  
**Source-set revision:** `RSP-SOURCES-V10-FREEZE1` (final accepted revision; predecessor `RSP-SOURCES-V9-FREEZE1`, current canonical authority until verified promotion of this revision completes)  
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

## 4A. RSP-6 / RSP-7 V10 Research References (added by V10 RSP-6/RSP-7 alignment candidate)

This section indexes the research inputs reviewed for the
`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` alignment task: two private
proprietary creator-tool packages, three permissively-licensed reference
repositories the governing task prompt named directly, and the broader
2026-09-22 GitHub deep-scan sweep (`RSP6_RSP7_GITHUB_DEEP_SCAN_RESEARCH.md`
/ `05_GITHUB_DEEP_SCAN_ADDENDUM.md`, identical files). **Every entry below is
a research reference. None is an admitted dependency.** Admission remains a
separate Source 06 decision, made only when a milestone implementation task
proposes it with evidence.

### 4A.1 Proprietary creator-tool research (private; observed behavior only)

| Tool | License status | Permitted research | Forbidden |
|---|---|---|---|
| Pixel8r 2.72 (`.sbsar`) | `PROPRIETARY / SINGLE-SEAT / RESEARCH REFERENCE ONLY` — no redistribution | creator-facing controls, observable outputs, palette/dither/resample behavior, public documentation | decompiling/reverse-engineering the `.sbsar` graph, embedding it in product, committing it to the repository, redistributing it |
| PSX Retro Tools for Blender v1.6.2 (`.zip`) | `PROPRIETARY / SOURCE REUSE PROHIBITED / RESEARCH REFERENCE ONLY` — the package's own `LICENSE.txt` forbids copying/modifying/reverse-engineering/reuse | README/license text, public feature descriptions, user-observable behavior, output/workflow patterns, problem decomposition | moving addon source into the repository, copying its code structure, repackaging it as a dependency, reproducing its implementation as a design model |
| `fawkek/psx-retro-tools-showcase` | proprietary (per GitHub deep-scan) | workflow decomposition | no code reuse |

Neither Pixel8r nor PSX Retro Tools files are present anywhere in this
repository or candidate package; both were reviewed only from the private
research package outside version control, per Source 05 PD-054.

### 4A.2 Permissive (MIT and similar) reference repositories

RSP-6 geometry:

| Repository | License | Relevance |
|---|---|---|
| `zeux/meshoptimizer` | MIT | existing core candidate (Source 05 TD-004); simplification, seams, border/vertex protection, quantization |
| `songrun/SeamAwareDecimater` | MIT | UV seam-preserving simplification — research only; evaluated only if meshoptimizer capability proves insufficient (Source 05 PD-057) |
| `Whinarn/UnityMeshSimplifier` | MIT | border/seam/foldover/curvature preservation UX reference |
| `hhoppe/Mesh-processing-library` | MIT | attribute-aware simplification, mesh distance |
| `ZJUCADGeoSim/Hausdorff` | MIT | certified geometric error metric — candidate offline golden-corpus diagnostic |
| `MeshLite/TriLite` | MIT | secondary mesh-distance/geometry-processing reference |
| `noio/Pixel-Unwrapper` | MIT | pixels-per-unit / pixel-aligned UV concepts (RSP-7/RSP-10 research) |

RSP-7 texture/color:

| Repository | License | Relevance |
|---|---|---|
| `ibezkrovnyi/image-quantization` (`image-q`) | MIT | alpha-aware palette quantization, CIEDE2000 — **new research candidate**; requires a future, separate Source 06 admission decision before any use; not admitted by this candidate |
| `photopea/UPNG.js` | MIT | existing candidate (Source 05 TD-008); PNG + quantizer, compared against `image-q` |
| `color-js/color.js` | MIT | existing candidate (Source 05 TD-005); OKLab/Lab/DeltaE/gamut |
| `nodeca/pica` | MIT | existing candidate (Source 05 TD-007); image resampling |
| `lovell/sharp` | Apache-2.0 | existing conditional candidate (Source 05 TD-016); heavier native fallback |
| `leeoniya/RgbQuant.js` | MIT | palette/dither research only |
| `unindented/neuquant-js` | MIT | quantization baseline research only |
| `tsbehlman/bayer-dithering` | MIT | ordered-dither reference |
| `WojtekPachowiak/playstation1-dither` | MIT (named directly in the governing task prompt) | PS1-style dither research |
| `dsoft20/psx_retroshader` | MIT (named directly in the governing task prompt) | PSX shader/behavior research |
| `Ymne22/PSX-Shaders-for-Unity-Built-in-RP` | MIT (named directly in the governing task prompt) | PSX shader/behavior research |

Profile / historical calibration:

| Repository | License | Relevance |
|---|---|---|
| `MeganGrass/ps-image` | MIT | PS1 TIM/CLUT + PS2 TM2 research; informs PS1 vs early-PS2 texture policy without claiming universal historical limits |
| `PS2HomeDeveloper/ps2-tim2-tool` | MIT | PS2 TIM2/CLUT/mipmap/format research; early-PS2 calibration |
| `ps2dev/gsKit` | Academic Free License 2.0 | historical PS2 GS rendering/dither reference |

RSP-15 (appearance-transfer architecture research; RSP-15 itself remains
deferred — see Source 11 §26):

| Repository | License | Relevance |
|---|---|---|
| `efimco/BakeForge` | MIT | GPU high→low normal bake / cage / BVH — top research reference |
| `metarex21/PolyBake` | MIT | high→low map bake workflow UX |
| `Fewes/BakerBoy` | MIT | AO/bent-normal baking |
| `Fewes/BNAO` | MIT | AO/bent-normal baking |
| `Fewes/VertexColorBaker` | MIT | AO/curvature → vertex color; future material/mask research |
| `RodZill4/material-maker` | MIT (repo default) | procedural textures/masks/bake UX — RSP-7 mask UX research |
| `caosdoar/Fornos` | no clear license found | research only; no reuse without a license determination |

Preview/runtime (RSP-9/RSM presentation research; not asset-translation scope):

| Repository | License | Relevance |
|---|---|---|
| `Rytelier/Godot-PSX-Visuals` | MIT | vertex snap/affine/fog/downscale/dither reference |
| `MenacingMecha/godot-psx-style-demo` | MIT | PSX presentation stack reference |

Reproducibility / secondary tooling research:

| Repository | License | Relevance |
|---|---|---|
| `ruykin/blender-asset-pipeline` | MIT | deterministic scripted bake/LOD/GLB pipeline reference |
| `jpcy/xatlas` | MIT | existing deferred candidate (Source 05 TD-012); UV generation/atlas — RSP-15 scope |
| `microsoft/UVAtlas` | MIT, archived 2026 | UV parameterization reference only |

### 4A.3 Explicitly excluded from code reuse (license risk)

| Repository | License | Disposition |
|---|---|---|
| `ImageOptim/libimagequant` | GPL-3+ or commercial | excluded unless separately commercially licensed (Source 05 TD-020, unchanged) |
| `mrven/Blender-Texel-Density-Checker` | GPL-3 | research reading only; no code reuse |
| `RabidTunes/pixer` | GPL-3 | research reading only; no code reuse |
| `franMarz/TexTools-Blender` | GPL-3+ | research reading only; no code reuse |
| `seleb/ordered-dither-maker` | unclear (per deep scan) | no code reuse until license verified |

### 4A.4 Disposition summary

None of the repositories or tools above changes Source 06's admitted
dependency set. Where a repository informs an RSP-6/RSP-7 alignment
decision, the decision is recorded at the product-decision level in Source
05 (PD-051–PD-057) and at the quality/contract level in Source 11 (§§30–35B)
and Source 08 (§§14–17), never as an implicit dependency admission here.

---

## 5. Research Evidence Rule

When an external library is actually admitted:

- record the exact upstream,
- record exact version/commit,
- preserve relevant license evidence,
- record package/binary identity,
- avoid relying on remembered summaries.

Research from 2026-09-10 is not a permanent substitute for release-time verification.

*(V10 note: this rule applies unchanged to any future admission decision drawn from §4A's research references — none of which is admitted by this candidate.)*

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

### Prepared Texture Bake (added by V10 candidate; see Source 05 PD-052, Source 08 §15, Source 11 §35)
Deterministic resampling/palette/dither/role-aware/alpha-safe/mask-modulated translation of a texture's own existing UV/topology mapping.

### Appearance-Transfer Bake (added by V10 candidate; see Source 05 PD-052/PD-053, Source 08 §15, Source 11 §26)
High→low (or otherwise cross-topology) bake of appearance from a source mapping onto a different target topology/UV layout. RSP-15-owned; `DEFERRED / EXPLICITLY TRACKED`.

### Candidate Ladder (added by V10 candidate; see Source 05 PD-051, Source 11 §30)
A small deterministic named set of translation-strength tiers (e.g. Conservative/Balanced/Aggressive) for an RSP-6 or RSP-7 operation family; a translation primitive, not a creator-facing aesthetic-profile identity.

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
- `RSP-6-7-ALIGNMENT-CHANGELOG.md` — this V10 candidate's own change
  record. V10-candidate-specific; has no V8/V9 counterpart (added by V10
  RSP-6/RSP-7 alignment candidate).
- `RSP-6-7-ALIGNMENT-MECHANICAL-VALIDATION.md` — this V10 candidate's own
  mechanical validation record. V10-candidate-specific; has no V8/V9
  counterpart (added by V10 RSP-6/RSP-7 alignment candidate).

**Note (added 2026-09-11 by the V9 RSP-1-alignment candidate; corrected
2026-09-12 by RSP-1E-CORR2):** the two `RSP-1E-*` files above exist only in
this V9 candidate. This candidate's own historical continuity is the
preserved, unchanged V8-FREEZE1 pack itself, not a duplicated `historical/`
subdirectory inside this candidate directory.

**V10 note (added 2026-09-23 by the V10 RSP-6/RSP-7 alignment candidate):**
the two `RSP-6-7-ALIGNMENT-*` files above exist only in this V10 candidate,
on the same pattern the V9 candidate established for its own `RSP-1E-*`
files. This candidate's historical continuity is the preserved, unchanged
`RSP-SOURCES-V9-FREEZE1` pack at `governance/frozen/rsp-1-v9-freeze1/`, not
a duplicated `historical/` subdirectory inside this candidate directory.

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

In the six RSP-1-aligned numbered sections (02, 03, 06, 07, 08, 09), the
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

The mechanical archival copy of this revision's 20 numbered sections into
`governance/frozen/rsp-1-v9-freeze1/` is prepared under RSP-1F (physically
located, pending that move, at
`governance/candidates/source-set-v9-freeze1-promotion-prep/`) and awaits
explicit Git authorization. `RSP-SOURCES-V8-FREEZE1` remains preserved
unchanged at `governance/frozen/rsp-0-v8-freeze1/` as immutable predecessor
evidence.

**Post-promotion note (added 2026-09-23 by the V10 RSP-6/RSP-7 alignment
candidate):** as external, immutable evidence — never by editing the text
above — this verified promotion gate has since completed.
`RSP-SOURCES-V9-FREEZE1` is the current canonical source-set authority
(digest `30529dfe364e85afe233757a2be546094be94558d87e4278aaf92df1bdc7fc63`,
per `PROJECT-STATE.md`), RSP-1 through RSP-5 have closed
`CLOSED / PASS / PUSHED`, and this V10 candidate is now aligned against that
canonical V9 set. The "current status" block above is preserved as the
accurate record of its own moment and is not edited to match current truth;
see `PROJECT-STATE.md`/`AGENTS.md` for that.


### `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` (added by this candidate)

Pre-implementation source-alignment candidate produced during the RSP-6/
RSP-7 source-alignment phase (Source 08 §14), after RSP-1 through RSP-5
closed `CLOSED / PASS / PUSHED` under `RSP-SOURCES-V9-FREEZE1`. Unlike
V9 (which aligned the source set with real repository evidence), this
candidate aligns the frozen source foundation with RSP-6 (static geometry
translation) and RSP-7 (texture/color translation) pre-implementation
research and direction, so that RSP-6/RSP-7 implementation — once
separately authorized — begins from an already-aligned boundary.

No numbered source authority was added or removed. Eight sources changed,
each narrowly scoped (product/roadmap/quality/pipeline direction relevant
to RSP-6/RSP-7 only; no unrelated churn):

- Source 01 — additive `V10 alignment note` blockquotes under the existing
  RSP-6 and RSP-7 roadmap entries, and a short note on the RSP-15 entry
  reaffirming it as sole appearance-transfer owner; no other roadmap text
  changed,
- Source 02 — rewritten current-state snapshot reflecting RSP-2 through
  RSP-5 closure and describing this candidate's own task,
- Source 05 — seven new product decisions, PD-051–PD-057 (candidate-ladder
  methodology, prepared-texture-bake vs. appearance-transfer-bake
  definition, promotion-criterion reaffirmation, proprietary-research-tool
  posture, no-silent-double-retroization/baked-preview-separation
  reaffirmations, meshoptimizer-first policy), and one new open decision,
  OD-040 (candidate-ladder numeric presets); no PD-001–PD-050 or OD-001–
  OD-039 changed,
- Source 08 — five new sections, §13–§17 (RSP-2–RSP-5 closure pointer,
  current-phase contract, bake-semantics boundary, RSP-6 proposed boundary,
  RSP-7 forward boundary), a "Source-Alignment Candidate Record", and a
  V10 reading-guide addendum; §§1-12 and both existing Closure Records
  unchanged,
- Source 09 (this source) — this §4A research index, this revision-history
  entry, two new terminology entries, and two new §9 supporting-artifact
  bullets,
- Source 11 — new §§30–35B (candidate ladders; silhouette/thin-part/UV-
  boundary preservation evidence; dark-detail preservation; alpha/cutout
  safety; mask-driven local retroization extending existing §29; prepared-
  texture-bake definition; texture-role-aware processing; texel-density
  diagnostics) and a light evidence cross-reference added to existing §26;
  no existing section renumbered or removed,
- Source 15 — feature-matrix rows added/reclassified for candidate ladders,
  silhouette/thin-part preservation, role-aware texture processing,
  dark-detail preservation, alpha/cutout safety modes, and texel-density
  diagnostics; appearance transfer and all other existing rows unchanged,
- Source 18 — one new §30 clarifying prepared-texture-bake vs. Stage 50
  appearance-transfer scope; existing stage numbering/order unchanged.

Sources 00, 03, 04, 06, 07, 10, 12, 13, 14, 16, 17, 19 are byte-identical to
`RSP-SOURCES-V9-FREEZE1` — reviewed for RSP-6/RSP-7 contradiction and found
to require no change (several, notably Source 10 §6A/§8A, Source 16 §7, and
Source 11 §18/§26, already anticipated this alignment's direction).

V9-FREEZE1 physical source files are preserved unchanged, in place, under
their own frozen location:

`governance/frozen/rsp-1-v9-freeze1/`

(not copied into a `historical/` folder under this candidate — V9-FREEZE1 is
still the accepted canonical set; this candidate is additive and pending
review, per this candidate's own `README.md`.)

Status:

```text
RSP-0 CLOSED / PASS / FROZEN (unaffected)
RSP-1 CLOSED / PASS / PUSHED (unaffected)
RSP-2 CLOSED / PASS / PUSHED (unaffected)
RSP-3 CLOSED / PASS / PUSHED (unaffected)
RSP-4 CLOSED / PASS / PUSHED (unaffected)
RSP-5 CLOSED / PASS / PUSHED (unaffected)
RSP-6/RSP-7 SOURCE-ALIGNMENT PHASE: CANDIDATE AUTHORED — PENDING INDEPENDENT REVIEW AND OWNER ACCEPTANCE
RSP-6 IMPLEMENTATION: NOT AUTHORIZED
RSP-7 IMPLEMENTATION: NOT AUTHORIZED
Current canonical source set: RSP-SOURCES-V9-FREEZE1 (unaffected by this candidate)
```

This candidate does not close the RSP-6/RSP-7 source-alignment phase, does
not start RSP-6 or RSP-7, and is not automatically canonical. It requires
independent review and explicit owner acceptance before it can supersede
`RSP-SOURCES-V9-FREEZE1` as the active canonical set (as
`RSP-SOURCES-V10-FREEZE1`, if accepted).


### `RSP-SOURCES-V10-FREEZE1` (added by final V10 promotion preparation)

Final accepted revision, prepared for promotion — **not yet canonical**.
Finalizes `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` (preserved unchanged
above as historical lineage) after it passed CORR1 (4 findings) and CORR2
(5 residual cross-reference findings) and received a final independent
review of `INDEPENDENT SOURCE-SET REVIEW: PASS`.

Basis for accepting this revision as the RSP-6/RSP-7 alignment basis (not,
by itself, canonical promotion — see `SOURCE-SET-IDENTITY.md`'s "Promotion
Rule"):

- final independent review (of the CORR2 candidate, aggregate digest
  `3599d01d9ea20a3be29ac7ac9829b1d12fa61a62f38b0a11fee046c0644678c5`): PASS,
- explicit owner acceptance of that reviewed candidate, at that exact
  digest, as the RSP-6/RSP-7 alignment basis, and authorization to proceed
  into the V10 freeze/promotion phase: 2026-09-23,
- accepted candidate digest: `3599d01d9ea20a3be29ac7ac9829b1d12fa61a62f38b0a11fee046c0644678c5`.

In the eight V10-changed numbered sections (01, 02, 05, 08, 09, 11, 15, 18),
the candidate revision identity/status was replaced with the final
`RSP-SOURCES-V10-FREEZE1` identity where necessary — Source 02 and Source
08 now state (as the state that becomes effective upon verified promotion,
not yet effective) `RSP-6 IMPLEMENTATION: AUTHORIZED / NOT YET IMPLEMENTED`
(RSP-7 remains future/not authorized even upon promotion); Sources 01, 05,
11, 15, 18 carry the final revision identity in their headers without
further content change; Source 09 (this source) adds this entry. Sources
00, 03, 04, 06, 07, 10, 12, 13, 14, 16, 17, 19 remain byte-identical to
`RSP-SOURCES-V9-FREEZE1` and were not touched. No numbered source authority
was added or removed, and no product semantics, roadmap order, architecture
intent, dependency choice, feature maturity decision, or UI/processing
contract was altered — this is a mechanical/current-state identity
transition only. Inline "V10 alignment note (added by
`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`...)" provenance annotations
scattered through Sources 01 and 05 are left unchanged as accurate
historical attribution to the original candidate-authoring task, consistent
with the treatment `RSP-1E`-attributed notes received across V9's own
promotion preparation.

This final revision, **once it completes the full verified promotion gate**
defined in `SOURCE-SET-IDENTITY.md`'s "Promotion Rule" (independent review
PASS → owner acceptance of the alignment basis → final V10 promotion-prep →
exact promotion-prep review PASS → authorized frozen copy → strict
`pnpm validate` PASS → owner-authorized commit → post-commit validation
PASS → verified push), will make `RSP-SOURCES-V10-FREEZE1` current
canonical authority and authorize RSP-6 — Static Geometry Translation
(`AUTHORIZED / NOT YET IMPLEMENTED`). RSP-7 — Texture and Color Translation
remains future scope and is not authorized by this revision or by V10
promotion.
