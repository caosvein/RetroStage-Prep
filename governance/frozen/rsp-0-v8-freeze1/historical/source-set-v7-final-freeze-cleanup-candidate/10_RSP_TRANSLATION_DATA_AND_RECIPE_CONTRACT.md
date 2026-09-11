# RetroStage Prep — Translation Data and Recipe Contract

**Document ID:** `10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT`  
**Role:** Canonical Prep data, identity, recipe, variant, diagnostic, reproducibility, and migration semantics  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
**State:** `ACTIVE SEMANTIC CONTRACT / SCHEMA SHAPES ARE CANDIDATE UNTIL IMPLEMENTED`

---

## 1. Canonical Data Principle

RetroStage Prep canonical data describes:

- what source was used,
- what the user intends to do,
- which profile/recipe applies,
- which outputs were adopted,
- what diagnostics/provenance exist.

It must not persist third-party runtime object graphs.

---

## 2. Candidate Root Model

Conceptual model:

```text
PrepProject
├── projectId
├── schemaVersion
├── sources[]
├── sourceResourceGraphs[]
├── sourceContentGraphs[]
├── recipes[]
├── variants[]
├── provenance[]
├── diagnostics[]
├── outputs[]
└── projectSettings
```

Exact JSON shape is implementation-owned by RSP-3 and requires source alignment when frozen.

---

## 3. IDs

Canonical IDs should be stable opaque IDs, not display names.

Candidate ID domains:

- `PrepProjectId`
- `SourceAssetId`
- `SourceResourceId`
- `SourceGraphId`
- `SourceContentId`
- `SourceContentGraphId`
- `RecipeId`
- `RecipeOperationId`
- `VariantId`
- `ProfileId`
- `ProvenanceId`
- `OutputId`
- `DiagnosticId`
- `TextureMaskId`
- `MotionSetId`
- `MotionClipId`
- `RetargetProfileId`

Filename and display name are not identity.

---

## 4. Source Identity and Resource Graph

A source may be a single self-contained file or a graph of dependent resources.

A `SourceAssetRecord` should be able to describe:

```text
sourceId
displayName
detectedFormat
rootResource
sourceGraphId
sourceGraphHash
originalPathReference
acquisition/provenance reference
inspection state
```

A `SourceResourceGraph` should be able to describe:

```text
root resource
resolved resource entries
per-resource content hashes
resource relationship/URI identity
embedded/data resources where relevant
missing/blocked resources
canonical graph hash
```

Example:

```text
chair.gltf
├── chair.bin       SHA-256(...)
├── albedo.png      SHA-256(...)
└── normal.png      SHA-256(...)
```

Changing `albedo.png` must be detectable even when `chair.gltf` bytes did not change.

The exact canonical graph-hash algorithm is implementation-owned by RSP-4 and must be deterministic/documented when frozen.

Path changes must not silently transform one source into another.

If content changes at the same path, the tool should detect identity drift and require an explicit reimport/relink decision.

Source 16 owns semantic normalization of resolved resources.

Source 17 owns physical source-storage modes.

---

## 4A. Source Container and Logical Content Graph

A `SourceAssetRecord` represents the source container/input identity.

The container may expose many logical content items.

Candidate content graph:

```text
SourceContentGraph
├── MeshContent[]
├── MaterialContent[]
├── TextureContent[]
├── NodeContent[]
├── SkinContent[]
├── SkeletonRelationship[]
├── AnimationClipContent[]
├── CameraContent[]
├── LightContent[]
└── Extension/MetadataContent[]
```

Examples:

```text
character.gltf
├── Body mesh
├── Hair mesh
├── 3 materials
├── 7 image/texture resources
├── 1 skin/skeleton relationship
└── 12 animation clips
```

and:

```text
room.glb
├── floor mesh
├── wall meshes
├── props
├── multiple materials
└── embedded textures
```

The system must not invent a rule that `one file = one mesh` or `one file = one animation`.

Recipes may target:

- the whole source container,
- a logical mesh/material/texture/animation item,
- or a governed group of content items.

A content selection must remain bound to the source resource-graph identity so source changes can invalidate stale targeting safely.

---

## 5. Recipe

A recipe is an ordered canonical translation intent.

Candidate shape:

```json
{
  "recipeId": "...",
  "schemaVersion": 1,
  "sourceId": "...",
  "profileComposition": {
    "hardwareConstraintRef": {
      "profileId": "rsp.constraint.ps1-inspired",
      "profileVersion": 1
    },
    "aestheticProfileRef": {
      "profileId": "rsp.aesthetic.brutalist-psx-raw",
      "profileVersion": 1
    },
    "genrePolicyRefs": []
  },
  "assetClass": "prop",
  "operations": []
}
```

Actual schema/version is not frozen until implementation.

---

## 6. Recipe Operation Contract

Each operation should identify:

- operation ID,
- operation type,
- stage,
- semantic class,
- parameters,
- enabled/disabled state,
- input/output expectations,
- deterministic/tolerance class,
- implementation/toolchain identity when needed,
- preconditions,
- invalidates,
- preserves,
- loss dimensions.

Semantic classes:

```text
BAKED_ASSET_OPERATION
PREVIEW_ONLY
DOWNSTREAM_SUGGESTION
```

An operation may not silently change class during migration.

---

## 6A. Texture Mask Descriptor

A texture operation may optionally reference a canonical mask descriptor.

Candidate shape:

```text
TextureMaskDescriptor
├── maskId
├── kind
├── sourceMaskRef?
│   ├── sourceAssetId
│   ├── sourceGraphHash
│   └── sourceContentId?
├── sourceChannel?
├── proceduralParameters?
├── transform/resamplePolicy
├── invert
└── strength
```

Initial mask kinds may include:

```text
IMPORTED_IMAGE
SOURCE_ALPHA
SOURCE_CHANNEL
LUMINANCE_RANGE
PROCEDURAL_GRADIENT
PROCEDURAL_NOISE
```

Future geometry-derived kinds such as curvature/AO/position masks require appearance-transfer/bake capability.

Imported/source-derived masks must use governed content identity.

For `IMPORTED_IMAGE`, the mask image is ingested/represented as source content and `sourceMaskRef` binds the recipe to its immutable source/resource-graph identity.

For `SOURCE_ALPHA`, `SOURCE_CHANNEL`, or similar source-derived masks, `sourceMaskRef` identifies the source texture/content whose channel is used.

A filesystem path or `maskId` alone is not sufficient reproducibility identity.

A mask descriptor is not a general image-editor layer.

A masked operation remains part of the recipe and is reproducible.

Mask-space/resolution conversion must be explicit/deterministic.


---

## 7. Operation Families

Candidate families:

### Geometry
- cleanup,
- prune,
- dedup,
- simplify,
- quantize attributes,
- regenerate tangents,
- optional UV/repair.

### Texture
- resize,
- palette reduce,
- dither,
- color/chroma/contrast shaping,
- alpha policy,
- optional masked modulation,
- encode.

Masked texture operations may use a `TextureMaskDescriptor` to localize operation strength.

### Material
- consolidate,
- reduce channels,
- simplify response,
- map source textures.

### Animation
- resample cadence,
- trim/split candidate,
- loop metadata,
- root-motion classification,
- skeleton map,
- motion-role metadata.

### Preview
- internal resolution,
- vertex-snap visualization,
- affine-style visualization,
- dither/display treatment,
- CRT visualization.

### Downstream suggestions
- runtime presentation recommendations,
- RetroStage import hints where future contract permits.

---

## 8. Profiles vs Recipes

A profile is not the persisted final recipe.

Preferred model:

```text
Profile + Asset Class + User Overrides
                ↓
          Resolved Recipe
```

This makes a recipe reproducible even if the profile later changes.

A recipe should record the complete profile-composition references used to create it.

The effective aesthetic operations/parameters are resolved into the recipe at authoring time.

Profile updates must not silently rewrite old recipes.

---

## 8A. Canonical Profile Composition

Canonical authoring distinguishes:

```text
HardwareConstraintRef? 
+
AestheticProfileRef
+
GenrePolicyRefs[]
+
AssetClass
+
UserOverrides
=
Resolved Recipe
```

`AestheticProfileRef` is the primary visual-style reference.

Hardware constraint may be omitted for styles that do not claim a hardware-inspired constraint family.

Genre policies may be empty or multiple only where their composition rules are compatible.

Machine IDs are product-specific and namespaced, for example:

```text
rsp.constraint.ps1-inspired
rsp.aesthetic.brutalist-psx-raw
rsp.genre.survival-horror
```

A creator-facing preset such as `PS1 Survival Horror` may populate a compatible combination of these layers.

After resolution, execution must not consult changed profile defaults as a second aesthetic authority.

---

## 9. Variant

A variant binds:

- source,
- recipe,
- output state,
- diagnostics,
- preview state,
- metrics.

Example:

```text
HospitalBed
├── Original
├── Brutalist PSX Raw
└── Clean Early-PS2 Atmospheric
```

Multiple variants may coexist.

Creating a new profile variant does not mutate another variant.

---

## 10. Prepared Output Manifest

A prepared output should be able to record:

- output ID,
- source graph hash,
- recipe hash,
- toolchain identity,
- output file list,
- output hashes,
- metrics,
- validation result,
- generated timestamp,
- warning summary.

Generated timestamp is evidence, not logical identity.

---

## 11. Reproducibility

Three levels are distinguished:

### Logical reproducibility
Same source/recipe results in semantically equivalent output.

### Metric reproducibility
Important metrics remain within defined tolerance.

### Bitwise reproducibility
Output bytes are identical.

Do not promise bitwise reproducibility unless the complete processing path proves it.

---

## 12. Toolchain Identity

A recipe/output may need to record versions for algorithms whose behavior affects output.

Examples:

- Prep version,
- translation engine version,
- glTF-Transform version,
- meshoptimizer version,
- relevant WASM/native version.

Do not overstuff every recipe with irrelevant dependency metadata; use a toolchain manifest reference where appropriate.

---

## 13. Diagnostics

Diagnostics should have:

```text
id
severity
category
source/variant scope
machine code
creator-facing message
technical detail
suggested action
blocking state
```

Suggested severity:

- INFO,
- WARNING,
- ERROR,
- BLOCKER.

A warning does not silently block export unless policy says so.

---

## 14. Asset Class

Profiles may resolve differently by asset class.

Candidate classes:

- environment,
- prop,
- hero-prop,
- character,
- creature,
- weapon,
- effect-mesh,
- sprite,
- texture,
- animation,
- audio.

Exact taxonomy is open until profile work proves what is useful.

---

## 15. Source Preservation

A recipe may reference source content but must not overwrite it.

If a user explicitly chooses to replace a source file with an exported result, that must be a separate explicit filesystem action, not ordinary translation behavior.

---

## 16. Migration

Persisted Prep project schemas require:

- `schemaVersion`,
- explicit migrations,
- round-trip tests,
- failure-safe backup/recovery.

A migration must not reinterpret aesthetic meaning without versioning.

Profile/constraint/genre-policy definitions and package formats require their own compatibility rules.

---

## 17. External File Changes

When source files change outside Prep:

- detect change,
- compare source identity/hash,
- mark affected variants stale,
- do not silently regenerate and adopt without policy/user intent.

Rebuild automation may be added later, but canonical adoption remains explicit.

---

## 18. No RetroStage Canonical Leakage

Recipes may contain future downstream hints, but they must not persist RetroStage Maker canonical IDs unless a future explicit interchange contract defines a safe external-reference field.

Prep cannot pre-authorize a RetroStage canonical asset.


---

## 19. Cache and Adopted Output Boundary

Canonical records may reference:

- source identity,
- adopted output identity,
- durable evidence.

They must not require:

- private cache keys,
- worker scratch paths,
- transient Babylon/native object identity.

Source 17 defines lifecycle.

## 20. Preservation Accountability

Inspection/variant/output records should be able to account for Source 16 preservation-sensitive features.

A translation may not become `READY` if required source features were silently lost.


---

## 20A. Motion Set and Motion Readiness Manifest

A source container may expose multiple animation clips targeting a shared skeleton/node hierarchy.

Prep may organize those clips into a `MotionSetRecord`.

Candidate semantics:

```text
MotionSetRecord
├── motionSetId
├── sourceContainerId
├── deliveryMode
├── skeletonSignature
├── restPoseSignature
├── clips[]
├── retargetProfileRef?
└── targetSkeletonSignature?
```

Each clip may record:

```text
MotionClipRecord
├── motionClipId
├── sourceContentId
├── displayName
├── suggestedSemanticRole?
├── confirmedSemanticRole?
├── roleAssignmentOrigin?
├── roleConfidence?
├── locomotionGroup?
├── locomotionDirection?
├── loopPolicy
├── rootMotionClassification
├── sourceCadence
├── preparedCadence
├── targetSkeletonSignature?
├── retargetState
└── diagnostics[]
```

### MotionSet homogeneity

`deliveryMode` is set-level.

A single exported `MotionSetRecord` must use one coherent physical skeleton-target class.

Rules:

```text
SOURCE_SKELETON_PREPARED
→ all exported clip channels target the compatible source/prepared source hierarchy

RETARGET_READY
→ exported physical clips remain in the declared non-baked source-skeleton target class unless a separately defined format explicitly says otherwise

BAKED_TO_TARGET
→ all exported clip channels target the same declared target skeleton/profile class
```

A MotionSet must not contain a mixture of source-skeleton and target-baked clips under one set-level `deliveryMode`.

If selected clips differ, they must be split into separate MotionSet records/exports or the export must be blocked.

### Motion delivery mode

Candidate canonical values:

```text
SOURCE_SKELETON_PREPARED
RETARGET_READY
BAKED_TO_TARGET
```

`deliveryMode` describes the prepared output contract.

It is separate from `retargetState`, which describes what preparation/preview/bake work has occurred during authoring.

Examples:

```text
deliveryMode = SOURCE_SKELETON_PREPARED
retargetState = NONE
```

```text
deliveryMode = RETARGET_READY
retargetState = PREVIEWED
```

```text
deliveryMode = BAKED_TO_TARGET
retargetState = BAKED_TO_TARGET
```

A `RETARGET_READY` output may carry a target profile/mapping without rewriting animation tracks to that target.

Candidate retarget states:

```text
NONE
READY_METADATA
PREVIEWED
BAKED_TO_TARGET
```

A `MotionReadinessManifest` is an export/interchange projection of this Prep metadata.

It does not define RetroStage Maker gameplay state-machine behavior.

### Motion role assignment semantics

Prep separates source naming from semantic assignment.

Candidate assignment origins:

```text
CREATOR_CONFIRMED
TRUSTED_IMPORTED_METADATA
DETERMINISTIC_RULE
HEURISTIC_SUGGESTION
```

`roleConfidence` is optional supporting evidence and must not replace assignment origin.

Only creator-confirmed/trusted policies may be treated as high-confidence handoff metadata according to the future RSM bridge contract.

A heuristic suggestion remains reviewable and non-gameplay-authoritative.

### glTF/GLB relationship

glTF/GLB may contain many animation entries.

Prep should preserve self-contained clip boundaries and stable logical clip identity where possible.

Locomotion/loop/root-motion/retarget semantics must not depend on filenames alone because glTF itself does not define runtime loop/state-machine behavior.

### Clean motion readiness

A prepared motion set should be able to report:

- clip target-channel validity,
- invalid/NaN key diagnostics,
- monotonic key-time validity,
- empty/no-op clip diagnostics,
- duplicate display-name diagnostics,
- intended-loop seam diagnostics,
- skeleton/rest-pose signature,
- root-motion classification,
- cadence identity.

Not every diagnostic is a blocker; policy decides severity.

### Retarget profile

A `RetargetProfile` may record:

- source skeleton signature,
- target skeleton signature/profile ID,
- node/bone name mapping,
- reference/rest-pose corrections,
- root node,
- optional ground-reference node,
- vertical-axis policy,
- retarget options,
- diagnostics/toolchain identity.

A retargeted/baked clip is a new prepared variant and must not overwrite the source clip.


---

## 21. AssetTranslationPlan

The canonical **resolved recipe** is frozen authoring intent.

Source 18 resolves a noncanonical `AssetTranslationPlan` from:

```text
Resolved Recipe
+
Asset Semantics
+
Available Capabilities
+
Stage Constraints
```

Execution planning may insert required technical repair steps but may not introduce new profile-driven aesthetic intent.

Preview configuration and downstream suggestions are resolved separately and are not part of `AssetTranslationPlan` stage execution.

## 22. TranslationReceipt

A RetroStage-targeted export may produce a versioned TranslationReceipt containing:

- source graph identity,
- recipe/profile identity,
- output hashes,
- baked aesthetic dimensions,
- preview-only dimensions,
- downstream suggestions,
- preservation summary.

The receipt is interchange evidence, not canonical RetroStage Maker data.

Source 19 owns semantics.
