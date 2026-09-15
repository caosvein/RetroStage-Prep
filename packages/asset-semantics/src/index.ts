/**
 * `@retrostage-prep/asset-semantics` — RSP-2E asset-semantics ownership
 * boundary.
 *
 * Source 03 assigns this package ownership of: coordinate/unit
 * conventions; color/data-channel (texture) role; preservation
 * classifications; extension support classes; source feature
 * compatibility. This package is the semantic and preservation FOUNDATION
 * that future intake, inspection, processing-ir, translation, and
 * workspace-storage code must consume and obey.
 *
 * It is explicitly:
 *  - headless, deterministic, TypeScript-only, data-oriented;
 *  - zero third-party dependency;
 *  - Electron-free, React-free, Babylon-free, DOM-free, GPU-free,
 *    native/WASM-free;
 *  - NOT an asset parser, NOT GLB/glTF intake, NOT translation execution,
 *    NOT project-domain implementation.
 *
 * Multi-content relationship rule (Source 16 §N, documentation-only in
 * RSP-2E — no `SourceContainer`/inspection model exists yet): this package
 * must not, and does not, encode "one source = one mesh", "one model = one
 * material", "one model = one texture", or "one source = one animation
 * clip" assumptions anywhere in its contracts. Source 16 treats
 * multi-material, multi-texture, multi-mesh/node, and multi-clip sources
 * as normal structures whose relationships and shared-resource identity
 * must be preserved; intake/content graphs that will eventually model
 * those relationships belong to a later milestone, not RSP-2E.
 *
 * Boundary with Source 17 (cache/invalidation, not yet implemented): this
 * package exposes {@link ASSET_SEMANTICS_NORMALIZATION_VERSION} for a
 * future cache-identity baseline to consume. It does not implement cache
 * key generation, cache directories, cache reads/writes, invalidation, GC,
 * scratch storage, workspace persistence, or adopted-output storage.
 *
 * Boundary with Source 18 (processing-ir, not yet implemented): this
 * package owns WHAT source/normalized data means and WHAT must be
 * preserved. It does not own WHEN operations execute — no
 * `AssetTranslationPlan`, processing stages, operation ordering/DAGs,
 * preconditions, technical-repair insertion, or invalidation-graph
 * execution live here.
 *
 * Boundary with RSP-3/RSP-4 (canonical domain storage, not yet
 * implemented): no `PrepProject`, `SourceAssetId`, `SourceGraphHash`,
 * `Recipe`, `Variant`, `Provenance`, or `OutputManifest` model; no source
 * resource-graph hashing, recipe identity, toolchain identity, output
 * identity, or stale-source detection. RSP-2E is a semantic policy
 * foundation, not canonical domain storage.
 *
 * See docs/architecture/RSP-2E_ASSET_SEMANTICS_PRESERVATION_BASELINE.md
 * for the full implementation record, and Source 16
 * (16_RSP_ASSET_SEMANTICS_NORMALIZATION_AND_PRESERVATION_CONTRACT.md) for
 * the governing authority this package implements.
 */

export { ASSET_SEMANTICS_NORMALIZATION_VERSION } from "./version.ts";
export type { AssetSemanticsNormalizationVersion } from "./version.ts";

export {
  NEUTRAL_LENGTH_UNIT,
  NEUTRAL_UP_AXIS,
  NEUTRAL_HANDEDNESS,
  NEUTRAL_GEOMETRY_CONVENTION,
  MESH_FORWARD_AXIS_CONVENTION,
  COORDINATE_CONVERSION_IMPACTED_SEMANTICS,
  isCoordinateConversionImpactedSemantic,
} from "./coordinate-semantics.ts";
export type {
  NeutralGeometryConvention,
  MeshForwardAxisConvention,
  CoordinateConversionImpactedSemantic,
} from "./coordinate-semantics.ts";

export {
  TEXTURE_SEMANTIC_CLASSES,
  isTextureSemanticClass,
  KNOWN_TEXTURE_ROLES,
  classifyTextureRole,
  ALPHA_SEMANTIC_MODES,
  isAlphaSemanticMode,
} from "./texture-semantics.ts";
export type {
  TextureSemanticClass,
  KnownTextureRole,
  AlphaSemanticMode,
} from "./texture-semantics.ts";

export {
  PRESERVATION_FEATURES,
  isPreservationFeature,
  PRESERVATION_SCOPES,
  PRESERVATION_TRANSFORM_POLICIES,
  getPreservationFeaturePolicy,
  listPreservationFeaturePolicies,
  isSilentDropPermitted,
  ANIMATION_PRESERVATION_ASPECTS,
  ANIMATION_INTERPOLATION_TYPES,
} from "./preservation.ts";
export type {
  PreservationFeature,
  PreservationScope,
  PreservationTransformPolicy,
  PreservationFeaturePolicy,
  AnimationPreservationAspect,
  AnimationInterpolationType,
} from "./preservation.ts";

export {
  EXTENSION_SUPPORT_CLASSES,
  isExtensionSupportClass,
  classifyExtensionSupport,
} from "./extensions.ts";
export type { ExtensionSupportClass, ExtensionCapabilityFacts } from "./extensions.ts";

export {
  COMPRESSED_SOURCE_FEATURES,
  isCompressedSourceFeature,
  ADMITTED_SOURCE_DECODERS,
  COMPRESSED_SOURCE_POLICY_SCOPE,
  SOURCE_FEATURE_COMPATIBILITY_STATUSES,
  resolveSourceFeatureCompatibility,
} from "./source-feature-compatibility.ts";
export type {
  CompressedSourceFeature,
  CompressedSourcePolicyScope,
  SourceFeatureCompatibilityStatus,
} from "./source-feature-compatibility.ts";

export { LOSS_DIMENSIONS, isLossDimension } from "./loss-budget.ts";
export type { LossDimension } from "./loss-budget.ts";
