/**
 * `@retrostage-prep/inspection` -- public package exports (RSP-5).
 *
 * Owns the Prep-specific, normalized GLB/glTF inspection data contract:
 * what `intake` learned about a source, independent of glTF-Transform's or
 * the Khronos validator's own data models, including per-entity
 * mesh/primitive/material/texture/image/node/skin/animation-clip/camera/
 * light inventories and their deterministic, `SourceGraphHash`-bound
 * structural locators (RSP-5 governing prompt §18/§19). A structural
 * locator (`InspectionStructuralLocator`) is a non-authoritative,
 * inspection-local key for referencing entries within one already-assembled
 * `InspectionResult` -- it is NOT RSP-4 `ContentSelectionIdentity`; the
 * real selection identity is computed at `packages/intake`'s composition
 * boundary by reusing `@retrostage-prep/translation-core`'s
 * `LogicalContentSelector`/`computeContentSelectionIdentity` authority (see
 * `packages/intake/src/content-selection-identity.ts`, CORR1-B). Pure data
 * + pure functions only -- no filesystem access, no third-party parser, no
 * Babylon, no `translation-core` dependency. See
 * docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md
 * for the full package-boundary rationale.
 */

export { INSPECTION_CONTRACT_VERSION } from "./version.ts";
export type { InspectionContractVersion } from "./version.ts";

export {
  createConfidenceTagged,
  createConfidenceTaggedCount,
  createConfidenceTaggedNonNegativeNumber,
  EVIDENCE_CONFIDENCES,
  isConfidenceTagged,
  isConfidenceTaggedCount,
  isConfidenceTaggedNonNegativeNumber,
  isEvidenceConfidence,
} from "./confidence.ts";
export type { ConfidenceTagged, CreateConfidenceTaggedInput, EvidenceConfidence } from "./confidence.ts";

export {
  createAnimationStructuralLocator,
  createCameraStructuralLocator,
  createImageStructuralLocator,
  createInspectionStructuralLocator,
  createLightStructuralLocator,
  createMaterialStructuralLocator,
  createMeshStructuralLocator,
  createNodeStructuralLocator,
  createPrimitiveStructuralLocator,
  createSkinStructuralLocator,
  createTextureStructuralLocator,
  INSPECTION_CONTENT_KINDS,
  isInspectionStructuralLocator,
  isInspectionContentKind,
} from "./content-identity.ts";
export type { InspectionStructuralLocator, InspectionContentKind } from "./content-identity.ts";

export {
  createInspectionDiagnostic,
  INSPECTION_DIAGNOSTIC_MAX_MESSAGE_LENGTH,
  INSPECTION_DIAGNOSTIC_SOURCES,
  isInspectionDiagnostic,
  isInspectionDiagnosticSource,
} from "./diagnostic.ts";
export type {
  CreateInspectionDiagnosticInput,
  InspectionDiagnostic,
  InspectionDiagnosticSource,
} from "./diagnostic.ts";

export { translateValidatorReport } from "./validator-translation.ts";
export type {
  RawValidatorMessage,
  RawValidatorReport,
  ValidatorTranslationOptions,
} from "./validator-translation.ts";

export {
  createInspectionExtensionEntry,
  createInspectionExtensionUsage,
  hasBlockingExtension,
  isInspectionExtensionEntry,
  isInspectionExtensionUsage,
} from "./extension-usage.ts";
export type {
  CreateInspectionExtensionEntryInput,
  InspectionExtensionEntry,
  InspectionExtensionUsage,
} from "./extension-usage.ts";

export {
  createInspectionPreservationCoverage,
  isInspectionPreservationCoverage,
} from "./preservation-coverage.ts";
export type { InspectionPreservationCoverage } from "./preservation-coverage.ts";

export {
  createInspectionResourceSummary,
  INSPECTION_RESOURCE_ROLES,
  INSPECTION_RESOURCE_STATUSES,
  isInspectionResourceRole,
  isInspectionResourceStatus,
  isInspectionResourceSummary,
} from "./resource-summary.ts";
export type {
  CreateInspectionResourceSummaryInput,
  InspectionResourceRole,
  InspectionResourceStatus,
  InspectionResourceSummary,
} from "./resource-summary.ts";

export {
  createInspectionResourceBudgetEstimate,
  isInspectionResourceBudgetEstimate,
  RESOURCE_BUDGET_ESTIMATE_MODEL_VERSION,
} from "./resource-budget.ts";
export type {
  CreateInspectionResourceBudgetEstimateInput,
  InspectionResourceBudgetBytes,
  InspectionResourceBudgetCounts,
  InspectionResourceBudgetEstimate,
  InspectionResourceBudgetGeometry,
  InspectionResourceBudgetTextureCost,
  InspectionResourceBudgetWorkingSet,
  ResourceBudgetEstimateModelVersion,
} from "./resource-budget.ts";

export {
  createInspectionContainerEvidence,
  INSPECTION_DETECTED_FORMATS,
  isInspectionContainerEvidence,
  isInspectionDetectedFormat,
} from "./container-evidence.ts";
export type {
  CreateInspectionContainerEvidenceInput,
  InspectionContainerEvidence,
  InspectionDetectedFormat,
} from "./container-evidence.ts";

export {
  createInspectionNodeEntry,
  createInspectionSceneEntry,
  createInspectionSceneGraph,
  findInstancedMeshNodeIds,
  INSPECTION_TRANSFORM_KINDS,
  isInspectionNodeEntry,
  isInspectionNodeTransform,
  isInspectionSceneEntry,
  isInspectionSceneGraph,
} from "./scene-graph.ts";
export type {
  CreateInspectionNodeEntryInput,
  CreateInspectionSceneEntryInput,
  CreateInspectionSceneGraphInput,
  InspectionIdentityTransform,
  InspectionMatrixTransform,
  InspectionNodeEntry,
  InspectionNodeTransform,
  InspectionSceneEntry,
  InspectionSceneGraph,
  InspectionTransformKind,
  InspectionTrsTransform,
} from "./scene-graph.ts";

export {
  createInspectionAttributeEvidence,
  createInspectionBoundsEvidence,
  createInspectionMeshEntry,
  createInspectionPrimitiveEntry,
  INSPECTION_ACCESSOR_COMPONENT_TYPES,
  INSPECTION_ACCESSOR_TYPES,
  INSPECTION_BOUNDS_QUALIFIERS,
  INSPECTION_PRIMITIVE_MODES,
  isInspectionAccessorComponentType,
  isInspectionAccessorType,
  isInspectionAttributeEvidence,
  isInspectionBoundsEvidence,
  isInspectionBoundsQualifier,
  isInspectionMeshEntry,
  isInspectionPrimitiveEntry,
  isInspectionPrimitiveMode,
  isTriangleFamilyPrimitiveMode,
} from "./mesh-inventory.ts";
export type {
  CreateInspectionAttributeEvidenceInput,
  CreateInspectionMeshEntryInput,
  CreateInspectionPrimitiveEntryInput,
  InspectionAccessorComponentType,
  InspectionAccessorType,
  InspectionAttributeEvidence,
  InspectionBoundsEvidence,
  InspectionBoundsQualifier,
  InspectionMeshEntry,
  InspectionPrimitiveEntry,
  InspectionPrimitiveMode,
} from "./mesh-inventory.ts";

export {
  createInspectionMaterialEntry,
  createInspectionMaterialSpecularEvidence,
  createInspectionMaterialTextureSlotEntry,
  createInspectionMaterialTextureTransformEntry,
  createInspectionTextureTransformEvidence,
  INSPECTION_MATERIAL_ALPHA_MODES,
  INSPECTION_MATERIAL_MODELS,
  INSPECTION_MATERIAL_TEXTURE_SLOTS,
  isInspectionMaterialAlphaMode,
  isInspectionMaterialEntry,
  isInspectionMaterialModel,
  isInspectionMaterialSpecularEvidence,
  isInspectionMaterialTextureSlot,
  isInspectionMaterialTextureSlotEntry,
  isInspectionMaterialTextureTransformEntry,
  isInspectionTextureTransformEvidence,
} from "./material-inventory.ts";
export type {
  CreateInspectionMaterialEntryInput,
  CreateInspectionMaterialSpecularEvidenceInput,
  CreateInspectionMaterialTextureSlotEntryInput,
  CreateInspectionMaterialTextureTransformEntryInput,
  CreateInspectionTextureTransformEvidenceInput,
  InspectionMaterialAlphaMode,
  InspectionMaterialEntry,
  InspectionMaterialModel,
  InspectionMaterialSpecularEvidence,
  InspectionMaterialTextureSlot,
  InspectionMaterialTextureSlotEntry,
  InspectionMaterialTextureTransformEntry,
  InspectionTextureTransformEvidence,
} from "./material-inventory.ts";

export {
  createInspectionImageEntry,
  createInspectionTextureEntry,
  INSPECTION_SAMPLER_MAG_FILTERS,
  INSPECTION_SAMPLER_MIN_FILTERS,
  INSPECTION_SAMPLER_WRAP_MODES,
  isInspectionImageEntry,
  isInspectionSamplerMagFilter,
  isInspectionSamplerMinFilter,
  isInspectionSamplerWrapMode,
  isInspectionTextureEntry,
} from "./texture-inventory.ts";
export type {
  CreateInspectionImageEntryInput,
  CreateInspectionTextureEntryInput,
  InspectionImageDimensions,
  InspectionImageEntry,
  InspectionSamplerMagFilter,
  InspectionSamplerMinFilter,
  InspectionSamplerWrapMode,
  InspectionTextureEntry,
} from "./texture-inventory.ts";

export {
  createInspectionSkinEntry,
  isInspectionSkinEntry,
} from "./skin-inventory.ts";
export type { CreateInspectionSkinEntryInput, InspectionSkinEntry } from "./skin-inventory.ts";

export {
  createInspectionAnimationChannelEntry,
  createInspectionAnimationClipEntry,
  createInspectionAnimationSamplerEntry,
  INSPECTION_ANIMATION_INTERPOLATIONS,
  INSPECTION_ANIMATION_TARGET_PATHS,
  isInspectionAnimationChannelEntry,
  isInspectionAnimationClipEntry,
  isInspectionAnimationInterpolation,
  isInspectionAnimationSamplerEntry,
  isInspectionAnimationTargetPath,
} from "./animation-inventory.ts";
export type {
  CreateInspectionAnimationClipEntryInput,
  InspectionAnimationChannelEntry,
  InspectionAnimationClipEntry,
  InspectionAnimationInterpolation,
  InspectionAnimationSamplerEntry,
  InspectionAnimationTargetPath,
} from "./animation-inventory.ts";

export {
  createInspectionCameraEntry,
  createInspectionLightEntry,
  INSPECTION_CAMERA_TYPES,
  INSPECTION_LIGHT_TYPES,
  isInspectionCameraEntry,
  isInspectionCameraType,
  isInspectionLightEntry,
  isInspectionLightType,
} from "./camera-light-inventory.ts";
export type {
  CreateInspectionCameraEntryInput,
  CreateInspectionLightEntryInput,
  InspectionCameraEntry,
  InspectionCameraType,
  InspectionLightEntry,
  InspectionLightType,
} from "./camera-light-inventory.ts";

export {
  createInspectionResult,
  inspectionResultHasBlockingExtension,
  isInspectionResult,
} from "./inspection-result.ts";
export type { CreateInspectionResultInput, InspectionResult } from "./inspection-result.ts";
export { hasConsistentTextureInventory } from "./texture-integrity.ts";
