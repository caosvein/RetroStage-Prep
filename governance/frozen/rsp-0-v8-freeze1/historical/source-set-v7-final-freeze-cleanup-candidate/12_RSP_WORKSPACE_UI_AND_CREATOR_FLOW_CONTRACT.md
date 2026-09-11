# RetroStage Prep — Workspace UI and Creator Flow Contract

**Document ID:** `12_RSP_WORKSPACE_UI_AND_CREATOR_FLOW_CONTRACT`  
**Role:** Creator mental model, workspace structure, interaction invariants, and context-sensitive surface authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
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
