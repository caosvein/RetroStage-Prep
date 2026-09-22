/**
 * RetroStage Prep minimal Babylon.js source preview lifecycle (RSP-5).
 *
 * CHECKPOINT STATUS (RSP-5 task 15 correction §3, 2026-09-21): this
 * package now also exports the interactive preview viewport
 * (`createPreviewViewport`/`createPreviewViewportFromSceneHandle`/
 * `PreviewViewportHandle`/`FrameOutcome`) -- camera, local (non-CDN)
 * illumination, a running render loop, automatic world-bounds framing,
 * resize handling, and a recoverable renderer-failure guard, layered on
 * top of the plain `PreviewSceneHandle` lifecycle. This is what the
 * design doc's earlier "task #57" placeholder referred to; that
 * placeholder is now implemented, not merely deferred -- see
 * ./preview-viewport.ts's own top doc comment for the full rationale.
 *
 * Earlier checkpoint (RSP-5 step 5, 2026-09-20): this package also
 * exports the preview admission gate (`loadSourceForPreview`,
 * `PreviewLoadResult`) and its resource-budget check
 * (`checkPreviewResourceBudget`, `DEFAULT_PREVIEW_RESOURCE_BUDGET`,
 * `PreviewResourceBudget`) -- the independent `InspectionResult.
 * extensionUsage` re-check plus a conservative, confidence-aware resource
 * budget, both enforced before this package ever calls into
 * `@babylonjs/loaders`. Step 4's decoder-admission CDN-fetch mitigation
 * (`initializePreviewDecoderPolicy`), disposable scene lifecycle
 * (`createPreviewScene`/`createPreviewSceneFromEngine`/
 * `PreviewSceneHandle`), and trusted-data-flow snapshot contract
 * (`PreviewSourceSnapshot`/`isWellFormedPreviewSourceSnapshot`) remain as
 * before. See docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_
 * PACKAGE_DESIGN.md §4 for the full intended API surface and §0's RSP-5
 * step 5 update for what changed at this checkpoint (including where the
 * shipped `PreviewLoadResult` shape differs from that section's original
 * "indicative" 3-outcome sketch, and why).
 */
export { NEUTRALIZED_DECODER_URL, initializePreviewDecoderPolicy } from "./decoder-policy.ts";
export { createPreviewScene, createPreviewSceneFromEngine } from "./preview-scene.ts";
export type { PreviewSceneHandle } from "./preview-scene.ts";
export { createPreviewViewport, createPreviewViewportFromSceneHandle } from "./preview-viewport.ts";
export type { CreatePreviewViewportOptions, FrameOutcome, PreviewViewportHandle } from "./preview-viewport.ts";
export { isWellFormedPreviewSourceSnapshot } from "./preview-source-snapshot.ts";
export type { PreviewSourceSnapshot } from "./preview-source-snapshot.ts";
export { loadSourceForPreview, loadSubsetPreview } from "./preview-admission.ts";
export type { PreviewExtensionRefusal, PreviewExtensionRefusalReason, PreviewLoadResult } from "./preview-admission.ts";
export { checkPreviewResourceBudget, DEFAULT_PREVIEW_RESOURCE_BUDGET } from "./preview-resource-budget.ts";
export type {
  PreviewBudgetCheckResult,
  PreviewBudgetDimension,
  PreviewBudgetExceededDimension,
  PreviewBudgetUnsafeDimension,
  PreviewResourceBudget,
} from "./preview-resource-budget.ts";
// RSP-5 consolidated prompt §3 (2026-09-21): selection-aware preview
// navigation -- maps this package's already-admitted `InspectionResult`
// structural locators onto the live Babylon objects a successful
// `loadSourceForPreview` result actually produced. See
// ./preview-selection.ts's own top doc comment for the full identity
// mechanism (confirmed directly against the installed
// @babylonjs/loaders glTF loader source, not assumed).
export {
  applySelectionHighlight,
  buildPreviewContentIndex,
  instanceCountForMesh,
  resolveMaterialUsers,
  resolveTextureUsers,
} from "./preview-selection.ts";
export type { PreviewContentIndex, PreviewTextureUsersResult } from "./preview-selection.ts";
// RSP-5 FINAL CORRECTION (RSP5_FINAL_CORRECTION_PROMPT.md §4/§7/§8/§10):
// bounded multi-content subset preview -- a Babylon-free, InspectionResult-
// only inventory and resource-budget estimate for a creator-selected subset
// of a source whose WHOLE aggregate may exceed `DEFAULT_PREVIEW_RESOURCE_
// BUDGET`. See ./preview-subset-selection.ts's own top doc comment for why
// this is keyed by node `InspectionStructuralLocator`, never by node name
// or mesh asset.
export {
  buildSubsetInventory,
  checkSubsetPreviewResourceBudget,
  computeSubsetResourceBudgetEstimate,
} from "./preview-subset-selection.ts";
export type { SubsetInventoryNodeEntry } from "./preview-subset-selection.ts";
