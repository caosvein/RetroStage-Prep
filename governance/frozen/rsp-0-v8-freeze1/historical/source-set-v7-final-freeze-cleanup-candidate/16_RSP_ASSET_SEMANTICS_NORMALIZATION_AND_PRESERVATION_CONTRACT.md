# RetroStage Prep — Asset Semantics, Normalization, Extension, and Preservation Contract

**Document ID:** `16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT`  
**Role:** Neutral asset semantics, coordinate/unit handling, color/channel interpretation, preservation guarantees, extension policy, and conversion-loss authority  
**Project:** RetroStage Prep  
**Document date:** 2026-09-10  
**Source-set revision:** `RSP-SOURCES-V7-FINAL-FREEZE-CLEANUP-CANDIDATE`  
**State:** `ACTIVE SEMANTIC AUTHORITY / IMPLEMENTATION NOT YET PHYSICAL`

---

## 1. Purpose

RetroStage Prep is an asset translator.

A translator must define not only what it changes, but also:

- what source data means,
- how different formats are normalized,
- which semantic information must survive translation,
- when a transformation is unsafe,
- when loss is permitted,
- how unsupported extensions/features are handled.

This source exists to prevent silent data loss and format-specific assumptions from becoming implementation-defined behavior.

---

## 2. Neutral Processing Semantics

The preferred neutral processing semantics are aligned with the first-class glTF/GLB path.

### Geometry space

Canonical translation semantics use:

```text
length unit: meter
up axis: +Y
coordinate handedness: right-handed
```

This is a **Prep processing convention**, not a claim that every source arrives in this convention.

Input adapters must normalize source semantics explicitly.

### Forward direction

There is no universal canonical “mesh forward” for arbitrary props/environment assets.

Character/creature forward orientation may be represented by explicit animation/retarget metadata where needed.

Do not silently rotate arbitrary assets merely to satisfy an assumed forward axis.

---

## 3. Input Normalization

Every input adapter must report the source convention it can determine.

Potential normalized properties include:

- unit scale,
- handedness,
- up axis,
- transform hierarchy,
- matrix/TRS representation,
- winding,
- normal/tangent orientation,
- UV transforms,
- animation transform semantics.

Normalization must be traceable in inspection/recipe evidence when it changes exported data.

A format adapter may not silently reinterpret source semantics without a diagnostic or documented invariant.

---

## 4. Coordinate Conversion

When converting handedness/axes/units, all dependent semantic data must remain consistent.

This may include:

- vertex positions,
- normals,
- tangents,
- triangle winding,
- node transforms,
- skin inverse-bind matrices,
- animation translations/rotations,
- morph-target deltas,
- camera/light transforms.

A partial conversion that changes geometry but not animation/skin semantics is invalid.

---

## 5. Transform Policy

The tool must distinguish:

- source transform semantics,
- normalized processing transforms,
- optional baked transforms,
- exported transforms.

“Normalize transforms” must not mean “apply arbitrary destructive bake” by default.

Negative scale, non-uniform scale, mirrored transforms, and deep hierarchy should be diagnosed before topology-changing operations where relevant.

---

## 6. UV Semantics

UV coordinates must not be silently flipped or remapped merely because a renderer/backend uses a different internal image convention.

Preferred rule:

> Preserve normalized glTF-compatible UV semantics through the processing path and express required sampling/image transforms explicitly.

UV regeneration is an explicit operation.

Texture-atlas remapping is an explicit operation.

---

## 7. Color-Space and Texture-Channel Semantics

For glTF-compatible material interpretation, Prep should distinguish color data from scalar/vector data.

Expected first-class interpretation includes:

```text
base-color / emissive color textures
    → color-managed / sRGB-like source interpretation

normal / metallic / roughness / occlusion data
    → non-color / linear-data interpretation
```

Exact decoder implementation may vary, but channel semantics must not be ignored.

Do not apply palette/chroma operations intended for color images blindly to:

- normal maps,
- roughness maps,
- metallic maps,
- occlusion maps,
- data masks.

A translation profile must explicitly define treatment of each texture role.

---

## 8. Alpha Semantics

The system must inspect/record relevant alpha usage.

Potential cases:

- opaque,
- mask/cutout,
- blend,
- unused alpha,
- premultiplied/straight representation at decoder boundaries where relevant.

Conversion must avoid silently turning a cutout into translucent blending or vice versa.

Alpha-edge processing is asset-role aware.

---

## 9. Normal and Tangent Semantics

Existing valid normals/tangents should be preserved unless the recipe explicitly requests recomputation/removal.

If topology changes and tangent-dependent detail remains, the tool may require tangent regeneration.

MikkTSpace is a candidate implementation primitive.

Profiles may deliberately remove normal-map/tangent-dependent complexity, especially under raw PS1-oriented policies.

The operation and resulting material change must be explicit.

---

## 10. Skinning Preservation

For skinned meshes:

- joint indices,
- joint weights,
- inverse-bind matrices,
- skeleton hierarchy,
- bind/rest relationships

are preservation-sensitive.

Default policy:

> No topology/geometry operation may silently invalidate skinning.

If an operation cannot preserve acceptable deformation:

- block the operation,
- reduce its aggressiveness,
- or require an explicit reviewed lossy action.

Weight normalization may be permitted when mathematically required, but must not silently discard material joint influence.

---

## 11. Morph Targets

Morph targets are first-class preservation-sensitive data.

Default policy:

```text
inspect
→ preserve if supported
→ otherwise block/require explicit lossy decision
```

Silent deletion of morph targets is forbidden.

Geometry simplification with morph targets requires dedicated proof before being considered safe.

---

## 12. Vertex Colors and Custom Attributes

Vertex colors must be preserved by default.

Custom vertex attributes require classification:

- understood and preserved,
- opaque/pass-through,
- unsupported/blocking,
- explicitly droppable.

Silent loss is forbidden where the tool knows the attribute exists.

---

## 13. Animation Semantics

Input animation must preserve:

- target identity,
- keyframe ordering,
- interpolation type,
- duration,
- transform meaning.

Known interpolation types such as:

- STEP,
- LINEAR,
- cubic-spline forms

must not be silently converted unless an explicit resampling/translation operation requests it.

Animation cadence translation is a deliberate operation, not an incidental parser conversion.

---

## 14. Cameras and Lights

Cameras/lights are not primary translation targets in the first product loop.

When present:

- inspect them,
- preserve/pass-through where supported and safe,
- or report unsupported behavior.

Do not silently delete them from generic prepared exports merely because the current viewport does not use them.

A future policy may explicitly strip them for asset-only packages.

---

## 15. Instancing

Instancing semantics must be preserved or explicitly materialized.

Materializing instances into duplicated geometry is a lossy/storage-affecting transformation and must be an explicit operation or adapter necessity with diagnostics.

---

## 16. LOD Semantics

RetroStage Prep does not currently own runtime LOD/cooking policy.

Existing source LOD metadata/structures should be:

- preserved when safely supported,
- otherwise diagnosed.

Automatic runtime LOD generation is deferred unless a future product decision adopts it as preparation output.

---

## 17. glTF Extension Policy

Every discovered extension must be classified.

Suggested classes:

```text
SUPPORTED
PRESERVE_OPAQUE
UNSUPPORTED_BLOCKING
EXPLICIT_DROP_ALLOWED
```

### `SUPPORTED`
Prep understands the semantics required to inspect/process/export safely.

### `PRESERVE_OPAQUE`
Prep does not interpret the extension but can prove preservation through the selected operation path.

### `UNSUPPORTED_BLOCKING`
Translation/export would risk corruption or loss.

### `EXPLICIT_DROP_ALLOWED`
The extension may be removed only through an explicit user/profile operation with a visible diagnostic.

Silent extension removal is forbidden.

---

## 18. Compressed glTF Input

Compressed-source **decoding** and output **encoding/cooking** are different responsibilities.

Examples:

```text
KHR_draco_mesh_compression
KHR_texture_basisu / KTX2
```

Policy:

- output encoding/cooking remains deferred unless explicitly admitted,
- source decoding may be separately admitted for first-class source coverage,
- until a decoder is admitted, affected sources must be reported as `UNSUPPORTED_SOURCE_FEATURE` rather than partially translated.

No source may be called successfully translated if required compressed data was ignored.

---

## 19. Material Extensions

Known material extensions should follow the general extension policy.

The material translator may:

- preserve,
- approximate through an explicit profile operation,
- or block unsupported conversion.

Approximation must be visible in diagnostics.

---

## 20. `extras` and Metadata

Unknown `extras`/metadata should be preserved where feasible.

Prep canonical identity must not depend on arbitrary third-party `extras` fields.

Dropping nonessential metadata may be permitted only through an explicit export/cleanup policy.

---

## 21. Preservation Matrix

Baseline expectation:

| Feature | Inspect | Default preserve | Transform allowed | Silent drop |
|---|---:|---:|---:|---:|
| positions | yes | yes | yes | no |
| normals | yes | yes | explicit | no |
| tangents | yes | yes | explicit/regenerate | no |
| UV sets | yes | yes | explicit | no |
| vertex colors | yes | yes | explicit | no |
| custom attributes | yes | classify | conditional | no |
| skin/joints/weights | yes | yes | dedicated proof | no |
| morph targets | yes | yes | dedicated proof | no |
| animations | yes | yes | explicit | no |
| cameras | yes | preserve where supported | limited | no |
| lights | yes | preserve where supported | limited | no |
| instancing | yes | yes | explicit materialize | no |
| known extensions | yes | policy | conditional | no |
| unknown extensions | yes | preserve/block | explicit drop only | no |
| `extras` metadata | yes | preferred | cleanup policy | no silent destructive cleanup |

This table is a baseline semantic contract.

Individual adapters may be stricter.

---

## 22. Loss Budget

Every potentially lossy operation should identify what kind of loss it introduces.

Candidate dimensions:

- geometry,
- silhouette,
- UV,
- texture detail,
- color,
- material response,
- animation temporal detail,
- skin deformation,
- metadata/extension information.

Aesthetic translation intentionally introduces selected loss.

The product must make that loss controlled and explainable.

---

## 23. Output Validation

Prepared output must be revalidated after semantic transformations.

At minimum:

- format parses,
- required resources exist,
- preservation-sensitive features are accounted for,
- no blocking extension/data loss occurred,
- operation-specific invariants pass.

Visual success cannot substitute for semantic preservation.

---

## 24. Adapter Contract

Each input adapter must document:

- source semantics it reads,
- normalization it performs,
- unsupported features,
- preserved opaque data,
- resource-resolution behavior,
- output neutral representation.

This applies to future FBX/OBJ/audio/image adapters as appropriate.

---

## 25. Change Control

Changing any of the following requires Source 16 alignment:

- neutral coordinate/unit convention,
- color/data-channel interpretation,
- extension classes,
- silent-loss prohibition,
- preservation requirements,
- skin/morph handling,
- compressed-input policy.

These are asset-integrity decisions, not local implementation details.


---

## 26. Processing-Plan Integration

Source 16 defines what source data means and what must be preserved.

Source 18 defines when/how operations may execute.

A stage/order rule may not override preservation requirements merely for convenience.


---

## 27. Multi-Material, Multi-Texture, and Multi-Clip Sources

These are normal supported source structures, not edge cases.

A mesh/model may reference:

- multiple materials,
- multiple texture roles per material,
- shared textures used by several materials,
- separate external texture files,
- embedded texture resources.

A skinned source may contain:

- one or more meshes,
- one skin/skeleton relationship,
- multiple animation clips,
- multiple materials/textures.

A container may also contain multiple unrelated meshes/nodes.

Prep must preserve relationships and shared-resource identity.

Examples:

```text
Model
├── Material A
│   ├── BaseColor.png
│   └── Normal.png
├── Material B
│   └── Fabric.png
└── Material C
    ├── MetalBase.png
    └── Roughness.png
```

and:

```text
Character
├── Mesh
├── Skeleton/Skin
├── Materials
└── Animation Clips
    ├── Idle
    ├── Walk
    ├── Run
    ├── Attack
    └── Death
```

Translation policies may operate per material/texture/clip while preserving container relationships.

Shared source resources should not be duplicated unnecessarily merely because multiple content items reference them.


---

## 28. Texture Mask Semantics

Masks used by Prep must have explicit interpretation.

A mask should define:

- value domain,
- source channel/color interpretation,
- resampling policy,
- UV/image-space relationship,
- invert/strength behavior.

Color-management operations intended for color textures must not be applied to masks as if the mask were display color.

Mask resampling should preserve scalar mask meaning.

Imported image masks must participate in Source 10/17 immutable source identity and stale detection. A path alone is not semantic identity.

Geometry-derived masks require an explicit geometry-to-texture bake contract.

## 29. Animation Clip and Retarget Preservation

When a source contains multiple animations:

- each clip remains independently identifiable,
- clip target nodes/channels remain attributable,
- shared skeleton/node hierarchy is preserved,
- selected-clip export includes required target hierarchy,
- retargeting creates prepared target-bound variants rather than silently rewriting source clips.

Retarget diagnostics must account for channels removed because targets could not be matched.


---

## 30. Motion Delivery Semantic Integrity

Motion delivery mode must agree with physical animation targets.

A package/file is invalidly labeled if:

- `SOURCE_SKELETON_PREPARED` claims a different baked target,
- `RETARGET_READY` claims target-baked animation without target-bound channels,
- `BAKED_TO_TARGET` does not match the declared target skeleton/profile.

A single exported MotionSet must not mix physical target classes.

Motion semantic roles must not be inferred from source filenames as the sole persisted authority.

Clip cleanup must not silently remove meaningful tracks merely because they appear redundant without a declared optimization/cleanup operation.
