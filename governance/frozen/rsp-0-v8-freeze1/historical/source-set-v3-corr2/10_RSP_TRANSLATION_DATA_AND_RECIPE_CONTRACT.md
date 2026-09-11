# RetroStage Prep — Translation Data and Recipe Contract

**Document ID:** `10_RSP_TRANSLATION_DATA_AND_RECIPE_CONTRACT`  
**Role:** Canonical Prep data, identity, recipe, variant, diagnostic, reproducibility, and migration semantics  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V3-CORR2`  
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
- `RecipeId`
- `RecipeOperationId`
- `VariantId`
- `ProfileId`
- `ProvenanceId`
- `OutputId`
- `DiagnosticId`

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

## 5. Recipe

A recipe is an ordered canonical translation intent.

Candidate shape:

```json
{
  "recipeId": "...",
  "schemaVersion": 1,
  "sourceId": "...",
  "profileRef": {
    "profileId": "brutalist-psx-raw",
    "profileVersion": 1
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
- alpha policy,
- encode.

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

A recipe should record the profile ID/version used to create it.

Profile updates must not silently rewrite old recipes.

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

Profiles and package formats require their own compatibility rules.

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

## 21. TranslationPlan

The canonical recipe is authoring intent.

Source 18 resolves a noncanonical `TranslationPlan` from:

```text
Recipe
+
Profile
+
Asset Semantics
+
Available Capabilities
+
Stage Constraints
```

Execution-plan ordering is not persisted as arbitrary UI order unless it is part of canonical recipe meaning.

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
