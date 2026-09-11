# RetroStage Prep — Feature Inventory and Scope Matrix

**Document ID:** `15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX`  
**Role:** Comprehensive feature inventory, ownership, maturity target, and explicit scope visibility  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
**State:** `ACTIVE SCOPE INVENTORY / IMPLEMENTATION STATUS MUST COME FROM SOURCE 02 AND REPOSITORY`

---

## 1. Purpose

This source exists so major capabilities are not discovered accidentally later.

It answers:

- What capability families are intended?
- Which are foundational?
- Which belong to the first complete translation loop?
- Which are later production features?
- Which are optional?
- Which are explicitly deferred or rejected?

This is a scope inventory, not proof that any capability is implemented.

---

## 2. Status Vocabulary

- `FOUNDATION` — required architecture/data/security foundation.
- `FIRST-LOOP` — belongs to the first complete Import → Translate → Review → Export product loop.
- `PRODUCTION` — intended after first-loop quality is proven.
- `LATER` — intended but not required for the first production slice.
- `OPTIONAL` — add only with validated demand.
- `DEFERRED` — intentionally postponed.
- `REJECTED` — outside current product direction.

---

## 3. Project and Library Features

| Capability | Target | Notes |
|---|---|---|
| Prep project create/open/save | FOUNDATION | Prep-owned project, not RSM project |
| Source asset records | FOUNDATION | content-aware identity |
| Source hash tracking | FOUNDATION | detects source drift |
| Multi-asset project library | PRODUCTION | models/textures/motion/audio |
| Source vs variant distinction | FOUNDATION | must remain explicit |
| Recent projects | LATER | UX convenience |
| Quick Translate | PRODUCTION | does not bypass validation |
| Asset status filters | PRODUCTION | ready/warning/blocked/stale |
| Relink moved source | PRODUCTION | explicit identity policy |
| Detect changed source | PRODUCTION | marks variants stale |
| Autosave/recovery | PRODUCTION | required before commercial maturity |
| Project schema migration | PRODUCTION | required for persisted compatibility |
| Recipe edit undo/redo | FIRST-LOOP | domain-authoring history, not renderer history |
| Source storage mode/status UX | PRODUCTION | reference/copy/managed/hybrid decision |
| Project portability report | PRODUCTION | missing/external/stale sources |

---

## 4. Intake Features

| Capability | Target | Notes |
|---|---|---|
| file type detection from content | FIRST-LOOP | not extension-only |
| GLB import | FIRST-LOOP | first-class |
| glTF import | FIRST-LOOP | first-class |
| Khronos glTF validation | FIRST-LOOP | retain technical evidence |
| external glTF resource handling | FIRST-LOOP | safe-root policy + resource-graph hashing |
| multi-resource source identity | FOUNDATION | root + dependent resource hashes |
| source-container logical content graph | FOUNDATION/FIRST-LOOP | meshes/materials/textures/skins/clips under one source |
| Draco-compressed glTF input | CONDITIONAL | decoder must be separately admitted or block visibly |
| KTX2/Basis glTF input | CONDITIONAL | decoder must be separately admitted or block visibly |
| unknown glTF extension classification | FIRST-LOOP | preserve/block/explicit-drop; never silent |
| FBX intake | PRODUCTION | via admitted ufbx path |
| OBJ intake | PRODUCTION | via controlled adapter |
| embedded texture inspection | PRODUCTION | format-dependent |
| broad 40+ format import | DEFERRED | quality over format count |
| network URL import | DEFERRED | not core |
| automatic cloud asset fetching | REJECTED | no current cloud authority |

---

## 5. Inspection Features

| Capability | Target | Notes |
|---|---|---|
| mesh/primitive inventory | FIRST-LOOP | counts/bounds |
| material inventory | FIRST-LOOP | complexity overview |
| multiple materials/textures per model | FIRST-LOOP | preserve relationships; normal case |
| texture inventory | FIRST-LOOP | size/dimensions/alpha |
| node/transform inventory | FIRST-LOOP | suspicious transforms |
| skin/skeleton presence | FIRST-LOOP | basic detection |
| animation clip inventory | FIRST-LOOP | basic; deep motion later |
| multiple animation clips per source | FIRST-LOOP | inventory/relationship preservation |
| extension inventory | FIRST-LOOP | glTF |
| invalid/missing references | FIRST-LOOP | diagnostics |
| triangle/vertex metrics | FIRST-LOOP | before/after |
| texture memory estimate | PRODUCTION | estimate, not runtime truth |
| duplicate/unused candidates | FIRST-LOOP | safe cleanup candidates |
| topology risk diagnostics | PRODUCTION | geometry quality |
| morph-target inventory/preservation diagnostics | FIRST-LOOP | silent loss forbidden |
| vertex-color/custom-attribute inventory | FIRST-LOOP | classify preservation |
| camera/light/instancing/extension inventory | FIRST-LOOP | preserve/block policy |
| coordinate/unit normalization report | FIRST-LOOP | Source 16 semantics |
| retarget compatibility inspection | LATER | motion gate |
| audio metadata inspection | LATER | audio gate |

---

## 6. Recipe and Reproducibility Features

| Capability | Target | Notes |
|---|---|---|
| ordered TranslationRecipe | FOUNDATION | canonical Prep intent |
| operation enable/disable | FIRST-LOOP | creator control |
| baked/preview/suggestion classification | FOUNDATION | mandatory semantic boundary |
| profile reference/version | FOUNDATION | stable recipe origin |
| user overrides | FIRST-LOOP | resolved into recipe |
| recipe hash | FOUNDATION | identity/evidence |
| stage/precondition/invalidation plan | FOUNDATION/FIRST-LOOP | Source 18 execution safety |
| toolchain identity | FOUNDATION | output-relevant versions |
| semantic-normalization version | FOUNDATION | cache/output relevance |
| source resource-graph hash | FOUNDATION | multi-file source identity |
| variant history | PRODUCTION | source-relative variants |
| recipe duplication | PRODUCTION | workflow convenience |
| recipe diff | LATER | advanced profile work |
| deterministic logical rebuild | FOUNDATION | bounded by tool limitations |
| bitwise reproducibility guarantee | OPTIONAL | only where proven |

---

## 7. Geometry Translation Features

| Capability | Target | Notes |
|---|---|---|
| prune safe unused content | FIRST-LOOP | conservative |
| deduplicate safe resources | FIRST-LOOP | preserve semantics |
| mesh simplification | FIRST-LOOP | meshoptimizer |
| target reduction control | FIRST-LOOP | profile + override |
| silhouette-preservation policy | FIRST-LOOP | key product value |
| position quantization | FIRST-LOOP | controlled |
| attribute quantization | FIRST-LOOP | profile-dependent |
| before/after triangle metrics | FIRST-LOOP | required |
| static prop policy | FIRST-LOOP | primary quality target |
| environment-module policy | FIRST-LOOP | primary quality target |
| hero-prop policy | PRODUCTION | stronger preservation |
| skinned-mesh conservative simplify | PRODUCTION | dedicated validation |
| joint-region preservation | PRODUCTION | character quality |
| tangent regeneration | PRODUCTION | MikkTSpace candidate |
| UV regeneration | OPTIONAL | xatlas candidate |
| topology repair candidate | OPTIONAL | Manifold candidate |
| high-to-low appearance/texture transfer | DEFERRED | explicit future baking path |
| material flatten/bake | DEFERRED | exact implementation open |
| automatic runtime LOD generation | DEFERRED | closer to downstream cooking/runtime |
| boolean modelling suite | REJECTED | not a modeller |
| manual vertex modelling | REJECTED | not a DCC |

---

## 8. Texture and Color Features

| Capability | Target | Notes |
|---|---|---|
| source texture inspection | FIRST-LOOP | dimensions/alpha |
| high-quality resize | FIRST-LOOP | Pica candidate |
| target-resolution policy | FIRST-LOOP | profile-owned |
| palette reduction | FIRST-LOOP | Prep policy |
| perceptual color analysis | FIRST-LOOP | Color.js candidate |
| ordered dithering | FIRST-LOOP | Prep-owned policy |
| nearest-style preview | FIRST-LOOP | preview/baked distinction |
| dark-tone preservation | PRODUCTION | profile heuristic |
| skin-tone preservation | PRODUCTION | character-specific |
| alpha-edge diagnostics | PRODUCTION | avoid broken cutouts |
| basic masked texture operations | FIRST-LOOP | imported/alpha/channel/luminance or deterministic simple mask modulation |
| imported mask immutable source identity | FIRST-LOOP | source/content hash identity; path alone insufficient |
| mask preview | FIRST-LOOP | texture/mask/effect comparison |
| procedural grime/wear mask presets | PRODUCTION | aesthetic presets built on bounded mask system |
| geometry-derived curvature/AO masks | DEFERRED/APPEARANCE-TRANSFER | requires bake capability |
| general texture-paint/layer editor | REJECTED | outside Prep scope |
| texture-density diagnostics | PRODUCTION | cross-asset consistency |
| PNG output | FIRST-LOOP CANDIDATE | exact export list at RSP-11 |
| DDS input | OPTIONAL | DirectXTex Windows adapter |
| EXR/HDR input | OPTIONAL | tinyexr |
| professional OCIO path | OPTIONAL | advanced DCC/color workflow |
| texture painting | REJECTED | not a paint suite |

---

## 9. Material Translation Features

| Capability | Target | Notes |
|---|---|---|
| PBR complexity diagnostics | FIRST-LOOP | explainable |
| material consolidation candidate | FIRST-LOOP | safe only |
| channel simplification | FIRST-LOOP | profile-owned |
| specular/roughness simplification | FIRST-LOOP | aesthetic translation |
| normal-map keep/remove policy | FIRST-LOOP | profile-dependent |
| alpha/transparency classification | PRODUCTION | careful |
| early-PS2 richer material policy | FIRST-LOOP | distinct from PS1 |
| material node editor | REJECTED | not a shader/DCC editor |

---

## 10. Preview and Comparison Features

| Capability | Target | Notes |
|---|---|---|
| Babylon minimal source preview | FIRST-LOOP | begins with intake; derived |
| Babylon full A/B review | FIRST-LOOP | expanded after translation foundations |
| original view | FIRST-LOOP | required |
| translated view | FIRST-LOOP | required |
| instant A/B | FIRST-LOOP | required |
| split comparison | FIRST-LOOP | required |
| before/after metrics | FIRST-LOOP | required |
| low internal resolution preview | FIRST-LOOP | preview-only |
| color-depth/dither preview | FIRST-LOOP | profile support |
| vertex-snap visualization | FIRST-LOOP | preview-only/downstream suggestion |
| affine-style visualization | FIRST-LOOP | preview approximation |
| fog/atmosphere preview | FIRST-LOOP | especially early-PS2 |
| CRT visualization | LATER | preview-only |
| screenshot comparison export | PRODUCTION | review evidence |
| full scene editor | REJECTED | belongs to RSM/DCC |

---

## 11. Aesthetic Profile Features

| Capability | Target | Notes |
|---|---|---|
| profile ID/version | FOUNDATION | stable Prep-specific semantic identity |
| hardware-inspired constraint layer | FOUNDATION/FIRST-LOOP | schema + first calibrated PS1-inspired family where used |
| genre/art-direction layer | FOUNDATION CONTRACT / PRODUCTION CONTENT | schema in first loop; first production genre preset may follow |
| information-budget calibration | FIRST-LOOP | first-pass asset class/scale/screen relevance |
| reference presentation rigs | FIRST-LOOP | governed baseline calibration |
| preserve-region weighting | PRODUCTION CANDIDATE | hero/character art-directed simplify |
| Brutalist PSX Raw | FIRST-LOOP | initial profile |
| Clean Early-PS2 Atmospheric | FIRST-LOOP | initial profile |
| PS1 Survival Horror | PRODUCTION CANDIDATE | creator-facing combined preset direction |
| PS2 Survival Horror | LATER CANDIDATE | distinct PS2-family policy |
| PS2 Clean Stylized | LATER CANDIDATE | not merely relaxed PS1 |
| PS2 Low-Budget Raw | LATER CANDIDATE | rawer PS2 production character |
| asset-class-aware profile resolution | FIRST-LOOP | prop vs character etc. |
| preset-first UX | FIRST-LOOP | default |
| Advanced overrides | FIRST-LOOP | optional creator control |
| profile save/customization | PRODUCTION | versioned |
| profile diff | LATER | advanced |
| profile sharing | DEFERRED | no marketplace assumption |
| profile marketplace | DEFERRED | separate product decision |

---

## 12. Animation and Motion Features

| Capability | Target | Notes |
|---|---|---|
| clip inventory | FIRST-LOOP BASIC | deep motion later |
| clip duration/sample analysis | LATER | RSP-20 |
| skeleton/bone inventory | LATER | RSP-20 |
| cadence resampling | LATER | RSP-21 |
| 12/15/20/24/30-style cadence choices | LATER CANDIDATE | exact presets not frozen |
| loop classification | LATER | metadata |
| root-motion classification | LATER | metadata/prep |
| skeleton mapping | LATER | retarget prep |
| Babylon retarget preview | LATER | derived preview |
| motion roles | LATER | semantic candidates |
| motion-set organization | LATER | locomotion/combat/interaction grouping |
| MotionReadinessManifest | LATER | versioned non-gameplay interchange metadata |
| motion delivery modes | LATER | source-skeleton prepared / retarget-ready / baked-to-target |
| MotionSet physical-target homogeneity | LATER | one set-level delivery mode / coherent physical target class |
| role suggestion vs confirmation state | LATER | filename/vendor-independent semantics |
| clean motion diagnostics | LATER | key/channel/empty/loop readiness checks |
| multiple prepared clips in one GLB/glTF | LATER | format-supported motion container |
| selected motion subset export | LATER | preserve required skeleton/node dependencies |
| retarget readiness metadata | LATER | mapping/rest-pose/skeleton signatures |
| retarget preview | LATER | Babylon 9 derived preview |
| retarget-baked variant | LATER | explicit target-bound prepared output |
| RSM target-skeleton profile gate | RSM-DEPENDENT | required before first-class RSM target-baked claim |
| flashlight-hold role | LATER | genre-useful |
| upper-body prop-layer preview | LATER | not full animator |
| starter motion library preparation | LATER | only license-safe sources |
| full state machine editor | REJECTED | RetroStage Maker responsibility |
| mocap recording | REJECTED | not scope |
| full animation authoring | REJECTED | not scope |
| facial animation suite | REJECTED | not scope |

---

## 13. Provenance and License Metadata Features

| Capability | Target | Notes |
|---|---|---|
| creator/source fields | PRODUCTION | RSP-16 |
| source URL | PRODUCTION | optional metadata |
| acquisition date | PRODUCTION | useful for evidence |
| SPDX ID/expression | PRODUCTION | standardized semantics; parser/data implementation open |
| attribution requirement | PRODUCTION | record, do not legal-judge |
| redistribution restriction note | PRODUCTION | operational warning |
| original/prepared hashes | PRODUCTION | evidence |
| modification history | PRODUCTION | provenance |
| attach license evidence | PRODUCTION | privacy-aware |
| attach invoice/purchase evidence | OPTIONAL | must not auto-export |
| legal advice engine | REJECTED | product records metadata only |

---

## 14. Audio Features

| Capability | Target | Notes |
|---|---|---|
| audio file inspection | LATER | RSP-25 |
| waveform preview | LATER | content surface |
| channels/sample rate/duration | LATER | metadata |
| silence detection/trim | LATER | non-destructive recipe |
| sample-rate conversion | LATER | libsamplerate candidate |
| loudness analysis | LATER | libebur128 |
| true peak | LATER | libebur128 |
| fades | LATER | bounded |
| loop diagnostics | LATER | useful for ambience |
| broad codec conversion | DEFERRED | FFmpeg not default |
| DAW/multitrack editor | REJECTED | not scope |

---

## 15. Sprite and Atlas Features

| Capability | Target | Notes |
|---|---|---|
| sprite slicing | LATER | if demand exists |
| trim/padding | LATER | |
| frame ordering | LATER | |
| directional metadata | LATER | |
| atlas packing | LATER | maxrects candidate |
| full 2D animation editor | REJECTED | not scope |

---

## 16. Batch and Processing Features

| Capability | Target | Notes |
|---|---|---|
| single-job worker-thread processing | FOUNDATION/FIRST-LOOP | required before heavy translation |
| production batch orchestration | PRODUCTION | extends worker foundation |
| progress | FIRST-LOOP | |
| cancellation | FIRST-LOOP | |
| bounded concurrency | FIRST-LOOP | resource safety |
| multi-asset selection | PRODUCTION | |
| batch profile apply | PRODUCTION | |
| per-item diagnostics | PRODUCTION | |
| review-required grouping | PRODUCTION | |
| automatic unlimited background processing | REJECTED | resource/safety concern |

---

## 17. Export and Package Features

| Capability | Target | Notes |
|---|---|---|
| generic prepared export | FIRST-LOOP | required independence |
| final encoded artifact validation | FIRST-LOOP | reopen/reparse/hash physical output |
| prepared GLB/glTF candidate | FIRST-LOOP | exact list to freeze |
| translated image export | FIRST-LOOP | exact list to freeze |
| recipe sidecar | FIRST-LOOP | useful reproducibility |
| TranslationReceipt | LATER / RSM-BRIDGE | records baked/preview/suggested dimensions |
| BakedDimensionLedger | LATER / RSM-BRIDGE | prevents implicit double-processing |
| human-readable report | PRODUCTION | supporting artifact |
| prepared package manifest | PRODUCTION | RSP-17 |
| package hashes | PRODUCTION | |
| previews in package | PRODUCTION | optional inclusion policy |
| provenance in package | PRODUCTION | privacy-aware |
| original source in package | OPEN | license/size policy |
| `.rsprep` extension | OPEN | candidate only |
| executable scripts in package | REJECTED | data-only by default |
| game executable export | REJECTED | not Prep |

---

## 18. RetroStage Maker Bridge Features

| Capability | Target | Notes |
|---|---|---|
| file-based prepared handoff | LATER | first bridge |
| product-specific profile namespace | FOUNDATION CONTRACT | avoids same-name identity collision |
| double-processing prevention | REQUIRED CONTRACT | no silent equivalent re-retroization |
| preserve-prepared appearance hint/mode | RSM-DEPENDENT | exact UI belongs to RSM |
| RetroStage intake preview | RSM-DEPENDENT | implemented on RSM side |
| creator approval before canonical import | REQUIRED CONTRACT | bridge invariant |
| mapping hints | LATER | non-authoritative |
| motion-role hints | LATER | non-authoritative |
| profile/presentation hints | LATER | non-authoritative |
| direct local handoff | OPTIONAL | after file bridge |
| direct canonical project mutation | REJECTED | violates boundary |
| Prep required to use RetroStage | REJECTED | independence invariant |

---

## 19. Reliability, Security, and Commercial Features

| Capability | Target | Notes |
|---|---|---|
| atomic project save | PRODUCTION | |
| recovery | PRODUCTION | |
| schema migration | PRODUCTION | |
| package compatibility | PRODUCTION | |
| third-party notices | FOUNDATION | |
| native/WASM inventory | FOUNDATION | |
| license audit | FOUNDATION/RELEASE | |
| clean-machine validation | COMMERCIAL | |
| installer/package | COMMERCIAL | Electron Forge candidate |
| code signing | OPEN | owner/release decision |
| auto-update | OPEN | |
| telemetry | OPEN | no default requirement |
| crash reporting | OPEN | privacy decision |
| SBOM | PRODUCTION/RELEASE CANDIDATE | exact tooling open |
| local diagnostic logs | PRODUCTION | privacy/sanitization required |
| sanitized support bundle | PRODUCTION | asset bytes excluded by default |
| cache size/cleanup controls | PRODUCTION | derived data only |
| cache invalidation tests | FOUNDATION/FIRST-LOOP | source/recipe/toolchain-aware |
| cloud processing | DEFERRED | |
| account system | DEFERRED | |
| marketplace | DEFERRED | |

---

## 20. First Complete Product Slice

The first complete translation loop is defined by Gate B, not by a fixed marketing label.

Its minimum product story is:

```text
Open governed GLB/glTF
→ Inspect
→ Select PS1 or early-PS2 profile
→ Translate real geometry/texture/material data
→ Compare original vs translated
→ See diagnostics and metrics
→ Export prepared generic content
```

It must prove both:

- `Brutalist PSX Raw`,
- `Clean Early-PS2 Atmospheric`.

Animation, audio, provenance vault depth, FBX, pack builder, and direct RetroStage bridge are valuable but are not required to prove the first complete asset-translation loop.

---

## 21. Scope Change Rule

When a new major feature is proposed:

1. add it to this inventory,
2. assign status,
3. identify owner package/source,
4. identify milestone,
5. identify dependency/security implications,
6. update exclusions if it changes a non-goal.

No major capability should enter only as an incidental implementation detail.


---

## 22. Asset-Semantics and Storage Cross-Cut

The feature inventory is constrained by:

- Source 16 for semantic preservation/normalization,
- Source 17 for storage/cache lifecycle.

No feature may claim completion if it violates either contract.

## 23. Explicitly Tracked Future Asset-Production Gap

Appearance transfer/baking is now explicitly tracked so it is not rediscovered accidentally later.

It remains deferred until a real high-to-low/UV-changing workflow proves the need and acceptable implementation.


---

## 24. Processing and Handoff Cross-Cut

Every translation feature is constrained by:

- Source 18 for valid processing stage/order,
- Source 19 when the output targets RetroStage Maker.

No feature may bypass stage/precondition rules or hide that the same aesthetic dimension has already been baked.

## 25. Aesthetic Quality Cross-Cut

The product's visual strength depends on coordinated information budgets, not simply low numbers.

Profile work should be calibrated against:

- multiple asset classes,
- multiple viewing distances,
- PS1-oriented raw character,
- early-PS2-oriented clean atmospheric character,
- RSM downstream presentation compatibility.
