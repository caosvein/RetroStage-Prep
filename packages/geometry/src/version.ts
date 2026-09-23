/**
 * RSP-6A: geometry-semantic-analysis contract/toolchain version tag.
 *
 * Identifies the SHAPE and ALGORITHM VERSION of this package's own
 * {@link GeometrySemanticReport} output -- distinct from
 * `@retrostage-prep/inspection`'s `INSPECTION_CONTRACT_VERSION` (the shape
 * of the `InspectionResult` this package may consume as input) and from
 * `@retrostage-prep/asset-semantics`'s `ASSET_SEMANTICS_NORMALIZATION_VERSION`
 * (the preservation/coordinate policy this package reuses, never
 * redefines). A future derived-report cache (Source 17-owned; RSP-6A does
 * not implement a cache itself, see `docs/architecture/RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md`)
 * must invalidate on this version changing, in addition to source/selection
 * identity, exactly as RSP-6A prompt §30 requires.
 *
 * Deliberately a stable, explicit, hand-assigned string literal -- not
 * derived from build time, a Git SHA, or a filesystem path -- matching the
 * discipline sibling packages already established (see
 * `packages/inspection/src/version.ts`).
 */
export const GEOMETRY_SEMANTIC_ANALYSIS_VERSION = "geometry-semantics-v1" as const;

export type GeometrySemanticAnalysisVersion = typeof GEOMETRY_SEMANTIC_ANALYSIS_VERSION;
