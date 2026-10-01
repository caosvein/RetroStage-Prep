/**
 * RSP-6G-C: the closed role / relevance vocabulary that later policy work
 * (RSP-6G-D calibrated catalog, RSP-6G-E evaluation) consumes, plus the
 * version marker of the RSP-6G-C policy MECHANICS.
 *
 * VOCABULARY ONLY. Nothing here infers a role or a relevance from
 * geometry, file names, an `assetClass` string or any other evidence -- a
 * caller supplies each value explicitly, or supplies `UNSPECIFIED`. There
 * is no `HERO_PROP` (hero-prop policy is a production-tier concern that is
 * not claimed here), no automatic classification, and no production
 * policy table keyed by these values.
 *
 * CONSERVATIVE UNCERTAINTY: `UNSPECIFIED` is never a hidden default that
 * loosens a decision. The one mechanic RSP-6G-C defines over it is the
 * Reference View Rig's raster-size rule (`geometry-reference-rig.ts`): an
 * `UNSPECIFIED` relevance resolves to a raster size at least as large as
 * every explicitly supplied size, i.e. it never yields LESS preservation
 * evidence than a known choice would.
 */

/** RSP-6G-C: `STATIC_PROP` / `ENVIRONMENT_MODULE` are the first-loop roles; `UNSPECIFIED` is the honest "not supplied" value. No `HERO_PROP`. */
export const GEOMETRY_ASSET_ROLES = ["STATIC_PROP", "ENVIRONMENT_MODULE", "UNSPECIFIED"] as const;
export type GeometryAssetRole = (typeof GEOMETRY_ASSET_ROLES)[number];
export function isGeometryAssetRole(value: unknown): value is GeometryAssetRole {
  return typeof value === "string" && (GEOMETRY_ASSET_ROLES as readonly string[]).includes(value);
}

/**
 * RSP-6G-C: screen-relevance hints, in canonical order from most to least
 * demanding. In the rig an orthographic silhouette has no distance, so
 * relevance is expressed purely as RASTER SIZE (a smaller raster stands in
 * for "farther"); the numeric sizes are always caller-supplied.
 */
export const GEOMETRY_RELEVANCE_HINTS = ["CLOSE_VIEW", "MID_VIEW", "DISTANT", "UNSPECIFIED"] as const;
export type GeometryRelevanceHint = (typeof GEOMETRY_RELEVANCE_HINTS)[number];
export function isGeometryRelevanceHint(value: unknown): value is GeometryRelevanceHint {
  return typeof value === "string" && (GEOMETRY_RELEVANCE_HINTS as readonly string[]).includes(value);
}

/**
 * RSP-6G-C: version marker for the policy MECHANICS as a whole (rig +
 * full-coverage gate-policy builder + exact-prepared-basis target
 * resolution + precision-only tier shape). It is provenance/evidence for
 * resolution records; it is NOT `ToolchainIdentity` material and never
 * participates in `RecipeHash` by itself (the numbers a mechanic emits do).
 */
export const GEOMETRY_POLICY_MECHANICS_VERSION = "rsp6g.policyMechanics.v1" as const;
export type GeometryPolicyMechanicsVersion = typeof GEOMETRY_POLICY_MECHANICS_VERSION;
