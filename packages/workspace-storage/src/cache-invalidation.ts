/**
 * Cache freshness evaluation and Source-18 declared-invalidation
 * consumption (RSP-2F, Source 17 SS7/SS27).
 *
 * Both functions here are pure: they compare opaque identity/tag values
 * supplied by the caller. Neither function touches the filesystem, and
 * neither may be used to infer "the cache is current" from "the cache
 * file exists" -- that conflation is exactly what Source 17 SS7 forbids.
 */

import type { CacheIdentityMaterial } from "./cache-identity.ts";

const CACHE_STALE_REASON_VALUES = [
  "CACHE_VALUE_KIND_CHANGED",
  "SOURCE_GRAPH_CHANGED",
  "RECIPE_OR_OPERATION_CHANGED",
  "TOOLCHAIN_CHANGED",
  "ALGORITHM_VERSION_CHANGED",
  "OPERATION_PARAMETERS_CHANGED",
  "SEMANTIC_NORMALIZATION_CHANGED",
  "OUTPUT_FORMAT_ENCODING_CHANGED",
  "MASK_IDENTITY_CHANGED",
  "RETARGET_IDENTITY_CHANGED",
  "MOTION_DELIVERY_MODE_CHANGED",
] as const;

export type CacheStaleReason = (typeof CACHE_STALE_REASON_VALUES)[number];

export const CACHE_STALE_REASONS: readonly CacheStaleReason[] = CACHE_STALE_REASON_VALUES;

export function isCacheStaleReason(value: unknown): value is CacheStaleReason {
  return typeof value === "string" && (CACHE_STALE_REASON_VALUES as readonly string[]).includes(value);
}

export type CacheFreshnessResult =
  | { readonly status: "CURRENT" }
  | { readonly status: "STALE"; readonly reasons: readonly CacheStaleReason[] };

function maskIdentityEqual(
  a: CacheIdentityMaterial["mask"],
  b: CacheIdentityMaterial["mask"],
): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return (
    a.sourceContentIdentity === b.sourceContentIdentity &&
    a.descriptorIdentity === b.descriptorIdentity &&
    a.resampleParametersIdentity === b.resampleParametersIdentity
  );
}

function retargetIdentityEqual(
  a: CacheIdentityMaterial["retarget"],
  b: CacheIdentityMaterial["retarget"],
): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return a.profileIdentity === b.profileIdentity && a.targetSkeletonIdentity === b.targetSkeletonIdentity;
}

/**
 * Compares stored cache identity against current identity and returns an
 * explicit CURRENT/STALE+reasons result. Never inspects the filesystem;
 * never treats physical cache existence as evidence of currency (Source 17
 * SS7). Does not delete anything -- that is a future GC concern (RSP-2F SSL).
 */
export function evaluateCacheFreshness(
  stored: CacheIdentityMaterial,
  current: CacheIdentityMaterial,
): CacheFreshnessResult {
  const reasons: CacheStaleReason[] = [];

  if (stored.cacheValueKind !== current.cacheValueKind) reasons.push("CACHE_VALUE_KIND_CHANGED");
  if (stored.sourceGraphHash !== current.sourceGraphHash) reasons.push("SOURCE_GRAPH_CHANGED");
  if (stored.resolvedRecipeOrOperationIdentity !== current.resolvedRecipeOrOperationIdentity) {
    reasons.push("RECIPE_OR_OPERATION_CHANGED");
  }
  if (stored.toolchainFingerprint !== current.toolchainFingerprint) reasons.push("TOOLCHAIN_CHANGED");
  if (stored.algorithmVersionIdentity !== current.algorithmVersionIdentity) {
    reasons.push("ALGORITHM_VERSION_CHANGED");
  }
  if (stored.operationParametersIdentity !== current.operationParametersIdentity) {
    reasons.push("OPERATION_PARAMETERS_CHANGED");
  }
  if (stored.semanticNormalizationVersion !== current.semanticNormalizationVersion) {
    reasons.push("SEMANTIC_NORMALIZATION_CHANGED");
  }
  if ((stored.outputFormatEncodingIdentity ?? null) !== (current.outputFormatEncodingIdentity ?? null)) {
    reasons.push("OUTPUT_FORMAT_ENCODING_CHANGED");
  }
  if (!maskIdentityEqual(stored.mask, current.mask)) reasons.push("MASK_IDENTITY_CHANGED");
  if (!retargetIdentityEqual(stored.retarget, current.retarget)) reasons.push("RETARGET_IDENTITY_CHANGED");
  if (
    (stored.motionDelivery?.motionDeliveryModeIdentity ?? null) !==
    (current.motionDelivery?.motionDeliveryModeIdentity ?? null)
  ) {
    reasons.push("MOTION_DELIVERY_MODE_CHANGED");
  }

  if (reasons.length === 0) return { status: "CURRENT" };
  return { status: "STALE", reasons };
}

/**
 * Source-18 declared-invalidation consumption (Source 17 SS27, RSP-2F SSH).
 *
 * `cacheEntryDependencyTags` are opaque tags a cache entry declares itself
 * dependent on; `operationInvalidatesTags` are the Source-18-owned
 * `invalidates` tags a translation operation declares. This function does
 * not know or guess what either set of tags "means" -- it only computes
 * the exact intersection. No substring matching, no filename heuristics,
 * no implicit "this operation probably affects textures" logic.
 */
export type DeclaredInvalidationResult =
  | { readonly invalidated: false }
  | { readonly invalidated: true; readonly matchedTags: readonly string[] };

export function evaluateDeclaredInvalidation(
  cacheEntryDependencyTags: readonly string[],
  operationInvalidatesTags: readonly string[],
): DeclaredInvalidationResult {
  const invalidatesSet = new Set(operationInvalidatesTags);
  const matchedTags = cacheEntryDependencyTags.filter((tag) => invalidatesSet.has(tag));
  if (matchedTags.length === 0) return { invalidated: false };
  return { invalidated: true, matchedTags };
}
