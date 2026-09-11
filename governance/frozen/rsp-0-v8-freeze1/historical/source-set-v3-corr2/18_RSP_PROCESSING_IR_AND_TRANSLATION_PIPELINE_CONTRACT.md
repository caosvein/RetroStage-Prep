# RetroStage Prep — Processing IR, Translation Stage, and Operation Ordering Contract

**Document ID:** `18_RSP_PROCESSING_IR_AND_TRANSLATION_PIPELINE_CONTRACT`  
**Role:** Transient processing representation, translation-stage ordering, operation preconditions/invalidations, and third-party model containment authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V3-CORR2`  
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
100 OUTPUT_VALIDATION
110 ENCODE_EXPORT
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
- atlas spatial operations,
- mip/source-image preparation if product-owned.

### 70 — COLOR_PALETTE
- palette reduction,
- perceptual remapping,
- dithering,
- color-depth-oriented asset operations.

### 80 — MATERIAL_FINALIZATION
- channel removal/remap,
- material consolidation,
- final prepared material representation.

### 90 — ANIMATION
- resampling/cadence,
- clip preparation,
- retarget-preparation metadata,
- loop/root-motion metadata candidates.

### 100 — OUTPUT_VALIDATION
- preservation checks,
- output parse/structural validation,
- blocker evaluation,
- metrics.

### 110 — ENCODE_EXPORT
- generic prepared-file encoding,
- package assembly,
- report/manifest generation.

Encoding/compression is not allowed to redefine upstream aesthetic semantics.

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
Recipe
+
Profile
+
Asset Semantics
+
Capabilities
+
Stage Constraints
=
TranslationPlan
```

The plan may insert required technical repair steps such as:

- tangent regeneration,
- output revalidation.

Inserted steps must be visible in technical evidence and must not secretly add new aesthetic policy.

---

## 12. Capability Resolution

A profile may request a semantic operation even when a concrete implementation is unavailable.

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

## 20. Change Control

Changes to:

- processing backbone,
- stage order,
- operation-precondition model,
- invalidation model,
- transient/canonical boundary

require Source 18 alignment.

These are structural architecture decisions.
