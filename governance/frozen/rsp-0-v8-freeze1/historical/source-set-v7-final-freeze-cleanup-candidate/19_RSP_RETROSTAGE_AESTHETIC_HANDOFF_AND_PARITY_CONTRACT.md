# RetroStage Prep — RetroStage Maker Aesthetic Handoff, Translation Receipt, and Parity Contract

**Document ID:** `19_RSP_RETROSTAGE_AESTHETIC_HANDOFF_AND_PARITY_CONTRACT`  
**Role:** Cross-product aesthetic ownership, double-processing prevention, prepared translation receipt, import-mode semantics, and profile-parity authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
**State:** `ACTIVE CROSS-PRODUCT CONTRACT DIRECTION / RETROSTAGE IMPLEMENTATION NOT YET AUTHORIZED`

---

## 1. Purpose

RetroStage Prep and RetroStage Maker may both provide asset-level retro-oriented transformations.

This is intentional:

- Prep must remain useful independently,
- RetroStage Maker must remain self-contained.

Without an explicit handoff contract, the same asset may be degraded twice or identically named profiles may drift semantically.

This source prevents that.

---

## 2. Core Rule

Prep and RetroStage Maker may share aesthetic vocabulary.

They do not automatically share canonical profile identity.

Example:

```text
rsp.aesthetic.brutalist-psx-raw@1
```

is a Prep asset-translation profile.

A future RetroStage profile may be conceptually related but remains a different authority, for example:

```text
rsm.presentation.brutalist-psx-raw@3
```

Exact RetroStage identifiers are illustrative until RetroStage Maker itself adopts them.

---

## 3. Ownership Split

### RetroStage Prep may own
- source normalization,
- prepared mesh simplification,
- prepared texture reduction,
- palette/dither baked into textures,
- material de-polish/flattening candidates,
- animation cadence preparation,
- translation recipe/receipt,
- prepared asset variants.

### RetroStage Maker owns
- canonical import,
- canonical asset identity,
- runtime/cooked derivatives,
- scene lighting,
- fog/atmosphere,
- camera,
- runtime raster character,
- internal resolution,
- runtime dithering,
- runtime vertex jitter,
- runtime affine-style presentation,
- game/runtime temporal behavior,
- final game export.

Where RSM also offers asset-level simplification/texture processing, it remains its own independent import/cooking capability.

---

## 4. Double-Processing Hazard

Forbidden implicit behavior:

```text
Prep asset already simplified/dithered
        ↓
RSM silently applies equivalent aggressive retroization again
        ↓
over-degraded result
```

The handoff must make previous baked translation visible.

---

## 5. Translation Receipt

A prepared export intended for RetroStage should be capable of carrying a non-authoritative `TranslationReceipt`.

Candidate semantic fields:

```text
receiptVersion
prepProductVersion
sourceGraphHash
recipeHash
profileId
profileVersion
assetClass
bakedDimensions
previewOnlyDimensions
downstreamSuggestions
outputHashes
preservationSummary
```

Exact schema is frozen later by Source 13/RSP-30.

---

## 6. Baked Dimension Ledger

The receipt should classify aesthetic dimensions independently.

Candidate dimensions:

```text
GEOMETRY_CHARACTER
TEXTURE_SPATIAL_CHARACTER
COLOR_PALETTE_CHARACTER
MATERIAL_CHARACTER
ANIMATION_CADENCE
APPEARANCE_TRANSFER
RASTER_CHARACTER
LIGHTING_CHARACTER
ATMOSPHERE
CAMERA_CHARACTER
RUNTIME_TEMPORAL_CHARACTER
```

Candidate states:

```text
NONE
PARTIAL
BAKED
PREVIEW_ONLY
SUGGESTED_DOWNSTREAM
```

Example:

```text
GEOMETRY_CHARACTER      BAKED
TEXTURE_SPATIAL_CHARACTER BAKED
COLOR_PALETTE_CHARACTER BAKED
MATERIAL_CHARACTER      PARTIAL
ANIMATION_CADENCE       NONE
RASTER_CHARACTER        PREVIEW_ONLY
LIGHTING_CHARACTER      SUGGESTED_DOWNSTREAM
ATMOSPHERE              SUGGESTED_DOWNSTREAM
```

This is more useful than one boolean `alreadyRetro`.

---

## 7. Receipt Is Evidence, Not Authority

RetroStage Maker may:

- trust selected fields after validation,
- ignore them,
- remap them,
- warn on mismatch.

Prep cannot force RetroStage Maker to preserve a prepared asset unchanged.

RSM remains final downstream authority.

---

## 8. Future RetroStage Import Modes

A future RetroStage import UI may offer modes such as:

```text
Preserve Prepared Appearance
Apply Additional RetroStage Processing
Import as Generic Source
```

Exact modes/labels belong to RetroStage Maker and are not frozen here.

The cross-product contract requires only that prior baked processing can be detected and reviewed.

---

## 9. Preserve Prepared Appearance

Conceptually:

- avoid reapplying equivalent aggressive asset-level transformations,
- retain prepared visual intent where compatible,
- still perform RSM validation/canonical import/cooking.

This mode does not bypass RSM correctness or runtime requirements.

---

## 10. Additional RetroStage Processing

A creator may deliberately choose to apply more processing.

Examples:

- further texture reduction,
- project-specific cooking,
- project-specific derivative generation.

This must be explicit, especially when it compounds Prep's baked decisions.

---

## 11. Generic Source Import

A creator may treat Prep output as an ordinary source asset.

In that mode, the translation receipt may be informational only.

This preserves RSM independence.

---

## 12. Profile Parity

Prep and RSM profile families may be visually related.

Parity does not mean parameter identity.

Preferred relationship:

```text
shared aesthetic family language
+
product-specific profile identities
+
explicit compatibility/parity metadata
```

A future parity mapping may say:

```text
Prep:
rsp.aesthetic.clean-early-ps2-atmospheric@2

recommended RSM family:
clean-early-ps2-atmospheric
```

without claiming the profiles are the same object.

---

## 13. No Cross-Product Semantic Drift by Name

If both products use a display name such as:

`Brutalist PSX Raw`

documentation must distinguish:

- Prep asset translation,
- RSM presentation/runtime profile.

Display-name equality must not be used as machine identity.

---

## 14. Prepared Asset Quality Requirement

A Prep-exported asset should be visually useful before RSM applies runtime presentation.

RSM is not expected to “rescue” an unattractive prepared asset solely through shaders/fog.

Target:

```text
Prep
→ visually coherent prepared asset

RSM
→ scene/runtime completion and amplification
```

---

## 15. Runtime-Only Effects

These should generally remain non-baked or downstream-suggested unless a future contract explicitly changes ownership:

- internal render resolution,
- runtime vertex jitter,
- runtime affine-style projection/UV character,
- camera behavior,
- scene fog,
- scene lighting,
- runtime output dithering,
- CRT/display simulation.

Prep may preview them.

---

## 16. Asset-Level Effects

These may legitimately be baked by Prep:

- mesh simplification,
- geometry quantization,
- texture resolution reduction,
- palette/color remap,
- texture-space dithering,
- material simplification,
- animation resampling,
- appearance transfer/bake.

Whether a dimension is actually baked is recorded in the receipt.

---

## 17. Import Validation

A future RSM reader should validate:

- receipt schema/version,
- output hashes,
- package hashes,
- declared files,
- preservation evidence,
- supported aesthetic dimensions.

Receipt mismatch must not silently authorize canonical import.

---

## 18. Forward Compatibility

The receipt/package must be versioned independently from:

- Prep project schema,
- RSM canonical asset schema,
- profile version.

Old prepared packages may remain importable even if newer profile versions exist.

---

## 19. Cross-Product Testing

Before a bridge is considered mature, maintain golden handoff cases:

- raw generic GLB → RSM,
- Prep PS1 asset → RSM preserve mode,
- Prep early-PS2 asset → RSM preserve mode,
- deliberately additional RSM processing,
- unsupported/old receipt,
- mismatched hashes,
- partial aesthetic dimension ledger.

---

## 20. No Circular Dependency

Prep core may not import RetroStage Maker canonical/runtime code.

RetroStage Maker may not require Prep libraries to import generic source assets.

Shared schemas, if later extracted, must be deliberately versioned interchange contracts rather than hidden code-sharing.

---

## 21. Change Control

Changes to:

- double-processing prevention,
- receipt semantic dimensions,
- profile identity separation,
- Prep/RSM aesthetic ownership,
- import-mode assumptions

require Source 19 alignment and, once RSM implementation begins, matching RetroStage Maker source alignment.


---

## 22. Receipt Profile Composition

A TranslationReceipt should identify the resolved Prep composition without pretending it is a RetroStage profile.

Candidate references include:

- hardware constraint ID/version,
- aesthetic profile ID/version,
- genre/art-direction policy IDs/versions,
- resolved recipe hash.

The recipe hash remains the frozen transformation-intent evidence.

Downstream tooling must not reconstruct baked operations from current profile defaults when the receipt already identifies the resolved recipe/output.


---

## 23. Animation and Motion Handoff

Prep may deliver animation content in a form that reduces RSM import ambiguity.

A future rich handoff may include:

```text
prepared GLB/glTF animation content
+
MotionReadinessManifest
+
RetargetProfile reference/evidence
+
TranslationReceipt
```

This may communicate:

- clip identity,
- motion-role candidates,
- locomotion grouping,
- loop policy,
- root-motion classification,
- cadence,
- source/target skeleton signatures,
- retarget state.

RSM remains authority for mapping these candidates into canonical animation assets and gameplay animator/locomotion state.

## 24. Retarget-Baked Handoff

If Prep exports clips already retargeted to a declared RSM-compatible target skeleton profile:

- the target profile identity/version must be explicit,
- RSM must validate compatibility,
- RSM may still reject/remap/reimport,
- RSM must not assume arbitrary target-bound animations are canonical merely because Prep baked them.

This path can substantially reduce creator-side bone mapping and rest-pose cleanup, while preserving RSM authority.

## 25. Source-Skeleton Handoff

Prep must also retain a non-retargeted path where the original skeleton/animations are prepared but not baked to a target.

This protects interoperability and avoids making Prep dependent on a single RSM skeleton standard.


---

## 26. Three-Level Motion Handoff

RetroStage-oriented motion handoff distinguishes three levels.

### Level A — Source Skeleton Prepared

```text
Prepared GLB/glTF
+
clean clips
+
MotionReadinessManifest
+
source skeleton/rest-pose identity
```

RSM receives organized, validated motion but performs any required canonical retarget/import work.

### Level B — Retarget Ready

```text
Level A
+
target profile/signature
+
bone mapping
+
rest/reference-pose compatibility
+
retarget diagnostics
+
optional preview evidence
```

RSM receives enough preparation evidence to reduce bone-mapping/rest-pose setup.

Physical clips are not assumed target-baked.

### Level C — Baked to Versioned Target

```text
retarget-baked GLB/glTF
+
MotionReadinessManifest
+
RetargetProfile evidence
+
TranslationReceipt
```

This is the strongest low-friction handoff.

It is only a first-class RetroStage-specific path when RSM publishes/adopts a compatible versioned target-skeleton/interchange profile.

RSM still validates and creates canonical RSM animation assets.

## 27. Vendor Independence

Prep may ingest animation from different creators/tools/libraries.

Examples may have incompatible naming conventions.

The handoff contract therefore depends on:

- stable Prep motion IDs,
- explicit semantic roles,
- skeleton signatures,
- mapping/profile evidence,

not vendor filenames.

Vendor/source provenance remains available for audit and creator understanding.

## 28. Creator Confirmation Boundary

Where semantic roles are heuristically suggested, RSM handoff must preserve their assignment status.

A future RSM bridge may decide to:

- accept creator-confirmed roles automatically as import suggestions,
- request confirmation for heuristic suggestions,
- ignore unsupported role categories.

Prep does not silently convert uncertain classification into gameplay configuration.


---

## 29. MotionSet Homogeneity in Handoff

RSM-facing motion metadata must not imply one target identity for physically mixed skeleton-target animation tracks.

One handed-off MotionSet therefore represents one coherent delivery/target class.

If Prep exports multiple sets because some clips are source-skeleton based and others are target-baked, RSM should receive them as separate import candidates/sets rather than one falsely uniform manifest.
