# RetroStage Prep — Product Decisions and Deferred Scope

**Document ID:** `05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE`  
**Role:** Durable decision registry, deferred scope, explicit rejections, and open decisions  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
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
