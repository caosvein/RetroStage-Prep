/**
 * RSP-6G-B1: the explicit implementation-format/version markers for the
 * Asset-Safe Cleanup contract -- mirrors `geometry-precision-version.ts`'s
 * precedent exactly (plain versioned string constants, never timestamps; a
 * real capability-NAME string distinct from its own implementation version).
 *
 * Asset-Safe Cleanup introduces NO new identity concept: an enabled
 * `AssetSafeCleanup` operation flows into the EXISTING `RecipeHash`
 * (whole-recipe hash, includes every operation) and its capability/
 * implementation version flows into the EXISTING `ToolchainIdentity` via the
 * caller-supplied `CapabilityManifest` -- an absent cleanup operation never
 * perturbs a legacy identity (RSP-6G-B decision record).
 */

/** RSP-6G-B1: the format marker of an {@link AssetSafeCleanupSnapshot} value. */
export const ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION = "rsp6gb.assetSafeCleanupSnapshot.v1" as const;
export type AssetSafeCleanupSnapshotVersion = typeof ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION;

/** RSP-6G-B1: the format marker of an {@link AssetSafeCleanupPlan} value. */
export const ASSET_SAFE_CLEANUP_PLAN_VERSION = "rsp6gb.assetSafeCleanupPlan.v1" as const;
export type AssetSafeCleanupPlanVersion = typeof ASSET_SAFE_CLEANUP_PLAN_VERSION;

/** RSP-6G-B1: the format marker of an {@link AssetSafeCleanupEvidence} value. */
export const ASSET_SAFE_CLEANUP_EVIDENCE_VERSION = "rsp6gb.assetSafeCleanupEvidence.v1" as const;
export type AssetSafeCleanupEvidenceVersion = typeof ASSET_SAFE_CLEANUP_EVIDENCE_VERSION;

/**
 * RSP-6G-B1: this package's own pure planner implementation version. No
 * upstream third-party dependency participates (RSP-6G-B forbids a new
 * dependency, in particular any `@gltf-transform/functions` prune/dedup), so
 * this is a plain RSP-owned string. Any change that can alter which
 * resources are proven safe (and therefore which resources the derived
 * Document loses) MUST change this string -- it is what the toolchain
 * identity records.
 */
export const RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION = "rsp6g-b1-asset-safe-cleanup-v1" as const;

/**
 * RSP-6G-B1: the real semantic capability NAME for the Asset-Safe Cleanup
 * planner+applier -- a plain, versionless capability KEY (the identity-
 * sensitive VERSION is {@link RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION},
 * carried alongside it, never folded into the key).
 */
export const ASSET_SAFE_CLEANUP_CAPABILITY = "ASSET_SAFE_CLEANUP" as const;
