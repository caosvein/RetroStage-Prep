/**
 * Asset-semantics normalization version (RSP-2E).
 *
 * `ASSET_SEMANTICS_NORMALIZATION_VERSION` is the physical implementation
 * identity of this package's semantic-normalization baseline (Source 16:
 * coordinate/unit conventions, texture color/data role, alpha semantics,
 * preservation policy, extension support classes, compressed-source
 * compatibility, loss-dimension vocabulary). It exists so a future
 * Source-17-owned cache-identity/invalidation baseline can include it in
 * cache keys: if Source-16 semantic interpretation changes materially in a
 * later implementation, this constant must be bumped, which — once a cache
 * baseline exists — invalidates any cached result computed under the old
 * interpretation.
 *
 * This value is deliberately:
 *  - a stable, explicit, hand-assigned string literal;
 *  - NOT derived from build time, a Git SHA, or a filesystem path;
 *  - NOT a human display label (no "v1.0 (beta)" style text);
 *  - covered by tests (see asset-semantics.test.ts) so it cannot silently
 *    change as a side effect of an unrelated edit.
 *
 * It is explicitly NOT:
 *  - the project/document schema version ({@link
 *    "@retrostage-prep/contracts" | packages/contracts}'s `SchemaVersion`);
 *  - the canonical RSP source-set revision (e.g. RSP-SOURCES-V9-FREEZE1);
 *  - a recipe version;
 *  - an output format version.
 *
 * RSP-2E does not implement cache keys, cache storage, or invalidation —
 * that is explicitly out of scope here (Source-17 boundary) and belongs to
 * a later RSP-2 slice. This module only exposes the identity value that
 * slice will consume.
 */
export const ASSET_SEMANTICS_NORMALIZATION_VERSION = "asset-semantics-v1" as const;

export type AssetSemanticsNormalizationVersion = typeof ASSET_SEMANTICS_NORMALIZATION_VERSION;
