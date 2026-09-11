# RetroStage Prep — Project Charter

**Document ID:** `00_RSP_PROJECT_CHARTER`  
**Role:** Foundational product, authority, scope, invariants, and non-goals source  
**Project:** RetroStage Prep  
**Working subtitle:** PS1 / PS2 Aesthetic Translation Studio  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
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
