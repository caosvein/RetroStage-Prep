/**
 * RSP-5: inspection-contract version tag.
 *
 * `INSPECTION_CONTRACT_VERSION` identifies the SHAPE of this package's own
 * `InspectionResult` model -- distinct from
 * `@retrostage-prep/asset-semantics`'s `ASSET_SEMANTICS_NORMALIZATION_VERSION`,
 * which identifies the POLICY (preservation/extension/texture-role
 * classification rules) an `InspectionResult` was computed under, and
 * distinct from `resource-budget.ts`'s own `RESOURCE_BUDGET_ESTIMATE_MODEL_VERSION`,
 * which identifies the estimate-derivation model. `InspectionResult`
 * records all three (see inspection-result.ts / resource-budget.ts), so a
 * future consumer can distinguish "this package's own result shape
 * changed" from "the semantic policy it was computed under changed" from
 * "the budget-estimate model changed" -- each can make a previously-
 * computed `InspectionResult` stale, for different reasons, and collapsing
 * them into one version tag would lose that distinction.
 *
 * Bumped to `"inspection-v2"` when this package was reshaped from a
 * summary-only contract to the full per-entity inventory required by the
 * RSP-5 governing prompt §18/§19 (mesh/primitive/material/texture/image/
 * node/skin/animation-clip/camera/light inventories, deterministic content
 * IDs bound to `SourceGraphHash`, and four-level evidence confidence) --
 * any `InspectionResult` computed under `"inspection-v1"`'s narrower shape
 * is a different, incompatible contract, not a superset.
 *
 * Deliberately a stable, explicit, hand-assigned string literal -- not
 * derived from build time, a Git SHA, or a filesystem path -- matching the
 * discipline `ASSET_SEMANTICS_NORMALIZATION_VERSION` and
 * `CACHE_KEY_FORMAT_VERSION` already established in sibling packages.
 */
export const INSPECTION_CONTRACT_VERSION = "inspection-v2" as const;

export type InspectionContractVersion = typeof INSPECTION_CONTRACT_VERSION;
