# RetroStage Prep — Aesthetic Profile and Quality Contract

**Document ID:** `11_RSP_AESTHETIC_PROFILE_AND_QUALITY_CONTRACT`  
**Role:** Profile semantics, PS1/early-PS2 translation policy, quality evidence, and golden-corpus authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-23 (§§1-29 are unchanged from V9-FREEZE1; §§30-35B
and a short evidence cross-reference appended to §26 were added by the V10
RSP-6/RSP-7 alignment candidate; identity finalized 2026-09-23 by final V10
promotion preparation)  
**Source-set revision:** `RSP-SOURCES-V10-FREEZE1` (final accepted revision; predecessor `RSP-SOURCES-V9-FREEZE1`, current canonical authority until verified promotion of this revision completes)  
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

> **V10 evidence note (added by the RSP-6/RSP-7 alignment candidate):** this
> promotion criterion is unchanged. RSP-15 research reviewed for RSP-6/RSP-7
> alignment (BakeForge, PolyBake, Fornos, BakerBoy, BNAO, VertexColorBaker —
> Source 09 §4A) is recorded as future architecture/failure-mode reference
> only; it supplies no golden-corpus evidence and does not itself move this
> criterion toward promotion (Source 05 PD-053).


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

*(V10 note: §34 below extends this section with RSP-7-specific mask-driven local retroization; this section's own content is unchanged.)*

---

## 30. Candidate Ladders (RSP-6 / RSP-7) (added by V10 RSP-6/RSP-7 alignment candidate)

RSP-6 (static geometry translation) and RSP-7 (texture/color translation)
each express their translation strength as a small, deterministic, named
**candidate ladder** rather than one fixed behavior (Source 05 PD-051).

Illustrative tier names — not yet numerically frozen (see Source 05
OD-040):

- RSP-6 geometry: `Conservative` / `Balanced` / `Aggressive` simplification
  candidates,
- RSP-7 resolution: `High Information` / `Balanced` / `Low Information`
  candidates,
- RSP-7 palette: `Natural` / `Restricted` / `Harsh` candidates.

A candidate ladder is a **translation primitive**, produced deterministically
from a resolved recipe. It is not itself a creator-facing aesthetic-profile
identity, and it is not a second policy system alongside profiles — a
resolved Aesthetic Profile (§20) selects and parameterizes ladder tiers; it
does not bypass them. This section does not authorize RSP-6 or RSP-7
implementation.

### Relationship to profiles

```text
Aesthetic Profile (§20)
  selects/parameterizes →
Candidate Ladder Tier (this section)
  produces →
Concrete Geometry/Texture Candidate
```

A profile may map to different ladder tiers per asset class (§5) — for
example, `Brutalist PSX Raw` selecting `Aggressive` geometry for background
props but `Balanced` for hero props with preservation regions (§23).

### Evidence requirement

Each ladder tier must be evaluable against the golden corpus (§12) and must
produce diagnostics (§31 for geometry, §35B for texture) sufficient to
justify its position in the ladder. A tier that cannot be distinguished from
its neighbors by evidence should not exist.

---

## 31. Silhouette, Thin-Part & UV/Material-Boundary Preservation Evidence (RSP-6) (added by V10 RSP-6/RSP-7 alignment candidate)

RSP-6 geometry candidate ladders (§30) must treat the following as explicit,
measured preservation constraints — not incidental side effects of a single
simplification ratio:

- **Silhouette deviation** — the translated mesh's outline, viewed from
  governed reference angles/distances (§24), must stay within a
  candidate-ladder-tier-specific tolerance of the source silhouette,
- **Thin-part risk** — geometrically thin features (blades, rails, wire-like
  props, similar) must be flagged when a candidate risks collapsing or
  puncturing them, rather than silently simplified away,
- **UV-seam / material-boundary risk** — decimation must be aware of UV
  seams and material-assignment boundaries and must flag or avoid
  edge collapses that would visibly damage them.

### Meshoptimizer-first posture

Per Source 05 PD-057, this evidence model is built first against
meshoptimizer's own existing attribute-aware/border-protection/priority/
permissive-fallback capability (Source 09 §4A.2). Research repositories
reviewed for seam-aware or attribute-aware alternatives (`SeamAwareDecimater`,
`UnityMeshSimplifier`, `Mesh-processing-library`) and for certified error
metrics (`Hausdorff`) are recorded as future evaluation references; none is
admitted by this candidate.

### Diagnostics

Candidate evaluation (§11) should be able to report, per candidate-ladder
tier: silhouette-deviation measure, count/location of flagged thin parts,
count/location of flagged seam/boundary risks, and (where feasible) an
offline geometric error measure. These diagnostics feed the information
budget model (§21) and the golden-corpus proof (§12).

### Explicit exclusions (unchanged deferrals)

UV atlas regeneration, boolean/CSG topology repair, skinned/deforming-mesh
production simplification, and high→low appearance-transfer bake (§35, §26)
are not part of this preservation-evidence model; they remain Source 05
PD-052/TD-012/TD-013-governed deferred scope.

---

## 32. Dark-Detail Preservation (RSP-7) (added by V10 RSP-6/RSP-7 alignment candidate)

Aggressive palette reduction and dithering (§7) can silently collapse
shadow-region detail into flat black before a translated texture is judged
against its lighter midtones. RSP-7 candidate ladders must treat dark-detail
preservation as a distinct, diagnosable concern:

- a texture-role-aware (§35A) diagnostic should be able to report
  shadow-region detail loss separately from overall perceptual color error,
- at least one candidate-ladder tier per texture-resolution/palette family
  should bias toward preserving dark-region separation rather than
  optimizing only for overall perceptual difference,
- this is a diagnostic/candidate-selection concern, not a new dependency —
  it is evaluated against the existing Color.js/UPNG.js/Pica candidate set
  (Source 05 TD-005/TD-007/TD-008).

This extends §7's existing "dark-tone separation" evaluation criterion into
an explicit, per-candidate, measurable property rather than a general
review note.

---

## 33. Alpha / Cutout Safety (RSP-7) (added by V10 RSP-6/RSP-7 alignment candidate)

Alpha-channel and cutout (alpha-tested) textures require classification
before palette/dither/resample operations are applied, so that translation
does not silently introduce edge artifacts, premultiplication errors, or
cutout-boundary noise:

- textures must be classified by alpha role (opaque / straight-alpha /
  premultiplied-alpha / cutout-threshold) before resample or palette
  operations are chosen,
- resample and dither candidates must have an alpha-safe mode that avoids
  introducing new semi-transparent fringe pixels around a cutout boundary
  unless the target profile explicitly calls for a softened edge,
- palette/quantization candidates must treat alpha as a first-class channel
  input (consistent with `image-q`'s alpha-aware CIEDE2000 approach, Source
  09 §4A.2 — reviewed as research only; not admitted here),
- this reuses, and does not duplicate, Source 16 §8's existing alpha
  semantics authority; this section adds the RSP-7 candidate-ladder-facing
  safety requirement built on that existing semantics.

---

## 34. Mask-Driven Local Retroization (RSP-7) (added by V10 RSP-6/RSP-7 alignment candidate; extends §29)

RSP-7's first loop includes at least one deterministic, mask-driven local
retroization capability, built on §29's existing bounded masked-texture-bake
direction and Source 05 PD-038's mask-family list — not a new masking
system:

- masked operations (local dither-strength variation, local palette
  compression, local desaturation/grime, focal-region preservation) apply
  within the prepared-texture-bake pipeline (§35),
- masks remain limited to the families PD-038 already adopted: imported
  grayscale/image masks, source alpha/channel masks, luminance/value-range
  masks, deterministic procedural 2D masks, and texture-space
  gradients/noise,
- geometry-derived masks (curvature/AO/position bakes) remain gated by
  appearance-transfer/baking capability (§18, §26) and are not part of this
  candidate's RSP-7 direction,
- mask authoring UX beyond import/procedural generation remains Source 05
  OD-036, unresolved by this candidate.

`RodZill4/material-maker` (Source 09 §4A.2) is recorded as procedural-
mask-UX research only; no code or architecture from it is adopted.

---

## 35. Prepared Texture Bake — Definition and Scope (RSP-7) (added by V10 RSP-6/RSP-7 alignment candidate)

A **prepared texture bake** is the deterministic application of resize/
resample, mask alignment (§34), palette/quantization, dithering, and
alpha-safe finalization (§33) to a texture's *own existing* UV/topology
mapping. This is RSP-7's first-loop output (Source 08 §15; Source 18 §30).

It is categorically distinct from an **appearance-transfer bake**
(high→low or otherwise cross-topology appearance baking, §18/§26 above),
which is required only when topology/UV changes make the source mapping
unusable. Appearance-transfer bake remains RSP-15-owned,
`DEFERRED / EXPLICITLY TRACKED`, gated by §26's promotion criterion.

Any RSP-7 operation is prepared-texture-bake scope only while it preserves
the source's own UV/topology mapping. An operation that would require
re-baking onto a different mapping is out of RSP-7's first-loop scope by
definition, regardless of implementation technique.

## 35A. Texture Role-Aware Processing (RSP-7) (added by V10 RSP-6/RSP-7 alignment candidate)

Texture-role-aware processing — distinguishing color-managed texture roles
(BaseColor, Emissive) from non-color/linear data roles (Normal, Metallic,
Roughness, Occlusion) — is **core correctness** for RSP-7's prepared texture
bake (§35), not optional polish.

This section does not define the channel semantics themselves: Source 16
§7 already owns that authority and is unchanged by this candidate. This
section states, at the quality-contract level, that every RSP-7 resample/
palette/dither/dark-detail (§32)/alpha-safety (§33) candidate must branch on
Source 16 §7's existing role classification rather than applying one
uniform color-space treatment to every texture. A candidate-ladder tier
that ignores texture role is not a valid RSP-7 candidate.

## 35B. Texel-Density Diagnostics (RSP-7) (added by V10 RSP-6/RSP-7 alignment candidate)

RSP-7 candidate evaluation (§11) should include texel-density diagnostics
— the relationship between a texture's resolution and the UV area it
covers on the translated mesh — as an information-budget input (§21)
alongside asset class, scale, screen relevance, silhouette importance, and
material complexity.

Texel-density diagnostics are read-only evidence for candidate-ladder
selection (§30) and golden-corpus review (§12); this section does not
introduce a texel-density *enforcement* mechanism, a UV-repacking
capability, or any dependency (research reviewed: `Pixel-Unwrapper`,
`Blender-Texel-Density-Checker`, `pixer` — Source 09 §4A.2; the latter two
are GPL-licensed and excluded from code reuse regardless). Exact target
density values are not frozen by this candidate (Source 05 OD-040).
