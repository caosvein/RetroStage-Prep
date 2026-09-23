# RetroStage Prep — Processing IR, Translation Stage, and Operation Ordering Contract

**Document ID:** `18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT`  
**Role:** Transient processing representation, translation-stage ordering, operation preconditions/invalidations, and third-party model containment authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-23 (§§1-29 are unchanged from V9-FREEZE1,
including stage numbering and order; §30 was added by the V10 RSP-6/RSP-7
alignment candidate; identity finalized 2026-09-23 by final V10 promotion
preparation)  
**Source-set revision:** `RSP-SOURCES-V10-FREEZE1` (final accepted revision; predecessor `RSP-SOURCES-V9-FREEZE1`, current canonical authority until verified promotion of this revision completes)  
**State:** `ACTIVE PROCESSING-ARCHITECTURE AUTHORITY / IMPLEMENTATION NOT YET PHYSICAL`

---

## 1. Purpose

RetroStage Prep uses several specialized technologies:

- glTF-Transform,
- ufbx,
- meshoptimizer,
- MikkTSpace,
- Babylon.js,
- image/color libraries,
- future native/WASM processing.

Without a single processing contract, each library could become an accidental asset model and translation order could become implementation-defined.

This source prevents that.

---

## 2. Processing Model

RetroStage Prep distinguishes:

```text
SOURCE FORMAT MODEL
        ↓
ADAPTER NORMALIZATION
        ↓
RSP PROCESSING IR / SEMANTIC VIEW
        ↓
TRANSLATION STAGES
        ↓
PREPARED CANDIDATE
        ↓
OUTPUT VALIDATION
```

The Processing IR is transient.

It is not canonical project data.

---

## 3. Preferred Backbone

For GLB/glTF-oriented 3D processing, the preferred initial backbone is:

```text
GLB / glTF
    ↓
glTF-Transform Document
    +
RSP-owned semantic manifest/view
```

For FBX/OBJ:

```text
FBX / OBJ
    ↓
ufbx adapter
    ↓
normalized RSP semantic representation
    ↓
glTF-compatible processing path
```

This does **not** make glTF-Transform canonical Prep data.

It is an implementation backbone behind Prep-owned contracts.

---

## 4. Third-Party Object Containment

The following must remain transient/derived implementation objects:

- `Document` or node objects from glTF-Transform,
- ufbx structs,
- meshoptimizer buffers,
- native/WASM mesh objects,
- Babylon scene/mesh/material/skeleton objects,
- image-library temporary buffers.

Canonical records persist only Prep-owned IDs, recipes, semantics, provenance, diagnostics, and output identity.

---

## 5. Translation Stages

Every operation belongs to a defined stage.

Initial stage order:

```text
00 INGEST
10 NORMALIZE
20 ANALYZE
30 TOPOLOGY
40 GEOMETRY_ATTRIBUTES
50 APPEARANCE_TRANSFER
60 TEXTURE_SPATIAL
70 COLOR_PALETTE
80 MATERIAL_FINALIZATION
90 ANIMATION
100 CANDIDATE_VALIDATION
110 ENCODE_ASSEMBLE
120 FINAL_ARTIFACT_VALIDATION
130 PUBLISH_EXPORT
```

A stage may have no operation for a particular asset/profile.

Stage numbering exists to make ordering explicit and extensible.

---

## 6. Stage Responsibilities

### 00 — INGEST
- detect source format,
- resolve source resources,
- parse,
- structural validation.

### 10 — NORMALIZE
- units/axis/handedness,
- transform semantics,
- normalized channel roles,
- adapter-specific conversion.

Source 16 remains authoritative for semantics.

### 20 — ANALYZE
- geometry/material/texture/animation inventory,
- risk classification,
- asset-class hints,
- source metrics.

No destructive aesthetic change should occur here.

### 30 — TOPOLOGY
- prune/dedup where semantically safe,
- simplification,
- optional topology repair,
- optional explicit instance materialization.

### 40 — GEOMETRY_ATTRIBUTES
- normal/tangent handling,
- quantization,
- preservation-sensitive vertex attributes,
- post-topology attribute repair.

### 50 — APPEARANCE_TRANSFER
- future high-to-low texture/material transfer,
- rebake after UV/topology change,
- flattening where required.

Status: deferred until admitted.

### 60 — TEXTURE_SPATIAL
- resize,
- crop/pad where explicit,
- mask resampling/alignment needed by downstream masked operations,
- atlas spatial operations,
- mip/source-image preparation if product-owned.

### 70 — COLOR_PALETTE
- palette reduction,
- perceptual remapping,
- dithering,
- color-depth-oriented asset operations,
- bounded mask-modulated color/palette/dither operations.

### 80 — MATERIAL_FINALIZATION
- channel removal/remap,
- material consolidation,
- final prepared material representation.

### 90 — ANIMATION
- resampling/cadence,
- clip preparation,
- retarget-preparation metadata,
- loop/root-motion metadata candidates.

### 100 — CANDIDATE_VALIDATION
- preservation checks,
- output parse/structural validation,
- blocker evaluation,
- metrics.

### 110 — ENCODE_ASSEMBLE
- generic prepared-file encoding,
- package assembly,
- report/manifest assembly.

Encoding/compression is not allowed to redefine upstream aesthetic semantics.

### 120 — FINAL_ARTIFACT_VALIDATION
- reopen/reparse physical encoded outputs,
- validate package/manifest references,
- validate final hashes,
- validate required dependent resources.

### 130 — PUBLISH_EXPORT
- copy/move validated outputs to user-selected destination,
- report export success only after final validation.

---

## 7. Operation Contract

A translation operation should declare:

```text
operationType
stage
semanticClass
preconditions
inputs
outputs
invalidates
preserves
lossDimensions
determinismClass
implementationCapability
```

This is in addition to Source 10 recipe identity.

---

## 8. Preconditions

Examples:

```text
SimplifyMesh
requires:
- valid triangulated mesh
- supported preservation-sensitive attributes
```

```text
RegenerateTangents
requires:
- positions
- normals
- UV set
```

```text
PaletteReduceColorTexture
requires:
- texture role classified as color
```

If a precondition fails, the operation must:

- block,
- skip with explicit non-success state,
- or use an explicitly defined fallback.

Silent best-effort mutation is not accepted.

---

## 9. Invalidations

Operations must identify which downstream artifacts become stale.

Examples:

```text
SimplifyMesh
invalidates:
- tangents
- topology metrics
- some preview caches
```

```text
RegenerateUV
invalidates:
- appearance mapping
- existing texture bake alignment
```

```text
ResizeTexture
invalidates:
- palette result
- dither result
- encoded texture cache
```

Source 17 uses these invalidation relationships for cache safety.

---

## 10. Ordering Constraints

The creator-facing recipe may appear flexible, but the engine must reject semantically invalid ordering.

Examples:

Preferred:

```text
simplify
→ rebuild tangents
```

Not accepted as final ordering:

```text
rebuild tangents
→ simplify
```

unless a second tangent rebuild is resolved automatically and visibly.

Preferred when UVs change:

```text
UV change
→ appearance transfer/bake
→ resize
→ palette
→ dither
```

Do not allow UI drag/drop to create nonsensical stage order.

---

## 11. Recipe vs Execution Plan

Source 10 recipe is canonical authoring intent.

Execution is resolved as:

```text
Resolved Recipe
+
Asset Semantics
+
Capabilities
+
Stage Constraints
=
AssetTranslationPlan
```

The plan may insert required **non-aesthetic technical repair steps** such as:

- tangent regeneration,
- output revalidation.

Inserted steps must be visible in technical evidence and must not secretly add new aesthetic policy.

The planner must not consult changed/current profile defaults to alter already-resolved recipe intent.

---

## 12. Capability Resolution

A resolved recipe may request a semantic operation even when a concrete implementation is unavailable.

Example:

```text
request: preserve tangent-space material after simplification
```

Resolution may be:

- MikkTSpace implementation available → execute,
- implementation unavailable → block/alter plan according to explicit policy.

Profiles should depend on semantic capabilities, not third-party package names.

---

## 13. Native/WASM Boundary

Native/WASM algorithms operate behind typed processing interfaces.

They may not:

- mutate canonical project files,
- write arbitrary output locations,
- choose profile semantics,
- bypass operation preconditions,
- bypass output validation.

---

## 14. Babylon Boundary

Babylon.js consumes processing/output projections for preview.

Babylon does not own:

- processing-stage order,
- recipe semantics,
- preservation truth,
- prepared-output identity.

A Babylon visual result cannot authorize a candidate.

---

## 15. Texture Pipeline Ordering

Default semantic ordering for color textures is:

```text
decode/classify
→ spatial transformation
→ perceptual/color shaping
→ palette reduction
→ dither
→ encode
```

Profiles may alter optional steps but should not reorder them arbitrarily.

Data textures use separate role-aware paths.

---

## 16. Geometry Pipeline Ordering

Default candidate path:

```text
normalize
→ inspect/preserve classify
→ cleanup
→ simplify/topology
→ quantize
→ normals/tangents repair
→ validation
```

Exact simplification/quantization order may differ by algorithm, but the semantic result must preserve Source 16 invariants and declare invalidation behavior.

---

## 17. Animation Pipeline Ordering

Default candidate path:

```text
normalize skeleton/clip semantics
→ inspect
→ optional retarget preparation
→ cadence/resample
→ loop/root-motion/motion-role metadata
→ validation
```

The engine must distinguish metadata classification from destructive clip transformation.

---

## 18. Processing IR Versioning

If the Prep-owned semantic processing representation becomes persisted for debugging/export, it requires a separate versioned contract.

Default:

> Processing IR is transient and not a compatibility format.

Do not expose private IR as a public file format merely because it is convenient.

---

## 19. Extensibility

Future operations may add stages only when:

- ordering cannot be expressed safely in existing stages,
- invalidation relationships are documented,
- Source 18 is updated.

Avoid a free-form plugin DAG before core stage semantics are mature.

---

## 20. Execution Domains

Source 18's numbered stages govern only `BAKED_ASSET_OPERATION` execution.

Authoring resolution produces three separate domains:

```text
ResolvedRecipe
├── AssetTranslationPlan
├── PreviewPlan
└── DownstreamSuggestionSet
```

### AssetTranslationPlan
Contains baked asset operations and uses stages 00–130.

### PreviewPlan
Contains derived presentation configuration such as:

- low internal resolution preview,
- CRT visualization,
- runtime-style vertex-snap visualization,
- affine-style preview,
- comparison overlays.

It is executed by preview systems and does not mutate prepared asset data unless a separate baked operation explicitly exists.

### DownstreamSuggestionSet
Contains non-authoritative recommendations for downstream tools such as RetroStage Maker.

It is serialized only where export/handoff policy permits.

Preview or downstream items must not be forced into asset-processing stages merely to satisfy ordering.

---

## 21. Profile Resolution Boundary

Aesthetic profile composition is resolved **before** Source 18 execution planning.

Source 18 consumes the resolved recipe.

It owns:

- technical ordering,
- preconditions,
- invalidations,
- capability availability,
- required repair steps.

It does not own:

- choosing a different aesthetic profile,
- reapplying profile defaults,
- changing genre/art-direction intent.

---

## 22. Final Validation Boundary

There are two validation gates:

```text
100 CANDIDATE_VALIDATION
```

checks semantic/preservation correctness before final encoding.

```text
120 FINAL_ARTIFACT_VALIDATION
```

checks the physical file/package that will actually be delivered.

Both are required for export success.

---

## 23. Change Control

Changes to:

- processing backbone,
- stage order,
- operation-precondition model,
- invalidation model,
- transient/canonical boundary

require Source 18 alignment.

These are structural architecture decisions.


---

## 24. Masked Texture Operation Ordering

A mask is evaluated/resolved before the operation it modulates.

When mask and texture resolutions differ, deterministic alignment/resampling occurs before the masked operation.

Example:

```text
Texture decode
→ Mask resolve
→ Texture/mask spatial alignment
→ Masked color/palette operation
→ Dither
→ Encode
```

If the mask itself depends on geometry-derived baking, it must be produced in an earlier compatible stage such as appearance-transfer/bake before texture-local application.

## 25. Animation Retarget Execution

Retargeting may be planned as an explicit animation-stage operation.

Candidate semantic operation:

```text
RetargetBake
requires:
- source clip(s)
- source rest/reference pose
- source skeleton signature
- target skeleton/profile
- mapping/capability
```

It produces new prepared target-bound clip variants.

A retarget-preview operation belongs to `PreviewPlan`, not `AssetTranslationPlan`.

Babylon-specific `AnimationGroup` objects remain transient implementation objects.

## 26. Motion Manifest Projection

`MotionReadinessManifest` is produced from canonical Prep motion metadata after prepared clip validation.

It is not an animation-stage transform by itself.

It belongs to export/interchange metadata generation.


---

## 27. Motion Delivery Plan Resolution

Motion delivery mode affects execution planning.

### `SOURCE_SKELETON_PREPARED`
No retarget-bake operation is inserted.

Allowed animation-stage work may include:

- cadence resample,
- explicit clip trim/split where requested,
- non-destructive metadata organization,
- validation.

### `RETARGET_READY`
No target-bake operation is inserted by default.

The plan may compute/validate:

- mapping,
- rest-pose compatibility,
- retarget preview inputs,
- target compatibility diagnostics.

Retarget preview belongs to `PreviewPlan`.

### `BAKED_TO_TARGET`
An explicit `RetargetBake` operation is required.

The operation must bind:

- target skeleton/profile identity,
- mapping identity,
- rest-pose evidence,
- retarget options.

Output validation must confirm physical channels/targets match the declared target.

## 28. Semantic Role Resolution Is Not an Animation Transform

Classifying a clip as:

```text
Locomotion.Walk.Forward
```

does not modify animation keys.

It is canonical Prep motion metadata.

Heuristic suggestions remain separate from confirmed role assignments.

Role assignment alone must not invalidate expensive animation-derived cache unless the cached result semantically depends on that role.


---

## 29. MotionSet Homogeneity During Planning

Before export planning, selected clips must be partitioned by compatible delivery/physical target class.

The planner may not emit one MotionSet manifest that claims:

```text
deliveryMode = BAKED_TO_TARGET
target = TargetA
```

while any included physical clip still targets the source skeleton or another target.

Resolution options are:

- block,
- explicitly exclude incompatible clips,
- explicitly split into separate MotionSets.

Automatic splitting is permitted only when the resulting grouping is visible in the resolved export plan.

---

## 30. RSP-7 Prepared Texture Bake vs. Stage 50 Appearance Transfer (V10 clarification) (added by V10 RSP-6/RSP-7 alignment candidate)

This section clarifies an existing boundary; it does not renumber, reorder,
or add a stage. Stage order (§5) and every stage's responsibilities (§6)
are unchanged.

RSP-7's first-loop **prepared texture bake** (Source 05 PD-052; Source 08
§15; Source 11 §35) is implemented entirely within the existing stages:

```text
60 TEXTURE_SPATIAL   — resize/resample, mask alignment (§24)
70 COLOR_PALETTE     — palette reduction, dither, masked color/palette
                       operations (already includes "bounded
                       mask-modulated color/palette/dither operations",
                       §6)
80 MATERIAL_FINALIZATION — where role-aware (Source 16 §7) channel
                       finalization completes
```

None of RSP-7's first-loop candidate-ladder tiers (Source 11 §30), dark-
detail preservation (Source 11 §32), alpha/cutout safety (Source 11 §33),
or mask-driven local retroization (Source 11 §34) requires stage 50
`APPEARANCE_TRANSFER`. Stage 50 remains reserved for its existing purpose
— "future high-to-low texture/material transfer, rebake after UV/topology
change, flattening where required" (§6) — status `deferred until
admitted`, gated by Source 11 §26's promotion criterion, exactly as
already defined.

An operation belongs in stage 50, not stages 60–80, precisely when it
requires baking appearance onto a *different* UV/topology mapping than the
source's own (Source 08 §15's boundary). RSP-7's first loop, by
construction (Source 05 PD-052), never crosses that boundary. If a future
milestone promotes appearance-transfer bake out of deferred status, its
operations use stage 50 as already defined here — this candidate adds no
new stage for that eventuality.
