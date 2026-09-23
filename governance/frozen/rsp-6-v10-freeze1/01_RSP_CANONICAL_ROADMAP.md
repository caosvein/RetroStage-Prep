# RetroStage Prep — Canonical Roadmap

**Document ID:** `01_RSP_CANONICAL_ROADMAP`  
**Role:** Canonical milestone order, gate structure, and maturity criteria  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10 (RSP-6/RSP-7 entries clarified 2026-09-23 by the
`RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE` source-alignment task; all other
milestones unchanged; identity finalized 2026-09-23 by final V10 promotion preparation)  
**Source-set revision:** `RSP-SOURCES-V10-FREEZE1` (final accepted revision;
inherits `RSP-SOURCES-V9-FREEZE1` text except where marked "V10 alignment note"
below)  
**State:** `ACTIVE ROADMAP AUTHORITY / RSP-0 THROUGH RSP-5 PHYSICALLY CLOSED — SEE SOURCE 02 / RSP-6 AUTHORIZATION EFFECTIVE ONLY UPON VERIFIED PROMOTION OF RSP-SOURCES-V10-FREEZE1 — NOT YET EFFECTIVE (current actual state, until then: NOT YET AUTHORIZED)`  
**Implementation implication:** None unless Source 02/08 and repository evidence agree

---

## 1. Roadmap Principles

The roadmap is ordered by proof, not by visual excitement.

The project must prove:

```text
authority
→ repository
→ safe intake
→ reproducible recipes
→ real asset translation
→ visual review
→ export
→ production breadth
→ motion/audio/secondary families
→ RetroStage bridge
→ commercial release
```

A later gate must not be treated as implemented because an earlier prototype visually resembles it.

Milestones may be split for review economy, but their semantic order should not be silently rearranged.

---

# Gate A — Governed Foundation

## RSP-0 — Canonical Source Foundation

Deliver:

- Sources 00–19,
- source manifest,
- pre-canonical bootstrap preserved as historical context,
- explicit open-decision registry,
- Source 16 asset-semantics/preservation authority,
- Source 17 cache/storage/derived-artifact authority,
- source-set revision identity and CORR1/CORR2 resolution reports,
- Source 18 processing-IR/stage-order authority,
- Source 19 Prep↔RetroStage aesthetic-handoff/parity authority.

Exit requires:

- source set internally consistent,
- no repository implementation claims,
- authority map complete,
- owner accepts source set as project foundation.

## RSP-1 — Repository Bootstrap

Establish:

- separate `retrostage-prep` repository,
- primary branch,
- package manager,
- TypeScript baseline,
- Electron desktop shell,
- React UI shell,
- headless package boundaries,
- test/lint/typecheck/build commands,
- remote backup.

Exit requires:

- clean clone,
- reproducible install,
- reproducible validation,
- repository commands recorded in Source 07.

## RSP-2 — Dependency Admission and Security Baseline

Admit only dependencies required by the first implementation slice.

Establish:

- third-party notices,
- exact dependency identities,
- native/WASM inventory template,
- Electron security defaults,
- untrusted-input policy,
- bounded single-job worker/resource-budget foundation sufficient for Gate B,
- progress/cancellation contract for heavy translation work,
- asset-semantics/preservation baseline,
- cache/invalidation/storage baseline.

Exit requires:

- no unreviewed native/WASM binary,
- dependency inventory matches manifests/lockfile,
- security baseline validated.

## RSP-3 — Prep Canonical Data Foundation

Implement headless canonical models for:

- Prep project,
- source resource-graph identity,
- recipe,
- variant,
- diagnostics,
- provenance,
- output manifest.

Exit requires:

- deterministic serialization,
- schema versioning,
- round-trip tests,
- no Babylon/React/native objects in canonical data.

## RSP-4 — Source Identity and Non-Destructive Recipe Foundation

Implement:

- source resource-graph hashing,
- logical content graph/selection identity,
- immutable source/reference policy,
- external-resource identity and stale detection,
- ordered recipe operations,
- operation classification,
- recipe identity,
- toolchain identity,
- output identity,
- stage/precondition/invalidation-aware `AssetTranslationPlan` resolution.

Exit requires:

```text
same admitted source
+
same canonical recipe
+
same admitted deterministic toolchain
=
reproducible logical output
```

Where a third-party algorithm is not bitwise deterministic across platforms, the limitation must be explicit rather than hidden.

---

# Gate B — First Complete Aesthetic Translation Loop

## RSP-5 — GLB/glTF Intake, Inspection, and Minimal Source Preview

Implement first-class GLB/glTF intake using:

- file-type identification,
- Khronos glTF Validator,
- glTF-Transform.

Inspect:

- meshes,
- primitives,
- materials,
- textures,
- nodes,
- transforms,
- animation clips,
- skeleton/skin presence,
- source-container relationships between meshes/materials/textures/skins/clips,
- bounds,
- extensions,
- diagnostics,
- extension/compression feature classification,
- minimal Babylon source preview sufficient to visually inspect accepted inputs.

Compressed glTF features such as Draco/KTX2/Basis must either have an explicitly admitted decoder or be rejected with `UNSUPPORTED_SOURCE_FEATURE`; partial/silent loading is forbidden.

Exit requires valid, invalid, hostile-ish, unsupported-feature, and edge-case fixture coverage.

## RSP-6 — Static Geometry Translation

Implement:

- cleanup,
- dedup/prune where semantically safe,
- simplification candidates,
- silhouette-aware policy,
- position/attribute quantization candidates,
- before/after metrics,
- first-pass asset-class/screen-relevance budget inputs without freezing unsupported historical claims.

Static props/environment are the first quality target.

CPU-heavy translation must use the bounded background-execution foundation established in RSP-2 rather than blocking the creator UI.

Skinned meshes must remain more conservative until dedicated proof exists.

> **V10 alignment note (added by `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`,
> 2026-09-23; source-alignment/pre-implementation clarification, not new
> implementation authority):** RSP-6's first geometry loop is deliberately
> stronger than one naive simplification pass, built first from
> meshoptimizer's existing attribute-aware/border-protection/priority/
> permissive-fallback capability surface before any second simplifier is
> considered. "Simplification candidates" means a deterministic, reproducible
> **candidate ladder** (`Conservative` / `Balanced` / `Aggressive`), optionally
> targeted at governed logical-content scope (Source 10 §4A), with explicit
> silhouette-deviation, thin-part-risk, and UV-seam/material-boundary-risk
> evidence — not a single opaque reduction percentage and not a hidden
> aesthetic-profile system (Source 05 PD-051, PD-057; Source 08 §16; Source 11
> §§30-31; Source 15 §7). "Position/attribute quantization" is a governed
> creator-facing `Geometry Precision` translation primitive
> (`High`/`Medium`/`Coarse`), distinct from runtime vertex wobble/screen
> snapping, which remain RSP-9/RSM presentation concerns (Source 05 PD-056;
> Source 19 §15). Tangent regeneration beyond existing safe preservation,
> skinned-mesh production simplification, UV regeneration (xatlas), topology
> repair (Manifold), and high→low appearance transfer remain out of this
> first loop and stay owned by RSP-15 unless a separate source-alignment
> decision, backed by golden-corpus evidence, promotes them earlier (Source
> 08 §16.4; Source 11 §26).

## RSP-7 — Texture and Color Translation

Implement:

- high-quality resize,
- palette candidate generation,
- perceptual color analysis,
- ordered-dither candidate,
- alpha diagnostics,
- texture-size budget policy,
- before/after inspection,
- bounded masked texture-operation contract and at least one deterministic mask-driven proof.

The product must distinguish:

- source image,
- translated image,
- preview sampling/filtering behavior.

> **V10 alignment note (added by `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`,
> 2026-09-23; source-alignment/pre-implementation clarification, not new
> implementation authority):** RSP-7 produces deterministic **prepared
> texture bake** output — resize/resample, mask alignment, palette/
> quantization, masked modulation, dithering, and alpha-safe finalization
> applied to a texture's *existing* UV/topology mapping (Source 08 §15;
> Source 11 §35; Source 18 §30). It is not, and must not silently become,
> **appearance-transfer/high→low rebake**, which is required only when
> topology/UV changes make the source mapping unusable and remains RSP-15
> scope, `DEFERRED / EXPLICITLY TRACKED`, subject to the evidence-based
> promotion criterion in Source 11 §26. "Palette candidate generation" and
> "texture-size budget policy" mean a small deterministic **candidate
> ladder** (for example `High Information` / `Balanced` / `Low Information`
> resolution candidates, and `Natural` / `Restricted` / `Harsh` palette
> candidates) — translation primitives, not creator-facing aesthetic-profile
> identities, which remain RSP-10 scope (Source 05 PD-051; Source 11 §30).
> Texture-role-aware processing (color-like vs. data-like texture roles, per
> Source 16 §7) is core correctness for this milestone, not optional polish
> (Source 11 §35A). Dark-detail-collapse diagnostics and a conservative
> preservation candidate, alpha/cutout-safety classification, and
> deterministic mask-driven local modulation (Source 10 §6A, Source 12 §26)
> belong to this first loop; geometry-derived masks (curvature/AO/position
> bakes), full material flattening, automatic face detection, and manual
> texture painting do not (Source 08 §17.4; Source 11 §§32-35).

## RSP-8 — Material Translation Foundation

Implement:

- material inventory,
- PBR complexity diagnostics,
- safe consolidation candidates,
- channel simplification candidates,
- profile-owned material reduction rules.

Do not claim historically exact console material behavior where the product is actually providing an aesthetic approximation.

## RSP-9 — Full Babylon Before/After Review

Implement derived preview:

- original,
- translated,
- A/B toggle,
- split view,
- asset metrics,
- preview-only PS1/early-PS2 presentation aids.

Babylon remains derived.

Preview state must not become canonical asset truth.

## RSP-10 — Aesthetic Profile Engine and Calibration V1

Implement profile contracts and at least two meaningfully distinct profile families:

- `Brutalist PSX Raw`,
- `Clean Early-PS2 Atmospheric`.

A later creator-facing combined preset direction may be:

- `PS1 Survival Horror`.

The canonical profile model must distinguish:

- hardware-inspired constraints,
- aesthetic profile policy,
- genre/art-direction policy.

Gate B must implement and calibrate the hardware-inspired + aesthetic layers. The schema must support genre/art-direction composition, while the first concrete genre policy may remain a production candidate.

Calibration should consider:

- asset class,
- physical/world scale where meaningful,
- expected camera/screen relevance,
- silhouette importance,
- texture information budget,
- geometry information budget.

Exact numeric defaults are not frozen by this roadmap; Source 11 owns profile semantics and quality proof.

## RSP-11 — Generic Prepared Export V1

Export normal downstream files without requiring RetroStage Maker.

Initial target may include:

- GLB/glTF prepared asset,
- translated PNG textures,
- metadata/recipe sidecars.

Exact first export formats are milestone-owned and must be admitted explicitly.

RSP-11 must validate the **final encoded/exported artifact**, not only the pre-encode candidate.

Gate B closes only when a real external asset can complete:

```text
Import
→ Inspect
→ Translate
→ Review
→ Export
```

without mutating the source.

---

# Gate C — Production Asset Translation

## RSP-12 — Translation Diagnostics and Explainability

Add creator-facing explanations:

- what changed,
- why it changed,
- quality warnings,
- destructive-risk warnings,
- unsupported-operation warnings,
- baked vs preview-only labels.

## RSP-13 — Batch Orchestration and Production Job Management

Build on the single-job worker foundation already required by RSP-2.

Implement:

- multi-asset queue orchestration,
- per-item cancellation/retry,
- aggregate progress,
- production resource limits,
- batch candidate processing,
- failure isolation,
- review-required grouping.

## RSP-14 — FBX/OBJ Intake Adapter

Introduce ufbx only after native/WASM admission.

FBX/OBJ must convert into the neutral Prep processing path.

Do not create a second internal canonical model.

## RSP-15 — Advanced Geometry Quality

Investigate/admit as required:

- tangent regeneration,
- skinned-mesh conservative simplification,
- optional xatlas,
- optional Manifold repair candidates,
- topology diagnostics,
- appearance/texture-transfer feasibility for high-to-low workflows where UV/topology changes require rebaking.

> **V10 alignment note (added by `RSP-SOURCES-V10-RSP6-7-ALIGNMENT-CANDIDATE`,
> 2026-09-23):** RSP-15 remains the current, sole owner of high→low
> appearance-transfer/rebake and of every deferral listed in Source 08 §16.4.
> This milestone entry is not opened, started, or reordered by the V10
> source-alignment candidate. Promotion of any deferred item into an earlier
> milestone requires its own source-alignment decision backed by
> golden-corpus evidence (Source 11 §26).

## RSP-16 — Provenance and License Metadata

Implement operational provenance:

- source URL,
- creator,
- license identifier/expression,
- acquisition date,
- attribution requirement,
- redistribution restrictions,
- evidence attachment references,
- hashes,
- modification history.

The application records information; it does not provide legal advice.

## RSP-17 — Prepared Package Contract

Implement a versioned portable prepared package.

`.rsprep` is a candidate extension only until Source 13 explicitly freezes it.

Package may contain:

- prepared assets,
- recipes,
- metadata,
- diagnostics,
- previews,
- provenance,
- hashes,
- manifest,
- explicit exclusion of private cache/scratch state,
- optional versioned TranslationReceipt/BakedDimensionLedger for downstream handoff.

## RSP-18 — Project Library and Variant Management

Support:

- multi-asset Prep projects,
- source/variant relationship,
- profile variants,
- filtering,
- status,
- replace/retranslate workflows.

## RSP-19 — Golden Translation Corpus V1

Create governed test assets with redistribution-safe provenance.

Required quality proof includes:

- props,
- environment modules,
- at least one hero prop,
- at least one skinned character candidate,
- representative textures,
- distinct outputs from the same source under PS1 and early-PS2 profiles.

---

# Gate D — Motion and Secondary Content

## RSP-20 — Animation Inspection

Inspect:

- clips,
- duration,
- sample rates,
- skeleton/bones,
- empty clips,
- track coverage,
- root channel presence,
- naming,
- invalid/empty animation data diagnostics,
- duplicate display-name handling through stable clip identity,
- key-time/channel-target validity,
- loop-seam diagnostics where loop intent is known.

## RSP-21 — Animation Cadence and Motion-Set Readiness

Support non-destructive animation resampling candidates.

Examples:

- 30 → 20 FPS,
- 30 → 15 FPS,
- 60 → selected authored cadence.

Also establish motion-set preparation semantics:

- stable clip identity,
- locomotion/combat/interaction grouping candidates,
- semantic motion-role candidates,
- loop metadata,
- root-motion classification,
- source/prepared cadence,
- skeleton/rest-pose signature.

The tool must not confuse render FPS with animation-pose cadence.

glTF/GLB may carry multiple self-contained animation clips; Prep-specific locomotion/loop/root-motion meaning must remain in versioned Prep metadata rather than relying on filenames alone.

## RSP-22 — Retarget Preparation, Preview, and Optional Bake

Implement:

- skeleton mapping candidates,
- source/target skeleton signatures,
- rest/reference-pose validation,
- retarget profile records,
- target-humanoid metadata,
- Babylon 9 retarget preview where appropriate,
- unmatched-target/bone diagnostics,
- root-position / ground-reference preparation controls where appropriate,
- optional retarget-bake path to a selected compatible target skeleton,
- post-bake animation validation.

Retarget baking is explicit and versioned.

It must not silently replace the source skeleton/clip set.

A future RetroStage-compatible target-skeleton profile may be supported only after the corresponding interchange contract is mature.

## RSP-23 — Motion Roles, Locomotion Organization, and Motion Manifest

Support semantic candidates such as:

```text
Locomotion.Idle
Locomotion.Walk.Forward
Locomotion.Walk.Backward
Locomotion.Strafe.Left
Locomotion.Strafe.Right
Locomotion.Run.Forward
Prop.Flashlight.Hold
Reaction.Hit.Front
```

A versioned MotionReadinessManifest should be able to relate:

- prepared clip identity,
- source clip identity,
- motion role,
- locomotion group/direction,
- loop policy,
- root-motion classification,
- cadence,
- skeleton/rest-pose signature,
- retarget profile/target,
- retarget state (`NONE`, `READY_METADATA`, `PREVIEWED`, `BAKED_TO_TARGET`),
- validation diagnostics.

Motion roles are Prep metadata candidates and do not define RetroStage Maker gameplay semantics unless a future bridge contract maps them explicitly.

A character may export many organized animations in one GLB/glTF-compatible container or in an explicitly selected motion subset where the selected export mode preserves required skeleton/node dependencies.

The motion set must expose one of the preparation/delivery modes:

```text
SOURCE_SKELETON_PREPARED
RETARGET_READY
BAKED_TO_TARGET
```

RSP-23 closes only when role/group metadata remains independent of vendor filenames and creator-facing role suggestions can be reviewed rather than silently treated as gameplay truth.

An exported MotionSet must also prove a homogeneous delivery/physical target class; mixed source-skeleton and target-baked clips require explicit separation or a blocked export.

## RSP-24 — Sprite / Atlas Preparation

Add only if validated demand exists:

- slicing,
- trimming,
- padding,
- atlas packing,
- frame ordering,
- directional-set metadata.

## RSP-25 — Audio Prep Foundation

If opened, prefer a bounded permissive path around:

- miniaudio,
- libsamplerate,
- libebur128.

Initial audio scope may include:

- inspection,
- waveform preview,
- sample-rate conversion,
- silence trim,
- loudness/true-peak analysis,
- fades,
- loop diagnostics.

FFmpeg remains non-default unless separately admitted.

---

# Gate E — Advanced Translation and Interchange

## RSP-26 — Advanced Texture/Color Intake

Only if justified:

- tinyexr,
- DDS/DirectXTex Windows adapter,
- OpenColorIO professional color-management path.

## RSP-27 — Profile Authoring and Versioning

Support:

- profile versions,
- custom profiles,
- derived profiles,
- compatibility rules,
- profile diff,
- migration.

Profiles must remain semantic policy, not opaque blobs of UI slider state.

## RSP-28 — Pack Builder

Prepare multi-asset bundles with:

- consistent profile application,
- provenance,
- manifest,
- diagnostics,
- deterministic organization.

## RSP-29 — Interchange Readiness Review

Before any RetroStage Maker bridge:

- confirm relevant RetroStage Maker asset/import contracts,
- confirm package schema,
- define trust boundary,
- define forward/backward compatibility,
- define creator approval step,
- define double-processing prevention,
- define product-specific profile identity/parity mapping,
- define TranslationReceipt compatibility.

---

# Gate F — RetroStage Maker Bridge

## RSP-30 — RetroStage Prepared Import and Aesthetic Handoff Contract

Define a formal mapping:

```text
Prep prepared package
    ↓
RetroStage import preview
    ↓
creator approval
    ↓
RetroStage canonical import
```

The package itself remains non-canonical to RetroStage Maker.

RSP-30 must prove that already-baked Prep dimensions cannot be silently compounded by equivalent RetroStage processing.

For animation handoff it should also define whether/how a `MotionReadinessManifest` and retarget profile identity are consumed as non-authoritative import hints.

A `BAKED_TO_TARGET` RetroStage-ready path may be promoted only after the corresponding RSM target-skeleton/interchange profile is versioned and stable. Until then, `SOURCE_SKELETON_PREPARED` and generic `RETARGET_READY` remain valid independent outputs.

## RSP-31 — File-Based Bridge

File/package transfer is the first required bridge.

It must work without both applications being open.

## RSP-32 — Optional Direct Handoff

Only after file-based interchange is proven, investigate:

- local protocol,
- local IPC,
- open-in-RetroStage convenience action.

Direct handoff is convenience, not the canonical interoperability foundation.

---

# Gate G — Commercial Product Maturity

## RSP-33 — Clean-Machine Packaging

Prove:

- install,
- launch,
- translate,
- export,
- uninstall/reinstall where relevant,
- native/WASM loading,
- third-party notices.

## RSP-34 — Recovery, Compatibility, and Project Migration

Implement:

- atomic project save,
- recovery,
- schema migration,
- profile migration,
- package compatibility behavior,
- cache/index recovery semantics,
- source-storage portability diagnostics.

## RSP-35 — Commercial Release Candidate

Require:

- dependency/license review,
- security review,
- clean-machine validation,
- quality corpus pass,
- crash/recovery review,
- installer/signing decisions resolved,
- open release-blocking decisions closed.

---

## Appendix A — Roadmap Change Control

A roadmap change must identify:

- the milestone being changed,
- the reason,
- affected source authorities,
- whether product scope changes,
- whether canonical data changes,
- whether dependency/security review changes,
- migration implications.

Do not reorder gates merely to reach visible UI faster.

---

## Appendix B — Explicitly Deferred Until Evidence Exists

The roadmap does not currently authorize:

- cloud processing,
- AI model training on user assets,
- integrated asset marketplace,
- collaborative multi-user editing,
- plugin marketplace,
- universal DCC replacement features,
- runtime game export,
- direct RetroStage project mutation,
- broad 40+ format importer,
- mandatory KTX/Basis/Draco/FFmpeg cooking,
- proprietary format lock-in.

These may only enter through future product decisions.
