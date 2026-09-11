# RetroStage Prep — Product Decisions and Deferred Scope

**Document ID:** `05_RSP_PRODUCT_DECISIONS_AND_DEFERRED_SCOPE`  
**Role:** Durable decision registry, deferred scope, explicit rejections, and open decisions  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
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
- PS1 Survival Horror as a candidate third profile.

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

---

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
Draco / Basis / KTX: `DEFER TO COOKING/DISTRIBUTION NEED`.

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

# Change Control

A durable decision changes only when:

- the decision ID is referenced,
- old state is recorded,
- new state is recorded,
- reason is documented,
- affected sources are updated,
- migration/compatibility implications are addressed.

Open decisions should not be silently resolved inside implementation code.
