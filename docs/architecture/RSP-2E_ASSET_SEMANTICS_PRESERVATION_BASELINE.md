# RSP-2E — Asset Semantics and Preservation Baseline

## 1. Scope and ownership

This document records the RSP-2E implementation: `packages/asset-semantics`
(`@retrostage-prep/asset-semantics`), the Prep-owned, headless, deterministic
semantic and preservation policy foundation assigned to `asset-semantics` by
Source 03 (`governance/frozen/rsp-1-v9-freeze1/03_RSP_ARCHITECTURE_AND_PACKAGE_MAP.md`)
and governed by Source 16
(`16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT.md`), which
remains the authority for every rule summarized below.

This package owns coordinate/unit conventions, texture color/data-channel
role, preservation classifications, extension support classes, and source
feature compatibility. It is NOT an asset parser, NOT GLB/glTF intake, NOT
translation execution, and NOT project-domain implementation — it is the
semantic and preservation foundation that future intake, inspection,
processing-ir, translation, and workspace-storage code must consume and obey.

It is headless, deterministic, TypeScript-only, data-oriented, zero
third-party dependency, and free of Electron/React/Babylon/DOM/GPU/native/WASM
dependency.

## 2. Semantic-normalization version

`ASSET_SEMANTICS_NORMALIZATION_VERSION = "asset-semantics-v1"`
(`src/version.ts`). A stable, explicit, hand-assigned identity — not derived
from build time, Git SHA, or filesystem path, and not a human display label.
It exists for a future Source-17-owned cache-identity/invalidation baseline to
include in cache keys; materially changing Source-16 semantic interpretation
in a later implementation requires an intentional bump of this constant.
RSP-2E implements no cache keys, storage, or invalidation itself.

## 3. Neutral coordinate/unit convention

`NEUTRAL_GEOMETRY_CONVENTION` (`src/coordinate-semantics.ts`): meter length
unit, +Y up axis, right-handed. This is a PROCESSING convention only — it does
not assert that input sources already conform to it, and no coordinate
conversion math is implemented in this slice.

`MESH_FORWARD_AXIS_CONVENTION = "no-universal-mesh-forward-axis"` makes
explicit that arbitrary mesh/environment assets have no universal canonical
forward direction; Prep does not invent a global +Z/-Z/+X mesh-forward
assumption.

`COORDINATE_CONVERSION_IMPACTED_SEMANTICS` enumerates the preservation-
sensitive categories a coordinate/unit conversion must account for together
(positions, normals, tangents, winding, node transforms, skin inverse-bind
matrices, animation translations/rotations, morph-target deltas, camera
transforms, light transforms) — a typed contract, not conversion logic, so a
partial conversion cannot be claimed valid merely because positions changed.

## 4. Texture role and alpha semantics

`classifyTextureRole()` (`src/texture-semantics.ts`) deterministically maps
known Prep texture roles to `COLOR` (`baseColor`, `emissive`) or `DATA`
(`normal`, `metallic`, `roughness`, `occlusion`, `mask`). Any unrecognized role
classifies as `UNCLASSIFIED`, never `COLOR` — this is the mechanism that keeps
a future palette/chroma/color operation from being silently applied to a data
texture.

`ALPHA_SEMANTIC_MODES` represents `OPAQUE` / `MASK_CUTOUT` / `BLEND` /
`UNCLASSIFIED` as a data contract only; no renderer blending, alpha-edge
processing, or pixel-based inference is implemented.

## 5. Preservation feature matrix and silent-loss prohibition

`src/preservation.ts` defines a `PreservationFeaturePolicy` per governed
feature (positions, normals, tangents, UV sets, vertex colors, custom
attributes, skin/joints/weights, morph targets, animations, cameras, lights,
instancing, known extensions, unknown extensions, extras/metadata), each with
its own `preservationScope` and `transformPolicy` — deliberately not collapsed
into a single `preserve = true` boolean. `silentDropAllowed` is `false` for
every governed feature; `isSilentDropPermitted()` exposes this as a pure
query, with no `force: true`-style escape hatch. Skin/joints/weights and morph
targets additionally set `requiresDedicatedProofForDestructiveTransform` so a
destructive transform on either can never pass as generic geometry cleanup.

`ANIMATION_PRESERVATION_ASPECTS` and `ANIMATION_INTERPOLATION_TYPES`
(`STEP`/`LINEAR`/`CUBIC_SPLINE`) represent that animation preservation covers
target identity, keyframe ordering, interpolation type, duration, and
transform meaning — without implementing resampling or retargeting.

## 6. Extension support classes

`src/extensions.ts` implements Source 16's exact vocabulary — `SUPPORTED`,
`PRESERVE_OPAQUE`, `UNSUPPORTED_BLOCKING`, `EXPLICIT_DROP_ALLOWED` — via
`classifyExtensionSupport()`, a pure fail-safe resolver: understood extensions
are `SUPPORTED`; unrecognized extensions with proven opaque preservation are
`PRESERVE_OPAQUE`; unrecognized extensions with an explicit drop policy are
`EXPLICIT_DROP_ALLOWED` only when that policy is explicitly indicated;
everything else is `UNSUPPORTED_BLOCKING`. No actual glTF extension objects
are parsed in this slice.

## 7. Compressed-source feature policy

`src/source-feature-compatibility.ts` covers `KHR_draco_mesh_compression` and
`KHR_texture_basisu` (KTX2). RSP-2E's `ADMITTED_SOURCE_DECODERS` is empty, so
`resolveSourceFeatureCompatibility()` returns `UNSUPPORTED_SOURCE_FEATURE` for
both by default; no Draco or KTX2/Basis decoding is implemented or installed.
`COMPRESSED_SOURCE_POLICY_SCOPE = "source-decode-only"` records that admitting
a source decoder in a future slice does not imply output encoding/"cooking"
admission — a distinct, separately authorized decision.

## 8. Loss-dimension vocabulary

`LOSS_DIMENSIONS` (`src/loss-budget.ts`) lists Source 16's nine candidate loss
dimensions (geometry, silhouette, UV, texture detail, color, material
response, animation temporal detail, skin deformation, metadata/extension
information) as a semantic vocabulary for future explainability/evidence. No
scoring function, numeric budget, or threshold is implemented.

## 9. Multi-content relationship rule

Documentation-only in RSP-2E (recorded in `src/index.ts`'s module doc
comment): the package encodes no "one source = one mesh/material/texture/clip"
assumption anywhere in its contracts. Source 16 treats multi-material,
multi-texture, multi-mesh/node, and multi-clip sources as normal structures
whose relationships and shared-resource identity must be preserved; the
intake/content-graph model that will represent those relationships belongs to
a later milestone.

## 10. Boundaries

- **Source 17 (cache/invalidation):** this package exposes
  `ASSET_SEMANTICS_NORMALIZATION_VERSION` only. No cache key generation,
  cache directories, reads/writes, invalidation, GC, scratch storage,
  workspace persistence, or adopted-output storage is implemented here.
- **Source 18 (processing-ir):** this package owns WHAT source/normalized
  data means and WHAT must be preserved, not WHEN operations execute. No
  `AssetTranslationPlan`, processing stages, operation ordering/DAGs,
  preconditions, technical-repair insertion, or invalidation-graph execution.
- **RSP-3/RSP-4 (canonical domain storage):** no `PrepProject`,
  `SourceAssetId`, `SourceGraphHash`, `Recipe`, `Variant`, `Provenance`, or
  `OutputManifest` model; no source-graph hashing, recipe identity, toolchain
  identity, output identity, or stale-source detection.

## 11. Zero-dependency decision

RSP-2E adds zero third-party dependencies and zero native/WASM components.
Color.js, Zod, glTF-Transform, the Khronos glTF Validator, Babylon.js,
meshoptimizer, MikkTSpace, Pica, UPNG.js, and Piscina remain unadmitted — none
is technically required to represent this semantic baseline; they remain
candidate technologies for future slices.

## 12. Validation evidence

- Focused non-authoritative sanity check (plain `node --test`, sandboxed
  Linux dev environment, not the pinned toolchain): PASS. See the RSP-2E
  implementation-review handoff report for the exact count.
- Authoritative native `pnpm run validate` (pinned Windows toolchain):
  pending at time of writing — see the handoff report for the result once
  provided.
- `third-party/dependency-baseline.json` gained one zero-dependency manifest
  entry for `packages/asset-semantics/package.json`. Direct third-party
  dependency count and native/WASM component count are unchanged from the
  RSP-2D baseline (11 direct dependency entries, 4 native/WASM components).
  `pnpm-lock.yaml` state is recorded in the handoff report.

## 13. Known deferred work

Actual coordinate conversion math, image decode/texture transform, Draco/KTX2
decoder admission, cache/storage (Source 17), processing-ir/
AssetTranslationPlan execution (Source 18), and all RSP-3/RSP-4 canonical
domain models remain deferred to their respective future milestones, per the
explicit non-goals in the RSP-2E task package.
