/**
 * RSP-6B: geometry-preparation (normalization + safe technical repair)
 * contract/toolchain version tag.
 *
 * Identifies the SHAPE and ALGORITHM VERSION of this package's own
 * {@link GeometryPreparationResult} output (`preparation.ts`) -- distinct
 * from `GEOMETRY_SEMANTIC_ANALYSIS_VERSION` (`version.ts`, the RSP-6A
 * `GeometrySemanticReport` shape this module consumes as input, never
 * redefines) and from `ASSET_SEMANTICS_NORMALIZATION_VERSION`
 * (`@retrostage-prep/asset-semantics`, the preservation/coordinate policy
 * this module reuses). A future derived-basis cache (Source 17-owned;
 * RSP-6B does not implement a cache itself) must invalidate on this
 * version changing, in addition to source/selection identity and
 * `GEOMETRY_SEMANTIC_ANALYSIS_VERSION`, exactly as RSP-6A's own
 * `version.ts` already established the same discipline for its report.
 *
 * Deliberately a stable, explicit, hand-assigned string literal -- not
 * derived from build time, a Git SHA, or a filesystem path.
 */
export const GEOMETRY_PREPARATION_VERSION = "geometry-preparation-v1" as const;

export type GeometryPreparationVersion = typeof GEOMETRY_PREPARATION_VERSION;
