> This file is a convenience combination of the two UI/UX Design Pack V1 documents for ChatGPT Project Sources. It is non-canonical implementation guidance. Sources 00–19 remain authoritative if any conflict exists.

# RetroStage Prep — UI/UX Interaction Specification V1

**Status:** Implementation-ready design guidance / noncanonical  
**Aligned to:** `RSP-SOURCES-V8-FREEZE1`, especially Sources 12 and 15  
**Purpose:** Translate the frozen product/workflow contract into a creator-friendly desktop interaction model without changing canonical architecture.

---

## 1. Design Thesis

RetroStage Prep should feel:

> simple by default, fast for experts, deep when requested.

The product may contain sophisticated systems, but the UI should expose only the information needed for the creator's current decision.

Primary psychological goals:

- reduce initial cognitive load,
- favor recognition over recall,
- preserve creator control,
- make system state obvious,
- prevent irreversible-feeling mistakes,
- show one primary action per task stage,
- reveal complexity progressively,
- explain errors in creator language,
- keep the visual result more prominent than implementation metadata.

---

## 2. Primary Mental Model

The creator should understand the application in seconds:

```text
LIBRARY
→ TRANSLATE
→ REVIEW
→ EXPORT
```

Internal concepts such as:

```text
SourceGraphHash
AssetTranslationPlan
TranslationReceipt
MotionReadinessManifest
TextureMaskDescriptor
```

must not be required vocabulary for ordinary use.

---

## 3. Global Shell

Recommended desktop shell:

```text
┌───────────────────────────────────────────────────────────────────────┐
│ Project / Search / Undo / Redo                         Help / Settings │
├───────────────────────────────────────────────────────────────────────┤
│ LIBRARY        TRANSLATE        REVIEW        EXPORT                  │
├─────────────┬───────────────────────────────────────┬─────────────────┤
│ Context     │                                       │ Task Inspector  │
│ Library     │            PRIMARY SURFACE            │                 │
│             │     3D / Texture / Motion / Audio     │ Context-first   │
│ compact     │                                       │ controls        │
│             │                                       │                 │
├─────────────┴───────────────────────────────────────┴─────────────────┤
│ ✓ Ready     △ 1 Review Item      Details ▴                           │
└───────────────────────────────────────────────────────────────────────┘
```

Default hierarchy:

1. center surface,
2. current task controls,
3. source/library navigation,
4. diagnostics/evidence.

The bottom evidence panel starts collapsed.

---

## 4. Navigation Rule

Do not add new top-level workspaces unless an entire creator job cannot fit inside:

- Library,
- Translate,
- Review,
- Export.

Masking belongs inside Translate.

Motion organization belongs inside Translate/Review.

Retarget belongs inside the Motion context.

Provenance belongs in evidence/details and export review.

---

## 5. First Launch

Preferred start screen:

```text
RETROSTAGE PREP

Prepare source assets for PS1 / PS2-era production styles.

[ Quick Translate ]

[ New Project ]    [ Open Project ]

Recent Projects
...
```

`Quick Translate` is the primary onboarding path.

No mandatory tutorial carousel.

No empty professional cockpit before the user understands the value proposition.

---

## 6. Quick Translate

Target flow:

```text
Drop / Open Asset
→ Inspect
→ Choose Style
→ See Result
→ Review Problems
→ Export
```

The creator should reach a meaningful before/after result with very few decisions.

Quick Translate still creates the same source/recipe/diagnostic/output semantics internally.

---

## 7. Profile Selection

Do not use a plain dropdown as the primary style selector.

Use visual profile cards:

```text
┌──────────────────────────────┐
│ before          translated   │
│                              │
│ Brutalist PSX Raw            │
│ Raw • Coarse • Harsh         │
└──────────────────────────────┘
```

Recommended first visible families:

- Brutalist PSX Raw,
- Clean Early-PS2 Atmospheric,
- later approved combined presets.

Cards should communicate visual character through recognition, not memorized terminology.

---

## 8. Progressive Disclosure

Three control depths:

### Level 1 — Style
The common path.

```text
Style
Brutalist PSX Raw
```

### Level 2 — Creator Controls

```text
Geometry
Texture
Material
Motion
Presentation
```

Use friendly conceptual controls such as:

- Geometry Detail,
- Texture Coarseness,
- Surface Variation,
- Motion Cadence.

### Level 3 — Advanced

Expose exact technical parameters only when requested.

Examples:

- quantization settings,
- mask source,
- exact resampling mode,
- preservation details,
- retarget mapping table.

Advanced controls must not visually dominate default usage.

---

## 9. Center Surface Is the Hero

The user's highest-frequency question is:

> What does my asset look/sound/move like now?

Therefore the center surface should usually occupy the largest share of the workspace.

Supported contexts:

- 3D preview,
- texture/image preview,
- animation preview + compact timeline,
- audio waveform later.

---

## 10. Before / After Interaction

Always make the source easy to recover mentally.

Required interaction patterns:

```text
Original | Translated
```

plus:

- instant A/B toggle,
- split comparison,
- optional synchronized camera.

Recommended keyboard shortcut:

```text
\ = hold/toggle Original vs Translated
```

Exact shortcut may change during implementation.

---

## 11. Status Language

Canonical status may be richer internally, but ordinary creator state should read:

```text
✓ Ready
△ Review
⛔ Blocked
◌ Processing
↻ Stale
```

Do not rely on color alone.

Each status should answer:

- Can I continue?
- Does this require attention?
- Will export be blocked?

---

## 12. Evidence Panel

Default collapsed rail:

```text
✓ Ready     3 Materials     7 Textures     △ 1 Review Item     Details ▴
```

Expanded:

```text
Inspect | Recipe | Diagnostics | Provenance | Output
```

The evidence panel is for understanding and investigation, not the main place where creators operate.

---

## 13. Diagnostics Language

Creator-facing diagnostic structure:

```text
WHAT HAPPENED
WHY IT MATTERS
WHAT TO DO
```

Example:

```text
2 animation bones could not be matched.

Walk and Run may look incorrect on the selected target.

[ Review Mapping ]
```

Technical identifiers belong under:

```text
Details ›
```

Avoid exposing parser/library error strings as the primary message.

---

## 14. Baked / Preview / Downstream Labels

Do not expose internal enum names.

Use creator-facing language:

```text
✓ Saved into Asset
◉ Preview Only
→ Applied Later in RetroStage
```

Examples:

```text
Texture Dither
✓ Saved into Texture
```

```text
Vertex Wobble
◉ Preview Only
```

```text
Atmosphere Suggestion
→ Applied Later in RetroStage
```

This label should be visible next to the control, not buried in documentation.

---

## 15. Translation Inspector

Default:

```text
STYLE
[ Brutalist PSX Raw ]

Geometry          Balanced
Texture           Coarse
Material          Simple
Motion            Original

Surface Variation ✓

Customize ›
```

After Customize:

```text
Geometry
Texture
Material
Animation
Presentation
```

Advanced parameters remain one level deeper.

---

## 16. Masked Texture UX

Masking should behave as invisible power for preset users.

Default creator view:

```text
Surface Variation
[✓] Enabled
Amount      35%
Region      Lower Surface
Character   Uneven
```

Advanced:

```text
Mask Source
Imported / Alpha / Channel / Luminance / Gradient / Noise
Invert
Strength
Preview Mask
```

Preview modes:

- Texture,
- Mask,
- Masked Effect,
- Baked Result.

Do not provide a general layer stack, paintbrush suite, or arbitrary Photoshop-style editor.

---

## 17. Source Dependency Status

For imported masks and external resources, use human-readable dependency status:

```text
✓ Available
↻ Changed
⛔ Missing
```

If the same path now contains different bytes:

```text
Mask changed since the last translation.
[ Rebuild Result ]
```

Do not require the creator to understand hashes.

---

## 18. Multi-Content Source UX

One file may contain many logical content items.

Present a compact content tree:

```text
NurseMonster.glb

Meshes          2
Materials       3
Textures        7
Skin            1
Animations     12
```

Expand only on demand.

Do not duplicate shared texture dependencies as if they were unrelated imported assets.

---

## 19. Motion Organizer

Default motion view:

```text
MOTION SET                                      9 clips

Locomotion
✓ Idle
✓ Walk Forward
✓ Walk Backward
△ Strafe Left
✓ Strafe Right
✓ Run Forward

Combat
✓ Attack Primary

Reaction
✓ Hit Front

Life
✓ Death
```

The creator should understand completeness/readiness before seeing bone tables.

---

## 20. Clip Inspector

Selecting a clip:

```text
Walk Forward

Role
Locomotion · Walk Forward

Assignment
Suggested / Confirmed

Loop
✓ Looping

Movement
In Place

Cadence
30 → 15 fps

Retarget
Ready / Previewed / Baked
```

Source/vendor name remains available as traceability.

---

## 21. Motion Role Suggestions

Suggested role is visually distinct:

```text
Source clip: walk_03

Suggested:
Locomotion.Walk.Forward

[ Confirm ]  [ Change Role ]
```

Do not silently convert heuristic classification into confirmed semantics.

Batch confirmation is allowed after explicit review.

---

## 22. Motion Delivery Mode UX

Creator-facing labels:

```text
Keep Original Skeleton
Prepare for Target
Retarget & Bake
```

Canonical mapping:

```text
Keep Original Skeleton → SOURCE_SKELETON_PREPARED
Prepare for Target     → RETARGET_READY
Retarget & Bake        → BAKED_TO_TARGET
```

Descriptions must be visible.

---

## 23. Retarget Flow

Use a guided task sequence inside the Motion workspace:

```text
1 Source
→ 2 Target
→ 3 Mapping
→ 4 Preview
→ 5 Bake
```

Do not make the entire bone-mapping table the starting screen.

Summary first:

```text
Target
Humanoid Target Profile

Mapping
✓ 64 / 64

Rest Pose
✓ Compatible

Grounding
✓ Good

[ Preview Retarget ]
```

Problems reveal deeper controls.

---

## 24. Baked-to-Target Warning Discipline

Before bake:

```text
This creates a new prepared animation variant for:
<Target Skeleton/Profile>

Your source animation remains unchanged.

[ Bake Retargeted Variant ]
```

After bake:

```text
✓ Retargeted & Baked
Target: <Target>
9 clips validated
```

If one clip does not satisfy the target class, do not silently mix it into the set.

Offer:

- Fix,
- Exclude,
- Split Set,
- Cancel.

---

## 25. Review Workspace

Review should answer four questions:

```text
1. Does it look/move right?
2. What changed?
3. Is anything risky?
4. Is it ready to export?
```

Recommended structure:

```text
Main A/B Surface

Quality Summary
✓ Geometry
✓ Textures
△ 1 Material Review
✓ Motion

[ Approve Variant ]
```

Metrics remain secondary evidence.

---

## 26. Export Workspace

Default:

```text
EXPORT

Target
● Generic Files
○ RetroStage Prepared Package   [when available]

Include
☑ Model
☑ Textures
☑ Animations
☑ Metadata
☑ Recipe
☑ Provenance
☐ Preview Images

Readiness
✓ Ready to export

[ Export Prepared Asset ]
```

Show blockers before the user reaches the final button.

---

## 27. One Primary Action Per Screen

Typical primary actions:

- Library: `Import Asset`
- Translate: `Create/Update Variant`
- Review: `Approve Variant`
- Retarget: `Bake Retargeted Variant`
- Export: `Export Prepared Asset`

Secondary actions remain visually secondary.

Avoid a toolbar where every operation looks equally important.

---

## 28. Undo / Redo

Undo applies to creator intent:

- profile selection,
- operation toggles,
- parameter edits,
- mask choice,
- role confirmation,
- metadata changes.

Do not imply that undo means restoring third-party transient runtime objects.

Always preserve source assets physically.

---

## 29. Long-Running Operations

Use non-blocking job state:

```text
Reducing geometry… 43%
[ Cancel ]
```

When the user navigates away, the job may continue only if that behavior is clearly shown.

Do not freeze the whole desktop UI for heavy processing.

---

## 30. Empty States

Every empty state should suggest the next useful action.

Bad:

```text
No assets.
```

Preferred:

```text
No assets yet.

Drop a GLB/glTF here or import a file to start translating.

[ Import Asset ]
```

---

## 31. Error Recovery

Prefer repair actions over dead-end messages.

Examples:

```text
Texture file is missing.
[ Locate File ]
```

```text
Mask changed since last build.
[ Rebuild ]
```

```text
2 animation bones are unmatched.
[ Review Mapping ]
```

```text
This source uses unsupported compressed texture data.
[ Show Details ]
```

---

## 32. Keyboard / Expert Efficiency

Expert accelerators should exist without being required.

Candidate categories:

- import/open,
- undo/redo,
- A/B compare,
- search,
- next/previous review item,
- apply last profile,
- focus Library / Inspector / Evidence,
- play/pause animation,
- frame selected object.

Exact bindings must be tested for platform conventions before freeze.

---

## 33. Search / Command Access

Project/library search should prioritize:

- asset name,
- logical content,
- motion role,
- status,
- profile/variant.

A command palette may be considered later for expert workflows, but must not become required navigation.

---

## 34. Accessibility Baseline

Implementation should support:

- complete keyboard traversal,
- visible focus states,
- scalable text/UI,
- non-color status signals,
- adequate click targets,
- readable contrast,
- accessible labeling for icon-only controls,
- motion/animation preview controls that do not require precision dragging.

Accessibility must be validated during implementation, not assumed from design.

---

## 35. Visual Density Rules

Default desktop density should be professional but not compressed.

Rules:

- center surface gets the largest area,
- no more than one dominant inspector column,
- advanced groups collapsed by default,
- evidence panel collapsed by default,
- tables only where comparison/inspection truly needs them,
- avoid nested accordions deeper than two levels,
- avoid simultaneous permanent left + right + bottom high-density panels on smaller windows.

---

## 36. Creator-Language Vocabulary

Prefer:

```text
Reduce Geometry
Preserve Silhouette
Texture Detail
Reduce Color Range
Surface Variation
Motion Cadence
Prepare for Target
Retarget & Bake
```

Avoid ordinary UI labels such as:

```text
meshoptimizer
glTF-Transform
AnimatorAvatar
SourceGraphHash
AssetTranslationPlan
```

Those may appear only in technical details/support information when useful.

---

## 37. UX Acceptance Tests

A build should not be considered creator-friendly unless representative users can:

1. import a first asset without documentation,
2. produce a first before/after translation,
3. understand whether a control is baked or preview-only,
4. recover from one missing dependency,
5. understand Ready vs Review vs Blocked,
6. export a prepared asset,
7. organize a multi-clip motion set,
8. distinguish suggested vs confirmed motion roles,
9. understand Retarget Ready vs Retargeted & Baked,
10. complete common workflows without opening Advanced controls.

Measure task completion and confusion points, not only visual preference.

---

<!-- End: RSP_UIUX_INTERACTION_SPEC_V1.md -->
<!-- Begin: RSP_UIUX_LOW_FIDELITY_SCREEN_ARCHITECTURE_V1.md -->

# RetroStage Prep — Low-Fidelity Screen Architecture V1

**Status:** Noncanonical design artifact  
**Aligned to:** `RSP-SOURCES-V8-FREEZE1` and `RSP_UIUX_INTERACTION_SPEC_V1`

---

## Screen 01 — Start

```text
┌────────────────────────────────────────────────────────────┐
│ RETROSTAGE PREP                                            │
│ Prepare source assets for retro production styles.         │
│                                                            │
│                 [ Quick Translate ]                        │
│                                                            │
│          [ New Project ]   [ Open Project ]                 │
│                                                            │
│ Recent Projects                                            │
│ Hospital Demo                                              │
│ Creature Pack                                              │
└────────────────────────────────────────────────────────────┘
```

Primary intent: understand value immediately.

---

## Screen 02 — Library / Imported Asset

```text
┌────────────────────────────────────────────────────────────────────┐
│ LIBRARY        TRANSLATE        REVIEW        EXPORT               │
├─────────────┬──────────────────────────────────────┬───────────────┤
│ ASSETS      │                                      │ INSPECT       │
│             │          3D SOURCE PREVIEW           │               │
│ Nurse       │                                      │ Meshes     2  │
│ ✓ Ready     │                                      │ Materials  3  │
│             │                                      │ Textures   7  │
│             │                                      │ Motions   12  │
│             │                                      │               │
│             │                                      │ [ Translate ] │
├─────────────┴──────────────────────────────────────┴───────────────┤
│ ✓ Source valid                                      Details ▴     │
└────────────────────────────────────────────────────────────────────┘
```

Primary intent: know what was imported.

---

## Screen 03 — Translate / Default

```text
┌────────────────────────────────────────────────────────────────────┐
│ LIBRARY        TRANSLATE        REVIEW        EXPORT               │
├─────────────┬──────────────────────────────────────┬───────────────┤
│ VARIANTS    │ Original | Translated | Split       │ STYLE         │
│             │                                      │               │
│ Source      │             VIEWPORT                 │ [PSX RAW]     │
│ Variant 01  │                                      │ [EARLY PS2]  │
│             │                                      │               │
│             │                                      │ Geometry      │
│             │                                      │ Balanced      │
│             │                                      │ Texture       │
│             │                                      │ Coarse        │
│             │                                      │               │
│             │                                      │ Customize ›   │
├─────────────┴──────────────────────────────────────┴───────────────┤
│ ✓ Ready   Triangles ↓ 63%   Texture 1024→256       Details ▴      │
└────────────────────────────────────────────────────────────────────┘
```

Primary intent: see result, choose style.

---

## Screen 04 — Translate / Texture Mask Advanced

```text
┌────────────────────────────────────────────────────────────────────┐
│ Texture: wall_base.png                                             │
├──────────────────────────────────────────────┬─────────────────────┤
│ Texture | Mask | Effect | Result             │ TEXTURE             │
│                                              │                     │
│                IMAGE PREVIEW                 │ Surface Variation ✓ │
│                                              │ Amount         35%  │
│                                              │ Region Lower Surface│
│                                              │                     │
│                                              │ Advanced ▾          │
│                                              │ Mask: Gradient      │
│                                              │ Strength       70%  │
│                                              │ [ Preview Mask ]    │
└──────────────────────────────────────────────┴─────────────────────┘
```

Primary intent: local artistic control without full image editor.

---

## Screen 05 — Review

```text
┌────────────────────────────────────────────────────────────────────┐
│ LIBRARY        TRANSLATE        REVIEW        EXPORT               │
├────────────────────────────────────────────────────────────────────┤
│ Original                         Translated                        │
│                                                                    │
│                    SYNCHRONIZED A/B VIEW                           │
│                                                                    │
├───────────────────────────────────────┬────────────────────────────┤
│ QUALITY                               │ CHANGES                     │
│ ✓ Geometry                            │ Geometry detail reduced     │
│ ✓ Textures                            │ Palette reduced             │
│ △ Material                            │ Surface variation baked     │
│ ✓ Motion                              │                             │
│                                       │                             │
│ [ Review 1 Item ]                     │ [ Approve Variant ]         │
└───────────────────────────────────────┴────────────────────────────┘
```

Primary intent: make a confident approval decision.

---

## Screen 06 — Diagnostic Repair

```text
┌─────────────────────────────────────────────────────┐
│ Needs Attention                                     │
│                                                     │
│ 2 animation bones could not be matched.             │
│ Walk and Run may look incorrect on the target.      │
│                                                     │
│ [ Review Mapping ]          [ Keep Source Skeleton ] │
│                                                     │
│ Technical Details ›                                 │
└─────────────────────────────────────────────────────┘
```

Primary intent: explain and repair, not punish.

---

## Screen 07 — Motion Organizer

```text
┌────────────────────────────────────────────────────────────────────┐
│ MOTION SET                                             9 clips     │
├──────────────────────────┬───────────────────────────┬─────────────┤
│ Locomotion               │ CHARACTER PREVIEW         │ CLIP        │
│ ✓ Idle                   │                           │ Walk Forward│
│ ✓ Walk Forward           │       [ Play ]            │             │
│ ✓ Walk Backward          │                           │ Role        │
│ △ Strafe Left            │                           │ Walk Forward│
│ ✓ Strafe Right           │                           │             │
│ ✓ Run Forward            │                           │ Loop ✓      │
│                          │                           │ In Place    │
│ Combat                   │                           │ 30 → 15 fps │
│ ✓ Attack Primary         │                           │             │
├──────────────────────────┴───────────────────────────┴─────────────┤
│ △ 1 clip needs review                                   Details ▴ │
└────────────────────────────────────────────────────────────────────┘
```

Primary intent: understand the motion set semantically.

---

## Screen 08 — Role Confirmation

```text
┌─────────────────────────────────────────────────────┐
│ Source clip: walk_03                                │
│                                                     │
│ Suggested role                                      │
│ Locomotion · Walk Forward                           │
│                                                     │
│ Confidence: Medium                                  │
│                                                     │
│ [ Confirm ]               [ Change Role ]           │
└─────────────────────────────────────────────────────┘
```

Primary intent: automation helps; creator remains authority.

---

## Screen 09 — Retarget Overview

```text
┌────────────────────────────────────────────────────────────────────┐
│ RETARGET                                                           │
│ 1 Source  →  2 Target  →  3 Mapping  →  4 Preview  →  5 Bake       │
├──────────────────────────────────────────────┬─────────────────────┤
│                                              │ TARGET              │
│              CHARACTER PREVIEW               │ Humanoid Profile    │
│                                              │                     │
│                                              │ Mapping             │
│                                              │ ✓ 64 / 64           │
│                                              │                     │
│                                              │ Rest Pose           │
│                                              │ ✓ Compatible        │
│                                              │                     │
│                                              │ Grounding           │
│                                              │ ✓ Good              │
│                                              │                     │
│                                              │ [ Preview Retarget ]│
└──────────────────────────────────────────────┴─────────────────────┘
```

Primary intent: summarize first; expose bone mapping only when necessary.

---

## Screen 10 — Motion Delivery Choice

```text
┌──────────────────────────────────────────────────────────────┐
│ Prepare Animations                                           │
│                                                              │
│ ● Keep Original Skeleton                                     │
│   Clean and organize animations without changing skeleton.   │
│                                                              │
│ ○ Prepare for Target                                         │
│   Validate mapping/compatibility without baking.             │
│                                                              │
│ ○ Retarget & Bake                                            │
│   Create new animations for the selected target skeleton.    │
│                                                              │
│ [ Continue ]                                                 │
└──────────────────────────────────────────────────────────────┘
```

Primary intent: eliminate ambiguity between readiness and bake.

---

## Screen 11 — Mixed MotionSet Resolution

```text
┌──────────────────────────────────────────────────────────────┐
│ 1 clip does not match this target                            │
│                                                              │
│ Death remains on the source skeleton.                        │
│ This set cannot be exported as one Retargeted & Baked set.   │
│                                                              │
│ [ Fix Retarget ]                                             │
│ [ Exclude Death ]                                            │
│ [ Create Separate Set ]                                      │
│ [ Cancel ]                                                   │
└──────────────────────────────────────────────────────────────┘
```

Primary intent: prevent silent invalid output.

---

## Screen 12 — Export

```text
┌──────────────────────────────────────────────────────────────┐
│ EXPORT                                                       │
│                                                              │
│ Target                                                       │
│ ● Generic Files                                              │
│ ○ RetroStage Prepared Package                                │
│                                                              │
│ Include                                                      │
│ ☑ Model                                                      │
│ ☑ Textures                                                   │
│ ☑ Animations                                                 │
│ ☑ Motion Metadata                                            │
│ ☑ Recipe                                                     │
│ ☑ Provenance                                                 │
│ ☐ Preview Images                                             │
│                                                              │
│ Readiness                                                    │
│ ✓ Ready to export                                            │
│                                                              │
│                         [ Export Prepared Asset ]             │
└──────────────────────────────────────────────────────────────┘
```

Primary intent: one final action with clear contents/readiness.

---

## Screen Density Rule

Normal layout:

```text
Left rail     16–20%
Center        55–70%
Right panel   20–28%
Bottom rail   collapsed
```

These are design starting points, not canonical pixel constraints.

On narrower windows:

- collapse Library to icon/overlay,
- keep center surface,
- keep current Inspector,
- never force simultaneous dense left/right/bottom panels.
