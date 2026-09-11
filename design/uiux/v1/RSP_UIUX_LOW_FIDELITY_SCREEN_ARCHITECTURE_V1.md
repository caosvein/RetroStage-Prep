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
