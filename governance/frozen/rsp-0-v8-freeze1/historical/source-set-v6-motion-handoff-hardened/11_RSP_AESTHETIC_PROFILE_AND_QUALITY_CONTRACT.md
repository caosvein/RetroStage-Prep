# RetroStage Prep — Aesthetic Profile and Quality Contract

**Document ID:** `11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT`  
**Role:** Profile semantics, PS1/early-PS2 translation policy, quality evidence, and golden-corpus authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V6-MOTION-HANDOFF-HARDENED-CANDIDATE`  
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
