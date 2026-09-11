# RetroStage Prep — Project Bootstrap, Product Boundary and Development Plan

**Working product name:** RetroStage Prep  
**Working subtitle:** PS1 / Early-PS2 Aesthetic Translation Studio  
**Project relationship:** Independent companion/support application for RetroStage Maker  
**Repository relationship:** Separate repository recommended  
**Primary role:** Prepare, translate, normalize, inspect and package external assets before they enter RetroStage Maker  
**Canonical authority:** RetroStage Prep does **not** own RetroStage Maker canonical project data  
**Status:** Initial project bootstrap / architecture candidate — expanded dependency admission baseline  

---

# 1. Product Mission

RetroStage Prep is an independent desktop asset-preparation and aesthetic-translation application intended to sit **before RetroStage Maker** in the content-production pipeline.

Its purpose is not to replace RetroStage Maker's asset pipeline, project model, validation authority, cooking system, runtime or export system.

Its purpose is to transform external source material into cleaner, better documented, more stylistically appropriate inputs for RetroStage Maker.

Primary conceptual pipeline:

```text
Blender / Asset Store / AI Tools / Mixamo / Rokoko / CC0 Libraries
                              ↓
                       RETROSTAGE PREP
                              ↓
                PS1 / Early-PS2 Translation
                              ↓
                 Clean + Documented Source
                              ↓
                     RETROSTAGE MAKER
                              ↓
         Canonical Import / Validation / Cooking / Runtime
```

The product should be understood as an **asset-level aesthetic translator**, not merely a PSX post-process filter.

---

# 2. Core Product Promise

RetroStage Prep should allow a user to bring a modern or generic source asset and produce a controlled, reproducible retro-oriented candidate suitable for use in a PS1 / early-PS2-inspired production workflow.

Examples:

```text
Modern high-poly prop
    ↓
PS1 Raw prepared prop
```

```text
Modern PBR environment asset
    ↓
Early-PS2 atmospheric prepared asset
```

```text
Modern 30/60 FPS animation
    ↓
Retro cadence animation candidate
```

```text
External humanoid animation
    ↓
Normalized / retarget-ready motion candidate
```

The application should prefer **translation** over indiscriminate degradation.

---

# 3. Product Boundary

RetroStage Prep MAY own:

- source-file inspection,
- external-format intake,
- non-destructive preparation recipes,
- geometry simplification candidates,
- vertex/attribute quantization candidates,
- texture downscale candidates,
- palette and dithering candidates,
- material simplification candidates,
- animation cadence preparation,
- skeleton inspection,
- retarget preparation,
- motion-role metadata candidates,
- provenance metadata,
- source hashes,
- before/after preview,
- style presets,
- batch preparation,
- prepared asset bundles.

RetroStage Prep MUST NOT become the authority for:

- RetroStage Maker project identity,
- RetroStage Maker scene identity,
- canonical asset IDs,
- canonical import settings,
- canonical component semantics,
- gameplay semantics,
- PIE behavior,
- runtime ownership,
- cooking authority,
- export authority,
- RetroStage Maker validation truth.

The correct relationship is:

```text
RetroStage Prep
    = external preparation authority

RetroStage Maker
    = canonical product authority
```

---

# 4. Non-Destructive Rule

The original source asset must remain unchanged by default.

Preferred model:

```text
SOURCE
+
PREPARATION RECIPE
=
PREPARED OUTPUT
```

Example:

```text
source/
    hospital_bed_original.glb

recipe/
    ps1-raw.json

prepared/
    hospital_bed_ps1_raw.glb
```

Every meaningful translation should be reproducible from the original source plus a stored recipe.

Destructive in-place editing should not be the default workflow.

---

# 5. Initial Supported Content Families

Long-term product families:

1. 3D Asset Translation
2. Texture / Sprite Translation
3. Animation / Motion Preparation
4. Asset Provenance and License Metadata
5. Audio Preparation / Preflight
6. Prepared Pack / Bundle Assembly
7. Batch Processing
8. RetroStage Maker Bridge

The first implementation should establish architecture that can support all of these without forcing all of them to exist immediately.

---

# 6. Recommended Third-Party Technical Foundation

The following projects are strong commercial candidates, subject to exact-version, transitive-dependency, binary and packaging review before admission.

The admission vocabulary used in this document is:

- **ADOPT / CORE** — expected to be part of the product's main architecture.
- **ADOPT** — recommended dependency, but not itself a product authority.
- **ADOPT CANDIDATE** — technically and commercially promising; admit only when its owning feature lands.
- **CONDITIONAL** — useful, but requires an explicit native/WASM/license/packaging or source-level review.
- **DEFER** — technically valid, but outside the current responsibility boundary.
- **REJECT** — not acceptable under the default commercial/distribution model without a separate licensing decision.

## Core Runtime / Processing

### Babylon.js 9
**Role:** 3D preview, animation playback, shaders, presentation preview, retarget visualization  
**License:** Apache-2.0  
**Decision:** ADOPT / CORE

### glTF-Transform
**Role:** GLB/glTF parsing, transformation, cleanup, quantization, animation manipulation  
**License:** MIT  
**Decision:** ADOPT / CORE

### Khronos glTF Validator
**Role:** glTF/GLB structural validation and machine-readable reports  
**License:** Apache-2.0  
**Decision:** ADOPT / CORE

### meshoptimizer
**Role:** geometry simplification, optimization and quantization support  
**License:** MIT  
**Decision:** ADOPT / CORE

### Zod
**Role:** runtime validation for recipes, manifests, metadata and prepared bundles  
**License:** MIT  
**Decision:** ADOPT / CORE

### file-type
**Role:** identify files from binary signatures rather than extensions  
**License:** MIT  
**Decision:** ADOPT

### fflate
**Role:** packaging prepared bundles and archives  
**License:** MIT  
**Decision:** ADOPT

## New High-Value Candidates

### Color.js
**Role:** perceptual color-space conversion, color-difference measurement, gamut handling and palette-analysis support  
**License:** MIT  
**Decision:** ADOPT

Color.js should support the product's color-science layer without becoming the owner of RetroStage Prep's aesthetic policy.

Potential uses include:

- sRGB / linear / OKLab / OKLCh conversion,
- perceptual palette clustering,
- color-distance analysis,
- gamut-aware reduction,
- dark-tone and skin-tone preservation heuristics,
- profile-quality diagnostics.

The final palette, contrast, chroma and color-reduction decisions remain RetroStage Prep-owned.

### Piscina
**Role:** Node.js worker-thread pool for CPU-heavy translation jobs  
**License:** MIT  
**Decision:** ADOPT

Expected workloads include:

- mesh simplification,
- texture resizing,
- palette generation,
- hashing,
- validation,
- animation processing,
- batch translation.

The UI must not become coupled to synchronous heavy processing.

Preferred model:

```text
Electron UI
    ↓
Translation Job Queue
    ↓
Piscina Worker Pool
    ↓
Geometry / Texture / Animation / Analysis Jobs
```

### MikkTSpace / mikktspace-wasm
**Role:** tangent-space generation or regeneration after topology-changing operations  
**License:** permissive upstream / MIT wrapper candidate  
**Decision:** ADOPT CANDIDATE / WASM AUDIT REQUIRED

This is especially relevant to early-PS2-oriented profiles that preserve normal maps or tangent-dependent material detail after mesh simplification.

Potential pipeline:

```text
Source Mesh
    ↓
Simplification
    ↓
Topology Changed
    ↓
MikkTSpace Tangent Regeneration
    ↓
Material / Normal-Map Validation
```

PS1 Raw profiles may deliberately remove tangent-dependent detail; therefore this is not mandatory for every translation profile.

### node-addon-api
**Role:** controlled C/C++ integration boundary for native processing libraries  
**License:** MIT  
**Decision:** ADOPT WHEN FIRST NATIVE ADAPTER LANDS

If native libraries are introduced, they should not be called ad hoc throughout the application.

Preferred ownership:

```text
TypeScript / Electron
        ↓
@retrostage-prep/native-processing
        ↓
node-addon-api
        ↓
ufbx / xatlas / Manifold / selected audio libraries
```

The renderer and high-level translation packages should depend on typed RetroStage Prep interfaces, not native library APIs.

---


# 7. Input Adapters

## GLB / glTF
First-class input.

Preferred stack:

```text
GLB / glTF
    ↓
Khronos Validator
    ↓
glTF-Transform
    ↓
RetroStage Prep translation layer
```

## FBX

Preferred candidate:

### ufbx
**Role:** FBX / OBJ ingestion  
**License:** MIT / Public Domain  
**Decision:** ADOPT CANDIDATE / INPUT ADAPTER

Recommended pipeline:

```text
FBX
 ↓
ufbx
 ↓
neutral internal intake
 ↓
glTF-compatible processing path
```

Do not make FBX a second canonical internal model.

## Broad Multi-Format Import

Assimp may be investigated later.

**Current position:** DEFER.

Reason:

Supporting dozens of formats increases semantic ambiguity, maintenance burden, testing surface and security exposure.

Prefer a small number of strongly supported formats first.

---

# 8. Texture and Color Translation Foundation

Recommended candidates:

### Pica
**Role:** high-quality image downscaling  
**License:** MIT  
**Decision:** ADOPT

### UPNG.js
**Role:** PNG encode/decode and palette-oriented image processing  
**License:** MIT  
**Decision:** ADOPT

### Color.js
**Role:** perceptual color science, gamut handling, color-difference analysis and palette-quality support  
**License:** MIT  
**Decision:** ADOPT

Recommended division of responsibility:

```text
Pica
    = spatial resize primitive

UPNG.js
    = PNG I/O / palette-oriented primitive

Color.js
    = perceptual color-science primitive

RetroStage Prep
    = aesthetic policy
```

RetroStage Prep should own decisions such as:

- target texture-size policy,
- palette-size policy,
- perceptual palette selection,
- dark-tone preservation,
- skin-tone preservation,
- highlight clipping behavior,
- chroma compression,
- dithering policy,
- nearest reconstruction policy,
- alpha handling,
- material simplification policy,
- texture-atlas strategy.

### maxrects-packer
**Role:** sprite / texture atlas packing  
**License:** MIT  
**Decision:** DEFERRED ADOPT CANDIDATE

### xatlas
**Role:** UV unwrap / atlas generation for advanced high-to-low workflows  
**License:** MIT  
**Decision:** DEFERRED ADOPT CANDIDATE / NATIVE REVIEW

Potential advanced path:

```text
Modern Mesh
    ↓
Geometry Simplification
    ↓
UVs No Longer Suitable
    ↓
xatlas
    ↓
New UV Candidate
    ↓
Low-Resolution Retro Texture Preparation
```

xatlas must not become a mandatory step for every asset.

### tinyexr
**Role:** lightweight EXR/HDR source intake for future advanced texture and lighting workflows  
**License:** BSD-3-Clause  
**Decision:** OPTIONAL / ADOPT CANDIDATE WHEN EXR INPUT IS NEEDED

### OpenColorIO
**Role:** professional color-management pipeline for advanced DCC/HDR workflows  
**License:** BSD-3-Clause  
**Decision:** DEFER / PROFESSIONAL COLOR PIPELINE

Color.js should be preferred for the ordinary translation path until a real cross-DCC color-management requirement justifies OpenColorIO.

### DirectXTex
**Role:** Windows-specific DDS/TGA/HDR/WIC texture intake and advanced texture processing  
**License:** MIT  
**Decision:** OPTIONAL WINDOWS ADAPTER

DirectXTex may become valuable for legacy texture packs and DDS-heavy source libraries.

It must not become the cross-platform texture authority.

---


# 9. Projects That Should Not Automatically Enter the Core

The following may be technically useful but should require explicit admission.

## Sharp
Powerful image pipeline but introduces native/libvips packaging and binary review.

**Decision:** CONDITIONAL.

Prefer Pica + UPNG.js + Color.js until measured performance or format requirements justify Sharp.

## Manifold
Robust geometry/topology library suitable for selected repair, boolean or reconstruction operations.

**License:** Apache-2.0  
**Decision:** CONDITIONAL ADOPT CANDIDATE.

Use only behind explicit repair/reconstruction operations.

Do not represent it as a universal automatic mesh-repair solution.

## Draco
Useful compression technology.

**Decision:** DEFER — closer to cooking/distribution optimization than aesthetic translation.

## Basis Universal / KTX tooling
Useful texture compression technology.

**Decision:** DEFER — runtime/cooking concern.

## FFmpeg
Extremely capable but codec/build/license configuration adds significant distribution complexity.

**Decision:** DO NOT BUNDLE BY DEFAULT.

Audio Prep should first explore smaller permissive libraries before introducing FFmpeg.

## libimagequant
Open-source licensing is not the preferred fit for a proprietary commercial product without an appropriate commercial license.

**Decision:** REJECT unless separately commercially licensed.

## Assimp
Permissive license, but excessively broad for the initial product boundary.

**Decision:** DEFER.

## ozz-animation
Powerful MIT-licensed skeletal-animation technology.

**Decision:** DEFER.

Reason:

Babylon.js 9 plus RetroStage Prep-owned animation preparation should remain the primary path. Do not introduce a second animation runtime without a demonstrated offline-processing requirement.

## Animation Compression Library (ACL)
High-quality MIT-licensed skeletal animation compression.

**Decision:** DEFER TO RETROSTAGE MAKER COOKING / RUNTIME RESEARCH.

Animation aesthetic translation belongs to Prep.

Final runtime animation compression is closer to RetroStage Maker cooking/runtime responsibility.

---


# 9A. Native and WASM Boundary

Native and WASM libraries are permitted only when they create clear product value that cannot be achieved cleanly through the ordinary TypeScript/JavaScript path.

Every admitted native/WASM component should record at minimum:

```text
Component name
Exact version
Upstream repository
Source license
Bundled binary/WASM identity
SHA-256
Build provenance
Supported platforms
Transitive native dependencies
Packaging location
Update procedure
```

Preferred architecture:

```text
UI / Product Semantics
        ↓
Typed Processing Interfaces
        ↓
Worker / Native Boundary
        ↓
Native or WASM Implementation
```

The UI must never directly depend on raw native library APIs.

Potential native/WASM candidates include:

- ufbx,
- xatlas,
- MikkTSpace WASM,
- Manifold,
- selected audio libraries,
- optional Windows-only DirectXTex tooling.

`node-addon-api` is the preferred C/C++ Node integration candidate when a native addon boundary is required.

---

# 9B. Audio Processing Candidates

Audio is a later content family, but its technical direction should avoid unnecessary codec and licensing complexity.

Preferred future candidates:

### miniaudio
**Role:** lightweight audio decoding/playback/processing foundation  
**License:** MIT-0 / Public Domain option  
**Decision:** ADOPT CANDIDATE WHEN AUDIO PREP OPENS

Potential responsibilities:

- local preview,
- decoded PCM access,
- waveform source data,
- selected format intake,
- basic conversion primitives.

### libsamplerate
**Role:** high-quality sample-rate conversion  
**License:** BSD-2-Clause  
**Decision:** ADOPT CANDIDATE WHEN AUDIO PREP OPENS

### libebur128
**Role:** EBU R128 loudness, loudness range and true-peak analysis  
**License:** MIT  
**Decision:** ADOPT CANDIDATE WHEN AUDIO PREP OPENS

Preferred conceptual path:

```text
Audio Source
    ↓
Decode
    ↓
PCM
    ├── Sample-Rate Conversion
    ├── Loudness / True-Peak Analysis
    ├── Silence / Loop Inspection
    └── Prepared Audio Candidate
```

Do not equate RMS with standards-based loudness.

FFmpeg should remain outside the default bundled path unless later format coverage makes it necessary and an explicit binary/license audit approves it.

---

# 9C. Development and Release Infrastructure

### Electron Forge
**Role:** Electron packaging and distribution workflow  
**License:** MIT  
**Decision:** ADOPT / DEVELOPMENT AND RELEASE INFRASTRUCTURE

Electron packaging should not be implemented from scratch.

Release infrastructure must remain separate from aesthetic translation semantics.

Potential responsibilities include:

- application packaging,
- platform makers,
- installer generation,
- native-addon packaging coordination,
- release artifact consistency.

This does not make Electron Forge a product-runtime authority.

---

---

# 10. PS1 / Early-PS2 Research Reference Projects

These projects may be used as technical research references where their licenses permit study and reuse.

They should not become hidden rendering-engine dependencies.

Examples include:

- threejs-psx-shader
- Godot PSX style demonstration projects
- Godot PSX visual/shader experiments

Useful concepts to study:

- low internal rendering resolution,
- ordered dithering,
- color-depth reduction,
- vertex snapping,
- affine-style texture behavior,
- fog,
- billboard behavior,
- triangle-level retro presentation behavior.

Preferred model:

```text
Reference implementation
        ↓
understand technique
        ↓
RetroStage Prep-owned Babylon.js implementation
```

Do not introduce Three.js or Godot merely to reuse a shader.

---

# 11. Translation Architecture

The intended architecture is:

```text
External Asset
     ↓
Input Adapter
     ↓
Structural Validation
     ↓
Neutral Inspection
     ↓
Preparation Recipe
     ↓
Translation Policies
     ↓
Translation Job Queue
     ↓
Worker Pool
     ↓
Third-Party Processing Primitives
     ↓
Optional Native / WASM Adapter Boundary
     ↓
RetroStage Prep-owned Aesthetic Decisions
     ↓
Babylon.js Before / After Preview
     ↓
Prepared Asset + Recipe + Metadata
```

Third-party libraries perform low-level mechanical work.

RetroStage Prep owns the actual product semantics.

Preferred processing ownership:

```text
Geometry
  glTF-Transform
  meshoptimizer
  MikkTSpace
  [xatlas]
  [Manifold]

Texture / Color
  Pica
  UPNG.js
  Color.js
  [tinyexr]
  [OpenColorIO]
  [DirectXTex]

Input
  Khronos glTF Validator
  glTF-Transform
  ufbx

Execution
  Piscina
  node-addon-api when native C/C++ is required

Preview
  Babylon.js 9

Packaging
  fflate
```

No third-party component may define PS1 / early-PS2 preset meaning, recipe semantics or creator-facing translation policy.

---


# 12. Translation Policy Families

RetroStage Prep should eventually own policies for:

## Geometry

- triangle target strategy,
- silhouette preservation,
- vertex quantization,
- normal preservation,
- UV preservation,
- seam handling,
- static-vs-skinned mesh policy,
- selective subdivision,
- geometry cleanup.

## Texture

- target resolution,
- palette depth,
- dithering,
- filtering expectations,
- source-to-output scaling,
- alpha handling,
- texture-density targets.

## Materials

- PBR reduction,
- channel simplification,
- specular reduction,
- transparency handling,
- material consolidation,
- baked-look candidates.

## Animation

- cadence reduction,
- clip cleanup,
- loop classification,
- root-motion classification,
- skeleton normalization,
- retarget preparation,
- motion-role metadata.

## Presentation Preview

- low internal resolution,
- vertex snapping preview,
- affine-style preview,
- fog,
- color reduction,
- dither,
- early-PS2 atmospheric lighting/material interpretation.

---

# 13. Preset Philosophy

A preset must not be only a shader preset.

A real preset should coordinate:

```text
Geometry
+
Texture
+
Material
+
Animation
+
Presentation Preview
```

Example:

```text
Brutalist PSX Raw
```

may define:

- aggressive but bounded geometry reduction,
- coarse position quantization,
- low texture resolution,
- low palette complexity,
- ordered dithering,
- hard/simple material response,
- reduced animation cadence,
- low-resolution presentation preview.

Example:

```text
Clean Early-PS2 Atmospheric
```

may define:

- less aggressive geometry reduction,
- better silhouette preservation,
- moderately larger textures,
- less aggressive color reduction,
- cleaner animation cadence,
- richer fog/material response,
- more controlled atmospheric presentation.

The preset engine is one of the major pieces of proprietary product value.

---

# 14. Animation and Starter Motion Direction

RetroStage Prep may later prepare animation libraries from legally suitable sources.

Potential workflow:

```text
CC0 / User-Owned Motion
        ↓
Skeleton Inspection
        ↓
Retarget Preparation
        ↓
Clip Cleanup
        ↓
Cadence Translation
        ↓
Motion Role Assignment
        ↓
Prepared Motion Library
```

Motion-role examples:

```text
Locomotion.Idle
Locomotion.Walk.Forward
Locomotion.Run.Forward

Stance.Crouch.Idle

Prop.Flashlight.Hold
Prop.Flashlight.Aim

Reaction.Hit.Front
Life.Death.Front
```

Gameplay logic should not depend directly on arbitrary source filenames.

---

# 15. Provenance Direction

Every externally sourced asset should be able to carry metadata such as:

```text
Source
Creator
Original URL
Acquisition date
License
Attribution requirement
Redistribution restrictions
Modification history
Original SHA-256
Prepared SHA-256
```

Recommended standards/tools:

- SPDX identifiers and expressions,
- stored source URL,
- immutable acquisition metadata,
- hash-backed source identity.

Provenance metadata is informational and operational.

The application should not present itself as providing legal advice.

---

# 16. Prepared Asset Bundle

A future prepared bundle may contain:

```text
asset.rsprep/
│
├── source/
│   └── original asset
│
├── prepared/
│   └── translated asset
│
├── preview/
│   ├── source.png
│   └── translated.png
│
├── recipe/
│   └── translation.json
│
├── metadata/
│   ├── inspection.json
│   ├── provenance.json
│   └── hashes.json
│
└── report.md
```

`.rsprep` is only a working example name.

It must not be treated as a RetroStage Maker canonical project format unless a future explicit integration contract adopts it.

---

# 17. Development Stages

## PREP-0 — Product Boundary / Scope Freeze

Define:

- product mission,
- supported content families,
- canonical/non-canonical boundary,
- source-preservation rules,
- translation philosophy,
- dependency policy.

Exit:

A written product contract exists and no implementation silently changes it.

---

## PREP-1 — Repository and Dependency Baseline

Establish:

- independent repository,
- TypeScript workspace,
- Electron application shell,
- React UI foundation,
- test framework,
- lint/typecheck/build validation,
- commercial dependency inventory,
- third-party notices,
- worker-thread execution baseline,
- Electron packaging/release baseline,
- native/WASM admission template.

Exit:

A reproducible, clean repository baseline exists.

---

## PREP-2 — Neutral Asset Intake

Implement:

- GLB/glTF loading,
- structural validation,
- asset inspection,
- mesh/material/texture/animation inventory,
- source hash,
- diagnostics.

Exit:

The application can reliably explain what an input asset contains before translating it.

---

## PREP-3 — Recipe / Reproducibility Foundation

Implement:

- non-destructive recipes,
- deterministic transformation sequence,
- source/output identity,
- before/after metadata,
- recipe validation.

Exit:

A translated result can be recreated from the same source and recipe.

---

## PREP-4 — Geometry Translation

Implement policy-driven:

- simplification,
- cleanup,
- quantization,
- silhouette preservation,
- static/skinned handling,
- tangent regeneration where required,
- optional topology-repair candidates,
- candidate generation.

Exit:

The system can produce controlled retro-oriented geometry candidates.

---

## PREP-5 — Texture Translation

Implement:

- resizing,
- palette candidates,
- perceptual color analysis,
- gamut-aware color handling where useful,
- dithering,
- alpha inspection,
- texture budget policy,
- non-destructive output.

Exit:

Modern textures can be translated into controlled PS1 / early-PS2 candidates.

---

## PREP-6 — Babylon Translation Preview

Implement:

- source view,
- translated view,
- before/after switching,
- side-by-side comparison,
- low-resolution rendering,
- retro presentation preview.

Exit:

Translation quality can be evaluated visually before export.

---

## PREP-7 — Preset / Aesthetic Profile System

Implement coordinated profiles.

Initial candidate profile families:

- Brutalist PSX Raw
- PS1 Survival Horror
- Clean Early-PS2 Atmospheric

Exit:

A user can translate one source asset into meaningfully different aesthetic families.

---

## PREP-8 — Animation Translation

Implement:

- skeleton inspection,
- clip inspection,
- animation cadence,
- resampling,
- loop metadata,
- root-motion metadata,
- retarget preparation,
- motion roles,
- worker-safe batch animation processing.

Exit:

External animation sources can be prepared for consistent downstream use.

---

## PREP-9 — Provenance and Commercial Metadata

Implement:

- source records,
- author records,
- license metadata,
- attribution requirements,
- source hashes,
- modification history.

Exit:

Prepared content carries its operational provenance.

---

## PREP-10 — Prepared Pack / Bundle

Implement:

- prepared bundle structure,
- recipe inclusion,
- metadata inclusion,
- previews,
- hashes,
- report.

Exit:

A prepared asset can be transported without losing preparation context.

---

## PREP-11 — RetroStage Maker Bridge

This phase must remain separate until RetroStage Maker's relevant asset/import contracts are sufficiently mature.

Potential future flow:

```text
RetroStage Prep bundle
        ↓
RetroStage Maker Import Preview
        ↓
Creator Approval
        ↓
RetroStage canonical asset creation
        ↓
RetroStage cooking
```

Exit criteria must be defined later by RetroStage Maker itself.

---

# 18. Repository Recommendation

A dedicated GitHub repository is strongly recommended.

Do **not** place RetroStage Prep directly inside the RetroStage Maker repository at project start.

Recommended relationship:

```text
github.com/<owner>/retrostage-maker

github.com/<owner>/retrostage-prep
```

Reasons:

1. Independent release lifecycle.
2. Independent dependency graph.
3. Native/WASM experiments cannot destabilize RetroStage Maker.
4. RetroStage Maker remains self-contained.
5. Prep can eventually become a standalone commercial or free product.
6. Issues and roadmap remain separate.
7. A failure or architectural experiment in Prep does not alter RetroStage canonical history.
8. Integration can later happen through an explicit bundle/API contract.
9. Licensing and third-party notices remain easier to audit.
10. The product can be archived, replaced or rewritten without damaging RetroStage Maker.

A monorepo relationship may be reconsidered only if future shared packages become sufficiently stable and valuable.

---

# 19. Recommended Initial Repository Name

Preferred:

```text
retrostage-prep
```

Alternatives:

```text
retrostage-aesthetic-prep
retrostage-translator
retrostage-asset-prep
```

`retrostage-prep` is recommended because it leaves room for:

- 3D,
- textures,
- animation,
- audio,
- provenance,
- pack building,

without restricting the product name to one transformation feature.

---

# 20. Recommended Repository Root

```text
retrostage-prep/
│
├── apps/
│   └── desktop/
│
├── packages/
│   ├── contracts/
│   ├── intake/
│   ├── translation-core/
│   ├── processing-jobs/
│   ├── geometry/
│   ├── textures/
│   ├── color/
│   ├── animation/
│   ├── preview-babylon/
│   ├── provenance/
│   └── native-processing/        # create only when first native boundary is admitted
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
│   └── translation/
│
├── README.md
└── RETROSTAGE-PREP-PROJECT-BOOTSTRAP.md
```

This topology is a starting proposal, not a frozen package map.

Do not create empty packages merely because they appear in this proposal.

A package should be created only when a real ownership boundary exists.

---

# 21. Git and Release Discipline

Recommended rules:

- `main` remains releasable.
- No direct uncontrolled experiments on `main`.
- Exact dependency versions should be lockfile-controlled.
- Every native/WASM dependency requires explicit inventory.
- Third-party license records should be committed.
- Transformation fixtures should use assets with known redistribution rights.
- Test assets should carry provenance.
- Generated outputs should not silently overwrite sources.
- Before/after hash identity should be recorded where useful.
- Release builds should generate third-party notices.
- Native/WASM release artifacts should be hash-inventoried.
- Heavy processing should run through bounded worker execution rather than blocking the UI.
- Platform-specific adapters must remain optional and isolated.
- CI should run typecheck, tests, lint, build and dependency/license checks.
- Release validation should verify packaged native/WASM artifacts and third-party notice completeness.

---

# 22. Important Non-Goals

RetroStage Prep is not:

- a general-purpose game engine,
- a general-purpose DCC package,
- a Blender replacement,
- a full 3D modeller,
- a texture-painting suite,
- a general shader IDE,
- a full animation authoring package,
- a DAW,
- a universal file converter,
- a general FBX repair product,
- a RetroStage Maker project editor,
- a game exporter,
- a runtime,
- a second canonical asset system.

The product should remain focused on:

> translating and preparing external content for retro-oriented production.

---

# 23. Long-Term Product Opportunity

RetroStage Prep may eventually become valuable independently from RetroStage Maker.

Potential audiences:

- indie horror developers,
- PSX-style game developers,
- early-PS2-style developers,
- Blender users,
- Babylon.js developers,
- Godot/Unity/Unreal users who only want asset preparation,
- asset-pack creators.

Therefore the internal architecture should not require RetroStage Maker to exist.

RetroStage Maker integration should be an additional capability, not the sole reason the application functions.

---

# 23A. Consolidated Dependency Admission Matrix

| Project | Primary role | License family | Current decision |
|---|---|---|---|
| Babylon.js 9 | 3D preview / animation / shaders | Apache-2.0 | ADOPT / CORE |
| glTF-Transform | glTF processing | MIT | ADOPT / CORE |
| Khronos glTF Validator | glTF validation | Apache-2.0 | ADOPT / CORE |
| meshoptimizer | mesh simplification / optimization | MIT | ADOPT / CORE |
| Zod | contracts / runtime validation | MIT | ADOPT / CORE |
| file-type | binary file identification | MIT | ADOPT |
| fflate | bundle/archive packaging | MIT | ADOPT |
| Color.js | perceptual color science | MIT | ADOPT |
| Piscina | worker-thread processing | MIT | ADOPT |
| Pica | high-quality resize | MIT | ADOPT |
| UPNG.js | PNG / palette processing | MIT | ADOPT |
| ufbx | FBX / OBJ intake | MIT / Public Domain | ADOPT CANDIDATE |
| MikkTSpace / mikktspace-wasm | tangent generation | permissive / MIT wrapper | ADOPT CANDIDATE / WASM AUDIT |
| node-addon-api | C/C++ Node boundary | MIT | ADOPT WHEN NATIVE LANDS |
| xatlas | UV unwrap / atlas | MIT | DEFERRED ADOPT CANDIDATE |
| maxrects-packer | sprite/texture atlas packing | MIT | DEFERRED ADOPT CANDIDATE |
| Manifold | selected topology / repair operations | Apache-2.0 | CONDITIONAL |
| miniaudio | audio decode/playback foundation | MIT-0 / Public Domain | ADOPT WHEN AUDIO OPENS |
| libsamplerate | audio resampling | BSD-2-Clause | ADOPT WHEN AUDIO OPENS |
| libebur128 | loudness / true peak | MIT | ADOPT WHEN AUDIO OPENS |
| tinyexr | EXR/HDR intake | BSD-3-Clause | OPTIONAL |
| OpenColorIO | professional color management | BSD-3-Clause | DEFER |
| DirectXTex | Windows texture adapter | MIT | OPTIONAL WINDOWS |
| Electron Forge | package/release tooling | MIT | ADOPT DEV/RELEASE |
| Sharp | native image processing | permissive ecosystem, native chain | CONDITIONAL |
| Assimp | broad 3D import | BSD-3-Clause | DEFER |
| ozz-animation | skeletal animation toolkit | MIT | DEFER |
| Animation Compression Library | runtime animation compression | MIT | DEFER TO RSM COOKING |
| Draco | mesh compression | Apache-2.0 | DEFER TO COOKING |
| Basis/KTX tooling | texture compression/cooking | permissive core, binary audit required | DEFER TO COOKING |
| FFmpeg | broad media codec processing | build-dependent LGPL/GPL surface | DO NOT BUNDLE BY DEFAULT |
| libimagequant | palette quantization | commercial-license concern for proprietary distribution | REJECT unless commercially licensed |

This table is an architectural admission candidate, not a substitute for exact-version legal and binary review at release time.

---

# 24. Immediate Next Design Work

Before implementation begins, the next product-design document should define:

1. Screens
2. Technical stack
3. Initial presets
4. MVP scope
5. Explicit exclusions / what will not be built
6. Full feature inventory

Those areas must derive from the product boundary and dependency decisions in this document rather than redefining them implicitly.

---

# 25. Foundational Rule

The most important design rule for RetroStage Prep is:

> Use mature third-party libraries for low-level mechanical work.  
> Keep PS1 / early-PS2 translation knowledge, aesthetic policy, recipe semantics and creator experience owned by RetroStage Prep.

The application's commercial value should live in:

- aesthetic translation policy,
- coordinated presets,
- non-destructive workflows,
- explainable diagnostics,
- consistent preparation,
- reproducibility,
- high-quality before/after comparison,

not in reimplementing parsers, codecs, mesh algorithms or general-purpose utilities that mature permissively licensed projects already solve.
