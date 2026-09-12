<!-- BEGIN SOURCE: 00_RSP_PROJECT_CHARTER.md -->

# RetroStage Prep — Project Charter

**Document ID:** `00_RSP_PROJECT_CHARTER`  
**Role:** Foundational product, authority, scope, invariants, and non-goals source  
**Project:** RetroStage Prep  
**Working subtitle:** PS1 / PS2 Aesthetic Translation Studio  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE FOUNDATIONAL CHARTER / PRE-REPOSITORY SOURCE FOUNDATION`  
**Repository:** `NOT YET ESTABLISHED BY THIS SOURCE SET`  
**Relationship to RetroStage Maker:** Independent companion/support product; RetroStage Maker remains independent and self-contained  
**Supersedes:** Product-authority claims in the pre-canonical bootstrap document where this source set defines a more precise authority  
**Preserves:** The agreed mission, product boundary, dependency direction, non-destructive translation model, preview/export distinction, and future RetroStage interchange direction

---

## 1. Purpose

This charter defines what RetroStage Prep is, what it is not, which boundaries may not silently change, and how every later source must be interpreted.

Load this source first when planning, reviewing, implementing, or extending RetroStage Prep.

This document is authoritative for:

- product identity,
- product mission,
- relationship to RetroStage Maker,
- canonical/non-canonical ownership boundaries,
- source-preservation rules,
- aesthetic-translation principles,
- commercial-product intent,
- non-goals,
- source-authority interpretation,
- scope-change requirements.

It is not:

- proof that a repository exists,
- proof that any dependency is installed,
- proof that a feature is implemented,
- a live task tracker,
- an exact dependency-version manifest,
- an exact package manifest,
- a release license opinion,
- a substitute for repository inspection,
- a substitute for milestone validation.

---

## 2. Product Identity

RetroStage Prep is an independent desktop asset-preparation and aesthetic-translation application.

Its central purpose is:

> Accept external source content, inspect it, prepare it non-destructively, translate suitable parts of it toward controlled PS1 / PS2-era production aesthetics, with initial proof concentrated on PS1 and early-PS2 families, review the result, and export prepared assets or prepared asset packages for downstream use.

RetroStage Prep is not merely a post-process shader viewer.

The product must be capable of changing actual asset data where appropriate:

- geometry,
- texture data,
- material representation,
- animation sampling/cadence,
- motion metadata,
- source organization,
- provenance metadata.

Some aesthetic characteristics are not appropriate to bake permanently into an asset. Those must remain preview-only or downstream suggestions.

The core conceptual flow is:

```text
EXTERNAL SOURCE
Blender / GLB / glTF / FBX / OBJ / image / animation / approved content library
        ↓
RETROSTAGE PREP
        ↓
Inspect
        ↓
Translate
        ↓
Review
        ↓
Export Prepared Content
        ↓
RETROSTAGE MAKER OR GENERIC DOWNSTREAM TOOL
```

---

## 3. Product Relationship to RetroStage Maker

RetroStage Prep and RetroStage Maker are separate products.

The governing relationship is:

```text
RetroStage Prep
    = external preparation and aesthetic-translation authority

RetroStage Maker
    = canonical game-creation, project, scene, asset-import, runtime, cooking, and export authority
```

RetroStage Prep may produce a package optimized for future RetroStage Maker intake.

It must not:

- mutate a RetroStage Maker project directly by default,
- invent RetroStage Maker canonical asset identity,
- own RetroStage Maker import settings,
- own RetroStage Maker gameplay semantics,
- replace RetroStage Maker validation,
- replace RetroStage Maker cooking,
- replace RetroStage Maker game export,
- make RetroStage Maker dependent on RetroStage Prep for its normal creator path.

A future bridge must remain an explicit interoperability contract.

---

## 4. RetroStage Prep Canonical Authority

RetroStage Prep is allowed to have its own canonical project data.

That data is canonical **only for RetroStage Prep**.

Candidate canonical Prep entities include:

- `PrepProject`,
- `SourceAssetRecord`,
- `SourceIdentity`,
- `TranslationRecipe`,
- `TranslationProfileReference`,
- `PreparedVariantRecord`,
- `InspectionResult`,
- `DiagnosticRecord`,
- `ProvenanceRecord`,
- `PreparedOutputManifest`,
- `PreparedPackageManifest`.

Babylon.js scene objects, React component state, worker objects, native-library objects, transient preview resources, and RetroStage Maker objects must not become canonical Prep data.

The detailed data contract is owned by Source 10.

---

## 5. Non-Destructive Foundation

The source asset must remain unchanged by default.

The conceptual invariant is:

```text
SOURCE
+
RECIPE
+
TOOLCHAIN IDENTITY
=
PREPARED OUTPUT
```

A user must be able to understand:

- which original source was used,
- what operations were requested,
- what profile was applied,
- what output was generated,
- which diagnostics were produced,
- which parts are baked and which are preview-only.

In-place destructive mutation is not the default authoring model.

---

## 6. Aesthetic Translation Principle

RetroStage Prep must translate rather than blindly degrade.

A valid PS1 / PS2-era translation may coordinate:

- geometry economy,
- silhouette preservation,
- position/attribute precision,
- texture resolution,
- palette behavior,
- dithering,
- material simplification,
- normal/tangent policy,
- animation cadence,
- presentation preview.

The product must not imply:

> Any modern asset can be converted automatically into historically authentic PS1 or PS2 artwork.

The product may truthfully aim to produce:

> Controlled, production-oriented PS1 / PS2-era aesthetic candidates—initially proven through PS1 and early-PS2 families—that reduce the manual work needed before downstream game authoring.

---

## 7. Baked Output vs Preview vs Downstream Suggestion

Every translation operation must belong to one of these semantic classes:

### `BAKED_ASSET_OPERATION`
Changes exported prepared asset data.

Examples:

- mesh simplification,
- texture resize,
- palette reduction,
- animation resampling,
- material consolidation.

### `PREVIEW_ONLY`
Changes only RetroStage Prep's preview.

Examples may include:

- CRT visualization,
- temporary low-resolution framebuffer simulation,
- comparison overlays.

### `DOWNSTREAM_SUGGESTION`
Records a recommendation for RetroStage Maker or another downstream tool without falsely baking it into the asset.

Examples may include:

- suggested runtime vertex-snap strength,
- suggested scene fog family,
- suggested target presentation resolution,
- suggested temporal-character profile.

No UI may blur these categories.

---

## 8. Supported Content Families

Long-term product families are:

1. 3D asset intake and translation,
2. texture/image translation,
3. material simplification,
4. animation/motion preparation,
5. provenance/license metadata,
6. audio preparation/preflight,
7. sprite/atlas preparation,
8. prepared package assembly,
9. batch processing,
10. future RetroStage Maker interchange.

Not all families must be implemented at once.

Architecture may anticipate a family without creating empty packages or pretending the feature exists.

---

## 9. Creator Experience Principle

The default experience should be task-oriented, not library-oriented.

The user should think in terms such as:

- Reduce Geometry,
- Preserve Silhouette,
- Make Texture Coarser,
- Reduce Color Range,
- Prepare Animation Cadence,
- Inspect Retarget Compatibility,
- Compare Original vs Translated,
- Export for RetroStage.

The creator should not need to understand which third-party library performs the low-level work.

An Advanced mode may expose deeper controls without making those controls mandatory for the normal path.

---

## 10. Commercial Intent

RetroStage Prep is intended to remain compatible with proprietary commercial distribution.

Default dependency policy therefore favors permissive licenses such as:

- MIT,
- Apache-2.0,
- BSD-2-Clause,
- BSD-3-Clause,
- ISC,
- Zlib,
- CC0 where applicable,
- similarly permissive terms after review.

Native, WASM, bundled binary, codec, patent-sensitive, dual-license, copyleft, non-commercial, or ambiguous components require explicit admission.

Source 06 owns dependency and commercial-license policy.

---

## 11. Repository Independence

The recommended repository is separate from RetroStage Maker.

Preferred working name:

```text
retrostage-prep
```

Reasons include:

- independent release lifecycle,
- independent dependency graph,
- isolated native/WASM experiments,
- independent commercial evolution,
- independent issue/roadmap history,
- safer failure containment,
- explicit future interchange boundary.

A monorepo with RetroStage Maker is not the default direction.

---

## 12. Foundational Non-Goals

RetroStage Prep is not intended to become:

- a general-purpose game engine,
- a Blender replacement,
- a full 3D modelling suite,
- a sculpting suite,
- a general-purpose DCC,
- a full texture-painting suite,
- a DAW,
- a universal file converter,
- a universal FBX repair product,
- a general shader IDE,
- a full animation authoring package,
- a second RetroStage Maker editor,
- a game runtime,
- a game exporter,
- a second canonical RetroStage Maker asset database.

Any proposal that pushes the product toward these roles requires explicit scope review.

---

## 13. Source Authority Order

When two statements appear to conflict, use the source responsible for the question.

| Question | Authority |
|---|---|
| What is the product and what may not silently change? | Source 00 |
| What is the milestone order? | Source 01 |
| What is physically/currently true? | Source 02 plus repository inspection |
| Which package owns a responsibility? | Source 03 |
| How is work implemented/reviewed/closed? | Source 04 |
| Which durable product decisions are adopted/deferred/open? | Source 05 |
| Which dependencies/licenses are allowed? | Source 06 |
| Which repository commands and validation gates are authoritative? | Source 07 plus repository manifests |
| What is active now? | Source 08 |
| What is historical/reference-only? | Source 09 |
| What is canonical Prep data and recipe meaning? | Source 10 |
| What does an aesthetic profile mean and how is quality judged? | Source 11 |
| How should the UI/workspaces behave? | Source 12 |
| What may be exported and how does interchange work? | Source 13 |
| What are the security/untrusted-input/native boundaries? | Source 14 |
| What is the comprehensive feature/scope inventory? | Source 15 |
| What source/normalized asset semantics and preservation rules apply? | Source 16 |
| What cache/storage/derived-artifact lifecycle applies? | Source 17 |
| What transient processing IR/stage/order contract applies? | Source 18 |
| How is Prep-to-RetroStage aesthetic handoff/double-processing prevented? | Source 19 |


Repository reality outranks source claims about physical implementation.

Sources outrank historical research for durable product intent.

---

## 14. Change Control

Changes to any of the following require an explicit charter-level decision:

- product identity,
- RetroStage Maker independence,
- non-destructive foundation,
- canonical authority boundary,
- generic-export availability,
- prepared-output vs game-export distinction,
- proprietary-commercial compatibility goal,
- baked/preview/suggestion semantic separation,
- product non-goals.

No implementation task may silently redefine these through code.

---

## 15. Asset Integrity Invariant

No translation operation may silently discard known source semantics merely because a third-party processing library does not support them.

Source 16 defines preservation and unsupported-feature behavior.

## 16. Derived-State Invariant

Cache, previews, scratch files, and worker intermediates are derived state.

They must not become hidden canonical authority.

Source 17 defines lifecycle and invalidation rules.


---

## 17. Processing-Order Invariant

A canonical recipe expresses authoring intent.

Execution order is resolved under Source 18.

The UI may not create arbitrary technically invalid operation order merely because operations are editable.

## 18. Cross-Product Aesthetic Boundary

RetroStage Prep and RetroStage Maker may both provide retro-oriented asset processing.

This is allowed only if:

- profile machine identity remains product-specific,
- Prep reports which aesthetic dimensions were already baked,
- RetroStage Maker remains final import/cooking/runtime authority,
- equivalent processing is not silently compounded.

Source 19 is authoritative.


---

## 19. Source Container vs Logical Content

A source file/container is not assumed to contain exactly one logical asset element.

A single source may contain:

- multiple meshes/primitives,
- multiple materials,
- multiple texture/image resources,
- multiple nodes,
- one or more skins/skeletons,
- multiple animation clips,
- cameras/lights/metadata.

Prep must inspect and preserve this content graph rather than flattening `one file = one thing`.

Recipe targeting and export assembly may operate on the complete source container or explicit logical content selections according to Source 10.


---

## 20. Bounded Masked Texture Translation

RetroStage Prep may support non-destructive masked texture operations when they improve aesthetic translation quality.

A mask is an operation input/modulator, not permission to become a full texture-painting or Photoshop/Substance replacement.

Masked operations may influence prepared texture data such as:

- local palette strength,
- local color/chroma/contrast shaping,
- local dither strength,
- local detail suppression,
- grime/wear-style procedural modulation,
- alpha-aware treatment.

The resulting texture may be baked into prepared PNG/GLB/glTF output.

General-purpose painting, arbitrary layer compositing, and unrestricted image-editor scope remain non-goals unless explicitly reconsidered.

## 21. Motion-Readiness Boundary

RetroStage Prep may organize, normalize, validate, retarget-preview, and optionally retarget-bake animation clips so they arrive downstream as a clean motion set.

Prep may prepare:

- clip identity,
- semantic motion-role candidates,
- locomotion grouping,
- loop metadata,
- root-motion classification,
- cadence,
- skeleton/rest-pose identity,
- retarget mappings and diagnostics.

RetroStage Maker remains authority for:

- canonical animation asset identity,
- gameplay state machines,
- locomotion controller semantics,
- transition policy,
- gameplay markers/events,
- runtime movement authority.

Prep prepares motion data; it does not author the final RSM gameplay animator.


---

## 22. Motion Delivery Modes

RetroStage Prep may prepare animation content at three distinct delivery levels.

### `SOURCE_SKELETON_PREPARED`

The source skeleton/node hierarchy remains the animation target.

Prep may still:

- inspect and clean clip metadata,
- resample cadence,
- classify loop/root-motion behavior,
- organize locomotion/motion roles,
- validate the source skeleton/rest pose,
- export a clean multi-clip motion set.

### `RETARGET_READY`

The animation remains source-skeleton based, but Prep additionally carries validated target-preparation evidence such as:

- target skeleton/profile reference,
- source/target skeleton signatures,
- bone/node mapping,
- rest/reference-pose compatibility,
- unmatched-target diagnostics,
- retarget options.

This state does not claim that retargeting has been baked.

### `BAKED_TO_TARGET`

Prep has explicitly retargeted selected animation clips to a specific target skeleton/profile and validated the resulting prepared clips.

The output is target-bound and must identify that target.

These modes are not RetroStage Maker gameplay states.

They describe how prepared motion data is delivered.

## 23. Clean Motion Handoff Invariant

A motion set is not considered clean merely because animation playback works.

Preparation should account for:

- stable clip identity,
- valid target channels,
- monotonic/valid key times,
- empty/invalid clip diagnostics,
- loop-seam diagnostics where loop is intended,
- root-motion classification,
- cadence identity,
- skeleton/rest-pose identity,
- retarget state and target identity when applicable.

RetroStage Maker remains responsible for final canonical animation import, gameplay state-machine semantics, transition policy, markers/events, and runtime movement authority.


---

## 24. Motion-Set Homogeneity Invariant

One exported `MotionSet` must describe one coherent physical animation-target class.

For a single exported set:

- one `deliveryMode` applies to the set,
- source-skeleton delivery uses one compatible source/prepared skeleton target class,
- `BAKED_TO_TARGET` uses one declared target skeleton/profile identity,
- clips that do not satisfy the selected delivery mode must not be silently mixed into that set.

If some clips cannot satisfy the selected target/delivery mode, Prep must:

- block the set export until corrected,
- exclude them through an explicit reviewed selection,
- or place them in a separate `MotionSet` with the appropriate delivery mode.

This avoids one manifest claiming a single target while physical animation tracks point to incompatible skeleton targets.


---

<!-- BEGIN SOURCE: 01_RSP_CANONICAL_ROADMAP.md -->

# RetroStage Prep — Canonical Roadmap

**Document ID:** `01_RSP_CANONICAL_ROADMAP`  
**Role:** Canonical milestone order, gate structure, and maturity criteria  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE ROADMAP AUTHORITY / PRE-REPOSITORY`  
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


---

<!-- BEGIN SOURCE: 02_RSP_CURRENT_PROJECT_STATE.md -->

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


---

<!-- BEGIN SOURCE: 03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md -->

# RetroStage Prep — Architecture and Package Map

**Document ID:** `03_RSP_ARCHITECTURE_AND_PACKAGE_MAP`  
**Role:** Application architecture, ownership boundaries, package rules, and derived-system map  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10 (architecture content unchanged from V8-FREEZE1;
physical-topology note added 2026-09-11 by the V9 RSP-1-alignment candidate;
identity finalized 2026-09-12 by RSP-1F promotion preparation; State line
corrected 2026-09-12 by RSP-1F-CORR3 from an unconditional "RSP-1, CLOSED"
claim to gated wording)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision;
architecture/package intent below is otherwise byte-identical to
`RSP-SOURCES-V8-FREEZE1`)  
**State:** `ACTIVE ARCHITECTURE AUTHORITY / apps/desktop AND packages/contracts PHYSICALLY ESTABLISHED (RSP-1 PHYSICAL SCOPE); RSP-1 CLOSED / PASS EFFECTIVE ONLY UPON VERIFIED PROMOTION OF RSP-SOURCES-V9-FREEZE1 — NOT YET EFFECTIVE; ALL OTHER PACKAGES BELOW REMAIN NOT CREATED`

---

## 1. Core Architectural Principle

RetroStage Prep separates:

```text
canonical Prep data
≠
translation execution
≠
Babylon preview
≠
React UI
≠
native/WASM objects
≠
exported prepared files
```

One authority must exist per responsibility.

---

## 2. Top-Level Architecture

```text
┌──────────────────────────────────────────────────────────────┐
│                       apps/desktop                           │
│ Electron shell + React creator UI                           │
└──────────────────────────────┬───────────────────────────────┘
                               │ typed commands / queries
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                    canonical Prep domain                     │
│ project / source / recipe / variant / provenance / outputs  │
└──────────────────────────────┬───────────────────────────────┘
                               │ jobs
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                   translation execution                      │
│ intake / geometry / textures / color / animation / export   │
└─────────────────────┬───────────────────┬────────────────────┘
                      │                   │
                      ▼                   ▼
              worker execution      native/WASM adapters
                      │
                      ▼
┌──────────────────────────────────────────────────────────────┐
│                    derived Babylon preview                   │
│ original / translated / comparison / animation preview      │
└──────────────────────────────────────────────────────────────┘
```

---

## 3. Candidate Repository Topology

```text
retrostage-prep/
│
├── apps/
│   └── desktop/
│
├── packages/
│   ├── contracts/
│   ├── project-domain/
│   ├── intake/
│   ├── asset-semantics/
│   ├── inspection/
│   ├── translation-core/
│   ├── processing-ir/
│   ├── processing-jobs/
│   ├── geometry/
│   ├── textures/
│   ├── color/
│   ├── materials/
│   ├── animation/
│   ├── preview-babylon/
│   ├── provenance/
│   ├── workspace-storage/
│   ├── export/
│   └── native-processing/     # only when first native boundary is admitted
│
├── docs/
│   ├── architecture/
│   ├── decisions/
│   ├── dependency-admission/
│   └── research/
│
├── third-party/
│   ├── THIRD_PARTY_NOTICES.md
│   └── NATIVE_WASM_INVENTORY.md
│
├── tests/
│   ├── fixtures/
│   ├── golden/
│   └── translation/
│
└── sources/
    └── canonical project sources
```

This is a candidate map.

Do not create empty packages merely because they appear here.

A new package requires a real ownership boundary.

### 3.1 Physical Topology Status (added by V9 RSP-1-alignment candidate, 2026-09-11; corrected 2026-09-12 by RSP-1E-CORR2)

As of repository commit `33e72f00e682e6ef16f4672026bd14f6864af071` (RSP-1D-CORR1,
pushed), physically established against the candidate map above:

```text
apps/desktop                 PHYSICALLY ESTABLISHED (RSP-1B) — Electron main
                              process, isolated preload, React renderer.
                              Shell only; no product/domain functionality.
packages/contracts            PHYSICALLY ESTABLISHED (RSP-1C) — headless
                              shared TypeScript contracts (SchemaVersion,
                              DiagnosticSeverity, Diagnostic). Zero
                              dependencies. No Electron/React/Babylon/DOM/
                              native import.
docs/dependency-admission/     PHYSICALLY ESTABLISHED — contains the accepted
                              RSP-1A and RSP-1B dependency-admission records
                              (`RSP-1A_TOOLCHAIN_ADMISSION.md`,
                              `RSP-1B_DESKTOP_SHELL_ADMISSION.md`). This is
                              documentation, not a package; it establishes no
                              new ownership boundary.
```

Every candidate **package** listed in §3 other than `packages/contracts`
(`project-domain`, `intake`, `asset-semantics`, `inspection`,
`translation-core`, `processing-ir`, `processing-jobs`, `geometry`,
`textures`, `color`, `materials`, `animation`, `preview-babylon`,
`provenance`, `workspace-storage`, `export`, `native-processing`) **remains
uncreated**. No empty scaffold packages exist in the repository.

Of the `docs/` subdirectories shown in the candidate map above,
`docs/architecture/`, `docs/decisions/`, and `docs/research/` remain
uncreated; only `docs/dependency-admission/` physically exists (see above).
`third-party/`, `tests/`, and `sources/` (and every subdirectory shown under
them in the candidate map) remain uncreated.

For completeness: the pushed baseline repository at
`33e72f00e682e6ef16f4672026bd14f6864af071` also physically contains
`docs/tooling/` — RSP-1E process documentation (agent-tooling notes). Two
further local working-tree directories, `docs/repository/` (physical-
commands and closure records) and `docs/source-alignment/` (the Source 07
alignment-gap disclosure), exist on disk but are untracked and are **not**
yet part of the pushed baseline repository at that commit. None of
`docs/tooling/`, `docs/repository/`, or `docs/source-alignment/` are
instances of the candidate package/directory topology shown in §3 above;
they establish no new package, no new ownership boundary, and no change to
architecture intent.

This note records physical fact only; it changes no ownership boundary, no
architectural intent, and no future milestone scope defined elsewhere in
this source.

---

## 4. Package Ownership

### `contracts`

Owns stable shared TypeScript contracts:

- IDs,
- schema-version types,
- diagnostic types,
- operation-classification enums,
- public package interfaces.

Must remain headless.

### `project-domain`

Owns canonical Prep project semantics:

- project serialization,
- source records,
- recipes,
- variants,
- provenance references,
- output manifests,
- migration.

No Babylon, React, Electron, DOM, GPU, or native dependency.

### `intake`

Owns:

- source detection,
- safe file opening,
- format adapter dispatch,
- input metadata.

Does not own aesthetic translation.

### `asset-semantics`

Owns normalized semantic contracts used across adapters and translation:

- coordinate/unit conventions,
- color/data-channel roles,
- preservation classifications,
- extension support classes,
- source feature compatibility.

Source 16 is authoritative.

### `inspection`

Owns normalized inspection results:

- geometry inventory,
- material inventory,
- texture inventory,
- animation inventory,
- skeleton inventory,
- validation translation.

### `translation-core`

Owns canonical-to-semantic resolution:

- profile-composition resolution,
- resolved recipe construction,
- user override application,
- baked/preview/suggestion classification,
- creator-facing translation intent.

It does **not** own executable operation ordering or `AssetTranslationPlan` construction.

Those belong to `processing-ir` / Source 18.

### `processing-ir`

Owns executable processing semantics behind Source 18:

- AssetTranslationPlan construction,
- stage identifiers and ordering,
- operation preconditions,
- invalidation relationships,
- capability resolution,
- required technical repair insertion,
- semantic processing projections.

It consumes a **resolved recipe**; it does not resolve aesthetic profiles.

It must remain noncanonical and must not become a public interchange format by accident.

### `processing-jobs`

Owns:

- bounded background jobs,
- cancellation,
- progress,
- worker-safe payloads,
- resource budgets,
- task telemetry internal to the app.

Piscina may be an implementation detail here.

### `geometry`

Owns Prep geometry operations and policy adapters:

- simplification,
- cleanup,
- quantization,
- tangent-rebuild request,
- geometry diagnostics.

Third-party libraries do not own creator-facing semantics.

### `textures`

Owns:

- resize operations,
- palette application,
- dither application,
- alpha handling,
- bounded mask descriptors / mask-resampling policy,
- masked texture-operation execution,
- texture outputs.

It does not own a general-purpose paint/layer editor.

### `color`

Owns Prep-facing color-analysis abstractions:

- color-space conversion,
- perceptual distance,
- palette diagnostics,
- gamut behavior.

Color.js may implement primitives.

### `materials`

Owns:

- material simplification candidates,
- channel reduction,
- consolidation policy,
- material diagnostics.

### `animation`

Owns:

- clip inspection,
- cadence/resampling semantics,
- source/target skeleton signatures,
- skeleton mapping records,
- rest-pose/retarget-preparation metadata,
- retarget preview/bake evidence,
- motion-role metadata,
- locomotion grouping metadata,
- `MotionReadinessManifest` semantics,
- motion delivery-mode semantics,
- vendor/source-name-independent semantic role assignment records,
- clean-motion validation summaries.

Babylon may execute/preview selected retarget operations, but does not own canonical motion metadata.

Babylon may preview/execute selected retarget behavior but does not own canonical animation metadata.

### `preview-babylon`

Owns derived presentation:

- source preview,
- translated preview,
- split/A-B view,
- preview-only PSX/PS2 presentation,
- retarget preview,
- animation playback.

No Babylon object may leak into persisted canonical data.

### `provenance`

Owns:

- source origin metadata,
- license identifiers/expressions,
- attribution fields,
- evidence references,
- acquisition metadata,
- modification history.

It records operational metadata; it does not provide legal advice.

### `workspace-storage`

Owns storage-class implementation behind Source 17:

- source references/managed copies,
- cache keys and invalidation,
- job scratch locations,
- adopted prepared-output storage,
- GC/disk-budget behavior,
- atomic project persistence helpers.

Cache is never canonical authority.

### `export`

Owns:

- generic prepared export,
- TranslationReceipt/BakedDimensionLedger serialization when enabled,
- package manifest assembly,
- package validation,
- versioned interchange serialization.

It must not create RetroStage Maker canonical identity.

### `native-processing`

Exists only when needed.

Owns all C/C++ native bridges such as:

- ufbx,
- xatlas,
- Manifold,
- native audio libraries.

High-level packages depend on typed interfaces, not raw native APIs.

---

## 5. Canonical Mutation Rule

Canonical Prep data changes through domain-authorized commands/functions.

Forbidden canonical mutation sources include:

- React component effects,
- Babylon callbacks,
- file watchers,
- worker completion handlers without command validation,
- native callbacks,
- import parser objects,
- direct JSON object mutation from UI.

Derived systems submit results back through validated domain boundaries.

---

## 6. Source Identity

Source identity should be stable and content-aware.

Candidate ingredients:

```text
SourceAssetId
SourcePathReference
SourceGraphHash
DetectedFormat
AcquisitionMetadata
```

Path alone must not be treated as sufficient identity.

For multi-resource sources such as `.gltf` + `.bin` + textures, identity must cover the resolved resource graph rather than only the root file.

A moved source may remain logically identifiable if the governed source/resource-graph identity matches and the user confirms/accepts the relink policy.

Exact relink semantics are Source 10-owned.

---

## 7. Translation Execution

The `processing-ir` layer produces an `AssetTranslationPlan` from a resolved recipe.

Example:

```text
Resolved Recipe
    ↓
AssetTranslationPlan
    ├── Validate
    ├── Geometry Simplify
    ├── Tangent Rebuild
    ├── Texture Resize
    ├── Palette Reduction
    └── Output Validation
```

Workers execute operations.

Workers return results/evidence.

The canonical domain decides whether a result may be adopted as a new prepared variant.

---

## 8. Preview Architecture

Preview is always derived from canonical/project data and prepared candidates.

Preferred rule:

```text
Canonical Prep Data
       ↓
Preview Projection
       ↓
Babylon.js
```

Never:

```text
Babylon.js object
       ↓
implicitly becomes canonical Prep truth
```

The same rule applies to temporary texture canvases and native mesh representations.

---

## 9. UI Architecture

The creator UI is organized around:

```text
LIBRARY
TRANSLATE
REVIEW
EXPORT
```

Asset-specific central surfaces may include:

- 3D viewport,
- texture comparison,
- animation timeline/preview,
- waveform.

The surrounding mental model remains stable.

Source 12 owns UI/workspace semantics.

---

## 10. Headless Requirement

At minimum these must remain testable without Electron/React/Babylon/GPU:

- project serialization,
- recipes,
- profile resolution,
- source identity,
- inspection result schemas,
- diagnostics,
- provenance records,
- export manifests,
- package validation,
- most translation planning.

Where actual image/mesh algorithms require native/WASM execution, high-level policy remains separately testable.

---

## 11. Future RetroStage Bridge Boundary

RetroStage Maker bridge code must live behind a dedicated adapter/interchange boundary.

It may understand:

- RetroStage-supported prepared-package version,
- mapping hints,
- downstream suggestions.

It must not cause the core project-domain packages to import RetroStage Maker code.

---

## 12. Architecture Rejections

Do not adopt:

- one giant Electron renderer owning all state and processing,
- direct UI-to-native calls,
- Babylon as project database,
- one package per feature toggle,
- a second canonical model for FBX,
- silent asset overwrite,
- package format without schema version,
- RetroStage-specific assumptions inside generic translation primitives.

---

## 13. Processing Representation Boundary

Format adapters may use third-party/native internal representations transiently.

The normalized translation path must expose Prep-owned semantic data/contracts so:

```text
FBX parser model
GLTF-Transform document
Babylon scene
native mesh object
```

do not independently define asset meaning.

Source 16 owns the semantic normalization/preservation contract.

## 14. Cache and Workspace Boundary

`workspace-storage` implements Source 17.

Canonical project data may reference adopted outputs and source identities.

It must not require private cache keys or temporary worker paths to remain semantically valid.


---

## 15. Cross-Product Profile Boundary

Prep profile IDs use Prep-owned machine identity.

RetroStage Maker profile IDs remain separate.

Shared display names do not imply object identity.

Source 19 owns parity/handoff semantics.


---

## 16. Source Container and Content Graph

`intake` and `inspection` must represent a source container that may own/reference many logical content items.

Conceptual relationship:

```text
SourceContainer
├── MeshContent[]
├── MaterialContent[]
├── TextureContent[]
├── SkinContent[]
├── AnimationClipContent[]
├── NodeContent[]
└── OtherSupportedContent[]
```

Logical content IDs are Prep-owned inspection/domain identities.

They do not replace native/glTF object identities and must remain stable enough for recipe targeting within the same admitted source graph.

## 17. Execution-Domain Separation

Three outputs of authoring resolution are distinct:

```text
ResolvedRecipe
├── Baked asset operations
├── Preview configuration
└── Downstream suggestions
```

Only baked asset operations become the Source 18 `AssetTranslationPlan`.

Preview configuration goes to `preview-babylon`.

Downstream suggestions go to export/handoff metadata where appropriate.


---

## 18. Motion Role Authority Boundary

Animation file/clip names are useful evidence but are not canonical semantic truth.

Prep-owned motion metadata should distinguish:

```text
source display name
stable MotionClipId
suggested semantic role
confirmed semantic role
role-assignment origin
```

Role assignment origin may distinguish:

- creator-confirmed,
- imported trusted metadata,
- deterministic preset/rule,
- heuristic suggestion.

Heuristic suggestions must not silently become RetroStage Maker gameplay semantics.

## 19. Motion Delivery Architecture

The `animation` package owns preparation state:

```text
SOURCE_SKELETON_PREPARED
RETARGET_READY
BAKED_TO_TARGET
```

The `export` package serializes the selected mode.

The `preview-babylon` package may visualize source/target motion but does not decide that a retarget is baked.

`processing-ir` owns actual retarget-bake execution only when `BAKED_TO_TARGET` is requested.

---

<!-- BEGIN SOURCE: 04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW.md -->

# RetroStage Prep — Engineering and Review Workflow

**Document ID:** `04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW`  
**Role:** Authoritative engineering process, evidence, review, correction, commit, and closure workflow  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE WORKFLOW AUTHORITY / PHYSICAL REPOSITORY NOT YET ESTABLISHED`

---

## 1. Purpose

This source defines how work is:

- selected,
- scoped,
- implemented,
- validated,
- reviewed,
- corrected,
- committed,
- pushed,
- closed,
- source-aligned.

The goal is to prevent attractive preview output, agent confidence, or a passing isolated test from being mistaken for a reliable asset-production capability.

---

## 2. Core Workflow Invariants

1. One active implementation task at a time unless explicitly partitioned.
2. Every repository task begins with baseline identity inspection.
3. Every task has allowed and forbidden scope.
4. Repository reality outranks source claims about implementation.
5. Canonical Prep data changes only through approved domain authorities.
6. Dependency admission precedes first production use.
7. Native/WASM introduction requires a dedicated review.
8. Untrusted-input work requires security/resource-budget review.
9. Source assets must not be silently overwritten.
10. Translation validation must include output validity, not only code tests.
11. A visual result does not close a translation task without structural and preservation evidence.
12. Preview-only behavior does not prove exported-asset behavior.
13. Generic export and RetroStage interchange are separate proofs.
14. Temporary fixtures/artifacts must be removed or deliberately retained with provenance.
15. Coding agents do not commit/push/reset/rebase/amend/history-rewrite without explicit authorization.
16. Commit closure requires post-commit validation.
17. Remote-safety closure requires verified push.
18. Source updates happen after accepted implementation changes, not before evidence.
19. Cosmetic preferences do not justify reopening a materially correct closure.
20. Material contradictions block closure.

---

## 3. Standard Task Lifecycle

```text
ENTRY
↓
BASELINE
↓
CONTRACT
↓
IMPLEMENT
↓
TARGETED VALIDATION
↓
AFFECTED REGRESSION
↓
CANONICAL VALIDATION
↓
EXACT DIFF REVIEW
↓
INDEPENDENT REVIEW WHEN REQUIRED
↓
STAGE
↓
COMMIT
↓
POST-COMMIT VALIDATION
↓
PUSH WHEN REQUIRED
↓
SOURCE ALIGNMENT
↓
CLOSE
```

---

## 4. Entry Evidence

A repository task should record:

- branch,
- HEAD commit,
- clean/dirty state,
- untracked files,
- relevant package versions,
- relevant dependency identities,
- active source/milestone,
- exact allowed paths,
- exact forbidden paths.

For translation-algorithm work also record:

- source fixture identity/hash,
- expected output class,
- profile/version,
- quality/metric expectations.

---

## 5. Translation Task Evidence

A translation task may require several evidence classes:

### Structural evidence
- input parses,
- output parses,
- validator passes or expected warnings are explained,
- schema/manifest is valid.

### Semantic evidence
- requested recipe operation actually occurred,
- baked/preview/suggestion classification is correct,
- source remained unchanged.

### Metric evidence
Examples:
- triangle counts,
- texture dimensions,
- palette size,
- animation sample rate,
- output hashes.

Metrics are evidence, not the entire quality judgement.

### Visual evidence
- source vs output comparison,
- golden/reference review,
- artifact-specific screenshots where appropriate.


### Preservation evidence
- coordinate/unit normalization accounted for,
- morph/skin/vertex/custom attributes accounted for,
- extensions classified,
- unsupported features block rather than silently disappear,
- post-translation structural validation.

### Profile-resolution evidence
- profile composition is resolved once into the canonical resolved recipe,
- execution planning does not re-read current profile defaults to change aesthetic intent,
- old recipes remain reproducible when profile definitions evolve.

### Masked-texture evidence
Where masked texture operations are used:
- mask identity/type is recorded,
- mask resampling/transform is reproducible,
- masked operation scope is visible,
- source texture remains unchanged,
- baked output is validated separately from preview.

### Motion-delivery evidence
- delivery mode is explicit,
- one exported MotionSet has one coherent physical target class,
- `SOURCE_SKELETON_PREPARED` output does not falsely claim a target skeleton,
- `RETARGET_READY` carries target-preparation evidence but no baked-retarget claim,
- `BAKED_TO_TARGET` records and validates exact target identity,
- semantic role suggestions are distinguishable from creator-confirmed assignments,
- vendor filenames are not the sole machine authority.

### Motion-readiness / retarget evidence
Where animation preparation is used:
- source clip identities are preserved,
- skeleton/rest-pose signatures are recorded,
- role/loop/root-motion metadata are explicit,
- retarget unmatched targets are reported,
- source rest pose precondition is satisfied for Babylon retargeting,
- retarget-baked clips are revalidated and remain bound to their target-skeleton identity.

### Final-artifact evidence
- encoded/exported artifact parses after encoding,
- final hashes are computed from the physical artifact,
- package manifest references final file hashes,
- pre-encode validation is not treated as final export validation.

### Processing-order evidence
- operation stage is valid,
- preconditions are satisfied,
- invalidations are resolved,
- inserted technical repair operations are visible,
- no arbitrary UI ordering creates semantically invalid output.

### Cross-product handoff evidence
Where a RetroStage-targeted package is involved:
- TranslationReceipt matches output hashes,
- baked dimensions are declared,
- preview-only dimensions are not declared baked,
- product-specific profile identity is preserved.

### Cache/lifecycle evidence
- changed source/recipe/toolchain does not reuse stale cache,
- cancelled/failed worker outputs remain unadopted,
- cache deletion does not alter canonical project meaning,
- source/adopted outputs are not removed by cache cleanup.

### Reproducibility evidence
- source resource-graph hash,
- recipe hash,
- toolchain identity,
- repeat-run comparison.

---

## 6. Golden Fixture Discipline

Test fixtures must have known provenance and redistribution rights.

Do not use random commercial marketplace assets in committed public test fixtures.

Fixture classes should include:

- tiny minimal valid files,
- malformed/invalid files,
- realistic props,
- realistic environment modules,
- skinned character,
- animation set,
- alpha textures,
- pathological high-poly inputs,
- suspicious archives/paths for security tests.

Golden outputs must be versioned carefully.

A golden output change requires explanation; do not mass-update snapshots to hide regressions.

---

## 7. Quality Review

Aesthetic translation cannot be validated only with unit tests.

For profile-sensitive work, review should ask:

- Is the result meaningfully different from the source?
- Is the source's readable silhouette preserved where intended?
- Did reduction destroy important authored identity?
- Does PS1 output look different from early-PS2 output for the right reasons?
- Are preview-only effects being mistaken for baked output?
- Is the result useful without requiring extensive repair?
- Are warnings honest when the tool cannot safely automate a decision?

Source 11 owns formal profile-quality criteria.

---

## 8. Dependency Admission Workflow

Before first production import:

1. identify exact package/repository,
2. identify exact version/commit,
3. inspect license,
4. inspect package metadata,
5. inspect transitive dependencies,
6. inspect bundled native/WASM artifacts,
7. record notices/attribution,
8. classify role,
9. add targeted validation,
10. update Source 06 physical-admission record after acceptance.

A permissive top-level license is not enough when binary/transitive terms differ.

---

## 9. Native/WASM Review

Additional evidence:

- source repository,
- build path,
- binary identity,
- SHA-256,
- supported platform/architecture,
- ABI assumptions,
- sandbox/process boundary,
- crash behavior,
- memory/resource limits,
- package inclusion,
- clean-machine load proof.

---

## 10. Security Review for Untrusted Inputs

Any parser or archive feature should test:

- oversized inputs,
- malformed files,
- path traversal,
- archive traversal,
- extension/content mismatch,
- embedded resources,
- excessive geometry,
- excessive textures,
- huge dimensions,
- unexpected recursion,
- decompression bombs where relevant.

Security source: Source 14.

---

## 11. Correction Economy

A correction task must remain narrow.

Do not use a failed test as permission to:

- refactor unrelated packages,
- add extra dependencies,
- change profile semantics,
- expand format support,
- redesign UI,
- change package format.

Open a separate task when the issue is outside the original authority.

---

## 12. Commit and Push Discipline

Default rules:

- inspect exact diff,
- inspect staged files,
- inspect untracked files,
- exclude local/generated garbage,
- commit only reviewed scope,
- run post-commit validation,
- push only with explicit authorization where governance requires.

Commit messages should identify the milestone/task rather than merely say `fix`.

---

## 13. Source Alignment

After an implementation decision is accepted:

- Source 02 updates current physical truth,
- Source 08 updates current milestone,
- Source 03 updates physical package truth when topology changes,
- Source 05 records durable decisions,
- Source 06 records dependency changes,
- Source 07 records exact commands,
- Sources 10–14 update only when their contracts actually changed.

Do not rewrite the charter for ordinary implementation detail.

---

## 14. Agent Use

Coding agents are assistants, not project authority.

Agents may:

- inspect,
- propose,
- implement within exact scope,
- run approved commands,
- produce evidence.

Agents must not silently:

- broaden product scope,
- admit dependencies,
- alter licenses,
- redefine canonical data,
- change profile meaning,
- create a direct RetroStage dependency,
- commit/push/history-rewrite without authorization.

---

## 15. Milestone Closure

A milestone closes only if:

- intended behavior exists,
- required validation passes,
- known limitations are documented,
- no material source contradiction remains,
- repository state is controlled,
- source alignment is complete where required.

`READY`, `PASS`, or `DONE` text generated by an agent is never sufficient by itself.

---

## 16. Semantic-Loss Review

Any transform touching geometry/material/animation must answer:

- Which Source 16 semantic features are present?
- Which are preserved?
- Which are transformed?
- Which are unsupported?
- Is any drop explicit?

A passing output parser is not enough if source semantics silently disappeared.

## 17. Cache/Storage Review

Tasks that create derived artifacts must verify Source 17 behavior.

Do not accept:

- filename-only cache keys,
- stale preview reuse after source/profile/toolchain change,
- worker temp paths persisted as canonical identity,
- cache cleanup deleting original/adopted content.


---

## 18. Double-Processing Review

Any RetroStage-targeted export work must ask:

- Which asset-level dimensions are already baked by Prep?
- Could RSM apply the same dimension again?
- Is the handoff explicit enough to prevent accidental compounding?
- Are Prep and RSM profile machine identities distinct?

Source 19 is the authority.


---

<!-- BEGIN SOURCE: 05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE.md -->

# RetroStage Prep — Product Decisions and Deferred Scope

**Document ID:** `05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE`  
**Role:** Durable decision registry, deferred scope, explicit rejections, and open decisions  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE DECISION AUTHORITY`

---

# Adopted Product Decisions

## PD-001 — Independent Product

**Decision:** ADOPTED.

RetroStage Prep is a separate product and should begin in a separate repository.

It may integrate with RetroStage Maker later, but RetroStage Maker must remain usable without Prep.

## PD-002 — Asset-Level Translation

**Decision:** ADOPTED.

The product is not only a retro shader/viewer.

It may produce transformed asset data.

## PD-003 — Non-Destructive by Default

**Decision:** ADOPTED.

Original sources remain unchanged by default.

## PD-004 — Prep Owns Prep Canonical Data Only

**Decision:** ADOPTED.

Prep may own projects, recipes, variants, diagnostics, provenance, and prepared-output manifests.

It does not own RetroStage Maker canonical identity.

## PD-005 — Generic Export Remains First-Class

**Decision:** ADOPTED.

RetroStage Maker-specific export must not be the only output path.

## PD-006 — Prepared Export Is Not Game Export

**Decision:** ADOPTED.

Prep exports assets/packages, never a runnable game.

## PD-007 — Four-Stage Creator Story

**Decision:** ADOPTED DIRECTION.

Primary user journey:

```text
LIBRARY
→ TRANSLATE
→ REVIEW
→ EXPORT
```

Exact UI layout remains Source 12-owned.

## PD-008 — One Asset Mental Model

**Decision:** ADOPTED DIRECTION.

An asset is understood through:

```text
Source
Recipe
Variants
Diagnostics
Provenance
Prepared Output
```

## PD-009 — Presets Are Coordinated Policies

**Decision:** ADOPTED.

A preset/profile is not merely a shader preset.

It coordinates relevant geometry, texture, material, animation, and preview policies.

## PD-010 — Initial Aesthetic Families

**Decision:** ADOPTED AS INITIAL PROFILE FAMILIES, NUMERIC VALUES NOT FROZEN.

Initial named directions:

- Brutalist PSX Raw,
- Clean Early-PS2 Atmospheric,
- PS1 Survival Horror as a candidate creator-facing combined preset direction.

## PD-011 — Baked / Preview / Suggestion Separation

**Decision:** ADOPTED.

Every effect/operation must be classified.

## PD-012 — Quality Before Format Count

**Decision:** ADOPTED.

GLB/glTF is first-class.

FBX/OBJ is a controlled adapter.

Broad universal importer support is deferred.

## PD-013 — Permissive Commercial Dependency Preference

**Decision:** ADOPTED.

Commercial proprietary distribution must remain feasible under the default dependency set.

## PD-014 — Third-Party Libraries Do Mechanical Work

**Decision:** ADOPTED.

The proprietary product value remains in:

- aesthetic policy,
- recipe semantics,
- coordinated profiles,
- diagnostics,
- quality control,
- creator experience.

## PD-015 — Babylon Is Derived Preview/Playback

**Decision:** ADOPTED.

Babylon.js 9 is not canonical project data.

## PD-016 — Motion Role Direction

**Decision:** ADOPTED AS PREP METADATA DIRECTION.

Animation sources may be tagged with semantic candidates such as:

- `Locomotion.Walk.Forward`,
- `Prop.Flashlight.Hold`.

These do not automatically become RetroStage gameplay semantics.

## PD-017 — File-Based RetroStage Bridge First

**Decision:** ADOPTED DIRECTION.

Future interoperability should be proven with files/packages before direct IPC.

## PD-018 — Provenance Is First-Class Operational Metadata

**Decision:** ADOPTED.

Source/creator/license/acquisition/evidence/hashes should be recordable.

## PD-019 — Default UX Must Hide Implementation Libraries

**Decision:** ADOPTED.

Users should see tasks and aesthetic concepts, not `meshoptimizer` or `Pica` controls.

## PD-020 — Advanced Controls Are Optional

**Decision:** ADOPTED DIRECTION.

Preset-first workflow for ordinary users; deeper controls for advanced users.

## PD-021 — Silent Semantic Loss Is Forbidden

**Decision:** ADOPTED.

Known source semantics/features may not silently disappear during normalization, translation, or export.

Unsupported features must be preserved, blocked, or explicitly dropped under Source 16.

## PD-022 — Multi-Resource Source Identity

**Decision:** ADOPTED.

For sources that resolve external/embedded resources, identity is based on the resolved source resource graph, not only the root file hash.

## PD-023 — Cache Is Disposable Derived State

**Decision:** ADOPTED.

Cache/temp/preview intermediates never become hidden project authority.

Source 17 owns invalidation/lifecycle.

## PD-024 — Compressed Input Decode Is Separate from Output Cooking

**Decision:** ADOPTED.

Draco/KTX2/Basis source decoding may be admitted independently from output encoding/cooking.

Until admitted, required compressed source features block translation visibly.

## PD-025 — Appearance Transfer Is Explicitly Deferred, Not Forgotten

**Decision:** ADOPTED AS DEFERRED SCOPE.

High-to-low appearance/texture baking may become necessary when topology/UV changes prevent useful reuse of source appearance.

It is not part of the first complete translation loop unless later evidence promotes it.

---


## PD-026 — Product-Specific Profile Identity

**Decision:** ADOPTED.

Prep and RetroStage Maker may share profile display language but do not share canonical machine identity.

## PD-027 — Translation Receipt for Rich Handoff

**Decision:** ADOPTED DIRECTION.

A RetroStage-targeted prepared package should be able to record which aesthetic dimensions were baked, previewed, or merely suggested.

The receipt is evidence; RetroStage Maker remains downstream authority.

## PD-028 — No Silent Double Retroization

**Decision:** ADOPTED.

Equivalent asset-level transformations must not be silently compounded across Prep and RetroStage Maker.

## PD-029 — Stage-Constrained Translation Plan

**Decision:** ADOPTED.

Recipes express intent; Source 18 resolves executable stage order, preconditions, invalidations, and required technical repair.

## PD-030 — Processing IR Is Transient

**Decision:** ADOPTED.

glTF-Transform/ufbx/Babylon/native objects and the Prep processing IR are not canonical project formats.

## PD-031 — Aesthetic Calibration Uses Information Budgets

**Decision:** ADOPTED DIRECTION.

Profiles may use asset class, scale/screen relevance, silhouette importance, and texture/geometry information budgets rather than relying on universal fixed numbers alone.

## PD-032 — Hardware Constraint, Aesthetic Profile, and Genre Direction Are Distinct

**Decision:** ADOPTED.

A hardware-inspired constraint profile, an aesthetic profile, and a genre/art-direction profile are separate semantic layers even when combined in the creator experience.



## PD-033 — Profiles Resolve Once into Recipe Intent

**Decision:** ADOPTED.

Profile composition is resolved into a canonical resolved recipe.

Execution planning may use asset semantics/capabilities/stage constraints, but must not reapply current profile defaults as a second aesthetic authority.

## PD-034 — Preview and Downstream Suggestions Are Not Asset Translation Stages

**Decision:** ADOPTED.

Source 18 stage order applies to baked asset operations.

Preview configuration and downstream suggestions are resolved into separate non-baked execution/output domains.

## PD-035 — Canonical Profile Composition

**Decision:** ADOPTED.

Canonical authoring supports separate references for:

- hardware-inspired constraint,
- aesthetic profile,
- zero or more genre/art-direction policies.

Creator-facing combined presets may populate these references.

## PD-036 — One Source Container May Contain Many Logical Content Items

**Decision:** ADOPTED.

A model/container may contain multiple meshes, materials, textures, skins, skeleton relationships, nodes, and animation clips.

The system must not assume one file equals one logical item.

## PD-037 — Final Encoded Artifact Requires Post-Encode Validation

**Decision:** ADOPTED.

Candidate validation before encoding is necessary but not sufficient.

The physical encoded/exported file/package must be validated before publication/export success.



## PD-038 — Bounded Masked Texture Bake

**Decision:** ADOPTED AS PRODUCTION CAPABILITY DIRECTION.

Masked texture operations may improve preset quality by applying local aesthetic translation before prepared texture bake.

Masks are operation inputs/modulators, not a general-purpose image-editor layer system.

Initial mask families may include:

- imported grayscale/image masks,
- source alpha/channel masks,
- luminance/value-range masks,
- deterministic procedural 2D masks,
- texture-space gradients/noise.

Geometry-derived masks such as curvature/AO/position bakes remain gated by appearance-transfer/baking capability.

## PD-039 — Motion-Readiness Manifest

**Decision:** ADOPTED DIRECTION.

Prepared animation sets may carry versioned non-gameplay metadata describing:

- clip identity,
- semantic motion role,
- locomotion grouping/direction,
- loop policy,
- root-motion classification,
- cadence,
- skeleton/rest-pose signature,
- retarget profile/state,
- validation diagnostics.

## PD-040 — Multiple Animation Clips May Remain in One GLB/glTF Container

**Decision:** ADOPTED.

Prep does not require one file per animation.

A prepared character/motion container may preserve multiple self-contained clips when format/export compatibility allows.

## PD-041 — Retarget Readiness, Preview, and Bake Are Distinct

**Decision:** ADOPTED.

Retargeting has four canonical states:

```text
NONE
READY_METADATA
PREVIEWED
BAKED_TO_TARGET
```

A previewed retarget is not automatically a baked output.

A retarget-baked output is bound to a target-skeleton/profile identity.

## PD-042 — Prep Does Not Own RSM Locomotion State-Machine Semantics

**Decision:** ADOPTED.

Prep may classify and organize motion clips, but RSM remains authority for gameplay locomotion/state-machine/transitions/runtime movement.



## PD-043 — Three Motion Delivery Modes

**Decision:** ADOPTED.

Prepared animation output distinguishes:

```text
SOURCE_SKELETON_PREPARED
RETARGET_READY
BAKED_TO_TARGET
```

These are delivery/readiness states, not gameplay animator states.

## PD-044 — Vendor/Clip Names Are Evidence, Not Motion Authority

**Decision:** ADOPTED.

Names such as `mixamo.com`, `Walking`, `walk_03`, or vendor-specific bone/clip labels may inform classification.

Canonical Prep motion meaning is represented by stable IDs and explicit motion-role metadata.

## PD-045 — Suggested Motion Roles Require Provenance/Confirmation State

**Decision:** ADOPTED.

The system must distinguish a heuristic/preset suggestion from creator-confirmed or trusted imported metadata.

A suggested `Locomotion.Walk.Forward` is not silently promoted into RSM gameplay truth.

## PD-046 — Baked-to-RetroStage Target Requires a Versioned RSM Target Profile

**Decision:** ADOPTED.

Prep may not market an arbitrary retarget result as `RetroStage-ready target-baked` unless the corresponding RSM target-skeleton/interchange profile is explicit and versioned.

Generic source-skeleton and generic retarget-ready workflows remain independent.

## PD-047 — Motion Container Layout and Semantic Manifest Are Separate

**Decision:** ADOPTED.

GLB/glTF carries animation/skeleton content.

Prep-specific locomotion, loop, root-motion, retarget, and readiness semantics live in versioned Prep metadata/manifest.

File/clip naming may improve readability but is not the machine contract.



## PD-048 — MotionSet Delivery/Target Homogeneity

**Decision:** ADOPTED.

One exported `MotionSet` has one set-level delivery mode and one coherent physical skeleton-target class.

A set may not silently mix:

- source-skeleton-targeted clips,
- generic retarget-ready-but-not-baked clips,
- target-baked clips for another skeleton,
- target-baked clips for multiple target profiles.

Incompatible clips must be blocked, explicitly excluded, or exported as a separate MotionSet.

## PD-049 — Canonical Retarget State Vocabulary

**Decision:** ADOPTED.

The canonical retarget-state enum is:

```text
NONE
READY_METADATA
PREVIEWED
BAKED_TO_TARGET
```

Other sources must mirror this vocabulary.

## PD-050 — Imported Mask Inputs Use Governed Source Identity

**Decision:** ADOPTED.

An imported image mask is source content.

Its recipe/cache identity must include governed immutable content identity such as:

- `SourceAssetId` / logical content reference,
- `SourceGraphHash` or equivalent admitted content hash.

A filesystem path or `maskId` alone is insufficient.


# Technology Placement Decisions

## TD-001
Babylon.js 9: `ADOPT / CORE CANDIDATE`.

## TD-002
glTF-Transform: `ADOPT / CORE CANDIDATE`.

## TD-003
Khronos glTF Validator: `ADOPT / CORE CANDIDATE`.

## TD-004
meshoptimizer: `ADOPT / CORE CANDIDATE`.

## TD-005
Color.js: `ADOPT CANDIDATE`.

## TD-006
Piscina: `ADOPT CANDIDATE`.

## TD-007
Pica: `ADOPT CANDIDATE`.

## TD-008
UPNG.js: `ADOPT CANDIDATE`.

## TD-009
ufbx: `ADOPT CANDIDATE / INPUT ADAPTER / NATIVE-WASM REVIEW`.

## TD-010
MikkTSpace/mikktspace-wasm: `ADOPT CANDIDATE / WASM REVIEW`.

## TD-011
node-addon-api: `ADOPT WHEN NATIVE C/C++ BOUNDARY LANDS`.

## TD-012
xatlas: `DEFERRED ADOPT CANDIDATE`.

## TD-013
Manifold: `CONDITIONAL`.

## TD-014
Electron Forge: `ADOPT DEV/RELEASE CANDIDATE`.

## TD-015
miniaudio + libsamplerate + libebur128: `ADOPT CANDIDATES WHEN AUDIO OPENS`.

## TD-016
Sharp: `CONDITIONAL`.

## TD-017
Assimp: `DEFER`.

## TD-018
Draco mesh **decode for source intake**: `CONDITIONAL / ADMIT ONLY IF FIRST-CLASS COMPRESSED GLTF INPUT REQUIRES IT`.

Draco **encode/output compression**: `DEFER TO COOKING/DISTRIBUTION NEED`.

## TD-018A
KTX2/Basis **decode for source intake**: `CONDITIONAL / ADMIT ONLY IF FIRST-CLASS COMPRESSED GLTF INPUT REQUIRES IT`.

KTX/Basis **encode/output cooking**: `DEFER TO COOKING/DISTRIBUTION NEED`.

## TD-019
FFmpeg: `DO NOT BUNDLE BY DEFAULT`.

## TD-020
libimagequant: `REJECT UNLESS SEPARATELY COMMERCIALLY LICENSED`.

## TD-021
ozz-animation: `DEFER`.

## TD-022
Animation Compression Library: `DEFER TO RETROSTAGE MAKER COOKING/RUNTIME RESEARCH`.

---

# Deferred Scope Registry

The following are intentionally deferred, not forgotten:

- full audio editor,
- full animation editor,
- manual mesh modelling tools,
- sculpting,
- texture painting,
- material node graph,
- broad universal file conversion,
- cloud rendering/processing,
- marketplace,
- collaboration,
- plugin marketplace,
- AI generation,
- automatic scene conversion,
- full scene authoring,
- game logic,
- runtime game export,
- RetroStage project mutation,
- advanced KTX/Basis/Draco cooking,
- advanced collision-authoring suite,
- auto-rigging,
- full-body IK authoring,
- facial animation authoring,
- motion-capture recording.

---

# Explicit Rejections

The following are rejected unless a future charter/product decision reverses them:

1. Prep as a mandatory dependency of RetroStage Maker.
2. Prep writing RetroStage canonical IDs directly.
3. Babylon objects persisted as canonical project data.
4. Source files silently overwritten.
5. “One-click historically authentic PS1/PS2 conversion” as an unqualified product promise.
6. Shader-only implementation being called complete asset translation.
7. Hidden native/WASM binaries without inventory.
8. Ambiguous copyleft/non-commercial dependencies in proprietary default builds.
9. Universal-format support at the cost of reliable core formats.
10. Treating a preview effect as proof of exported-asset behavior.

---

# Open Decision Registry

These items are deliberately **not frozen** by the current source set.

## OD-001 — Final Product Name
Working name: `RetroStage Prep`.

Owner decision required before commercial branding lock.

## OD-002 — Prepared Package Extension
`.rsprep` is a candidate only.

Source 13 must freeze or replace it.

## OD-003 — Exact First Preset Numeric Values
Names/directions exist; triangle budgets, texture targets, palette sizes, cadence defaults, and material thresholds are not yet canonical.

## OD-004 — Exact First OS Support
Windows is strongly aligned with RetroStage Maker, but Prep's final Windows-only vs cross-platform support has not been owner-frozen.

## OD-005 — State Management Library
React is directional; exact UI state library is not frozen.

Canonical domain must remain independent regardless.

## OD-006 — Package Manager
Not yet frozen until repository bootstrap.

## OD-007 — Test Framework
Not yet frozen until repository bootstrap.

## OD-008 — Native Integration Form
Native addon vs WASM vs helper process is feature-specific and not globally frozen.

## OD-009 — ufbx Binding Strategy
Not frozen.

## OD-010 — Auto-Update System
Not frozen.

## OD-011 — Code Signing / Notarization
Not frozen.

## OD-012 — Telemetry
No telemetry is currently required by product scope.
Whether opt-in diagnostics/crash reporting will exist is open.

## OD-013 — Network Features
Core product does not require cloud/network access.
Any future online feature requires explicit product/security decision.

## OD-014 — Monetization
Free, paid, bundled-with-RetroStage, or hybrid commercial model is not frozen.

## OD-015 — RetroStage Maker Bridge Version
Cannot be frozen until corresponding RetroStage import contracts mature.

## OD-016 — Direct IPC / Local Protocol
Deferred until file/package bridge is proven.

## OD-017 — Exact Generic Export Formats
GLB/glTF + common image outputs are the direction; exact v1 list must be milestone-frozen.

## OD-018 — AI-Generated Asset Provenance Policy
The tool may process user-supplied assets, but no special AI provenance/compliance policy has been adopted yet.

## OD-019 — Profile Sharing/Marketplace
Not adopted.

## OD-020 — Historical Accuracy Labeling
Exact marketing language for “PS1,” “PSX,” “PS2,” “early-PS2” remains a future branding/legal/product decision.

---

## OD-021 — Source Storage Mode
Exact project source-storage model is open:

- REFERENCE,
- COPY_IN,
- CONTENT_MANAGED,
- HYBRID.

Source 17 defines invariants that apply regardless.

## OD-022 — Commercial PS1/PS2 Naming and Trademark Review
Before commercial branding lock, review:

- product subtitle,
- marketing copy,
- profile naming,
- affiliation/disclaimer wording,
- use of PS1/PSX/PS2 terminology.

This is separate from technical historical-accuracy review.

## OD-023 — SPDX Parser/Data Implementation
SPDX-style license identifiers/expressions are adopted as metadata direction.

Exact parser/data package and version remain open until provenance implementation admission.

## OD-024 — Appearance/Texture Baking Implementation
The feature is explicitly deferred.

Exact implementation (CPU/GPU/native/external DCC-assisted) is not chosen.

## OD-025 — Local Diagnostic Logging and Support Bundle
A local sanitized diagnostic/support workflow is intended for production support.

Exact logging library, retention policy, and bundle format remain open.

## OD-026 — Undo / Redo Architecture
Recipe editing needs undo/redo semantics.

Exact command/history implementation and persistence behavior remain open until UI/domain implementation.

---

## OD-027 — Translation Receipt Schema
Exact field schema/version remains open until bridge implementation; its semantic purpose and baked/preview/suggestion separation are already adopted by PD-027/PD-034 and Source 19.

## OD-028 — Baked Dimension Ledger Enumeration
Source 19 defines the initial semantic dimensions.

The exact frozen enum/version remains bridge-milestone owned.

## OD-029 — Profile Parity Mapping
Exact machine-readable mapping between Prep profile families and future RetroStage presentation/import profiles remains open.

## OD-030 — Screen-Relevance Input Model
The profile system may use expected camera distance/screen coverage.

Exact authoring model—manual hint, bounding heuristic, project preset, or hybrid—remains open.

## OD-031 — Preserve-Region Authoring
Character/hero-asset simplification may benefit from face/hand/joint/hero-region preservation weights.

Exact UX/representation is open until advanced geometry implementation.

## OD-032 — Appearance Transfer Promotion Gate
Appearance transfer remains deferred for the first complete loop but should be reconsidered before broad commercial “modern asset → high-quality retro asset” claims.

---

## OD-033 — Motion Manifest Physical Encoding
Exact physical encoding is open until animation/export milestones.

Candidates include:

- `.rsprep` package metadata,
- versioned sidecar JSON,
- optional glTF `extras` mirror for generic interoperability.

Prep canonical meaning must not depend on filenames or `extras` alone.

## OD-034 — Retarget Target-Skeleton Profiles
Exact built-in target skeleton profiles are open.

A future RetroStage-compatible target profile requires a matching RSM interchange decision.

## OD-035 — Motion-Only GLB/glTF Export Layout
A skeleton/node hierarchy plus selected animation clips without the character mesh is technically viable in glTF-family representations, but exact interoperability support must be validated before it becomes a promised export mode.

## OD-036 — Mask Authoring Depth
Initial masked texture translation should prefer imported/procedural masks.

Whether Prep later adds a minimal paint/select mask editor remains open and must not expand into a general image-editor scope.

---

## OD-037 — RSM Motion Target Profile
The exact RSM target-skeleton/interchange profile does not yet exist in Prep authority.

It must be defined by/with the then-current RetroStage Maker animation/import contracts before `BAKED_TO_TARGET` can be advertised as a first-class RSM-specific target mode.

## OD-038 — Role-Suggestion Automation Depth
Exact role-suggestion implementation is open.

Possible inputs may include:

- source clip name,
- imported metadata,
- clip motion statistics,
- creator-selected source library profile.

The architecture requires suggestion provenance/confidence/review, not any specific AI/heuristic technique.

## OD-039 — Human-Readable Export Clip Naming
Exact export naming convention is open.

Readable normalized names may be generated, but stable motion identity and manifest semantics must not depend on names alone.

---

# Change Control

A durable decision changes only when:

- the decision ID is referenced,
- old state is recorded,
- new state is recorded,
- reason is documented,
- affected sources are updated,
- migration/compatibility implications are addressed.

Open decisions should not be silently resolved inside implementation code.


---

<!-- BEGIN SOURCE: 06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md -->

# RetroStage Prep — Technology, Dependency, Native/WASM, and Commercial License Contract

**Document ID:** `06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT`  
**Role:** Technology baseline, dependency admission, commercial-license, binary, and notice authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10 (candidate matrix/policy unchanged from
V8-FREEZE1; RSP-1 physical admission status appended 2026-09-11 by the V9
RSP-1-alignment candidate, see final section; identity finalized 2026-09-12
by RSP-1F promotion preparation; State line corrected 2026-09-12 by
RSP-1F-CORR3 from an unconditional "RSP-1, CLOSED" claim to gated wording)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision;
policy/matrix content below is otherwise byte-identical to
`RSP-SOURCES-V8-FREEZE1`)  
**State:** `ACTIVE DEPENDENCY POLICY / apps/desktop AND packages/contracts DEPENDENCIES PHYSICALLY ADMITTED (RSP-1 PHYSICAL SCOPE) — SEE FINAL SECTION; RSP-1 CLOSED / PASS EFFECTIVE ONLY UPON VERIFIED PROMOTION OF RSP-SOURCES-V9-FREEZE1 — NOT YET EFFECTIVE; ALL OTHER CANDIDATES STILL NOT PHYSICALLY ADMITTED`

---

## 1. Core Rule

A library being popular, technically excellent, or permissively licensed at the repository root does not automatically make its exact packaged form approved.

Admission must consider:

- exact package/version,
- direct license,
- transitive licenses,
- bundled binaries,
- native/WASM artifacts,
- codec configuration,
- optional dependencies actually enabled,
- attribution/notice obligations,
- platform packaging,
- security/update posture.

---

## 2. License Preference

Preferred classes:

- MIT,
- MIT-0,
- Apache-2.0,
- BSD-2-Clause,
- BSD-3-Clause,
- ISC,
- Zlib,
- CC0/Public Domain where valid and appropriate.

Conditional classes include:

- custom permissive licenses,
- dual-license projects,
- LGPL depending on linking/distribution path,
- binary/tool distributions with separate terms,
- patent/codec-sensitive stacks.

Default rejection classes without explicit commercial/legal approval:

- GPL for proprietary linked/bundled core where incompatible,
- AGPL,
- SSPL-like restrictive source-availability terms,
- non-commercial licenses,
- no-derivatives licenses where modification is required,
- “all rights reserved” code,
- ambiguous source with no usable license.

---

## 3. Candidate Dependency Matrix

| Project | Role | License family | Source-level decision |
|---|---|---|---|
| Babylon.js 9 | preview / animation / shaders | Apache-2.0 | ADOPT / CORE |
| glTF-Transform | GLB/glTF processing | MIT | ADOPT / CORE |
| Khronos glTF Validator | structural validation | Apache-2.0 | ADOPT / CORE |
| meshoptimizer | simplification / optimization | MIT | ADOPT / CORE |
| Zod | schema/runtime validation | MIT | ADOPT / CORE |
| file-type | binary file identification | MIT | ADOPT |
| fflate | archive/package handling | MIT | ADOPT |
| Color.js | perceptual color operations | MIT | ADOPT |
| Piscina | worker pool | MIT | ADOPT |
| Pica | image resize | MIT | ADOPT |
| UPNG.js | PNG/palette processing | MIT | ADOPT |
| ufbx | FBX/OBJ intake | MIT/Public Domain | ADOPT CANDIDATE / NATIVE-WASM REVIEW |
| MikkTSpace / mikktspace-wasm | tangents | permissive/MIT wrapper | ADOPT CANDIDATE / WASM REVIEW |
| node-addon-api | C/C++ Node bridge | MIT | ADOPT WHEN NATIVE LANDS |
| xatlas | UV unwrap/atlas | MIT | DEFERRED ADOPT CANDIDATE |
| maxrects-packer | atlas packing | MIT | DEFERRED ADOPT CANDIDATE |
| Manifold | topology/repair operations | Apache-2.0 | CONDITIONAL |
| miniaudio | audio foundation | MIT-0/Public Domain | AUDIO-GATED |
| libsamplerate | resampling | BSD-2-Clause | AUDIO-GATED |
| libebur128 | loudness/true peak | MIT | AUDIO-GATED |
| tinyexr | EXR/HDR intake | BSD-3-Clause | OPTIONAL |
| OpenColorIO | professional color management | BSD-3-Clause | DEFER |
| DirectXTex | Windows texture adapter | MIT | OPTIONAL WINDOWS |
| Electron Forge | packaging/release | MIT | DEV/RELEASE ADOPT |
| spdx-expression-parse (candidate) | SPDX expression parsing | MIT candidate; exact admission required | PROVENANCE-GATED CANDIDATE |
| SPDX License List data (candidate) | standard license identifiers/metadata | exact dataset license/version review required | PROVENANCE-GATED CANDIDATE |
| Sharp | native image processing | permissive ecosystem/native chain | CONDITIONAL |
| Assimp | broad 3D importer | BSD-3-Clause | DEFER |
| ozz-animation | skeletal animation | MIT | DEFER |
| Animation Compression Library | runtime animation compression | MIT | DEFER TO RSM |
| Draco decoder path | compressed glTF source intake | Apache-2.0 core / exact binary-WASM review | CONDITIONAL INTAKE |
| Draco encoder path | output mesh compression | Apache-2.0 core / exact binary-WASM review | DEFER TO COOKING |
| KTX2/Basis decoder path | compressed texture source intake | permissive core / exact binary-WASM review | CONDITIONAL INTAKE |
| Basis/KTX encoder tooling | output texture cooking | permissive core / binary audit | DEFER TO COOKING |
| FFmpeg | codecs/transcoding | build-dependent LGPL/GPL surface | DO NOT BUNDLE BY DEFAULT |
| libimagequant | palette quantization | commercial-license concern | REJECT unless separately licensed |

This table is a source-level candidate registry, not proof of installation or release compliance.

---

## 4. Core Placement

### Babylon.js 9
Use for derived preview, animation playback/retarget preview, and custom presentation.

Do not persist Babylon objects.

### glTF-Transform
Use as the primary GLB/glTF manipulation document model.

Do not allow its optional codec/tool integrations to enter automatically.

### Khronos glTF Validator
Use as structural/spec validator.

Translate technical diagnostics into Prep-facing diagnostics without hiding original evidence.

### meshoptimizer
Use for mesh simplification/optimization primitives.

Prep owns:
- target policy,
- silhouette priorities,
- static/skinned policy,
- acceptance thresholds.

### Color.js
Use for color-science primitives.

Prep owns the aesthetic palette policy.

### Piscina
Use as a worker-pool implementation candidate.

Canonical domain must not depend on Piscina-specific task objects.

---

## 5. Native/WASM Admission

Every admitted native/WASM component requires:

```text
name
version/commit
upstream
license
source identity
binary/WASM identity
SHA-256
build origin
platform/architecture
transitive native dependencies
packaging location
update procedure
security/resource notes
```

No opaque binary may be checked in or downloaded at runtime without an explicit source/security decision.

---

## 6. ufbx

Intended role:

```text
FBX/OBJ
↓
ufbx
↓
neutral intake result
↓
Prep processing path
```

ufbx does not become a second canonical document model.

Binding strategy remains open until RSP-14.

---

## 7. MikkTSpace

Intended role:

- tangent regeneration after topology changes,
- especially for early-PS2 profiles preserving tangent-dependent material detail.

It is not mandatory for PS1 Raw profiles that deliberately remove such detail.

---

## 8. Texture Stack

Default preferred path:

```text
decode/intake
↓
Pica spatial resize
↓
Color.js perceptual analysis
↓
Prep palette policy
↓
UPNG.js PNG/palette output where appropriate
```

Do not introduce Sharp/libvips until measured need justifies the native chain.

---

## 9. Audio Stack

When audio opens, preferred investigation order:

```text
miniaudio
+
libsamplerate
+
libebur128
```

Goals:

- avoid FFmpeg by default,
- keep the format scope bounded,
- provide standards-based loudness rather than treating RMS as loudness.

---

## 10A. Compressed Source Intake vs Output Cooking

RetroStage Prep separates:

```text
SOURCE DECODING
≠
OUTPUT ENCODING / COOKING
```

For first-class GLB/glTF intake, a source may depend on compressed features such as:

- Draco mesh compression,
- KTX2/Basis texture payloads.

Policy:

1. decoder admission is a source-intake decision;
2. encoder/cooking admission is a separate output/runtime decision;
3. exact native/WASM/binary artifacts require Source 06 admission;
4. if a required decoder is not admitted, the source must fail visibly with an unsupported-feature diagnostic;
5. partial translation that silently ignores compressed data is forbidden.

This distinction prevents `DEFER COOKING` from accidentally becoming `CLAIM FULL INPUT SUPPORT`.

---

## 10. Reference Projects

PSX/retro shader repositories may be studied where license permits.

They are not automatically production dependencies.

Preferred model:

```text
study technique
→ document algorithm
→ implement RetroStage Prep-owned Babylon path
```

Do not add Three.js or Godot as runtime dependencies solely to reuse retro shaders.

---

## 11. Dependency Locking

After repository establishment:

- exact versions are lockfile-controlled,
- dependency updates are explicit tasks,
- major-version changes require affected validation,
- native/WASM hashes are reviewed,
- release notice generation is validated.

Do not use floating Git branches/URLs for production dependencies.

---

## 12. SBOM and Notices

Commercial release should be able to produce:

- direct dependency list,
- transitive dependency list,
- native/WASM inventory,
- third-party notices,
- license texts where required,
- optional SBOM.

Exact SBOM tooling is not yet frozen.

---

## 13. Dependency Removal

A dependency should be removable if:

- its responsibility can be replaced behind an existing interface,
- persisted project meaning does not depend on its private object model.

This is another reason third-party libraries must not own canonical semantics.

---

## 14. Release-Level Review

Source-level admission is not final legal clearance.

Before commercial distribution:

- inspect exact lockfile,
- inspect packaged application,
- inspect native/WASM payload,
- inspect enabled codecs,
- inspect notices,
- confirm no rejected/accidental dependency entered transitively,
- record release-specific evidence.


---

## 15. SPDX Implementation Direction

Provenance semantics may use SPDX identifiers/expressions.

The exact parser/data implementation remains milestone-gated.

Do not bind canonical provenance semantics to one package's private AST.

## 16. Source-Format Feature Admission

Format support is feature-granular.

Example:

```text
glTF JSON parsing          → admitted
Draco decode               → not yet admitted
KTX2 decode                → not yet admitted
unknown extension preserve → policy-dependent
```

The UI/diagnostics must report the actual admitted capability, not merely the file extension.


---

## 17. Semantic Capability Names

Profiles and recipes depend on Prep semantic capabilities, not package names.

Examples:

```text
SIMPLIFY_MESH
REGENERATE_TANGENTS
PERCEPTUAL_PALETTE_REDUCE
DECODE_DRACO_SOURCE
DECODE_KTX2_SOURCE
```

The physical implementation may change without changing profile meaning when compatibility is preserved.

Source 18 owns capability resolution.

## 18. Processing Backbone Placement

glTF-Transform is the preferred initial GLB/glTF manipulation backbone.

This does not grant it canonical ownership.

ufbx/native parsers normalize into Prep-owned semantics before general translation planning.


---

## 19. Babylon 9 Retargeting Placement

Babylon.js 9 `AnimatorAvatar.retargetAnimationGroup()` is an admitted architectural direction for later retarget preparation/preview work, subject to exact-version admission when the animation milestone opens.

Relevant capability assumptions to validate against the admitted version:

- source animation groups target transform nodes, as is typical for glTF-loaded animation,
- source/target name mapping may be overridden with node-name remapping,
- reference/rest-pose transform differences may be compensated,
- root-position scaling may be applied,
- optional ground-reference correction may be applied,
- hierarchy checks and unmatched-target diagnostics are relevant,
- the source animation must be restored to its correct rest/reference pose before retargeting,
- the returned retargeted animation group is a new derived object; the source group is not canonical-mutated.

RetroStage Prep must wrap these primitives in its own:

- `RetargetProfile`,
- skeleton/rest-pose identity,
- diagnostics,
- preview-vs-bake state,
- output validation.

Babylon implementation details do not become canonical motion semantics.

---

## 20. RSP-1 Physical Admission Status (added by V9 RSP-1-alignment candidate, 2026-09-11)

The following are physically admitted in the committed repository as of
`33e72f00e682e6ef16f4672026bd14f6864af071` (RSP-1D-CORR1, pushed). Everything
else in the candidate matrix above (§3) remains a source-level candidate only —
not installed, not physically admitted.

### Toolchain (not product dependencies)

- Node `v24.21.0` (admitted RSP-1A baseline: 24.21.x)
- pnpm `12.3.4`
- TypeScript `6.0.3`, ESLint `10.10.0`, typescript-eslint `8.70.0`,
  `@types/node` `24.13.4` (root devDependencies)

### `apps/desktop` (RSP-1B)

| Package | Version | License | Role |
|---|---|---|---|
| electron | 44.3.0 | MIT | devDependency — desktop shell runtime |
| vite | 8.3.0 | MIT | devDependency — build/dev |
| @vitejs/plugin-react | 6.1.1 | MIT | devDependency — build/dev |
| react | 19.3.0 | MIT | dependency — renderer UI |
| react-dom | 19.3.0 | MIT | dependency — renderer UI |
| @types/react | 19.3.0 | MIT | devDependency |
| @types/react-dom | 19.3.0 | MIT | devDependency |

Native/WASM review completed and recorded outside this source set, in
`docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md`:

- Electron 44.3.0's own bundled native runtime (§4 of that document),
- Rolldown, the native bundler Vite 8.3.0 uses at build/dev time (§3 of that
  document) — load proof recorded there is **current-machine**, not
  clean-machine; clean-clone proof was separately established for the whole
  repository install/build/dev chain in RSP-1D FINAL (not specifically a
  clean-machine proof of the Rolldown binary in isolation).

No rejected license (§2 default-rejection classes) was found in the resolved
dependency tree for either package.

### `packages/contracts` (RSP-1C)

Zero runtime or dev dependencies. No native/WASM component. No admission
review required or performed.

### Not physically admitted

Every other entry in the §3 Candidate Dependency Matrix — Babylon.js 9,
glTF-Transform, Khronos glTF Validator, meshoptimizer, Zod, file-type, fflate,
Color.js, Piscina, Pica, UPNG.js, ufbx, MikkTSpace, node-addon-api, xatlas,
maxrects-packer, Manifold, miniaudio, libsamplerate, libebur128, tinyexr,
OpenColorIO, DirectXTex, Electron Forge, spdx-expression-parse, SPDX License
List data, Sharp, Assimp, ozz-animation, Animation Compression Library, Draco
decoder/encoder paths, KTX2/Basis decoder/encoder paths, FFmpeg,
libimagequant — remains exactly as classified in §3: a source-level candidate,
not installed, not physically admitted. RSP-1 did not implement product
functionality and did not need any of them.

---

<!-- BEGIN SOURCE: 07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md -->

# RetroStage Prep — Repository Commands and Validation

**Document ID:** `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION`  
**Role:** Exact repository-command and validation authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10 (§§1-6, 8-17 unchanged from V8-FREEZE1; §7
replaced with real physical values 2026-09-11 by the V9 RSP-1-alignment
candidate; identity finalized 2026-09-12 by RSP-1F promotion preparation;
State line corrected 2026-09-12 by RSP-1F-CORR3 from an unconditional
"RSP-1, CLOSED" claim to gated wording)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision)  
**State:** `§7 PHYSICALLY ESTABLISHED (RSP-1 PHYSICAL SCOPE); RSP-1 CLOSED / PASS EFFECTIVE ONLY UPON VERIFIED PROMOTION OF RSP-SOURCES-V9-FREEZE1 — NOT YET EFFECTIVE / §§1-6,8-17 REMAIN FORWARD-LOOKING VALIDATION POLICY FOR LATER MILESTONES, UNCHANGED`

---

## 1. Critical Rule

This source intentionally does **not** invent exact commands before the repository exists.

Commands become authoritative only after:

- package manager is chosen,
- manifests exist,
- scripts exist,
- commands are executed successfully.

Until RSP-1 establishes the repository, examples in other documents are conceptual only.

---

## 2. Required Command Classes After Bootstrap

The repository must eventually provide authoritative commands for:

- install,
- dev,
- typecheck,
- lint,
- unit tests,
- targeted tests,
- canonical tests,
- build,
- package,
- clean-machine package validation,
- dependency/license audit,
- native/WASM inventory validation,
- fixture/golden validation.

Suggested script *names* may include:

```text
typecheck
lint
test
test:unit
test:canonical
build
package
validate
validate:licenses
validate:native
```

These names are not yet canonical.

---

## 3. Canonical Validation Expectations

A future canonical validation gate should cover at least:

1. TypeScript correctness.
2. Unit/domain tests.
3. Recipe/schema round trips.
4. Structural input/output validation.
5. source-resource-graph identity/stale detection.
6. asset-semantics normalization/preservation tests.
7. extension/compressed-input support classification.
8. Translation fixtures.
9. Source-preservation tests.
10. worker cancellation/resource tests.
11. package/manifest validation.
12. dependency/license checks.
13. cache invalidation/storage lifecycle tests.
14. processing-stage ordering/precondition/invalidation tests.
15. TranslationReceipt/double-processing handoff tests when bridge work opens.
16. final encoded artifact/package parse/hash validation.
17. source-container/multi-content targeting tests.
18. masked texture operation/mask-resampling tests.
19. multi-clip motion-set/manifest validation.
20. retarget preview-vs-bake identity tests.
21. architecture-boundary checks where practical.

---

## 4. Asset Validation Commands

Where tools have CLI/API validators, wrappers should produce reproducible evidence.

Examples of evidence classes:

- glTF Validator JSON report,
- prepared output hash,
- translation metrics,
- recipe hash,
- package manifest validation.

Do not expose raw third-party CLI output as the only creator-facing diagnostic.

---

## 5. Golden Validation

Golden tests should distinguish:

- structural equality,
- semantic equality,
- metric tolerance,
- image/visual comparison.

Do not require bitwise output equality if an admitted algorithm/platform path cannot provide it; define bounded tolerance and record the reason.

---

## 6. Clean-Machine Validation

Before commercial release, validate on a clean target:

```text
install
→ launch
→ import governed fixture
→ translate
→ review
→ export
→ reopen project
→ verify output
```

Native/WASM and packaged assets must be included in the test.

---

## 7. Physical Truth Section (established by RSP-1, recorded here by the V9 RSP-1-alignment candidate)

Real values, physically executed and verified — including reproduced from a
fresh clean clone of `origin/main` in RSP-1D FINAL:

```text
Repository:        https://github.com/caosvein/RetroStage-Prep.git
Primary branch:     main
Package manager:    pnpm 12.3.4
Node version:       v24.21.0 (admitted 24.21.x baseline)
Electron version:   44.3.0
Install command:    pnpm install --frozen-lockfile
                     (plain `pnpm install` also physically succeeds; frozen
                     form is the reproducibility-proof-appropriate command)
Dev command:        pnpm run dev
Verify frozen srcs: pnpm run verify:frozen
Typecheck:          pnpm run typecheck
Lint:               pnpm run lint
Test:               pnpm run test          (10/10 pass)
Targeted test:      node --test packages/contracts/src/index.test.ts
Canonical test:     node --test tools/governance/verify-frozen-sources.test.ts
Build:              pnpm run build
Validate:           pnpm run validate      (verify:frozen && typecheck &&
                                             lint && test && build)
Package:            NOT ESTABLISHED IN RSP-1
License validation: manual review recorded in
                     docs/dependency-admission/RSP-1B_DESKTOP_SHELL_ADMISSION.md
                     and Source 06 §20 of this candidate; no automated
                     license-validation command physically exists yet
Native/WASM valid.: current-machine load proof for Electron/Rolldown native
                     runtimes (RSP-1B admission doc); whole-repository
                     clean-clone install/validate/build/dev proof (RSP-1D
                     FINAL, commit 33e72f00e682e6ef16f4672026bd14f6864af071);
                     no dedicated native/WASM inventory command exists yet
Reproducibility:    clean-clone install/validate/build/desktop-launch all
                     PASS at 33e72f00e682e6ef16f4672026bd14f6864af071
                     (RSP-1D FINAL) — same physical machine, fresh checkout
                     only; not cross-machine proof
```

No command is invented for a future milestone. Fixture/golden, license-
validation-as-a-command, and native-inventory-as-a-command do not physically
exist and are not fabricated here. A corresponding local working-tree note
(`docs/repository/RSP-1_PHYSICAL_COMMANDS.md`) records this same evidence in
narrower repository-implementation form, but it is untracked and not yet
part of the pushed baseline repository at
`33e72f00e682e6ef16f4672026bd14f6864af071`.

---

## 8. Semantic/Preservation Validation

Future canonical validation must include representative cases for:

- units/axis/handedness normalization,
- skin/morph preservation,
- vertex colors/custom attributes,
- animation interpolation,
- cameras/lights/pass-through,
- unknown extension classification,
- Draco/KTX2 unsupported-vs-admitted behavior.

## 9. Cache/Storage Validation

Validate:

- source change invalidates derived cache,
- profile/recipe change invalidates relevant cache,
- toolchain identity change invalidates relevant cache,
- cache deletion preserves project meaning,
- cancelled jobs do not become adopted outputs,
- temp cleanup is safe.


---

## 10. Processing-Plan Validation

Future tests should cover:

- invalid operation order rejection/resolution,
- tangent invalidation after topology change,
- palette/dither invalidation after resize,
- capability-unavailable behavior,
- inserted technical repair visibility.

## 11. Cross-Product Handoff Validation

When Source 19 becomes physical, validate:

- profile identity namespace separation,
- baked dimension ledger accuracy,
- receipt hash mismatch failure,
- preview-only dimensions not marked baked,
- preserve-prepared vs additional-processing behavior on the RetroStage side.


---

## 12. Multi-Content Source Validation

Fixtures must cover at least:

- one model with multiple materials,
- one model with multiple external textures,
- one container with multiple meshes/nodes,
- one skinned model with multiple animation clips,
- selection/export of whole container vs selected logical content,
- missing referenced texture/resource.

## 13. Final Export Validation

Validation order must include:

```text
candidate validation
→ encode/assemble
→ reopen/reparse final artifact
→ validate final manifest/hashes
→ publish/export success
```


---

## 14. Masked Texture Validation

Fixtures should cover:

- imported mask content change invalidates relevant derived output/cache,

- imported grayscale mask,
- alpha/channel-derived mask,
- procedural mask,
- mask resolution mismatch requiring deterministic resampling,
- masked palette/dither/color operation,
- zero-mask and full-mask equivalence,
- source unchanged after bake,
- final PNG/GLB texture parse/hash validation.

## 15. Motion Readiness Validation

Fixtures should cover:

- one GLB/glTF source with multiple animation clips,
- stable clip identities after cadence translation,
- locomotion role/group assignment,
- loop/root-motion metadata,
- selected-clip export with required skeleton/node dependency closure,
- MotionReadinessManifest validation,
- renamed source clips without semantic identity corruption where relink policy allows.

## 16. Retarget Validation

Retarget tests should cover:

- source restored to correct rest/reference pose,
- target skeleton rest pose valid,
- name mapping/remapping,
- unmatched target diagnostics,
- root-position scaling/correction when enabled,
- ground-reference correction when enabled,
- preview-only retarget not reported as baked,
- baked-to-target output reparses and targets the expected skeleton signature.


---

## 17. Motion Delivery Mode Validation

Test each delivery mode independently.

Also validate:

- mixed physical target classes in one MotionSet are rejected or explicitly split,
- `BAKED_TO_TARGET` sets cannot contain source-skeleton-targeted clips,
- one target-baked set cannot claim multiple target skeleton/profile identities.

### `SOURCE_SKELETON_PREPARED`
- source skeleton signature preserved,
- prepared cadence/clip cleanup may change clips,
- no target-skeleton bake identity present,
- manifest remains valid.

### `RETARGET_READY`
- target profile/signature may be present,
- mapping/rest-pose evidence present,
- preview may exist,
- physical animation tracks still target the source skeleton unless an explicit different export path says otherwise,
- no false `BAKED_TO_TARGET` claim.

### `BAKED_TO_TARGET`
- exact target skeleton/profile identity present,
- animation tracks target expected target nodes,
- final GLB/glTF reparses,
- retarget-bake diagnostics accepted,
- source clip remains preserved as provenance/input.

Role-assignment tests must distinguish:

- suggested,
- creator-confirmed,
- imported trusted metadata,

and must prove that source filenames alone are not canonical role identity.

---

<!-- BEGIN SOURCE: 08_RSP_CURRENT_MILESTONE.md -->

# RetroStage Prep — Current Milestone

**Document ID:** `08_RSP_CURRENT_MILESTONE`  
**Role:** Current active milestone and closure contract  
**Project:** RetroStage Prep  
**As of:** 2026-09-10 (§§1-6 and the RSP-0 Closure Record are unchanged from
V8-FREEZE1; §§7-12 and the RSP-1 Closure Record were added 2026-09-11 by the
V9 RSP-1-alignment candidate; RSP-1 closure and RSP-2 authorization
PREPARED — not yet effective — 2026-09-12 by RSP-1F/RSP-1F-CORR2 promotion
preparation; effective only upon verified promotion, see SOURCE-SET-IDENTITY.md;
§§7-12 headings and §11's criteria-satisfaction wording corrected 2026-09-12
by RSP-1F-CORR3 to remove remaining "historical/already executed/already
satisfied" claims; §§7-12/Closure Record contradiction with "RSP-1 is the
current milestone under V8" resolved, and §11/Closure Record wording made
future-proof/self-activating (no further edit needed after this exact
revision is frozen and promoted), 2026-09-12 by RSP-1F-CORR4)  
**Source-set revision:** `RSP-SOURCES-V9-FREEZE1` (final accepted revision;
lineage: accepted from `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` after
independent review PASS and explicit owner acceptance of the alignment basis
on 2026-09-12 — acceptance of the alignment basis, not canonical promotion
by itself)  
**Active milestone (upon verified promotion of this revision — NOT YET EFFECTIVE):** `RSP-2 — Dependency Admission and Security Baseline` (roadmap scope defined by Source 01; not yet started/implemented; not redefined by this source)  
**Current canonical authority / current active milestone (until verified promotion completes):** `RSP-SOURCES-V8-FREEZE1` / `RSP-1 — Repository Bootstrap` (still open)  
**State (upon verified promotion of this revision — NOT YET EFFECTIVE):**
- `RSP-0: CLOSED / PASS / FROZEN`
- `RSP-1: CLOSED / PASS`
- `RSP-2: AUTHORIZED / NOT YET IMPLEMENTED`

**Closed milestone (upon verified promotion of this revision — NOT YET EFFECTIVE):** `RSP-1 — Repository Bootstrap` (CLOSED / PASS — see the "RSP-1 Closure Record" below, becomes historical upon verified promotion)

---

> **Reading guide (added by RSP-1E-CORR1; updated by RSP-1F; corrected by
> RSP-1F-CORR2):** §§1-6 below, and the "RSP-0 Closure Record" that follows
> them, describe the **closed RSP-0 milestone**. §§7-12 below, and the
> "RSP-1 Closure Record" that follows them, describe RSP-1's **prepared**
> closure — the alignment basis behind it,
> `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` (now finalized as
> `RSP-SOURCES-V9-FREEZE1`), passed independent review and received explicit
> owner acceptance on 2026-09-12, but **that acceptance did not, by itself,
> make this revision canonical or close RSP-1.** Per
> `SOURCE-SET-IDENTITY.md`'s "Promotion Rule", RSP-1 closure becomes
> effective, and this revision becomes canonical, only once it completes the
> full verified promotion gate (independent review PASS → owner acceptance
> of the alignment basis → final V9 promotion-prep → exact promotion-prep
> review PASS → authorized frozen copy → strict `pnpm validate` PASS →
> owner-authorized commit → post-commit validation PASS → verified push).
> Until that gate completes, `RSP-SOURCES-V8-FREEZE1` remains current
> canonical authority, and **RSP-1 remains the current, open milestone
> under V8** — §§7-12 and the RSP-1 Closure Record below are not yet
> historical. §§1-6 and the RSP-0 Closure Record remain historical,
> describing the already-closed RSP-0 milestone; §§7-12 and the RSP-1
> Closure Record become historical, and RSP-1 closure becomes effective,
> only once verified promotion of this exact revision completes. Upon that
> verified promotion, the current milestone becomes **RSP-2 — Dependency
> Admission and Security Baseline**,
> whose scope is defined by Source 01. This source does not redefine RSP-2
> or add its own RSP-2 objective/outputs/allowed-forbidden-work/closure-
> criteria sections; those will be authored here when RSP-2 work is
> formally opened.

---

## 1. RSP-0 Objective (historical — RSP-0 is CLOSED; not the current milestone)

Create the initial canonical project source set so repository work begins from explicit product, architecture, security, dependency, data, UI, quality, and interchange boundaries.

---

## 2. RSP-0 Required Outputs (historical — RSP-0 is CLOSED; not the current milestone)

RSP-0 requires:

- `00_RSP_PROJECT_CHARTER.md`
- `01_RSP_CANONICAL_ROADMAP.md`
- `02_RSP_CURRENT_PROJECT_STATE.md`
- `03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md`
- `04_RSP_ENGINEERING_AND_REVIEW_WORKFLOW.md`
- `05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE.md`
- `06_RSP_TECHNOLOGY_DEPENDENCY_AND_LICENSE_CONTRACT.md`
- `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md`
- `08_RSP_CURRENT_MILESTONE.md`
- `09_RSP_SOURCE_AND_RESEARCH_INDEX.md`
- `10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT.md`
- `11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT.md`
- `12_RSP_WORKSPACE_UI_AND_CREATOR_FLOW_CONTRACT.md`
- `13_RSP_EXPORT_AND_RETROSTAGE_INTERCHANGE_CONTRACT.md`
- `14_RSP_SECURITY_PRIVACY_AND_UNTRUSTED_INPUT_CONTRACT.md`
- `15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX.md`
- `16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT.md`
- `17_RSP_CACHE_DERIVED_ARTIFACT_AND_WORKSPACE_STORAGE_CONTRACT.md`
- `18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT.md`
- `19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT.md`
- `SOURCE-SET-IDENTITY.md`
- `RSP-0-CORR1-CHANGELOG.md`
- `RSP-0-CORR2-CHANGELOG.md`
- `RSP-0-FINAL-ALIGNMENT-CHANGELOG.md`
- `RSP-0-MASKED-MOTION-ALIGNMENT-CHANGELOG.md`
- `RSP-0-MOTION-HANDOFF-HARDENING-CHANGELOG.md`
- `RSP-0-FINAL-FREEZE-CLEANUP-CHANGELOG.md`
- `RSP-0-CORR1-MECHANICAL-VALIDATION.md`
- `RSP-0-CORR2-MECHANICAL-VALIDATION.md`
- `RSP-0-FINAL-ALIGNMENT-MECHANICAL-VALIDATION.md`
- `RSP-0-MASKED-MOTION-MECHANICAL-VALIDATION.md`
- `RSP-0-MOTION-HANDOFF-HARDENING-MECHANICAL-VALIDATION.md`
- `RSP-0-FINAL-FREEZE-CLEANUP-MECHANICAL-VALIDATION.md`
- `SOURCE-MANIFEST.tsv`
- consolidated master source bundle.

---

## 3. RSP-0 Allowed Work (historical — RSP-0 is CLOSED; not the current milestone)

- source authoring,
- source consistency review,
- authority mapping,
- open-decision registration,
- preservation of historical bootstrap input.

---

## 4. RSP-0 Forbidden Work (historical — RSP-0 is CLOSED; not the current milestone)

RSP-0 does not authorize:

- dependency installation,
- repository implementation,
- UI coding,
- translation algorithm coding,
- package-format implementation,
- RetroStage Maker source changes,
- Git history claims,
- release claims.

---

## 5. RSP-0 Closure Criteria (historical — RSP-0 is CLOSED; already satisfied)

RSP-0 may close when:

1. all required Source 00–19 files exist,
2. source authorities do not materially conflict,
3. all known unresolved decisions are marked open/deferred rather than silently guessed,
4. asset semantics/preservation and cache/storage lifecycle have explicit authorities,
5. compressed-source decode vs output-cooking policy is consistent,
6. source-resource-graph identity is represented,
7. roadmap worker/preview ordering is internally consistent,
8. CORR1/CORR2, final semantic-alignment, V5 masked-motion, V6 motion-handoff, and V7 final-freeze-cleanup findings have been independently re-reviewed,
9. no source claims physical code that has not been inspected,
10. the manifest hashes distributed source artifacts under the documented rule,
11. historical bootstrap and V1/V2/V3/V4/V5/V6 source-set history are preserved,
12. owner accepts the corrected set.

---

## 6. RSP-0→RSP-1 Handoff (historical — already executed)

After RSP-0 closure, RSP-1 should receive:

- complete source pack,
- desired repository owner/account,
- approved repository name,
- chosen local workspace path,
- explicit authorization to create/bootstrap the repository.

RSP-1 must not reinterpret the product boundary merely to simplify implementation.


---

## RSP-0 Closure Record (historical — RSP-0 is CLOSED; not the current milestone)

`RSP-0 — Canonical Source Foundation` is:

```text
CLOSED
PASS
FROZEN
```

Frozen source-set revision:

`RSP-SOURCES-V8-FREEZE1`

Closure basis:

- V7 independent freeze verification: PASS,
- no rebuild-class P0,
- no unresolved P1 freeze blocker,
- V7 cleanup targeted validation: PASS,
- owner acceptance: 2026-09-10.

RSP-0 must not be reopened merely to add later implementation detail.

Future discoveries are handled through the normal source-alignment/change-control process and the milestone that owns the implementation.

---

## 7. RSP-1 Objective (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

Establish the real, physical, reproducible repository: a separate GitHub
repository on `main`, a pinned Node/pnpm toolchain, a minimal Electron+React
desktop shell, and one headless shared-contracts package — proven to build,
test, and launch identically from a fresh clean clone, without implementing
any product/domain functionality.

## 8. RSP-1 Required Outputs (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

- separate repository + remote (`https://github.com/caosvein/RetroStage-Prep.git`),
- pinned Node (24.21.x) / pnpm (12.3.4) baseline,
- `apps/desktop` Electron + React shell (RSP-1B),
- `packages/contracts` headless shared contracts (RSP-1C),
- reproducible `install`/`dev`/`typecheck`/`lint`/`test`/`build`/`validate`
  commands, proven from a clean clone (RSP-1D),
- a physical repository-command record and a recorded Source 07
  alignment-gap disclosure (RSP-1D),
- this source-set alignment (RSP-1E, finalized as `RSP-SOURCES-V9-FREEZE1`
  by RSP-1F/RSP-1F-CORR2): independent review PASSED and the owner accepted
  it as the RSP-1 alignment basis on 2026-09-12; it becomes canonical, and
  this closure becomes effective, only once it completes the full verified
  promotion gate (see `SOURCE-SET-IDENTITY.md`'s "Promotion Rule").

## 9. RSP-1 Allowed Work (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

Repository/toolchain bootstrap, desktop shell scaffolding, one headless
contracts package, dependency admission for exactly those two surfaces,
reproducibility proof, and source-alignment documentation/candidate-building.

## 10. RSP-1 Forbidden Work (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion)

Product/domain implementation (asset processing, translation, UI beyond the
shell, export), additional packages beyond `packages/contracts`, packaging/
release tooling, RSP-2 security/worker systems, RetroStage Maker bridge work,
and any edit to `governance/frozen/rsp-0-v8-freeze1/**`.

## 11. RSP-1 Closure Criteria (RSP-1 remains the current milestone under V8 until verified promotion; closure-prepared, becomes historical/closed only after verified promotion; not all criteria yet satisfied — criterion 6 becomes satisfied automatically upon verified promotion)

RSP-1 may close when:

1. the repository, branch, and remote physically exist,
2. the toolchain baseline is pinned and reproducible,
3. the desktop shell and contracts package build/test/lint/typecheck clean,
4. a clean clone reproduces install/validate/build/desktop-launch identically,
5. physical repository commands are recorded from real evidence,
6. Source 07's physical-truth alignment (the real repository-commands/
   validation content) exists in an **accepted canonical source-set
   revision** — a merely pending candidate, or a gap left "explicitly
   recorded as open," does **not** satisfy this criterion,
7. independent review of that source-set revision returns PASS, and the
   owner gives **explicit acceptance** of it — review passing alone does
   not satisfy this criterion; owner acceptance is always required.

Criteria 1-5 were PASS as of `33e72f00e682e6ef16f4672026bd14f6864af071`.
Criterion 7 is satisfied: independent review of
`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` returned PASS, and the owner gave
explicit acceptance of it as the RSP-1 alignment basis on 2026-09-12.

**As of this promotion-prep snapshot (2026-09-12), criterion 6 is not yet
satisfied:** that acceptance made this revision the accepted alignment
basis, authorized for final V9 promotion preparation, but it does not, by
itself, make the alignment exist in an **accepted canonical source-set
revision** — canonical status requires this exact revision
(`RSP-SOURCES-V9-FREEZE1`) to complete the full verified promotion gate
defined in `SOURCE-SET-IDENTITY.md`'s "Promotion Rule" (independent review
PASS → owner acceptance of the alignment basis → final V9 promotion-prep →
exact promotion-prep review PASS → authorized frozen copy → strict
`pnpm validate` PASS → owner-authorized commit → post-commit validation
PASS → verified push).

**Criterion 6 becomes satisfied automatically, with no further edit to this
frozen text, once this exact revision completes step 9 (verified push) of
that gate.** At that point criteria 1-7 are all satisfied and RSP-1 formal
closure is effective. Whether that has happened is never decided by
editing this sentence after the fact — this text is not re-edited once
frozen — but is determined from external, immutable evidence: the Git
history of `governance/frozen/rsp-1-v9-freeze1/`, the recorded strict
`pnpm validate` result against it, and the verified `origin/main` push
record.

As of promotion-prep / before the verified promotion gate executes:
criteria 1-5 and 7 are satisfied; criterion 6 is pending; **not all seven
criteria are yet satisfied**, and RSP-1 formal closure is accordingly
**prepared, not effective**. `RSP-1 — Repository Bootstrap` is prepared to
finalize under the identity `RSP-SOURCES-V9-FREEZE1` as `CLOSED / PASS`,
effective only once this exact revision completes the full verified
promotion gate above — that gate, including the mechanical archival copy
into `governance/frozen/rsp-1-v9-freeze1/`, is the closure-authority gate
itself, not repository hygiene. As of promotion-prep / before that gate
executes, `RSP-SOURCES-V8-FREEZE1` remains current canonical authority and
RSP-1 remains the current, open milestone under it.

## 12. RSP-1→RSP-2 Handoff (not yet executed; RSP-2 becomes authorized active/next only upon verified promotion of this revision — NOT YET EFFECTIVE)

RSP-2 roadmap scope is defined by Source 01 (`RSP-2 — Dependency Admission
and Security Baseline`); it is not yet started/implemented. Upon verified
promotion of this revision and effective RSP-1 formal closure, RSP-2 will
receive:

- the accepted, finalized source-set revision (`RSP-SOURCES-V9-FREEZE1`,
  finalized from `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`),
- the proven repository/toolchain/shell/contracts baseline,
- Source 01's existing RSP-2 scope definition, unchanged by this source.

This source does not start RSP-2, does not redefine its scope, and does not
authorize any RSP-2 implementation work. RSP-2's own objective/outputs/
allowed-forbidden-work/closure-criteria sections will be authored here when
RSP-2 work is formally opened.

---

## RSP-1 Closure Record (RSP-1 remains the current, open milestone under V8 until verified promotion; closure PREPARED here as of this promotion-prep snapshot — effective only upon verified promotion of this revision, NOT YET EFFECTIVE; added by V9 RSP-1-alignment candidate, updated by RSP-1E-CORR1, finalized by RSP-1F, promotion-gate-corrected by RSP-1F-CORR2, promotion-effectivity-hardened by RSP-1F-CORR4)

`RSP-1 — Repository Bootstrap` status, as of this promotion-prep snapshot
(2026-09-12):

```text
RSP-1 PHYSICAL IMPLEMENTATION/VALIDATION CRITERIA: PASS
RSP-1 CANONICAL ALIGNMENT CONTENT: ACCEPTED AS ALIGNMENT BASIS (RSP-SOURCES-V9-FREEZE1) — NOT YET CANONICAL AS OF THIS SNAPSHOT
RSP-1 FORMAL CLOSURE: PREPARED AS OF THIS SNAPSHOT — BECOMES CLOSED / PASS AUTOMATICALLY, WITH NO FURTHER EDIT TO THIS TEXT, ONCE THIS EXACT REVISION COMPLETES THE VERIFIED PROMOTION GATE BELOW
```

This status block describes the promotion-prep snapshot only and is not
re-edited after this revision is frozen, reviewed, validated, committed,
or pushed. Whether the verified promotion gate below has since completed —
and therefore whether `RSP-SOURCES-V9-FREEZE1` is canonical and RSP-1
closure is effective — is determined from external, immutable evidence
(the Git history of `governance/frozen/rsp-1-v9-freeze1/`, the recorded
strict `pnpm validate` result against it, and the verified `origin/main`
push record), never by editing this frozen source.

Basis for PASS (physical implementation/validation):

- separate repository, primary branch, pnpm/Node baseline — PASS,
- Electron/React desktop shell (RSP-1B) — PASS,
- headless `packages/contracts` boundary (RSP-1C) — PASS,
- test/lint/typecheck/build — PASS (10/10 tests),
- remote backup on GitHub — PASS,
- clean-clone reproducibility (fresh clone, frozen-lockfile install,
  `pnpm validate`, `pnpm dev` desktop launch) — PASS, at commit
  `33e72f00e682e6ef16f4672026bd14f6864af071` (RSP-1D FINAL).

Basis for "canonical alignment content: ACCEPTED":

- Source 01 requires repository commands recorded in Source 07 for RSP-1
  exit; Source 04 requires source alignment before closure. Frozen Source 07
  (`governance/frozen/rsp-0-v8-freeze1/07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md`)
  is immutable and still carries its pre-repository §7 placeholder — it was
  never, and will never be, edited in place,
- the accepted revision (`RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE`,
  finalized as `RSP-SOURCES-V9-FREEZE1`) supplied the missing alignment
  content directly: §7 of this source's own
  `07_RSP_REPOSITORY_COMMANDS_AND_VALIDATION.md` records the real,
  physically proven repository commands and validation state. No further
  source-alignment authoring was outstanding for RSP-1.

Basis for formal closure being PREPARED (not yet effective):

- the `RSP-SOURCES-V9-RSP1-ALIGNMENT-CANDIDATE` candidate was source
  change-control output, not canonical authority by itself. Per `AGENTS.md`
  §11/§12 and `SOURCE-SET-IDENTITY.md`'s "Promotion Rule" (corrected by
  RSP-1F-CORR2 from the former "Candidate Rule"), independent review PASS
  plus explicit owner acceptance make a revision the **accepted alignment
  basis**, authorized for final V9 promotion preparation — **they do not,
  by themselves, make it canonical**,
- both conditions occurred on 2026-09-12: independent review PASS, and
  explicit owner acceptance of the alignment basis,
- RSP-1F then finalized that accepted content as `RSP-SOURCES-V9-FREEZE1`
  and prepared it for promotion; RSP-1F-CORR2 corrected this record to
  state the remaining gate explicitly,
- therefore: physical criteria are PASS, the alignment content this closure
  needs is accepted in the final-promotion-prepared revision, and RSP-1
  formal closure is **prepared** — `RSP-1 — Repository Bootstrap` will be
  `CLOSED / PASS` **once `RSP-SOURCES-V9-FREEZE1` completes the full
  verified promotion gate**: mechanical archival copy into
  `governance/frozen/rsp-1-v9-freeze1/`, strict `pnpm validate` PASS against
  that frozen copy, owner-authorized commit, post-commit validation PASS,
  and verified push. As of this promotion-prep snapshot / before the
  verified promotion gate executes, none of that has executed yet; it
  requires explicit Git authorization and is reserved for a future task.
  Until it completes, `RSP-SOURCES-V8-FREEZE1` remains current canonical
  authority and RSP-1 remains the current, open milestone under it.

Upon verified promotion, RSP-2 becomes the authorized current/next
milestone; it has not started, and no RSP-2 implementation task is
authorized by this source, before or after promotion.

---

<!-- BEGIN SOURCE: 09_RSP_SOURCE_AND_RESEARCH_INDEX.md -->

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


---

<!-- BEGIN SOURCE: 10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT.md -->

# RetroStage Prep — Translation Data and Recipe Contract

**Document ID:** `10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT`  
**Role:** Canonical Prep data, identity, recipe, variant, diagnostic, reproducibility, and migration semantics  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE SEMANTIC CONTRACT / SCHEMA SHAPES ARE CANDIDATE UNTIL IMPLEMENTED`

---

## 1. Canonical Data Principle

RetroStage Prep canonical data describes:

- what source was used,
- what the user intends to do,
- which profile/recipe applies,
- which outputs were adopted,
- what diagnostics/provenance exist.

It must not persist third-party runtime object graphs.

---

## 2. Candidate Root Model

Conceptual model:

```text
PrepProject
├── projectId
├── schemaVersion
├── sources[]
├── sourceResourceGraphs[]
├── sourceContentGraphs[]
├── recipes[]
├── variants[]
├── provenance[]
├── diagnostics[]
├── outputs[]
└── projectSettings
```

Exact JSON shape is implementation-owned by RSP-3 and requires source alignment when frozen.

---

## 3. IDs

Canonical IDs should be stable opaque IDs, not display names.

Candidate ID domains:

- `PrepProjectId`
- `SourceAssetId`
- `SourceResourceId`
- `SourceGraphId`
- `SourceContentId`
- `SourceContentGraphId`
- `RecipeId`
- `RecipeOperationId`
- `VariantId`
- `ProfileId`
- `ProvenanceId`
- `OutputId`
- `DiagnosticId`
- `TextureMaskId`
- `MotionSetId`
- `MotionClipId`
- `RetargetProfileId`

Filename and display name are not identity.

---

## 4. Source Identity and Resource Graph

A source may be a single self-contained file or a graph of dependent resources.

A `SourceAssetRecord` should be able to describe:

```text
sourceId
displayName
detectedFormat
rootResource
sourceGraphId
sourceGraphHash
originalPathReference
acquisition/provenance reference
inspection state
```

A `SourceResourceGraph` should be able to describe:

```text
root resource
resolved resource entries
per-resource content hashes
resource relationship/URI identity
embedded/data resources where relevant
missing/blocked resources
canonical graph hash
```

Example:

```text
chair.gltf
├── chair.bin       SHA-256(...)
├── albedo.png      SHA-256(...)
└── normal.png      SHA-256(...)
```

Changing `albedo.png` must be detectable even when `chair.gltf` bytes did not change.

The exact canonical graph-hash algorithm is implementation-owned by RSP-4 and must be deterministic/documented when frozen.

Path changes must not silently transform one source into another.

If content changes at the same path, the tool should detect identity drift and require an explicit reimport/relink decision.

Source 16 owns semantic normalization of resolved resources.

Source 17 owns physical source-storage modes.

---

## 4A. Source Container and Logical Content Graph

A `SourceAssetRecord` represents the source container/input identity.

The container may expose many logical content items.

Candidate content graph:

```text
SourceContentGraph
├── MeshContent[]
├── MaterialContent[]
├── TextureContent[]
├── NodeContent[]
├── SkinContent[]
├── SkeletonRelationship[]
├── AnimationClipContent[]
├── CameraContent[]
├── LightContent[]
└── Extension/MetadataContent[]
```

Examples:

```text
character.gltf
├── Body mesh
├── Hair mesh
├── 3 materials
├── 7 image/texture resources
├── 1 skin/skeleton relationship
└── 12 animation clips
```

and:

```text
room.glb
├── floor mesh
├── wall meshes
├── props
├── multiple materials
└── embedded textures
```

The system must not invent a rule that `one file = one mesh` or `one file = one animation`.

Recipes may target:

- the whole source container,
- a logical mesh/material/texture/animation item,
- or a governed group of content items.

A content selection must remain bound to the source resource-graph identity so source changes can invalidate stale targeting safely.

---

## 5. Recipe

A recipe is an ordered canonical translation intent.

Candidate shape:

```json
{
  "recipeId": "...",
  "schemaVersion": 1,
  "sourceId": "...",
  "profileComposition": {
    "hardwareConstraintRef": {
      "profileId": "rsp.constraint.ps1-inspired",
      "profileVersion": 1
    },
    "aestheticProfileRef": {
      "profileId": "rsp.aesthetic.brutalist-psx-raw",
      "profileVersion": 1
    },
    "genrePolicyRefs": []
  },
  "assetClass": "prop",
  "operations": []
}
```

Actual schema/version is not frozen until implementation.

---

## 6. Recipe Operation Contract

Each operation should identify:

- operation ID,
- operation type,
- stage,
- semantic class,
- parameters,
- enabled/disabled state,
- input/output expectations,
- deterministic/tolerance class,
- implementation/toolchain identity when needed,
- preconditions,
- invalidates,
- preserves,
- loss dimensions.

Semantic classes:

```text
BAKED_ASSET_OPERATION
PREVIEW_ONLY
DOWNSTREAM_SUGGESTION
```

An operation may not silently change class during migration.

---

## 6A. Texture Mask Descriptor

A texture operation may optionally reference a canonical mask descriptor.

Candidate shape:

```text
TextureMaskDescriptor
├── maskId
├── kind
├── sourceMaskRef?
│   ├── sourceAssetId
│   ├── sourceGraphHash
│   └── sourceContentId?
├── sourceChannel?
├── proceduralParameters?
├── transform/resamplePolicy
├── invert
└── strength
```

Initial mask kinds may include:

```text
IMPORTED_IMAGE
SOURCE_ALPHA
SOURCE_CHANNEL
LUMINANCE_RANGE
PROCEDURAL_GRADIENT
PROCEDURAL_NOISE
```

Future geometry-derived kinds such as curvature/AO/position masks require appearance-transfer/bake capability.

Imported/source-derived masks must use governed content identity.

For `IMPORTED_IMAGE`, the mask image is ingested/represented as source content and `sourceMaskRef` binds the recipe to its immutable source/resource-graph identity.

For `SOURCE_ALPHA`, `SOURCE_CHANNEL`, or similar source-derived masks, `sourceMaskRef` identifies the source texture/content whose channel is used.

A filesystem path or `maskId` alone is not sufficient reproducibility identity.

A mask descriptor is not a general image-editor layer.

A masked operation remains part of the recipe and is reproducible.

Mask-space/resolution conversion must be explicit/deterministic.


---

## 7. Operation Families

Candidate families:

### Geometry
- cleanup,
- prune,
- dedup,
- simplify,
- quantize attributes,
- regenerate tangents,
- optional UV/repair.

### Texture
- resize,
- palette reduce,
- dither,
- color/chroma/contrast shaping,
- alpha policy,
- optional masked modulation,
- encode.

Masked texture operations may use a `TextureMaskDescriptor` to localize operation strength.

### Material
- consolidate,
- reduce channels,
- simplify response,
- map source textures.

### Animation
- resample cadence,
- trim/split candidate,
- loop metadata,
- root-motion classification,
- skeleton map,
- motion-role metadata.

### Preview
- internal resolution,
- vertex-snap visualization,
- affine-style visualization,
- dither/display treatment,
- CRT visualization.

### Downstream suggestions
- runtime presentation recommendations,
- RetroStage import hints where future contract permits.

---

## 8. Profiles vs Recipes

A profile is not the persisted final recipe.

Preferred model:

```text
Profile + Asset Class + User Overrides
                ↓
          Resolved Recipe
```

This makes a recipe reproducible even if the profile later changes.

A recipe should record the complete profile-composition references used to create it.

The effective aesthetic operations/parameters are resolved into the recipe at authoring time.

Profile updates must not silently rewrite old recipes.

---

## 8A. Canonical Profile Composition

Canonical authoring distinguishes:

```text
HardwareConstraintRef? 
+
AestheticProfileRef
+
GenrePolicyRefs[]
+
AssetClass
+
UserOverrides
=
Resolved Recipe
```

`AestheticProfileRef` is the primary visual-style reference.

Hardware constraint may be omitted for styles that do not claim a hardware-inspired constraint family.

Genre policies may be empty or multiple only where their composition rules are compatible.

Machine IDs are product-specific and namespaced, for example:

```text
rsp.constraint.ps1-inspired
rsp.aesthetic.brutalist-psx-raw
rsp.genre.survival-horror
```

A creator-facing preset such as `PS1 Survival Horror` may populate a compatible combination of these layers.

After resolution, execution must not consult changed profile defaults as a second aesthetic authority.

---

## 9. Variant

A variant binds:

- source,
- recipe,
- output state,
- diagnostics,
- preview state,
- metrics.

Example:

```text
HospitalBed
├── Original
├── Brutalist PSX Raw
└── Clean Early-PS2 Atmospheric
```

Multiple variants may coexist.

Creating a new profile variant does not mutate another variant.

---

## 10. Prepared Output Manifest

A prepared output should be able to record:

- output ID,
- source graph hash,
- recipe hash,
- toolchain identity,
- output file list,
- output hashes,
- metrics,
- validation result,
- generated timestamp,
- warning summary.

Generated timestamp is evidence, not logical identity.

---

## 11. Reproducibility

Three levels are distinguished:

### Logical reproducibility
Same source/recipe results in semantically equivalent output.

### Metric reproducibility
Important metrics remain within defined tolerance.

### Bitwise reproducibility
Output bytes are identical.

Do not promise bitwise reproducibility unless the complete processing path proves it.

---

## 12. Toolchain Identity

A recipe/output may need to record versions for algorithms whose behavior affects output.

Examples:

- Prep version,
- translation engine version,
- glTF-Transform version,
- meshoptimizer version,
- relevant WASM/native version.

Do not overstuff every recipe with irrelevant dependency metadata; use a toolchain manifest reference where appropriate.

---

## 13. Diagnostics

Diagnostics should have:

```text
id
severity
category
source/variant scope
machine code
creator-facing message
technical detail
suggested action
blocking state
```

Suggested severity:

- INFO,
- WARNING,
- ERROR,
- BLOCKER.

A warning does not silently block export unless policy says so.

---

## 14. Asset Class

Profiles may resolve differently by asset class.

Candidate classes:

- environment,
- prop,
- hero-prop,
- character,
- creature,
- weapon,
- effect-mesh,
- sprite,
- texture,
- animation,
- audio.

Exact taxonomy is open until profile work proves what is useful.

---

## 15. Source Preservation

A recipe may reference source content but must not overwrite it.

If a user explicitly chooses to replace a source file with an exported result, that must be a separate explicit filesystem action, not ordinary translation behavior.

---

## 16. Migration

Persisted Prep project schemas require:

- `schemaVersion`,
- explicit migrations,
- round-trip tests,
- failure-safe backup/recovery.

A migration must not reinterpret aesthetic meaning without versioning.

Profile/constraint/genre-policy definitions and package formats require their own compatibility rules.

---

## 17. External File Changes

When source files change outside Prep:

- detect change,
- compare source identity/hash,
- mark affected variants stale,
- do not silently regenerate and adopt without policy/user intent.

Rebuild automation may be added later, but canonical adoption remains explicit.

---

## 18. No RetroStage Canonical Leakage

Recipes may contain future downstream hints, but they must not persist RetroStage Maker canonical IDs unless a future explicit interchange contract defines a safe external-reference field.

Prep cannot pre-authorize a RetroStage canonical asset.


---

## 19. Cache and Adopted Output Boundary

Canonical records may reference:

- source identity,
- adopted output identity,
- durable evidence.

They must not require:

- private cache keys,
- worker scratch paths,
- transient Babylon/native object identity.

Source 17 defines lifecycle.

## 20. Preservation Accountability

Inspection/variant/output records should be able to account for Source 16 preservation-sensitive features.

A translation may not become `READY` if required source features were silently lost.


---

## 20A. Motion Set and Motion Readiness Manifest

A source container may expose multiple animation clips targeting a shared skeleton/node hierarchy.

Prep may organize those clips into a `MotionSetRecord`.

Candidate semantics:

```text
MotionSetRecord
├── motionSetId
├── sourceContainerId
├── deliveryMode
├── skeletonSignature
├── restPoseSignature
├── clips[]
├── retargetProfileRef?
└── targetSkeletonSignature?
```

Each clip may record:

```text
MotionClipRecord
├── motionClipId
├── sourceContentId
├── displayName
├── suggestedSemanticRole?
├── confirmedSemanticRole?
├── roleAssignmentOrigin?
├── roleConfidence?
├── locomotionGroup?
├── locomotionDirection?
├── loopPolicy
├── rootMotionClassification
├── sourceCadence
├── preparedCadence
├── targetSkeletonSignature?
├── retargetState
└── diagnostics[]
```

### MotionSet homogeneity

`deliveryMode` is set-level.

A single exported `MotionSetRecord` must use one coherent physical skeleton-target class.

Rules:

```text
SOURCE_SKELETON_PREPARED
→ all exported clip channels target the compatible source/prepared source hierarchy

RETARGET_READY
→ exported physical clips remain in the declared non-baked source-skeleton target class unless a separately defined format explicitly says otherwise

BAKED_TO_TARGET
→ all exported clip channels target the same declared target skeleton/profile class
```

A MotionSet must not contain a mixture of source-skeleton and target-baked clips under one set-level `deliveryMode`.

If selected clips differ, they must be split into separate MotionSet records/exports or the export must be blocked.

### Motion delivery mode

Candidate canonical values:

```text
SOURCE_SKELETON_PREPARED
RETARGET_READY
BAKED_TO_TARGET
```

`deliveryMode` describes the prepared output contract.

It is separate from `retargetState`, which describes what preparation/preview/bake work has occurred during authoring.

Examples:

```text
deliveryMode = SOURCE_SKELETON_PREPARED
retargetState = NONE
```

```text
deliveryMode = RETARGET_READY
retargetState = PREVIEWED
```

```text
deliveryMode = BAKED_TO_TARGET
retargetState = BAKED_TO_TARGET
```

A `RETARGET_READY` output may carry a target profile/mapping without rewriting animation tracks to that target.

Candidate retarget states:

```text
NONE
READY_METADATA
PREVIEWED
BAKED_TO_TARGET
```

A `MotionReadinessManifest` is an export/interchange projection of this Prep metadata.

It does not define RetroStage Maker gameplay state-machine behavior.

### Motion role assignment semantics

Prep separates source naming from semantic assignment.

Candidate assignment origins:

```text
CREATOR_CONFIRMED
TRUSTED_IMPORTED_METADATA
DETERMINISTIC_RULE
HEURISTIC_SUGGESTION
```

`roleConfidence` is optional supporting evidence and must not replace assignment origin.

Only creator-confirmed/trusted policies may be treated as high-confidence handoff metadata according to the future RSM bridge contract.

A heuristic suggestion remains reviewable and non-gameplay-authoritative.

### glTF/GLB relationship

glTF/GLB may contain many animation entries.

Prep should preserve self-contained clip boundaries and stable logical clip identity where possible.

Locomotion/loop/root-motion/retarget semantics must not depend on filenames alone because glTF itself does not define runtime loop/state-machine behavior.

### Clean motion readiness

A prepared motion set should be able to report:

- clip target-channel validity,
- invalid/NaN key diagnostics,
- monotonic key-time validity,
- empty/no-op clip diagnostics,
- duplicate display-name diagnostics,
- intended-loop seam diagnostics,
- skeleton/rest-pose signature,
- root-motion classification,
- cadence identity.

Not every diagnostic is a blocker; policy decides severity.

### Retarget profile

A `RetargetProfile` may record:

- source skeleton signature,
- target skeleton signature/profile ID,
- node/bone name mapping,
- reference/rest-pose corrections,
- root node,
- optional ground-reference node,
- vertical-axis policy,
- retarget options,
- diagnostics/toolchain identity.

A retargeted/baked clip is a new prepared variant and must not overwrite the source clip.


---

## 21. AssetTranslationPlan

The canonical **resolved recipe** is frozen authoring intent.

Source 18 resolves a noncanonical `AssetTranslationPlan` from:

```text
Resolved Recipe
+
Asset Semantics
+
Available Capabilities
+
Stage Constraints
```

Execution planning may insert required technical repair steps but may not introduce new profile-driven aesthetic intent.

Preview configuration and downstream suggestions are resolved separately and are not part of `AssetTranslationPlan` stage execution.

## 22. TranslationReceipt

A RetroStage-targeted export may produce a versioned TranslationReceipt containing:

- source graph identity,
- recipe/profile identity,
- output hashes,
- baked aesthetic dimensions,
- preview-only dimensions,
- downstream suggestions,
- preservation summary.

The receipt is interchange evidence, not canonical RetroStage Maker data.

Source 19 owns semantics.


---

<!-- BEGIN SOURCE: 11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT.md -->

# RetroStage Prep — Aesthetic Profile and Quality Contract

**Document ID:** `11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT`  
**Role:** Profile semantics, PS1/early-PS2 translation policy, quality evidence, and golden-corpus authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE QUALITY CONTRACT / NUMERIC PRESET VALUES NOT YET FROZEN`

---

## 1. Purpose

This source prevents RetroStage Prep from collapsing into:

- a generic decimator,
- a pixelation filter,
- a retro post-process toy,
- one house-style preset.

The product must express distinct aesthetic policies through coordinated asset decisions.

---

## 2. Profile Definition

A profile may influence:

```text
Geometry
+
Texture
+
Color
+
Material
+
Animation
+
Preview
+
Downstream Suggestions
```

Not every profile must touch every family.

Every active rule must declare whether it is baked, preview-only, or a downstream suggestion.

---

## 3. Initial Profile Families

### `Brutalist PSX Raw`

Intent:

- visible geometric economy,
- coarse/intentional simplification,
- stronger low-resolution texture character,
- stronger palette/color restriction,
- visible temporal character where animation applies,
- harder/rawer presentation,
- tolerance for controlled instability.

It must not simply be `Clean Early-PS2` with stronger post-processing.

### `Clean Early-PS2 Atmospheric`

Intent:

- cleaner silhouette preservation,
- less aggressive geometry reduction,
- moderately richer texture/material information,
- controlled atmospheric depth,
- cleaner animation cadence,
- more stable presentation,
- restrained retro character rather than maximal degradation.

### `PS1 Survival Horror`

Status: candidate creator-facing **combined preset direction**, not a third machine-identical aesthetic layer.

Its canonical composition may combine a PS1-inspired hardware constraint, a compatible aesthetic profile, and `rsp.genre.survival-horror` art-direction policy.

Intent may emphasize:

- horror-friendly contrast,
- dirty/low-res surface treatment,
- restrained color,
- readable character/prop silhouettes,
- authored atmosphere.

Exact policy requires dedicated preset work.

---

## 4. Exact Numeric Values Are Not Yet Canonical

This source does **not** freeze:

- triangle percentages,
- target triangle counts,
- texture dimensions,
- palette sizes,
- quantization bits,
- vertex-snap values,
- animation FPS values,
- fog constants,
- material thresholds.

Those values must be derived from governed experiments and golden-corpus review.

This prevents early guesses from becoming accidental product law.

---

## 5. Asset-Class Sensitivity

A profile may resolve differently for:

```text
Background Prop
Hero Prop
Environment Module
Character
Creature
Weapon
```

Example principle:

A hero character may require more silhouette/joint preservation than a background prop under the same aesthetic family.

Therefore:

```text
Profile
+
Asset Class
+
Source Analysis
=
Resolved Translation Policy
```

---

## 6. Geometry Quality

Geometry translation should consider:

- silhouette,
- facial/hand/joint importance for characters,
- UV seams,
- material boundaries,
- deformation regions,
- thin parts,
- readable prop identity,
- triangle distribution.

Triangle count alone is not a quality metric.

---

## 7. Texture and Color Quality

Evaluate:

- source readability after downscale,
- perceptual color preservation,
- intentional color restriction,
- dark-tone separation,
- alpha-edge quality,
- dither character,
- texture-density consistency,
- whether the output looks merely blurred/pixelated rather than deliberately low-resolution.

---

## 8. Material Quality

A good translation should avoid:

- preserving pointless modern PBR complexity,
- destroying all material distinction,
- accidental specular/plastic look,
- inconsistent treatment between related assets.

Early-PS2 profiles may preserve more material nuance than PS1 Raw profiles.

---

## 9. Animation Quality

Where animation applies:

- render FPS and pose cadence are distinct,
- resampling must preserve motion readability,
- loops must remain usable,
- important contacts should not become obviously broken,
- retarget preparation must expose failures,
- lower cadence should look intentional rather than corrupt.

---

## 10. Preview Quality

Preview-only techniques may include:

- low internal resolution,
- ordered display dithering,
- color-depth visualization,
- vertex-snap visualization,
- affine-style texture visualization,
- fog,
- CRT simulation.

A preview effect must never be counted as a baked asset improvement unless export actually contains corresponding asset data.

---

## 11. Quality Tiers

Candidate evaluation labels:

- `READY`
- `READY_WITH_WARNINGS`
- `REVIEW_REQUIRED`
- `UNSAFE_TO_AUTO_TRANSLATE`
- `BLOCKED`

These should be evidence-backed.

Avoid “quality score 87/100” unless the score has a defensible, explainable model.

---

## 12. Golden Corpus

A governed golden corpus should eventually include:

### Static
- furniture prop,
- industrial prop,
- architectural module,
- thin geometry,
- complex UV asset,
- hero prop.

### Character
- humanoid with skin,
- creature,
- material-separated character,
- animation-bearing character.

### Texture
- albedo with fine detail,
- dark horror texture,
- alpha/cutout,
- gradient-heavy image,
- skin/face texture.

### Animation
- idle,
- walk,
- run,
- interaction,
- flashlight-hold candidate,
- hit/death candidate.

Every corpus item must have known redistribution/provenance status.

---

## 13. Two-Profile Proof

A core quality gate is:

> The same source asset should produce meaningfully different, defensible results under `Brutalist PSX Raw` and `Clean Early-PS2 Atmospheric`.

If the only difference is:

- screen filter,
- color tint,
- resolution,

then profile architecture is too shallow.

Differences should appear where appropriate in:

- geometry policy,
- texture policy,
- material policy,
- animation cadence,
- presentation suggestion.

---

## 14. Historical Authenticity Boundary

RetroStage Prep aims for aesthetic production language, not a universal hardware emulator.

Do not claim:

- exact PlayStation GPU behavior,
- exact PS2 GS behavior,
- guaranteed historical asset budgets for every game,
- universal authenticity.

Where an effect is stylized or approximate, documentation/marketing should say so.

---

## 15. Human Art Direction

Automation should produce strong candidates.

It must preserve creator control.

The product should allow:

- preset-first translation,
- advanced overrides,
- selective operation disablement,
- variant comparison,
- reject/revert,
- retranslation.

A “good candidate quickly” is a valid product goal.

“Perfect final art without judgement” is not.

---

## 16. Profile Versioning

Profiles need stable IDs and versions.

Example:

```text
profileId: rsp.aesthetic.brutalist-psx-raw
version: 1
```

Changing a profile's material meaning requires a new version or explicit migration.

Old recipes retain their original profile reference.

---

## 17. Reference Projects

External retro shader/demo projects can inform:

- technique research,
- terminology,
- preview implementation.

Their style is not copied wholesale into product identity.

RetroStage Prep-owned implementations should remain compatible with Babylon.js architecture and product semantics.


---

## 18. Appearance Transfer / Baking

High-to-low translation may eventually require appearance transfer when:

- topology changes materially,
- UVs are regenerated,
- source material complexity cannot map directly,
- a useful retro texture must be baked from richer source appearance.

Candidate future capabilities include:

- base-color transfer/bake,
- material flattening,
- normal/AO bake where product direction justifies it,
- UV-aware texture transfer.

Status:

`DEFERRED / EXPLICITLY TRACKED`.

The first complete translation loop must avoid workflows that require rebaking unless a safe path is explicitly implemented.

## 19. Semantic Preservation as Quality

A visually attractive output is not high quality if it silently breaks:

- skinning,
- morph targets,
- UVs,
- vertex colors,
- animation interpolation,
- required extensions.

Source 16 preservation is part of aesthetic-production quality.


---

## 20. Profile Layering

RetroStage Prep should distinguish three related but different concepts.

### Hardware-Inspired Constraint
Captures selected production/display limitations inspired by target hardware eras.

Examples:

- texture information budget,
- color-depth/palette constraints,
- geometry precision/economy,
- dithering family.

It must not imply complete hardware emulation.

### Aesthetic Profile
Defines the desired visual character.

Examples:

- `Brutalist PSX Raw`,
- `Clean Early-PS2 Atmospheric`.

### Genre / Art-Direction Policy
Applies genre-specific bias.

Example:

- `PS1 Survival Horror`.

A creator-facing preset may combine all three, but canonical semantics should keep them distinguishable.

---

## 21. Information Budget Model

Fixed values such as `256×256 texture` or `3000 triangles` are insufficient by themselves.

Profile resolution should be able to consider:

```text
Asset Class
+
Physical / Relative Scale
+
Expected Screen Relevance
+
Silhouette Importance
+
Material Complexity
=
Geometry / Texture Information Budget
```

Exact algorithms are not yet frozen.

The principle is adopted because perceived retro quality depends on where information is spent, not only on absolute counts.

---

## 22. Screen-Relevance Calibration

Candidate signals include:

- expected camera distance,
- expected screen coverage,
- hero/background importance,
- physical size,
- repeated/environmental use.

A tiny key and a two-meter door should not automatically receive the same texture target merely because they share a profile.

The first implementation may use coarse manual classes rather than unreliable automatic prediction.

---

## 23. Preservation Regions

Hero characters/props may require local preservation weighting.

Candidate important regions:

- face,
- hands,
- joints,
- weapon/tool contact areas,
- silhouette-defining features.

Status:

`PRODUCTION CANDIDATE / EXACT UX OPEN`.

The goal is not full manual modelling.

It is art-directed simplification.

---

## 24. Reference Presentation Rigs

Profile calibration should use governed reference rigs rather than arbitrary viewport conditions.

Candidate rig dimensions:

- neutral light,
- horror low-light,
- near/mid/far camera distances,
- representative background values,
- original vs translated split.

A profile should not be tuned only against one flattering scene.

---

## 25. Prep Quality vs RSM Completion

A prepared asset should already be visually coherent.

RetroStage Maker then adds scene/runtime dimensions such as:

- lighting,
- fog,
- camera,
- raster character,
- internal resolution,
- runtime temporal behavior.

Quality evaluation must therefore ask both:

1. Is the Prep asset aesthetically strong on its own?
2. Does it remain compatible with RSM presentation without requiring destructive reprocessing?

Source 19 owns handoff semantics.

---

## 26. Appearance Transfer Promotion Criterion

Appearance transfer remains deferred for the first loop.

Before broad commercial claims that Prep can translate complex modern PBR/high-detail assets into high-quality retro assets, reassess whether:

- topology/UV changes,
- normal/material information,
- layered source appearance

require a production-grade flatten/transfer/bake path.

If representative golden assets repeatedly fail without it, promotion becomes required rather than optional.


---

## 27. Broader PS2 Family Separation

`Clean Early-PS2 Atmospheric` is an initial high-priority profile family.

It must not become the sole meaning of “PS2 aesthetic.”

Later profile families may include:

- `PS2 Survival Horror`,
- `PS2 Clean Stylized`,
- `PS2 Low-Budget Raw`.

These are later aesthetic directions, not current numeric presets.

The architectural rule is:

> PS2-oriented translation is not implemented by merely relaxing PS1 limits.

PS2-family profiles may differ in:

- geometry information distribution,
- texture resolution/filtering assumptions,
- material richness,
- lighting/fog expectations,
- animation smoothness,
- raster stability,
- environmental detail density.

Exact profile names remain product/branding decisions until individually adopted.


---

## 28. Gate-B Calibration Minimum

The first complete translation loop must already prove:

- the profile-composition schema,
- at least one PS1-inspired hardware-constraint family where used,
- `Brutalist PSX Raw`,
- `Clean Early-PS2 Atmospheric`,
- asset-class-aware resolution,
- first-pass information-budget calibration,
- governed reference presentation rigs.

The schema must support genre/art-direction policies, but the first production-quality genre preset may land after Gate B.

This aligns Source 11 with the canonical roadmap and Source 15.


---

## 29. Masked Texture Aesthetic Modulation

Masked texture translation is intended to increase authored-looking variation without turning Prep into a painting suite.

Useful aesthetic cases include:

- stronger grime in lower/occluded regions,
- local desaturation,
- edge/surface color breakup,
- local palette compression,
- local dither-strength variation,
- preservation of focal/face regions,
- controlled material-zone variation.

A preset may contain deterministic mask generators plus masked operations.

Example:

```text
Base Texture
→ procedural lower-surface mask
→ masked grime/color suppression
→ texture resize
→ palette reduction
→ masked/local dither modulation
→ prepared texture bake
```

Masking should improve visual hierarchy rather than add arbitrary noise.

### Profile examples

`Brutalist PSX Raw` may use stronger localized breakup and harsher mask contrast.

`Clean Early-PS2 Atmospheric` should use subtler masked variation and preserve cleaner material separation.

### Quality rule

A masked preset is successful only if it improves authored visual character across governed reference assets.

Random noise alone is not an aesthetic system.


---

<!-- BEGIN SOURCE: 12_RSP_WORKSPACE_UI_AND_CREATOR_FLOW_CONTRACT.md -->

# RetroStage Prep — Workspace UI and Creator Flow Contract

**Document ID:** `12_RSP_WORKSPACE_UI_AND_CREATOR_FLOW_CONTRACT`  
**Role:** Creator mental model, workspace structure, interaction invariants, and context-sensitive surface authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE UX DIRECTION / PIXEL-LEVEL UI NOT YET FROZEN`

---

## 1. Primary User Story

The application should read as:

```text
IMPORT / LIBRARY
→ TRANSLATE
→ REVIEW
→ EXPORT
```

The user should not need to learn the internal dependency graph.

---

## 2. Top-Level Workspaces

Four primary workspaces:

### LIBRARY
Collect and organize source content and variants.

### TRANSLATE
Apply profiles/recipes and edit translation controls.

### REVIEW
Compare source vs output, inspect diagnostics and provenance.

### EXPORT
Produce generic prepared files or future RetroStage-targeted packages.

Additional modules should fit inside this story before adding new top-level navigation.

---

## 3. Main Desktop Layout Direction

Candidate layout:

```text
┌─────────────────────────────────────────────────────────────────────┐
│ App / Project / Compare / Export                                   │
├──────────────┬──────────────────────────────────────┬───────────────┤
│ Library      │ Context Surface                      │ Inspector     │
│              │                                      │               │
│ models       │ 3D viewport / image / animation     │ profile       │
│ textures     │ timeline / waveform                  │ operations    │
│ motion       │                                      │ advanced      │
│ audio        │ Original / Translated / A-B / Split │               │
├──────────────┴──────────────────────────────────────┴───────────────┤
│ Inspect | Recipe | Diagnostics | Provenance | Output                │
└─────────────────────────────────────────────────────────────────────┘
```

Pixel sizes and styling are not yet canonical.

---

## 4. Library

The Library should show workbench/project content, not pretend to be RetroStage Maker's Content Browser.

Candidate categories:

- 3D,
- Textures,
- Motion,
- Audio,
- Packs.

Status examples:

- Ready,
- Warning,
- Blocked,
- Processing,
- Stale.

Source and translated variants must be visually distinguishable.

---

## 5. Context Surface

The central surface changes with content type while the overall application mental model remains stable.

### 3D
Babylon source/translated preview.

### Texture
Image A/B and split comparison.

### Animation
Character preview + timeline/clip information.

### Audio
Waveform + markers/analysis.

This makes secondary content families extensible without redesigning the product.

---

## 6. Translation Inspector

Default mode should be profile-first.

Example:

```text
Profile
Brutalist PSX Raw

Geometry
Texture
Material
Animation
Presentation
```

Advanced mode may expose detailed parameters.

Third-party library names should not appear as ordinary creator controls.

---

## 7. Before / After Review

Required comparison modes eventually include:

- Original,
- Translated,
- instant A/B toggle,
- split view.

Metrics may appear alongside visual comparison:

- triangles,
- textures,
- texture dimensions,
- material count,
- palette metrics,
- clip cadence.

Metrics support judgement; they do not replace it.

---

## 8. Bottom Evidence Panel

Candidate tabs:

### Inspect
What the source contains.

### Recipe
What transformations are requested.

### Diagnostics
Problems, warnings, review items.

### Provenance
Origin/license/acquisition metadata.

### Output
Files/package that will be exported.

This panel expresses the product's explainability.

---

## 9. Quick Translate

A future quick path may allow:

```text
Drop asset
→ choose profile
→ review
→ export
```

without requiring a complex multi-asset project.

Quick Translate must still preserve source, recipe, diagnostics, and output semantics.

It is not permission to bypass validation.

---

## 10. Batch Mode

Multi-selection may produce:

- one profile applied to many compatible assets,
- per-item status,
- cancellation,
- warnings,
- review-required grouping.

Batch translation must not silently force one unsafe operation across incompatible asset classes.

---

## 11. Animation UX

Candidate Motion surface:

```text
Character Preview
Timeline
Source cadence
Translated cadence
Skeleton status
Loop status
Root-motion classification
Motion role
Retarget mapping
```

Upper-body/prop layering such as flashlight-hold may be previewed later.

This does not turn Prep into a full animation state-machine editor.

---

## 12. Provenance UX

Provenance is attached to the asset, not isolated in a separate accounting application.

Users should be able to record:

- creator,
- source,
- license,
- URL,
- date,
- attribution,
- redistribution note,
- evidence files.

The UI should not make legal determinations it cannot support.

---

## 13. Export UX

The user chooses an export target/class.

At minimum conceptually:

```text
Generic Files
Future: RetroStage Maker Prepared Package
```

The UI must explain what is included:

- model,
- textures,
- animations,
- metadata,
- provenance,
- recipe,
- previews.

Export readiness must surface blockers before the final action.

---

## 14. Baked/Preview Labels

The UI must make it obvious when a control is:

- baked into asset,
- preview-only,
- downstream suggestion.

This is a core UX invariant, not an advanced diagnostic.

---

## 15. Visual Relationship to RetroStage Maker

Prep may share product-family language such as:

- typography,
- icon style,
- panel behavior,
- dark desktop-tool tone.

It should not look like the same application with different menu items.

RetroStage Prep should feel like:

> a conversion / preparation laboratory.

RetroStage Maker should remain:

> a game-creation environment.

Exact design system is not yet frozen.

---

## 16. Accessibility and Usability

Future implementation should consider:

- keyboard navigation,
- scalable UI,
- readable diagnostics,
- color not being the only status signal,
- long-running task cancellation,
- clear destructive-action confirmation.

Exact accessibility target is an open implementation/product decision, but architecture should not prevent it.

---

## 17. Explicit UI Non-Goals

Do not add by default:

- full scene hierarchy authoring,
- gameplay graph,
- full modelling toolbar,
- texture paint workspace,
- shader node editor,
- DAW timeline,
- animation state-machine editor,
- code editor.

These belong elsewhere unless future scope changes.


---

## 18. Undo / Redo

Recipe/profile override editing requires creator-facing undo/redo.

Undo/redo should operate on canonical authoring intent, not on Babylon/native object history.

Candidate actions include:

- profile change,
- operation enable/disable,
- parameter change,
- variant metadata edit,
- provenance metadata edit.

Exact command-history architecture remains open.

## 19. Source Storage UX

When source-storage modes are implemented, the UI must explain whether an asset is:

- externally referenced,
- copied/managed,
- missing,
- changed/stale,
- portable.

Do not hide the difference between a project that contains its sources and one that references external files.

## 20. Unsupported Source Features

If an input requires a non-admitted feature such as compressed mesh/texture decoding, the UI must report:

- what feature is unsupported,
- whether inspection is partial or blocked,
- what the user can do.

Do not render an incomplete-looking asset and imply successful import.

## 21. Local Diagnostics / Support

A future support surface may allow:

`Export Diagnostic Bundle`

It should be privacy-safe by default and not include asset bytes/evidence files without explicit user choice.


---

## 22. Operation Ordering UX

The Recipe panel may show ordered operations.

It must not imply that all operations can be arbitrarily reordered.

UI should communicate:

- fixed stage boundaries,
- dependency/order locks where required,
- automatically inserted technical repair steps,
- invalidation/rebuild effects.

Source 18 owns execution semantics.

## 23. RetroStage Export Receipt UX

For RetroStage-targeted export, Review/Export should show which aesthetic dimensions are:

- baked,
- partial,
- preview-only,
- suggested downstream.

This prevents creators from assuming a preview effect will exist after export and prevents hidden double processing downstream.


---

## 24. Multi-Content Source UX

One imported source may expose multiple logical content items.

The Library/Inspect UI should be able to show relationships such as:

```text
Character_Source
├── Meshes (2)
├── Materials (3)
├── Textures (7)
├── Skin (1)
└── Animation Clips (12)
```

Users may translate/export the complete source or select supported logical content/groups.

The UI must not duplicate external texture files as unrelated assets when they are dependencies of the same source graph, while still allowing them to be inspected and translated individually where policy permits.

## 25. Separate Authoring Outputs

The Recipe/Inspector UI may present baked, preview, and downstream settings together for usability.

Internally they resolve into:

```text
AssetTranslationPlan
PreviewPlan
DownstreamSuggestionSet
```

Only `AssetTranslationPlan` uses Source 18 asset-processing stages.


---

## 26. Masked Texture Operation UX

Texture translation may expose a bounded `Mask` section on an operation.

Candidate controls:

```text
Mask
Source: Imported / Alpha / Channel / Luminance / Gradient / Noise
Invert
Strength
Preview Mask
```

The creator should be able to preview:

- texture,
- mask,
- masked effect,
- baked result.

This is not a general arbitrary layer stack or paint application.

Preset users may never need to open mask controls; presets may provide safe defaults.

## 27. Motion Organizer UX

Animation sources with multiple clips should expose a motion-set view.

Candidate presentation:

```text
MOTION SET

Locomotion
├── Idle
├── Walk Forward
├── Walk Backward
├── Strafe Left
├── Strafe Right
└── Run Forward

Combat
├── Attack Primary
└── Hit Front

Life
└── Death
```

Each clip may show:

- source name,
- semantic role,
- loop state,
- root-motion class,
- source/prepared cadence,
- retarget status,
- validation state.

The UI may suggest roles but must not hide ambiguity.

## 28. Retarget Workspace

Retarget preparation may provide:

- source skeleton,
- target skeleton/profile,
- bone/node mapping,
- rest-pose comparison,
- unmatched targets,
- root/ground-reference controls,
- source vs retargeted preview,
- `Preview Retarget`,
- explicit `Bake Retargeted Variant`.

Previewing must not silently replace source animation data.


---

## 29. Motion Delivery Mode UX

Motion export/preparation should expose a clear mode rather than one ambiguous “Retarget” toggle.

Candidate modes:

```text
Source Skeleton Prepared
Retarget Ready
Baked to Target
```

### Source Skeleton Prepared
Shows:

- original skeleton identity,
- prepared clips,
- role/loop/root-motion/cadence status.

### Retarget Ready
Additionally shows:

- selected target profile/skeleton,
- mapping status,
- rest-pose compatibility,
- unmatched targets,
- preview availability.

It must visibly state that animation is **not yet baked to target**.

### Baked to Target
Requires:

- explicit target,
- successful retarget bake,
- post-bake validation.

The UI must show target identity prominently.

## 30. Motion Role Review UX

A suggested role should be distinguishable from a confirmed role.

Example:

```text
Source clip: mixamo.com
Suggested: Locomotion.Walk.Forward
Confidence: Medium
[ Confirm ] [ Change Role ]
```

Vendor/source names remain visible for traceability but are not the semantic role.

Batch confirmation may be supported when the creator reviews a motion set.

## 31. RSM-Ready Labeling Rule

Do not display a generic `RSM Ready` badge without saying what is ready.

Preferred explicit states are:

- `Prepared — Source Skeleton`
- `Retarget Ready — <Target Profile>`
- `Retargeted & Baked — <Target Profile>`

This prevents creator confusion between metadata readiness and actual target-bound animation data.


---

## 32. MotionSet Homogeneity UX

If selected clips do not share the requested delivery/physical target class, Export must not silently create an internally mixed MotionSet.

The UI should offer a clear resolution such as:

- exclude incompatible clips,
- create separate motion sets,
- fix/complete retargeting,
- cancel export.

For `BAKED_TO_TARGET`, target identity should be shown once at set level and every included clip must validate against it.

## 33. Imported Mask Source Status

Imported masks should appear as governed source dependencies.

The UI should be able to report:

- mask source present,
- mask source changed/stale,
- mask source missing,
- procedural mask with no external source.

Changing an imported mask file at the same path must be detectable through source identity rather than treated as the same immutable mask.


---

<!-- BEGIN SOURCE: 13_RSP_EXPORT_AND_RETROSTAGE_INTERCHANGE_CONTRACT.md -->

# RetroStage Prep — Export and RetroStage Interchange Contract

**Document ID:** `13_RSP_EXPORT_AND_RETROSTAGE_INTERCHANGE_CONTRACT`  
**Role:** Generic prepared export, package semantics, manifests, compatibility, and future RetroStage Maker handoff authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE INTERCHANGE DIRECTION / PACKAGE EXTENSION AND SCHEMA NOT YET FROZEN`

---

## 1. Export Meaning

RetroStage Prep exports prepared content.

It does not export a game.

Two export classes are intended:

1. Generic prepared files.
2. Versioned prepared package for richer interchange.

---

## 2. Generic Export

Generic export preserves independence.

Candidate outputs:

- GLB,
- glTF,
- PNG,
- animation-bearing GLB/glTF,
- future supported audio formats.

Exact v1 list is open until RSP-11.

A user must be able to use Prep even without RetroStage Maker.

---

## 3. Prepared Package

Candidate extension:

```text
.rsprep
```

This extension is **not yet frozen**.

Conceptual package:

```text
asset.rsprep/
├── assets/
├── textures/
├── motions/
├── preview/
├── recipe/
├── metadata/
│   ├── inspection
│   ├── provenance
│   └── hashes
└── manifest
```

Exact layout must be versioned and frozen only at RSP-17.

Internal cache, worker scratch, and private tool intermediates are not interchange content.

---

## 4. Package Manifest Requirements

A future manifest should identify:

- package schema version,
- Prep product/toolchain version,
- package ID,
- source resource-graph references/hashes,
- included prepared outputs,
- recipe/profile references,
- provenance references,
- diagnostics summary,
- file hashes,
- compatibility hints,
- optional TranslationReceipt/BakedDimensionLedger for RetroStage-targeted handoff.

Do not rely on filename conventions as package semantics.

---

## 5. Package Security

Package readers must defend against:

- path traversal,
- absolute paths,
- duplicate conflicting entries,
- oversized/decompression-bomb contents,
- malformed manifests,
- hash mismatch,
- unsupported schema versions.

Source 14 owns broader security policy.

---

## 6. RetroStage Maker Boundary

A prepared package is not a RetroStage canonical asset.

Correct future flow:

```text
Prepared Package
        ↓
RetroStage Maker intake
        ↓
validate / inspect
        ↓
creator preview
        ↓
creator approval
        ↓
RetroStage canonical asset creation
```

Prep cannot pre-authorize the import.

---

## 7. Mapping Hints

A future package may contain non-authoritative hints such as:

- asset class,
- animation motion roles,
- texture intent,
- provenance,
- suggested presentation profile.

RetroStage Maker decides whether to use, remap, or ignore them.

---

## 8. RetroStage Version Compatibility

The Prep package must not hardcode one RetroStage build forever.

Future bridge contract should define:

- package schema version,
- minimum/maximum supported bridge version,
- graceful unsupported-version behavior,
- migration/upgrade path.

---

## 9. File-Based Bridge First

Required first interoperability proof:

```text
Prep
→ package/file
→ filesystem
→ RetroStage Maker
```

Benefits:

- applications need not both run,
- evidence is inspectable,
- transfer is testable,
- failures are reproducible,
- format remains usable for automation.

---

## 10. Direct Handoff Later

Possible convenience features:

- `Export to RetroStage Maker`,
- local protocol handler,
- local IPC,
- open target import dialog.

These are optional convenience layers over the file/package contract.

They must not become the only supported handoff.

---

## 11. Reimport / Round-Trip

Prep is not required to round-trip arbitrary RetroStage canonical projects.

A future RetroStage-to-Prep source-edit workflow would require a separate contract.

Do not assume `.rsprep` is a bidirectional project format.

---

## 12. Source Inclusion

A package may or may not include original source assets.

This must be explicit because:

- source licenses may restrict redistribution,
- packages may become large,
- provenance may reference externally stored originals.

Default inclusion policy is not yet frozen.

A package must never silently redistribute raw third-party content without user intent and license compatibility.

---

## 13. Provenance Inclusion

Prepared package metadata should be capable of carrying provenance.

The exporter should distinguish:

- metadata that may be redistributed,
- attached evidence that may contain private/purchase data,
- raw source files with redistribution restrictions.

Privacy and packaging defaults require explicit implementation decisions.

---

## 14. Export Validation

Before export, validate:

- required output files exist,
- hashes match,
- output format parses,
- manifest is valid,
- blockers resolved,
- package paths safe,
- unsupported preview-only settings are not falsely represented as baked.

---

## 15. Export Reports

A prepared export may generate a human-readable report summarizing:

- source,
- profile,
- recipe,
- major changes,
- output files,
- warnings,
- provenance status.

Reports are supporting artifacts, not canonical identity.

---

## 16. Interchange Non-Goals

The interchange layer does not:

- install content into RetroStage silently,
- mutate project files behind the creator,
- execute arbitrary scripts from packages,
- contain plugins/code by default,
- bypass RetroStage import validation,
- bundle restricted raw content automatically.


---

## 17. Semantic Preservation Record

A prepared package should be able to communicate enough evidence to show:

- which source semantic features were present,
- which were preserved,
- which were intentionally transformed/dropped,
- whether unsupported features blocked the export.

This record is informational evidence for downstream review; it does not override RetroStage Maker import authority.

## 18. Cache Exclusion

Private cache/scratch entries must not be included merely because they are convenient to reuse.

Export/package generation starts from adopted outputs and canonical metadata, not from arbitrary cache directory contents.


---

## 19. Translation Receipt

A richer RetroStage-targeted package may include a versioned TranslationReceipt.

It records:

- what Prep actually baked,
- what was only previewed,
- what is merely suggested downstream,
- profile/recipe/source/output identity.

It must not claim authority over RetroStage Maker import behavior.

Source 19 owns its aesthetic semantics.

## 20. Product-Specific Profile Identity

Prepared-package machine identity must distinguish Prep profile namespace from any future RetroStage profile namespace.

Display-name equality is not sufficient compatibility evidence.

## 21. Double-Processing Prevention

Export should give downstream tooling enough information to avoid silently repeating equivalent aggressive transformations.

A creator may still explicitly request additional downstream processing.


---

## 22. Multi-Content Export

A prepared export may contain multiple related content items.

Examples:

- model + multiple materials + multiple textures,
- skinned character + skeleton + multiple animation clips,
- environment kit + many meshes/materials/textures.

Manifest relationships must preserve which textures/materials/clips belong to which prepared content.

A user may export:

- whole prepared source-container result,
- or an explicitly selected governed subset where the format supports it.

Dependencies required by the selected output must not be omitted silently.

## 23. Final Artifact Validation

Final export success requires:

```text
prepared candidate validation
→ encode / assemble
→ reopen / reparse physical output
→ validate manifest / references / hashes
→ publish to destination
```

For packaged output, validation occurs on the package representation that will actually be delivered.

A valid pre-encode in-memory candidate is not sufficient proof of a valid exported file.


---

## 24. Prepared Animation Export Layouts

Animation export may support several layouts after milestone validation.

### Character + Motion Container
Preferred robust interchange candidate:

```text
Character.glb
├── mesh(es)
├── material(s)
├── texture(s)
├── skin/skeleton node hierarchy
└── animations[]
```

Multiple prepared clips may remain in one GLB/glTF asset.

### Selected Motion Subset
A creator may export only selected clips while preserving the skeleton/node dependencies required by those animations.

### Motion-Only Container
A skeleton/node hierarchy plus animation clips without character mesh is a candidate mode.

It must be interoperability-tested before being promised universally because downstream tools may vary in how they expect animation-only assets.

### MotionReadinessManifest
For rich Prep/RSM handoff, package metadata may carry:

- motion-role mapping,
- locomotion grouping,
- loop policy,
- root-motion classification,
- cadence,
- source/target skeleton signatures,
- retarget state/profile,
- diagnostics.

Generic GLB/glTF clip names are not sufficient canonical locomotion metadata.

---

## 25. Retarget-Baked Export

When a creator explicitly selects a target skeleton/profile and passes retarget validation, Prep may export a retarget-baked prepared animation variant.

Requirements:

- target skeleton identity/version recorded,
- source and target rest/reference pose evidence,
- retarget mapping identity,
- unmatched channels diagnosed,
- baked clip output revalidated,
- source clip preserved,
- receipt/manifest identifies `BAKED_TO_TARGET`.

A RetroStage-specific target may be offered only after RSM's corresponding interchange target is stable.

---

## 26. Masked Texture Bake Export

Masked operations are baked into ordinary prepared texture output.

Examples:

```text
prepared.png
```

or texture/image resources embedded/referenced by prepared GLB/glTF.

The exported asset need not carry the mask itself unless:

- reproducibility/package policy includes the recipe/mask descriptor,
- the mask is intentionally retained as a reusable prepared resource.

`.rsprep` may carry mask descriptors/recipe evidence without requiring downstream RSM runtime support for the mask operation.


---

## 27. Motion Delivery Mode Export Contract

The selected motion delivery mode must be represented in export metadata.

### `SOURCE_SKELETON_PREPARED`

Physical animation tracks target the source/prepared source skeleton hierarchy.

May include:

```text
Character.glb / .gltf
+
MotionReadinessManifest
```

No target-bake claim is made.

### `RETARGET_READY`

Physical animation tracks normally remain source-skeleton based.

Additional metadata may include:

- target skeleton/profile reference,
- bone/node mapping,
- rest-pose corrections,
- compatibility diagnostics,
- preview evidence.

This mode is intended to reduce downstream setup without falsely claiming a baked retarget.

### `BAKED_TO_TARGET`

Physical animation tracks are prepared for the declared target skeleton/profile.

Requirements from Section 25 — Retarget-Baked Export of this source remain mandatory.

This is the lowest-friction future RSM path only when the exact RSM target profile is versioned and compatible.


### MotionSet homogeneity

A single exported MotionSet must match one declared delivery mode and one physical target class.

For `BAKED_TO_TARGET`:

- all included animation tracks must target the declared compatible target skeleton/profile class,
- clips that remain source-skeleton based must not be silently included,
- clips baked to a different target must be split into a separate set/export.

For incompatible selections, export must block or require an explicit creator-approved split/exclusion.


## 28. Container and Metadata Relationship

For robust generic interchange:

```text
GLB/glTF
= geometry / nodes / skin / animation channels / material / textures

MotionReadinessManifest
= Prep semantic organization/readiness

RetargetProfile
= mapping/reference-pose/target preparation evidence

TranslationReceipt
= overall prepared transformation evidence
```

A `.rsprep` package may carry all of these together.

Generic GLB/glTF export remains valid without `.rsprep`, but loses Prep-specific rich handoff semantics unless a sidecar/compatible metadata projection is selected.

## 29. Human-Readable Clip Naming

Prep may generate normalized human-readable clip names for export convenience.

Example:

```text
Idle
Walk_Forward
Run_Forward
Attack_Primary
Death
```

These names are usability aids only.

Stable motion identity and manifest semantics remain authoritative within Prep/interchange.

Downstream tools must not require a specific filename/clip-name pattern unless a separately versioned bridge contract explicitly adopts one.


---

<!-- BEGIN SOURCE: 14_RSP_SECURITY_PRIVACY_AND_UNTRUSTED_INPUT_CONTRACT.md -->

# RetroStage Prep — Security, Privacy, Native/WASM, and Untrusted Input Contract

**Document ID:** `14_RSP_SECURITY_PRIVACY_AND_UNTRUSTED_INPUT_CONTRACT`  
**Role:** Security baseline for Electron, untrusted assets, archives, workers, native/WASM, filesystem, privacy, and future network features  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE SECURITY DIRECTION / PHYSICAL CONTROLS NOT YET IMPLEMENTED`

---

## 1. Threat Model

RetroStage Prep intentionally opens externally sourced content.

Potential sources include:

- internet downloads,
- marketplaces,
- AI tools,
- Blender exports,
- Mixamo/Rokoko downloads,
- community packs,
- old project files,
- prepared packages.

Therefore input must be treated as untrusted by default.

---

## 2. Electron Security Baseline

When repository implementation begins, the desktop shell should preserve modern Electron security principles.

At minimum, evaluate and prefer:

- context isolation,
- no unrestricted Node.js access in renderer content,
- narrow preload/API bridge,
- navigation restrictions,
- external-link handling,
- CSP,
- permission minimization.

Exact Electron settings become physical truth at RSP-1/RSP-2.

---

## 3. Filesystem Boundary

Renderer UI should not receive unrestricted filesystem authority.

Preferred direction:

```text
Renderer
↓ typed request
Preload / main process boundary
↓ validated path/capability
Filesystem
```

Do not expose generic arbitrary `fs` execution to UI content.

---

## 4. Path Safety

Any import/export/package operation must handle:

- `..` traversal,
- absolute paths,
- drive-letter paths,
- symlink surprises where relevant,
- invalid filenames,
- path collisions,
- overwrite confirmation.

Prepared packages must never write outside the selected extraction root.

---

## 5. Archive Safety

If fflate/ZIP packages are used, defend against:

- zip-slip/path traversal,
- decompression bombs,
- excessive entry counts,
- oversized uncompressed size,
- duplicate/conflicting entries,
- malicious filenames.

Resource budgets should be enforced before full extraction where possible.

---

## 6. Input Resource Budgets

Before heavy processing, inspect limits such as:

- file size,
- mesh count,
- primitive count,
- vertex/triangle count,
- texture count,
- texture dimensions,
- animation track count,
- bone count,
- archive size.

An asset outside safe automatic limits may be marked `REVIEW_REQUIRED` or blocked.

Do not crash/freeze the UI by attempting unlimited work.

---

## 7. Worker Isolation

CPU-heavy processing should use bounded workers.

Requirements:

- cancellation,
- timeout/resource policy where practical,
- task failure isolation,
- no canonical mutation from worker threads,
- serializable validated payloads.

A worker result is evidence/candidate data until adopted by canonical domain logic.

---

## 8. Native/WASM Safety

Native/WASM components increase risk.

Requirements:

- explicit admission,
- exact binary inventory,
- crash tests,
- malformed-input tests,
- platform/architecture validation,
- no opaque auto-download,
- version/hash tracking.

Prefer the smallest native surface necessary.

---

## 9. Parser Safety

For glTF/FBX/OBJ/image/audio parsers:

- keep parsers updated through governed tasks,
- test malformed fixtures,
- preserve upstream security advisories where relevant,
- do not assume extension proves file type,
- limit embedded/external resource resolution.

---

## 10. External Resource Resolution

glTF and similar formats may reference external resources.

Policy should decide:

- allowed relative paths,
- whether network URLs are rejected by default,
- whether files outside selected root may be read,
- user confirmation for external locations.

Network fetching should not occur silently.

---

## 11. Network and Cloud

Core product architecture does not require cloud processing.

No network service is currently canonical.

Any future:

- account,
- telemetry,
- crash upload,
- asset download,
- update service,
- marketplace,

requires explicit privacy/security/product decisions.

---

## 12. Privacy

Prep projects/provenance may contain:

- local paths,
- creator names,
- purchase records,
- source URLs,
- private evidence files.

Export/package UI must make inclusion explicit.

Do not automatically include private invoices/license evidence in redistributed packages without a deliberate policy/user choice.

---

## 13. Telemetry

Telemetry is currently an open decision.

If introduced later:

- scope must be documented,
- user-facing disclosure/controls must be defined,
- sensitive asset contents must not be uploaded merely for product analytics,
- crash dumps must be reviewed for path/content leakage.

---

## 14. Child Processes and External Tools

External executables are not part of the default core.

If later admitted:

- exact executable provenance,
- invocation arguments,
- path handling,
- output parsing,
- sandbox expectations,
- license/distribution terms

must be reviewed.

Do not introduce FFmpeg/toktx/other executables merely because a library supports them.

---

## 15. Package Execution

Prepared packages are data.

They must not contain or execute arbitrary scripts/plugins by default.

If extensibility is ever introduced, it requires a separate security model.

---

## 16. Safe Failure

On parser/worker/native failure:

- preserve original source,
- preserve project data,
- mark operation failed,
- provide diagnostic evidence,
- avoid adopting partial/corrupt output.

Crash recovery and atomic save become required before commercial maturity.

---

## 17. Security Validation

Security-sensitive milestones should include:

- path traversal fixtures,
- malformed glTF/FBX fixtures,
- huge-dimension image fixture,
- excessive geometry fixture,
- archive bomb/traversal fixtures,
- cancelled worker job,
- native parser failure,
- package hash mismatch,
- unsupported package version.

---

## 18. Security Non-Claims

This source does not claim:

- sandboxing is already implemented,
- any parser is vulnerability-free,
- any native library is safe merely because it is widely used,
- commercial release security review is complete.

Physical proof begins after repository implementation.


---

## 19. Compressed Asset Decode Safety

Draco/KTX2/Basis and future compressed formats may amplify CPU/memory usage during decode.

Decoder admission must consider:

- expansion limits,
- malformed compressed payloads,
- worker isolation,
- cancellation,
- native/WASM crash behavior.

A decoder's permissive license does not remove its security/resource obligations.

## 20. Cache and Temp Security

Cache/scratch may contain decoded copies of private assets.

Requirements:

- local by default,
- safe permissions where platform supports them,
- no implicit upload,
- no package/export inclusion by accident,
- traversal-safe job directories,
- cleanup of abandoned temporary extraction.

## 21. Diagnostic Log Sanitization

Local logs/support bundles should avoid exposing:

- raw asset bytes,
- authentication secrets,
- private purchase evidence,
- unnecessary absolute paths.

User opt-in is required before including sensitive supporting files.


---

## 22. Translation Receipt Trust

A TranslationReceipt is untrusted input when read by another application.

A future RetroStage reader must validate:

- schema/version,
- allowed enum values,
- file/hash relationships,
- size limits.

The receipt may not request code execution or bypass import validation.


---

<!-- BEGIN SOURCE: 15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX.md -->

# RetroStage Prep — Feature Inventory and Scope Matrix

**Document ID:** `15_RSP_FEATURE_INVENTORY_AND_SCOPE_MATRIX`  
**Role:** Comprehensive feature inventory, ownership, maturity target, and explicit scope visibility  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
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


---

<!-- BEGIN SOURCE: 16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT.md -->

# RetroStage Prep — Asset Semantics, Normalization, Extension, and Preservation Contract

**Document ID:** `16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT`  
**Role:** Neutral asset semantics, coordinate/unit handling, color/channel interpretation, preservation guarantees, extension policy, and conversion-loss authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE SEMANTIC AUTHORITY / IMPLEMENTATION NOT YET PHYSICAL`

---

## 1. Purpose

RetroStage Prep is an asset translator.

A translator must define not only what it changes, but also:

- what source data means,
- how different formats are normalized,
- which semantic information must survive translation,
- when a transformation is unsafe,
- when loss is permitted,
- how unsupported extensions/features are handled.

This source exists to prevent silent data loss and format-specific assumptions from becoming implementation-defined behavior.

---

## 2. Neutral Processing Semantics

The preferred neutral processing semantics are aligned with the first-class glTF/GLB path.

### Geometry space

Canonical translation semantics use:

```text
length unit: meter
up axis: +Y
coordinate handedness: right-handed
```

This is a **Prep processing convention**, not a claim that every source arrives in this convention.

Input adapters must normalize source semantics explicitly.

### Forward direction

There is no universal canonical “mesh forward” for arbitrary props/environment assets.

Character/creature forward orientation may be represented by explicit animation/retarget metadata where needed.

Do not silently rotate arbitrary assets merely to satisfy an assumed forward axis.

---

## 3. Input Normalization

Every input adapter must report the source convention it can determine.

Potential normalized properties include:

- unit scale,
- handedness,
- up axis,
- transform hierarchy,
- matrix/TRS representation,
- winding,
- normal/tangent orientation,
- UV transforms,
- animation transform semantics.

Normalization must be traceable in inspection/recipe evidence when it changes exported data.

A format adapter may not silently reinterpret source semantics without a diagnostic or documented invariant.

---

## 4. Coordinate Conversion

When converting handedness/axes/units, all dependent semantic data must remain consistent.

This may include:

- vertex positions,
- normals,
- tangents,
- triangle winding,
- node transforms,
- skin inverse-bind matrices,
- animation translations/rotations,
- morph-target deltas,
- camera/light transforms.

A partial conversion that changes geometry but not animation/skin semantics is invalid.

---

## 5. Transform Policy

The tool must distinguish:

- source transform semantics,
- normalized processing transforms,
- optional baked transforms,
- exported transforms.

“Normalize transforms” must not mean “apply arbitrary destructive bake” by default.

Negative scale, non-uniform scale, mirrored transforms, and deep hierarchy should be diagnosed before topology-changing operations where relevant.

---

## 6. UV Semantics

UV coordinates must not be silently flipped or remapped merely because a renderer/backend uses a different internal image convention.

Preferred rule:

> Preserve normalized glTF-compatible UV semantics through the processing path and express required sampling/image transforms explicitly.

UV regeneration is an explicit operation.

Texture-atlas remapping is an explicit operation.

---

## 7. Color-Space and Texture-Channel Semantics

For glTF-compatible material interpretation, Prep should distinguish color data from scalar/vector data.

Expected first-class interpretation includes:

```text
base-color / emissive color textures
    → color-managed / sRGB-like source interpretation

normal / metallic / roughness / occlusion data
    → non-color / linear-data interpretation
```

Exact decoder implementation may vary, but channel semantics must not be ignored.

Do not apply palette/chroma operations intended for color images blindly to:

- normal maps,
- roughness maps,
- metallic maps,
- occlusion maps,
- data masks.

A translation profile must explicitly define treatment of each texture role.

---

## 8. Alpha Semantics

The system must inspect/record relevant alpha usage.

Potential cases:

- opaque,
- mask/cutout,
- blend,
- unused alpha,
- premultiplied/straight representation at decoder boundaries where relevant.

Conversion must avoid silently turning a cutout into translucent blending or vice versa.

Alpha-edge processing is asset-role aware.

---

## 9. Normal and Tangent Semantics

Existing valid normals/tangents should be preserved unless the recipe explicitly requests recomputation/removal.

If topology changes and tangent-dependent detail remains, the tool may require tangent regeneration.

MikkTSpace is a candidate implementation primitive.

Profiles may deliberately remove normal-map/tangent-dependent complexity, especially under raw PS1-oriented policies.

The operation and resulting material change must be explicit.

---

## 10. Skinning Preservation

For skinned meshes:

- joint indices,
- joint weights,
- inverse-bind matrices,
- skeleton hierarchy,
- bind/rest relationships

are preservation-sensitive.

Default policy:

> No topology/geometry operation may silently invalidate skinning.

If an operation cannot preserve acceptable deformation:

- block the operation,
- reduce its aggressiveness,
- or require an explicit reviewed lossy action.

Weight normalization may be permitted when mathematically required, but must not silently discard material joint influence.

---

## 11. Morph Targets

Morph targets are first-class preservation-sensitive data.

Default policy:

```text
inspect
→ preserve if supported
→ otherwise block/require explicit lossy decision
```

Silent deletion of morph targets is forbidden.

Geometry simplification with morph targets requires dedicated proof before being considered safe.

---

## 12. Vertex Colors and Custom Attributes

Vertex colors must be preserved by default.

Custom vertex attributes require classification:

- understood and preserved,
- opaque/pass-through,
- unsupported/blocking,
- explicitly droppable.

Silent loss is forbidden where the tool knows the attribute exists.

---

## 13. Animation Semantics

Input animation must preserve:

- target identity,
- keyframe ordering,
- interpolation type,
- duration,
- transform meaning.

Known interpolation types such as:

- STEP,
- LINEAR,
- cubic-spline forms

must not be silently converted unless an explicit resampling/translation operation requests it.

Animation cadence translation is a deliberate operation, not an incidental parser conversion.

---

## 14. Cameras and Lights

Cameras/lights are not primary translation targets in the first product loop.

When present:

- inspect them,
- preserve/pass-through where supported and safe,
- or report unsupported behavior.

Do not silently delete them from generic prepared exports merely because the current viewport does not use them.

A future policy may explicitly strip them for asset-only packages.

---

## 15. Instancing

Instancing semantics must be preserved or explicitly materialized.

Materializing instances into duplicated geometry is a lossy/storage-affecting transformation and must be an explicit operation or adapter necessity with diagnostics.

---

## 16. LOD Semantics

RetroStage Prep does not currently own runtime LOD/cooking policy.

Existing source LOD metadata/structures should be:

- preserved when safely supported,
- otherwise diagnosed.

Automatic runtime LOD generation is deferred unless a future product decision adopts it as preparation output.

---

## 17. glTF Extension Policy

Every discovered extension must be classified.

Suggested classes:

```text
SUPPORTED
PRESERVE_OPAQUE
UNSUPPORTED_BLOCKING
EXPLICIT_DROP_ALLOWED
```

### `SUPPORTED`
Prep understands the semantics required to inspect/process/export safely.

### `PRESERVE_OPAQUE`
Prep does not interpret the extension but can prove preservation through the selected operation path.

### `UNSUPPORTED_BLOCKING`
Translation/export would risk corruption or loss.

### `EXPLICIT_DROP_ALLOWED`
The extension may be removed only through an explicit user/profile operation with a visible diagnostic.

Silent extension removal is forbidden.

---

## 18. Compressed glTF Input

Compressed-source **decoding** and output **encoding/cooking** are different responsibilities.

Examples:

```text
KHR_draco_mesh_compression
KHR_texture_basisu / KTX2
```

Policy:

- output encoding/cooking remains deferred unless explicitly admitted,
- source decoding may be separately admitted for first-class source coverage,
- until a decoder is admitted, affected sources must be reported as `UNSUPPORTED_SOURCE_FEATURE` rather than partially translated.

No source may be called successfully translated if required compressed data was ignored.

---

## 19. Material Extensions

Known material extensions should follow the general extension policy.

The material translator may:

- preserve,
- approximate through an explicit profile operation,
- or block unsupported conversion.

Approximation must be visible in diagnostics.

---

## 20. `extras` and Metadata

Unknown `extras`/metadata should be preserved where feasible.

Prep canonical identity must not depend on arbitrary third-party `extras` fields.

Dropping nonessential metadata may be permitted only through an explicit export/cleanup policy.

---

## 21. Preservation Matrix

Baseline expectation:

| Feature | Inspect | Default preserve | Transform allowed | Silent drop |
|---|---:|---:|---:|---:|
| positions | yes | yes | yes | no |
| normals | yes | yes | explicit | no |
| tangents | yes | yes | explicit/regenerate | no |
| UV sets | yes | yes | explicit | no |
| vertex colors | yes | yes | explicit | no |
| custom attributes | yes | classify | conditional | no |
| skin/joints/weights | yes | yes | dedicated proof | no |
| morph targets | yes | yes | dedicated proof | no |
| animations | yes | yes | explicit | no |
| cameras | yes | preserve where supported | limited | no |
| lights | yes | preserve where supported | limited | no |
| instancing | yes | yes | explicit materialize | no |
| known extensions | yes | policy | conditional | no |
| unknown extensions | yes | preserve/block | explicit drop only | no |
| `extras` metadata | yes | preferred | cleanup policy | no silent destructive cleanup |

This table is a baseline semantic contract.

Individual adapters may be stricter.

---

## 22. Loss Budget

Every potentially lossy operation should identify what kind of loss it introduces.

Candidate dimensions:

- geometry,
- silhouette,
- UV,
- texture detail,
- color,
- material response,
- animation temporal detail,
- skin deformation,
- metadata/extension information.

Aesthetic translation intentionally introduces selected loss.

The product must make that loss controlled and explainable.

---

## 23. Output Validation

Prepared output must be revalidated after semantic transformations.

At minimum:

- format parses,
- required resources exist,
- preservation-sensitive features are accounted for,
- no blocking extension/data loss occurred,
- operation-specific invariants pass.

Visual success cannot substitute for semantic preservation.

---

## 24. Adapter Contract

Each input adapter must document:

- source semantics it reads,
- normalization it performs,
- unsupported features,
- preserved opaque data,
- resource-resolution behavior,
- output neutral representation.

This applies to future FBX/OBJ/audio/image adapters as appropriate.

---

## 25. Change Control

Changing any of the following requires Source 16 alignment:

- neutral coordinate/unit convention,
- color/data-channel interpretation,
- extension classes,
- silent-loss prohibition,
- preservation requirements,
- skin/morph handling,
- compressed-input policy.

These are asset-integrity decisions, not local implementation details.


---

## 26. Processing-Plan Integration

Source 16 defines what source data means and what must be preserved.

Source 18 defines when/how operations may execute.

A stage/order rule may not override preservation requirements merely for convenience.


---

## 27. Multi-Material, Multi-Texture, and Multi-Clip Sources

These are normal supported source structures, not edge cases.

A mesh/model may reference:

- multiple materials,
- multiple texture roles per material,
- shared textures used by several materials,
- separate external texture files,
- embedded texture resources.

A skinned source may contain:

- one or more meshes,
- one skin/skeleton relationship,
- multiple animation clips,
- multiple materials/textures.

A container may also contain multiple unrelated meshes/nodes.

Prep must preserve relationships and shared-resource identity.

Examples:

```text
Model
├── Material A
│   ├── BaseColor.png
│   └── Normal.png
├── Material B
│   └── Fabric.png
└── Material C
    ├── MetalBase.png
    └── Roughness.png
```

and:

```text
Character
├── Mesh
├── Skeleton/Skin
├── Materials
└── Animation Clips
    ├── Idle
    ├── Walk
    ├── Run
    ├── Attack
    └── Death
```

Translation policies may operate per material/texture/clip while preserving container relationships.

Shared source resources should not be duplicated unnecessarily merely because multiple content items reference them.


---

## 28. Texture Mask Semantics

Masks used by Prep must have explicit interpretation.

A mask should define:

- value domain,
- source channel/color interpretation,
- resampling policy,
- UV/image-space relationship,
- invert/strength behavior.

Color-management operations intended for color textures must not be applied to masks as if the mask were display color.

Mask resampling should preserve scalar mask meaning.

Imported image masks must participate in Source 10/17 immutable source identity and stale detection. A path alone is not semantic identity.

Geometry-derived masks require an explicit geometry-to-texture bake contract.

## 29. Animation Clip and Retarget Preservation

When a source contains multiple animations:

- each clip remains independently identifiable,
- clip target nodes/channels remain attributable,
- shared skeleton/node hierarchy is preserved,
- selected-clip export includes required target hierarchy,
- retargeting creates prepared target-bound variants rather than silently rewriting source clips.

Retarget diagnostics must account for channels removed because targets could not be matched.


---

## 30. Motion Delivery Semantic Integrity

Motion delivery mode must agree with physical animation targets.

A package/file is invalidly labeled if:

- `SOURCE_SKELETON_PREPARED` claims a different baked target,
- `RETARGET_READY` claims target-baked animation without target-bound channels,
- `BAKED_TO_TARGET` does not match the declared target skeleton/profile.

A single exported MotionSet must not mix physical target classes.

Motion semantic roles must not be inferred from source filenames as the sole persisted authority.

Clip cleanup must not silently remove meaningful tracks merely because they appear redundant without a declared optimization/cleanup operation.


---

<!-- BEGIN SOURCE: 17_RSP_CACHE_DERIVED_ARTIFACT_AND_WORKSPACE_STORAGE_CONTRACT.md -->

# RetroStage Prep — Cache, Derived Artifact, Source Storage, and Workspace Lifecycle Contract

**Document ID:** `17_RSP_CACHE_DERIVED_ARTIFACT_AND_WORKSPACE_STORAGE_CONTRACT`  
**Role:** Storage classes, cache identity/invalidation, temporary artifacts, source-storage modes, prepared-output lifecycle, cleanup, and recovery authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE STORAGE/LIFECYCLE AUTHORITY / EXACT ON-DISK LAYOUT NOT YET FROZEN`

---

## 1. Purpose

RetroStage Prep will create many intermediate artifacts.

Without an explicit lifecycle contract, the application risks:

- stale previews,
- stale translated meshes,
- wrong-profile cache reuse,
- tool-version drift,
- uncontrolled disk growth,
- accidental source deletion,
- package pollution,
- irreproducible outputs.

This source defines semantic storage classes before exact filesystem layout is frozen.

---

## 2. Storage Classes

RetroStage Prep distinguishes:

```text
SOURCE
CANONICAL PROJECT DATA
CACHE
DERIVED CANDIDATE
ADOPTED PREPARED OUTPUT
TEMP / SCRATCH
EXPORT
EVIDENCE / PROVENANCE ATTACHMENT
```

These classes may share a physical filesystem root, but they must not share semantic ownership.

---

## 3. SOURCE

Source content is external/original content used as translation input.

Rules:

- source is non-destructive by default,
- source identity uses Source 10's resource-graph model where applicable,
- deleting cache/output must never delete source,
- source may be referenced or managed depending on future storage-mode decision.

---

## 4. CANONICAL PROJECT DATA

Canonical project data contains:

- project identity,
- source records,
- recipes,
- variants,
- diagnostics references,
- provenance references,
- adopted output references,
- schema/version information.

It must remain small enough to inspect/migrate independently of bulky caches.

---

## 5. CACHE

Cache is derived and disposable.

Properties:

- not canonical,
- may be deleted at any time,
- must be reconstructable from admitted source + canonical intent/toolchain,
- must not be required for project recovery correctness,
- may include decoded images, parsed representations, simplified intermediates, thumbnails, preview meshes, analysis results.

Cache deletion must not change project meaning.

---

## 6. Cache Key

A cache key should include all identity that materially affects the derived value.

Candidate composition:

```text
sourceGraphHash
+
resolved recipe/operation identity
+
toolchain fingerprint
+
algorithm/version identity
+
operation parameters
+
mask source/content identity + mask descriptor/resample parameters where relevant
+
retarget profile/target skeleton identity where relevant
+
motion delivery mode where relevant
+
semantic-normalization version
```

A cache key based only on filename/path is forbidden.

---

## 7. Cache Invalidation

Cache must be invalidated or bypassed when relevant identity changes.

Triggers include:

- source resource graph changes,
- recipe changes,
- toolchain/algorithm changes,
- asset-semantics version changes,
- output format/encoding changes.

Stale cache may remain physically until garbage collection, but must not be treated as current.

---

## 8. DERIVED CANDIDATE

A translation job may create a candidate before canonical adoption.

Candidate rules:

- belongs to a job/variant context,
- may fail validation,
- may be compared visually,
- is not automatically an adopted prepared output,
- may be discarded without changing source.

Worker completion alone does not adopt a candidate.

---

## 9. ADOPTED PREPARED OUTPUT

An adopted output is a project-recognized prepared result.

It should have:

- output ID,
- source graph identity,
- recipe identity,
- toolchain identity,
- output hash(es),
- validation state.

Adopted output is more durable than cache.

It is not the same as a final exported package.

---

## 10. TEMP / SCRATCH

Scratch storage is used for:

- in-progress writes,
- worker intermediates,
- native-library temporary files,
- archive extraction staging,
- export assembly.

Requirements:

- unique job-scoped locations,
- safe cleanup,
- no canonical references to transient filenames,
- incomplete temp outputs are not adopted,
- crash leftovers are detected/cleanable.

---

## 11. EXPORT

Export is a user-visible downstream artifact.

Export may contain copies of adopted prepared outputs plus selected metadata.

Export should not contain internal cache merely because the cache exists.

Prepared package contract: Source 13.

---

## 12. Evidence / Provenance Attachments

Evidence may include:

- license text,
- webpage snapshot,
- invoice/purchase evidence,
- creator note.

These are neither cache nor source asset data.

Privacy-sensitive evidence must not be redistributed automatically.

---

## 13. Source Storage Modes

The exact project source-storage mode is not yet frozen.

Candidate modes:

### `REFERENCE`
Project points to external source paths.

Pros:
- minimal duplication.

Risks:
- broken links,
- nonportable project.

### `COPY_IN`
Project copies selected sources into a managed project area.

Pros:
- portability.

Risks:
- duplication, license/privacy implications.

### `CONTENT_MANAGED`
Content-addressed internal source store.

Pros:
- strong identity/dedup.

Risks:
- complexity, disk usage, user expectations.

### `HYBRID`
User/project policy chooses by asset/source family.

**Current decision:** OPEN.

Regardless of mode, source identity and non-destructive guarantees remain mandatory.

---

## 14. Managed Source Copies

If managed copies are introduced:

- preserve original bytes unless user explicitly requests source normalization,
- record original hash,
- distinguish original managed copy from translated output,
- never overwrite managed original with a variant.

---

## 15. Project Portability

A project should be able to report:

- fully portable,
- portable with external references,
- missing sources,
- stale sources,
- missing evidence attachments.

Do not label a project portable if required source files remain outside the package/project boundary.

---

## 16. Disk Budget

The application should eventually support:

- cache size visibility,
- cache cleanup,
- automatic bounded garbage collection,
- per-project/global cache policy.

Exact budget values are not frozen.

Automatic cleanup must target derived cache/temp, not source/adopted outputs, unless explicitly authorized.

---

## 17. Garbage Collection

A safe GC may remove:

- unreachable cache keys,
- stale preview thumbnails,
- abandoned job intermediates,
- expired temp extraction areas.

A GC must not infer that an adopted output is disposable solely because it has not been opened recently.

---

## 18. Worker Lifecycle

Workers may write only to job-authorized scratch/cache locations.

On:

- cancellation,
- failure,
- crash,
- timeout,

partial output remains unadopted.

Cleanup may occur immediately or on next startup.

---

## 19. Atomic Writes

Canonical project saves and adopted-output metadata should use atomic/failure-safe write strategies where practical.

Preferred semantic pattern:

```text
write temp
→ fsync/close as appropriate
→ validate
→ atomic replace/rename
```

Exact implementation is platform-specific.

---

## 20. Recovery

Commercial maturity requires recovery for:

- interrupted project save,
- interrupted export,
- abandoned worker temp,
- cache index corruption where an index exists.

Loss of cache alone must not make the project unrecoverable.

---

## 21. Preview Artifacts

Preview thumbnails/screenshots are derived unless explicitly exported as review evidence.

A preview image must identify:

- source/variant,
- profile,
- preview state,
- whether preview-only effects were active.

Do not present a CRT/vertex-snap screenshot as proof that those effects are baked.

---

## 22. Toolchain Upgrade

After toolchain change:

- old cache may be invalid,
- old adopted outputs may remain valid historical outputs,
- regeneration should create a new candidate/output identity unless explicitly replacing the old variant.

Do not silently re-author all project assets just because a library version changed.

---

## 23. Cache Privacy

Cache may contain copies/decodes of proprietary user assets.

Therefore:

- cache stays local by default,
- it is not telemetry,
- it is not uploaded for analytics,
- diagnostics/support bundle must exclude content unless user explicitly includes it.

---

## 24. Support Bundle

A future sanitized support bundle may include:

- app version,
- platform,
- toolchain identities,
- job diagnostics,
- native/WASM inventory,
- relevant logs,
- schema/profile versions.

Default support bundle should exclude:

- asset bytes,
- private invoices,
- private provenance evidence,
- absolute paths where sanitization is possible.

---

## 25. Exact On-Disk Layout

Not frozen.

Do not make external compatibility depend on private cache folder names.

Only exported package schemas and canonical project schemas may become compatibility contracts.

---

## 26. Change Control

Changes to:

- storage-class meaning,
- source ownership,
- cache identity,
- invalidation rules,
- adopted-output durability,
- source-storage mode,

require Source 17 alignment.


---

## 27. Operation-Level Invalidation

Source 18 operations declare which downstream results they invalidate.

Source 17 turns those declarations into cache/derived-state invalidation.

This prevents independent cache logic from guessing translation dependencies.


---

<!-- BEGIN SOURCE: 18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT.md -->

# RetroStage Prep — Processing IR, Translation Stage, and Operation Ordering Contract

**Document ID:** `18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT`  
**Role:** Transient processing representation, translation-stage ordering, operation preconditions/invalidations, and third-party model containment authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE PROCESSING-ARCHITECTURE AUTHORITY / IMPLEMENTATION NOT YET PHYSICAL`

---

## 1. Purpose

RetroStage Prep uses several specialized technologies:

- glTF-Transform,
- ufbx,
- meshoptimizer,
- MikkTSpace,
- Babylon.js,
- image/color libraries,
- future native/WASM processing.

Without a single processing contract, each library could become an accidental asset model and translation order could become implementation-defined.

This source prevents that.

---

## 2. Processing Model

RetroStage Prep distinguishes:

```text
SOURCE FORMAT MODEL
        ↓
ADAPTER NORMALIZATION
        ↓
RSP PROCESSING IR / SEMANTIC VIEW
        ↓
TRANSLATION STAGES
        ↓
PREPARED CANDIDATE
        ↓
OUTPUT VALIDATION
```

The Processing IR is transient.

It is not canonical project data.

---

## 3. Preferred Backbone

For GLB/glTF-oriented 3D processing, the preferred initial backbone is:

```text
GLB / glTF
    ↓
glTF-Transform Document
    +
RSP-owned semantic manifest/view
```

For FBX/OBJ:

```text
FBX / OBJ
    ↓
ufbx adapter
    ↓
normalized RSP semantic representation
    ↓
glTF-compatible processing path
```

This does **not** make glTF-Transform canonical Prep data.

It is an implementation backbone behind Prep-owned contracts.

---

## 4. Third-Party Object Containment

The following must remain transient/derived implementation objects:

- `Document` or node objects from glTF-Transform,
- ufbx structs,
- meshoptimizer buffers,
- native/WASM mesh objects,
- Babylon scene/mesh/material/skeleton objects,
- image-library temporary buffers.

Canonical records persist only Prep-owned IDs, recipes, semantics, provenance, diagnostics, and output identity.

---

## 5. Translation Stages

Every operation belongs to a defined stage.

Initial stage order:

```text
00 INGEST
10 NORMALIZE
20 ANALYZE
30 TOPOLOGY
40 GEOMETRY_ATTRIBUTES
50 APPEARANCE_TRANSFER
60 TEXTURE_SPATIAL
70 COLOR_PALETTE
80 MATERIAL_FINALIZATION
90 ANIMATION
100 CANDIDATE_VALIDATION
110 ENCODE_ASSEMBLE
120 FINAL_ARTIFACT_VALIDATION
130 PUBLISH_EXPORT
```

A stage may have no operation for a particular asset/profile.

Stage numbering exists to make ordering explicit and extensible.

---

## 6. Stage Responsibilities

### 00 — INGEST
- detect source format,
- resolve source resources,
- parse,
- structural validation.

### 10 — NORMALIZE
- units/axis/handedness,
- transform semantics,
- normalized channel roles,
- adapter-specific conversion.

Source 16 remains authoritative for semantics.

### 20 — ANALYZE
- geometry/material/texture/animation inventory,
- risk classification,
- asset-class hints,
- source metrics.

No destructive aesthetic change should occur here.

### 30 — TOPOLOGY
- prune/dedup where semantically safe,
- simplification,
- optional topology repair,
- optional explicit instance materialization.

### 40 — GEOMETRY_ATTRIBUTES
- normal/tangent handling,
- quantization,
- preservation-sensitive vertex attributes,
- post-topology attribute repair.

### 50 — APPEARANCE_TRANSFER
- future high-to-low texture/material transfer,
- rebake after UV/topology change,
- flattening where required.

Status: deferred until admitted.

### 60 — TEXTURE_SPATIAL
- resize,
- crop/pad where explicit,
- mask resampling/alignment needed by downstream masked operations,
- atlas spatial operations,
- mip/source-image preparation if product-owned.

### 70 — COLOR_PALETTE
- palette reduction,
- perceptual remapping,
- dithering,
- color-depth-oriented asset operations,
- bounded mask-modulated color/palette/dither operations.

### 80 — MATERIAL_FINALIZATION
- channel removal/remap,
- material consolidation,
- final prepared material representation.

### 90 — ANIMATION
- resampling/cadence,
- clip preparation,
- retarget-preparation metadata,
- loop/root-motion metadata candidates.

### 100 — CANDIDATE_VALIDATION
- preservation checks,
- output parse/structural validation,
- blocker evaluation,
- metrics.

### 110 — ENCODE_ASSEMBLE
- generic prepared-file encoding,
- package assembly,
- report/manifest assembly.

Encoding/compression is not allowed to redefine upstream aesthetic semantics.

### 120 — FINAL_ARTIFACT_VALIDATION
- reopen/reparse physical encoded outputs,
- validate package/manifest references,
- validate final hashes,
- validate required dependent resources.

### 130 — PUBLISH_EXPORT
- copy/move validated outputs to user-selected destination,
- report export success only after final validation.

---

## 7. Operation Contract

A translation operation should declare:

```text
operationType
stage
semanticClass
preconditions
inputs
outputs
invalidates
preserves
lossDimensions
determinismClass
implementationCapability
```

This is in addition to Source 10 recipe identity.

---

## 8. Preconditions

Examples:

```text
SimplifyMesh
requires:
- valid triangulated mesh
- supported preservation-sensitive attributes
```

```text
RegenerateTangents
requires:
- positions
- normals
- UV set
```

```text
PaletteReduceColorTexture
requires:
- texture role classified as color
```

If a precondition fails, the operation must:

- block,
- skip with explicit non-success state,
- or use an explicitly defined fallback.

Silent best-effort mutation is not accepted.

---

## 9. Invalidations

Operations must identify which downstream artifacts become stale.

Examples:

```text
SimplifyMesh
invalidates:
- tangents
- topology metrics
- some preview caches
```

```text
RegenerateUV
invalidates:
- appearance mapping
- existing texture bake alignment
```

```text
ResizeTexture
invalidates:
- palette result
- dither result
- encoded texture cache
```

Source 17 uses these invalidation relationships for cache safety.

---

## 10. Ordering Constraints

The creator-facing recipe may appear flexible, but the engine must reject semantically invalid ordering.

Examples:

Preferred:

```text
simplify
→ rebuild tangents
```

Not accepted as final ordering:

```text
rebuild tangents
→ simplify
```

unless a second tangent rebuild is resolved automatically and visibly.

Preferred when UVs change:

```text
UV change
→ appearance transfer/bake
→ resize
→ palette
→ dither
```

Do not allow UI drag/drop to create nonsensical stage order.

---

## 11. Recipe vs Execution Plan

Source 10 recipe is canonical authoring intent.

Execution is resolved as:

```text
Resolved Recipe
+
Asset Semantics
+
Capabilities
+
Stage Constraints
=
AssetTranslationPlan
```

The plan may insert required **non-aesthetic technical repair steps** such as:

- tangent regeneration,
- output revalidation.

Inserted steps must be visible in technical evidence and must not secretly add new aesthetic policy.

The planner must not consult changed/current profile defaults to alter already-resolved recipe intent.

---

## 12. Capability Resolution

A resolved recipe may request a semantic operation even when a concrete implementation is unavailable.

Example:

```text
request: preserve tangent-space material after simplification
```

Resolution may be:

- MikkTSpace implementation available → execute,
- implementation unavailable → block/alter plan according to explicit policy.

Profiles should depend on semantic capabilities, not third-party package names.

---

## 13. Native/WASM Boundary

Native/WASM algorithms operate behind typed processing interfaces.

They may not:

- mutate canonical project files,
- write arbitrary output locations,
- choose profile semantics,
- bypass operation preconditions,
- bypass output validation.

---

## 14. Babylon Boundary

Babylon.js consumes processing/output projections for preview.

Babylon does not own:

- processing-stage order,
- recipe semantics,
- preservation truth,
- prepared-output identity.

A Babylon visual result cannot authorize a candidate.

---

## 15. Texture Pipeline Ordering

Default semantic ordering for color textures is:

```text
decode/classify
→ spatial transformation
→ perceptual/color shaping
→ palette reduction
→ dither
→ encode
```

Profiles may alter optional steps but should not reorder them arbitrarily.

Data textures use separate role-aware paths.

---

## 16. Geometry Pipeline Ordering

Default candidate path:

```text
normalize
→ inspect/preserve classify
→ cleanup
→ simplify/topology
→ quantize
→ normals/tangents repair
→ validation
```

Exact simplification/quantization order may differ by algorithm, but the semantic result must preserve Source 16 invariants and declare invalidation behavior.

---

## 17. Animation Pipeline Ordering

Default candidate path:

```text
normalize skeleton/clip semantics
→ inspect
→ optional retarget preparation
→ cadence/resample
→ loop/root-motion/motion-role metadata
→ validation
```

The engine must distinguish metadata classification from destructive clip transformation.

---

## 18. Processing IR Versioning

If the Prep-owned semantic processing representation becomes persisted for debugging/export, it requires a separate versioned contract.

Default:

> Processing IR is transient and not a compatibility format.

Do not expose private IR as a public file format merely because it is convenient.

---

## 19. Extensibility

Future operations may add stages only when:

- ordering cannot be expressed safely in existing stages,
- invalidation relationships are documented,
- Source 18 is updated.

Avoid a free-form plugin DAG before core stage semantics are mature.

---

## 20. Execution Domains

Source 18's numbered stages govern only `BAKED_ASSET_OPERATION` execution.

Authoring resolution produces three separate domains:

```text
ResolvedRecipe
├── AssetTranslationPlan
├── PreviewPlan
└── DownstreamSuggestionSet
```

### AssetTranslationPlan
Contains baked asset operations and uses stages 00–130.

### PreviewPlan
Contains derived presentation configuration such as:

- low internal resolution preview,
- CRT visualization,
- runtime-style vertex-snap visualization,
- affine-style preview,
- comparison overlays.

It is executed by preview systems and does not mutate prepared asset data unless a separate baked operation explicitly exists.

### DownstreamSuggestionSet
Contains non-authoritative recommendations for downstream tools such as RetroStage Maker.

It is serialized only where export/handoff policy permits.

Preview or downstream items must not be forced into asset-processing stages merely to satisfy ordering.

---

## 21. Profile Resolution Boundary

Aesthetic profile composition is resolved **before** Source 18 execution planning.

Source 18 consumes the resolved recipe.

It owns:

- technical ordering,
- preconditions,
- invalidations,
- capability availability,
- required repair steps.

It does not own:

- choosing a different aesthetic profile,
- reapplying profile defaults,
- changing genre/art-direction intent.

---

## 22. Final Validation Boundary

There are two validation gates:

```text
100 CANDIDATE_VALIDATION
```

checks semantic/preservation correctness before final encoding.

```text
120 FINAL_ARTIFACT_VALIDATION
```

checks the physical file/package that will actually be delivered.

Both are required for export success.

---

## 23. Change Control

Changes to:

- processing backbone,
- stage order,
- operation-precondition model,
- invalidation model,
- transient/canonical boundary

require Source 18 alignment.

These are structural architecture decisions.


---

## 24. Masked Texture Operation Ordering

A mask is evaluated/resolved before the operation it modulates.

When mask and texture resolutions differ, deterministic alignment/resampling occurs before the masked operation.

Example:

```text
Texture decode
→ Mask resolve
→ Texture/mask spatial alignment
→ Masked color/palette operation
→ Dither
→ Encode
```

If the mask itself depends on geometry-derived baking, it must be produced in an earlier compatible stage such as appearance-transfer/bake before texture-local application.

## 25. Animation Retarget Execution

Retargeting may be planned as an explicit animation-stage operation.

Candidate semantic operation:

```text
RetargetBake
requires:
- source clip(s)
- source rest/reference pose
- source skeleton signature
- target skeleton/profile
- mapping/capability
```

It produces new prepared target-bound clip variants.

A retarget-preview operation belongs to `PreviewPlan`, not `AssetTranslationPlan`.

Babylon-specific `AnimationGroup` objects remain transient implementation objects.

## 26. Motion Manifest Projection

`MotionReadinessManifest` is produced from canonical Prep motion metadata after prepared clip validation.

It is not an animation-stage transform by itself.

It belongs to export/interchange metadata generation.


---

## 27. Motion Delivery Plan Resolution

Motion delivery mode affects execution planning.

### `SOURCE_SKELETON_PREPARED`
No retarget-bake operation is inserted.

Allowed animation-stage work may include:

- cadence resample,
- explicit clip trim/split where requested,
- non-destructive metadata organization,
- validation.

### `RETARGET_READY`
No target-bake operation is inserted by default.

The plan may compute/validate:

- mapping,
- rest-pose compatibility,
- retarget preview inputs,
- target compatibility diagnostics.

Retarget preview belongs to `PreviewPlan`.

### `BAKED_TO_TARGET`
An explicit `RetargetBake` operation is required.

The operation must bind:

- target skeleton/profile identity,
- mapping identity,
- rest-pose evidence,
- retarget options.

Output validation must confirm physical channels/targets match the declared target.

## 28. Semantic Role Resolution Is Not an Animation Transform

Classifying a clip as:

```text
Locomotion.Walk.Forward
```

does not modify animation keys.

It is canonical Prep motion metadata.

Heuristic suggestions remain separate from confirmed role assignments.

Role assignment alone must not invalidate expensive animation-derived cache unless the cached result semantically depends on that role.


---

## 29. MotionSet Homogeneity During Planning

Before export planning, selected clips must be partitioned by compatible delivery/physical target class.

The planner may not emit one MotionSet manifest that claims:

```text
deliveryMode = BAKED_TO_TARGET
target = TargetA
```

while any included physical clip still targets the source skeleton or another target.

Resolution options are:

- block,
- explicitly exclude incompatible clips,
- explicitly split into separate MotionSets.

Automatic splitting is permitted only when the resulting grouping is visible in the resolved export plan.


---

<!-- BEGIN SOURCE: 19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT.md -->

# RetroStage Prep — RetroStage Maker Aesthetic Handoff, Translation Receipt, and Parity Contract

**Document ID:** `19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT`  
**Role:** Cross-product aesthetic ownership, double-processing prevention, prepared translation receipt, import-mode semantics, and profile-parity authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V8-FREEZE1`  
**State:** `ACTIVE CROSS-PRODUCT CONTRACT DIRECTION / RETROSTAGE IMPLEMENTATION NOT YET AUTHORIZED`

---

## 1. Purpose

RetroStage Prep and RetroStage Maker may both provide asset-level retro-oriented transformations.

This is intentional:

- Prep must remain useful independently,
- RetroStage Maker must remain self-contained.

Without an explicit handoff contract, the same asset may be degraded twice or identically named profiles may drift semantically.

This source prevents that.

---

## 2. Core Rule

Prep and RetroStage Maker may share aesthetic vocabulary.

They do not automatically share canonical profile identity.

Example:

```text
rsp.aesthetic.brutalist-psx-raw@1
```

is a Prep asset-translation profile.

A future RetroStage profile may be conceptually related but remains a different authority, for example:

```text
rsm.presentation.brutalist-psx-raw@3
```

Exact RetroStage identifiers are illustrative until RetroStage Maker itself adopts them.

---

## 3. Ownership Split

### RetroStage Prep may own
- source normalization,
- prepared mesh simplification,
- prepared texture reduction,
- palette/dither baked into textures,
- material de-polish/flattening candidates,
- animation cadence preparation,
- translation recipe/receipt,
- prepared asset variants.

### RetroStage Maker owns
- canonical import,
- canonical asset identity,
- runtime/cooked derivatives,
- scene lighting,
- fog/atmosphere,
- camera,
- runtime raster character,
- internal resolution,
- runtime dithering,
- runtime vertex jitter,
- runtime affine-style presentation,
- game/runtime temporal behavior,
- final game export.

Where RSM also offers asset-level simplification/texture processing, it remains its own independent import/cooking capability.

---

## 4. Double-Processing Hazard

Forbidden implicit behavior:

```text
Prep asset already simplified/dithered
        ↓
RSM silently applies equivalent aggressive retroization again
        ↓
over-degraded result
```

The handoff must make previous baked translation visible.

---

## 5. Translation Receipt

A prepared export intended for RetroStage should be capable of carrying a non-authoritative `TranslationReceipt`.

Candidate semantic fields:

```text
receiptVersion
prepProductVersion
sourceGraphHash
recipeHash
profileId
profileVersion
assetClass
bakedDimensions
previewOnlyDimensions
downstreamSuggestions
outputHashes
preservationSummary
```

Exact schema is frozen later by Source 13/RSP-30.

---

## 6. Baked Dimension Ledger

The receipt should classify aesthetic dimensions independently.

Candidate dimensions:

```text
GEOMETRY_CHARACTER
TEXTURE_SPATIAL_CHARACTER
COLOR_PALETTE_CHARACTER
MATERIAL_CHARACTER
ANIMATION_CADENCE
APPEARANCE_TRANSFER
RASTER_CHARACTER
LIGHTING_CHARACTER
ATMOSPHERE
CAMERA_CHARACTER
RUNTIME_TEMPORAL_CHARACTER
```

Candidate states:

```text
NONE
PARTIAL
BAKED
PREVIEW_ONLY
SUGGESTED_DOWNSTREAM
```

Example:

```text
GEOMETRY_CHARACTER      BAKED
TEXTURE_SPATIAL_CHARACTER BAKED
COLOR_PALETTE_CHARACTER BAKED
MATERIAL_CHARACTER      PARTIAL
ANIMATION_CADENCE       NONE
RASTER_CHARACTER        PREVIEW_ONLY
LIGHTING_CHARACTER      SUGGESTED_DOWNSTREAM
ATMOSPHERE              SUGGESTED_DOWNSTREAM
```

This is more useful than one boolean `alreadyRetro`.

---

## 7. Receipt Is Evidence, Not Authority

RetroStage Maker may:

- trust selected fields after validation,
- ignore them,
- remap them,
- warn on mismatch.

Prep cannot force RetroStage Maker to preserve a prepared asset unchanged.

RSM remains final downstream authority.

---

## 8. Future RetroStage Import Modes

A future RetroStage import UI may offer modes such as:

```text
Preserve Prepared Appearance
Apply Additional RetroStage Processing
Import as Generic Source
```

Exact modes/labels belong to RetroStage Maker and are not frozen here.

The cross-product contract requires only that prior baked processing can be detected and reviewed.

---

## 9. Preserve Prepared Appearance

Conceptually:

- avoid reapplying equivalent aggressive asset-level transformations,
- retain prepared visual intent where compatible,
- still perform RSM validation/canonical import/cooking.

This mode does not bypass RSM correctness or runtime requirements.

---

## 10. Additional RetroStage Processing

A creator may deliberately choose to apply more processing.

Examples:

- further texture reduction,
- project-specific cooking,
- project-specific derivative generation.

This must be explicit, especially when it compounds Prep's baked decisions.

---

## 11. Generic Source Import

A creator may treat Prep output as an ordinary source asset.

In that mode, the translation receipt may be informational only.

This preserves RSM independence.

---

## 12. Profile Parity

Prep and RSM profile families may be visually related.

Parity does not mean parameter identity.

Preferred relationship:

```text
shared aesthetic family language
+
product-specific profile identities
+
explicit compatibility/parity metadata
```

A future parity mapping may say:

```text
Prep:
rsp.aesthetic.clean-early-ps2-atmospheric@2

recommended RSM family:
clean-early-ps2-atmospheric
```

without claiming the profiles are the same object.

---

## 13. No Cross-Product Semantic Drift by Name

If both products use a display name such as:

`Brutalist PSX Raw`

documentation must distinguish:

- Prep asset translation,
- RSM presentation/runtime profile.

Display-name equality must not be used as machine identity.

---

## 14. Prepared Asset Quality Requirement

A Prep-exported asset should be visually useful before RSM applies runtime presentation.

RSM is not expected to “rescue” an unattractive prepared asset solely through shaders/fog.

Target:

```text
Prep
→ visually coherent prepared asset

RSM
→ scene/runtime completion and amplification
```

---

## 15. Runtime-Only Effects

These should generally remain non-baked or downstream-suggested unless a future contract explicitly changes ownership:

- internal render resolution,
- runtime vertex jitter,
- runtime affine-style projection/UV character,
- camera behavior,
- scene fog,
- scene lighting,
- runtime output dithering,
- CRT/display simulation.

Prep may preview them.

---

## 16. Asset-Level Effects

These may legitimately be baked by Prep:

- mesh simplification,
- geometry quantization,
- texture resolution reduction,
- palette/color remap,
- texture-space dithering,
- material simplification,
- animation resampling,
- appearance transfer/bake.

Whether a dimension is actually baked is recorded in the receipt.

---

## 17. Import Validation

A future RSM reader should validate:

- receipt schema/version,
- output hashes,
- package hashes,
- declared files,
- preservation evidence,
- supported aesthetic dimensions.

Receipt mismatch must not silently authorize canonical import.

---

## 18. Forward Compatibility

The receipt/package must be versioned independently from:

- Prep project schema,
- RSM canonical asset schema,
- profile version.

Old prepared packages may remain importable even if newer profile versions exist.

---

## 19. Cross-Product Testing

Before a bridge is considered mature, maintain golden handoff cases:

- raw generic GLB → RSM,
- Prep PS1 asset → RSM preserve mode,
- Prep early-PS2 asset → RSM preserve mode,
- deliberately additional RSM processing,
- unsupported/old receipt,
- mismatched hashes,
- partial aesthetic dimension ledger.

---

## 20. No Circular Dependency

Prep core may not import RetroStage Maker canonical/runtime code.

RetroStage Maker may not require Prep libraries to import generic source assets.

Shared schemas, if later extracted, must be deliberately versioned interchange contracts rather than hidden code-sharing.

---

## 21. Change Control

Changes to:

- double-processing prevention,
- receipt semantic dimensions,
- profile identity separation,
- Prep/RSM aesthetic ownership,
- import-mode assumptions

require Source 19 alignment and, once RSM implementation begins, matching RetroStage Maker source alignment.


---

## 22. Receipt Profile Composition

A TranslationReceipt should identify the resolved Prep composition without pretending it is a RetroStage profile.

Candidate references include:

- hardware constraint ID/version,
- aesthetic profile ID/version,
- genre/art-direction policy IDs/versions,
- resolved recipe hash.

The recipe hash remains the frozen transformation-intent evidence.

Downstream tooling must not reconstruct baked operations from current profile defaults when the receipt already identifies the resolved recipe/output.


---

## 23. Animation and Motion Handoff

Prep may deliver animation content in a form that reduces RSM import ambiguity.

A future rich handoff may include:

```text
prepared GLB/glTF animation content
+
MotionReadinessManifest
+
RetargetProfile reference/evidence
+
TranslationReceipt
```

This may communicate:

- clip identity,
- motion-role candidates,
- locomotion grouping,
- loop policy,
- root-motion classification,
- cadence,
- source/target skeleton signatures,
- retarget state.

RSM remains authority for mapping these candidates into canonical animation assets and gameplay animator/locomotion state.

## 24. Retarget-Baked Handoff

If Prep exports clips already retargeted to a declared RSM-compatible target skeleton profile:

- the target profile identity/version must be explicit,
- RSM must validate compatibility,
- RSM may still reject/remap/reimport,
- RSM must not assume arbitrary target-bound animations are canonical merely because Prep baked them.

This path can substantially reduce creator-side bone mapping and rest-pose cleanup, while preserving RSM authority.

## 25. Source-Skeleton Handoff

Prep must also retain a non-retargeted path where the original skeleton/animations are prepared but not baked to a target.

This protects interoperability and avoids making Prep dependent on a single RSM skeleton standard.


---

## 26. Three-Level Motion Handoff

RetroStage-oriented motion handoff distinguishes three levels.

### Level A — Source Skeleton Prepared

```text
Prepared GLB/glTF
+
clean clips
+
MotionReadinessManifest
+
source skeleton/rest-pose identity
```

RSM receives organized, validated motion but performs any required canonical retarget/import work.

### Level B — Retarget Ready

```text
Level A
+
target profile/signature
+
bone mapping
+
rest/reference-pose compatibility
+
retarget diagnostics
+
optional preview evidence
```

RSM receives enough preparation evidence to reduce bone-mapping/rest-pose setup.

Physical clips are not assumed target-baked.

### Level C — Baked to Versioned Target

```text
retarget-baked GLB/glTF
+
MotionReadinessManifest
+
RetargetProfile evidence
+
TranslationReceipt
```

This is the strongest low-friction handoff.

It is only a first-class RetroStage-specific path when RSM publishes/adopts a compatible versioned target-skeleton/interchange profile.

RSM still validates and creates canonical RSM animation assets.

## 27. Vendor Independence

Prep may ingest animation from different creators/tools/libraries.

Examples may have incompatible naming conventions.

The handoff contract therefore depends on:

- stable Prep motion IDs,
- explicit semantic roles,
- skeleton signatures,
- mapping/profile evidence,

not vendor filenames.

Vendor/source provenance remains available for audit and creator understanding.

## 28. Creator Confirmation Boundary

Where semantic roles are heuristically suggested, RSM handoff must preserve their assignment status.

A future RSM bridge may decide to:

- accept creator-confirmed roles automatically as import suggestions,
- request confirmation for heuristic suggestions,
- ignore unsupported role categories.

Prep does not silently convert uncertain classification into gameplay configuration.


---

## 29. MotionSet Homogeneity in Handoff

RSM-facing motion metadata must not imply one target identity for physically mixed skeleton-target animation tracks.

One handed-off MotionSet therefore represents one coherent delivery/target class.

If Prep exports multiple sets because some clips are source-skeleton based and others are target-baked, RSM should receive them as separate import candidates/sets rather than one falsely uniform manifest.


---

