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
