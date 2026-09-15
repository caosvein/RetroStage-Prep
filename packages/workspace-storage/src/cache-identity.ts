/**
 * Prep-owned cache identity material and deterministic cache-key
 * construction (RSP-2F, Source 17 §6; hardened by RSP-2F-CORR1 blocker 2).
 *
 * This module consumes ALREADY-RESOLVED opaque identity strings; it never
 * computes SourceGraphHash, recipe identity, toolchain identity, output
 * identity, or profile identity itself -- those belong to future
 * canonical/planning milestones (RSP-3/RSP-4, Source 10/18). A cache key
 * built here is cache/derived-value identity only; it is not a claim about
 * output reproducibility, and it must never be built from a filesystem
 * path or filename alone (Source 17 §6: "A cache key based only on
 * filename/path is forbidden.").
 *
 * `CacheIdentityMaterial` is deliberately OPAQUE/factory-only
 * (RSP-2F-CORR1): it is a module-private `unique symbol`-branded type, the
 * same narrow pattern used for `JobStorageAuthorization`
 * (`worker-storage.ts`) and RSP-2D's `ProcessingJobId`. An ordinary object
 * literal is NOT structurally assignable to `CacheIdentityMaterial` --
 * only {@link createCacheIdentityMaterial} can produce one, so malformed
 * identity can never reach {@link computeCacheKey} or
 * `evaluateCacheFreshness` (cache-invalidation.ts) by construction. The
 * factory also snapshots every supplied value into fresh, frozen objects
 * (including nested mask/retarget/motion-delivery groups) so a caller
 * mutating their own input object after construction can never change
 * already-validated identity semantics.
 */

import { createHash } from "node:crypto";

/** Explicit cache-key serialization format/version. Bump only for an incompatible key-shape change. */
export const CACHE_KEY_FORMAT_VERSION = "rsp-cache-key-v1" as const;
export type CacheKeyFormatVersion = typeof CACHE_KEY_FORMAT_VERSION;

/** Mask-related identity group. If supplied, ALL fields are required (Source 17 §6, RSP-2F §G). */
export interface MaskIdentityGroup {
  readonly sourceContentIdentity: string;
  readonly descriptorIdentity: string;
  readonly resampleParametersIdentity: string;
}

/** Retarget-related identity group. If supplied, ALL fields are required (RSP-2F §G). */
export interface RetargetIdentityGroup {
  readonly profileIdentity: string;
  readonly targetSkeletonIdentity: string;
}

/** Motion-delivery identity. May remain absent for cache values that do not depend on motion-delivery mode. */
export interface MotionDeliveryIdentityGroup {
  readonly motionDeliveryModeIdentity: string;
}

/** The validated identity fields, prior to branding. Module-private -- external code names the branded {@link CacheIdentityMaterial} type instead. */
interface CacheIdentityMaterialData {
  /** Private derived-value namespace identity -- prevents distinct derived-value kinds from colliding under otherwise-identical operation identity. Not canonical project identity. */
  readonly cacheValueKind: string;
  readonly sourceGraphHash: string;
  readonly resolvedRecipeOrOperationIdentity: string;
  readonly toolchainFingerprint: string;
  readonly algorithmVersionIdentity: string;
  readonly operationParametersIdentity: string;
  readonly semanticNormalizationVersion: string;
  readonly outputFormatEncodingIdentity?: string;
  readonly mask?: MaskIdentityGroup;
  readonly retarget?: RetargetIdentityGroup;
  readonly motionDelivery?: MotionDeliveryIdentityGroup;
}

declare const cacheIdentityMaterialBrand: unique symbol;

/**
 * Fully-validated, opaque cache identity material -- the output of
 * {@link createCacheIdentityMaterial}. `semanticNormalizationVersion` is
 * REQUIRED (RSP-2F §D): callers must supply the authoritative
 * `ASSET_SEMANTICS_NORMALIZATION_VERSION` exported by
 * `@retrostage-prep/asset-semantics` once the orchestration layer that
 * physically wires the two packages together exists. This package does
 * not import that package and does not define its own copy of that
 * version string -- see this module's and `index.ts`'s doc comments.
 *
 * Opaque/factory-only (RSP-2F-CORR1): a plain object literal is not
 * structurally assignable to this type without an explicit unsafe type
 * escape, because the module-private brand cannot be named outside this
 * file. The phantom brand property is never assigned at runtime.
 */
export type CacheIdentityMaterial = CacheIdentityMaterialData & {
  readonly [cacheIdentityMaterialBrand]: true;
};

/**
 * Raw, not-yet-validated input to {@link createCacheIdentityMaterial}.
 * Mask/retarget groups may be partially supplied here so the constructor
 * can reject incompleteness explicitly rather than silently accepting it.
 * (Intentionally NOT branded -- this is the untrusted input shape.)
 */
export interface CacheIdentityMaterialInput {
  readonly cacheValueKind: string;
  readonly sourceGraphHash: string;
  readonly resolvedRecipeOrOperationIdentity: string;
  readonly toolchainFingerprint: string;
  readonly algorithmVersionIdentity: string;
  readonly operationParametersIdentity: string;
  readonly semanticNormalizationVersion: string;
  readonly outputFormatEncodingIdentity?: string;
  readonly mask?: Partial<MaskIdentityGroup>;
  readonly retarget?: Partial<RetargetIdentityGroup>;
  readonly motionDelivery?: MotionDeliveryIdentityGroup;
}

const REQUIRED_CORE_FIELDS: readonly (keyof CacheIdentityMaterialInput)[] = [
  "cacheValueKind",
  "sourceGraphHash",
  "resolvedRecipeOrOperationIdentity",
  "toolchainFingerprint",
  "algorithmVersionIdentity",
  "operationParametersIdentity",
  "semanticNormalizationVersion",
];

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

const MASK_GROUP_FIELDS: readonly (keyof MaskIdentityGroup)[] = [
  "sourceContentIdentity",
  "descriptorIdentity",
  "resampleParametersIdentity",
];

const RETARGET_GROUP_FIELDS: readonly (keyof RetargetIdentityGroup)[] = [
  "profileIdentity",
  "targetSkeletonIdentity",
];

/**
 * Validates and constructs {@link CacheIdentityMaterial} from raw input.
 * Throws `TypeError` on any missing/empty required field, or on a
 * partially-supplied mask/retarget group (RSP-2F §G: "Do not allow a
 * partially supplied mask group"). Never normalizes away a meaningful
 * identity difference (values are kept verbatim, not trimmed/lowercased).
 *
 * RSP-2F-CORR1: builds fresh nested objects for `mask`/`retarget`/
 * `motionDelivery` (never a reference to the caller's own input objects),
 * freezes each nested group and the final material, and returns the
 * branded, opaque type -- this is the ONLY supported constructor.
 */
export function createCacheIdentityMaterial(
  input: CacheIdentityMaterialInput,
): CacheIdentityMaterial {
  for (const field of REQUIRED_CORE_FIELDS) {
    if (!isNonEmptyString(input[field])) {
      throw new TypeError(
        `createCacheIdentityMaterial: required identity field "${field}" must be a non-empty string.`,
      );
    }
  }

  if (
    input.outputFormatEncodingIdentity !== undefined &&
    !isNonEmptyString(input.outputFormatEncodingIdentity)
  ) {
    throw new TypeError(
      'createCacheIdentityMaterial: "outputFormatEncodingIdentity", when supplied, must be a non-empty string.',
    );
  }

  let mask: MaskIdentityGroup | undefined;
  if (input.mask !== undefined) {
    const rawMask = input.mask;
    const missing = MASK_GROUP_FIELDS.filter((field) => !isNonEmptyString(rawMask[field]));
    if (missing.length > 0) {
      throw new TypeError(
        `createCacheIdentityMaterial: partial mask identity group -- missing/empty field(s): ${missing.join(", ")}. If mask identity is supplied, all fields are required.`,
      );
    }
    mask = Object.freeze({
      sourceContentIdentity: rawMask.sourceContentIdentity as string,
      descriptorIdentity: rawMask.descriptorIdentity as string,
      resampleParametersIdentity: rawMask.resampleParametersIdentity as string,
    });
  }

  let retarget: RetargetIdentityGroup | undefined;
  if (input.retarget !== undefined) {
    const rawRetarget = input.retarget;
    const missing = RETARGET_GROUP_FIELDS.filter((field) => !isNonEmptyString(rawRetarget[field]));
    if (missing.length > 0) {
      throw new TypeError(
        `createCacheIdentityMaterial: partial retarget identity group -- missing/empty field(s): ${missing.join(", ")}. If retarget identity is supplied, all fields are required.`,
      );
    }
    retarget = Object.freeze({
      profileIdentity: rawRetarget.profileIdentity as string,
      targetSkeletonIdentity: rawRetarget.targetSkeletonIdentity as string,
    });
  }

  let motionDelivery: MotionDeliveryIdentityGroup | undefined;
  if (input.motionDelivery !== undefined) {
    if (!isNonEmptyString(input.motionDelivery.motionDeliveryModeIdentity)) {
      throw new TypeError(
        'createCacheIdentityMaterial: "motionDelivery.motionDeliveryModeIdentity", when supplied, must be a non-empty string.',
      );
    }
    motionDelivery = Object.freeze({
      motionDeliveryModeIdentity: input.motionDelivery.motionDeliveryModeIdentity,
    });
  }

  const data: CacheIdentityMaterialData = Object.freeze({
    cacheValueKind: input.cacheValueKind,
    sourceGraphHash: input.sourceGraphHash,
    resolvedRecipeOrOperationIdentity: input.resolvedRecipeOrOperationIdentity,
    toolchainFingerprint: input.toolchainFingerprint,
    algorithmVersionIdentity: input.algorithmVersionIdentity,
    operationParametersIdentity: input.operationParametersIdentity,
    semanticNormalizationVersion: input.semanticNormalizationVersion,
    ...(input.outputFormatEncodingIdentity !== undefined
      ? { outputFormatEncodingIdentity: input.outputFormatEncodingIdentity }
      : {}),
    ...(mask !== undefined ? { mask } : {}),
    ...(retarget !== undefined ? { retarget } : {}),
    ...(motionDelivery !== undefined ? { motionDelivery } : {}),
  });

  return data as CacheIdentityMaterial;
}

/** A deterministic, hashed cache key plus the format version it was built with. */
export interface CacheKey {
  readonly formatVersion: CacheKeyFormatVersion;
  readonly hash: string;
}

/**
 * Fixed, explicitly-ordered tuple representation of
 * {@link CacheIdentityMaterial}. `null` is used as an explicit
 * "field/group absent" sentinel so an absent optional field can never
 * collide with a present value (all required fields are already validated
 * non-empty, so `null` cannot collide with a legitimate value there
 * either).
 */
function toCanonicalOrderedTuple(material: CacheIdentityMaterial): readonly (string | null)[] {
  return [
    CACHE_KEY_FORMAT_VERSION,
    material.cacheValueKind,
    material.sourceGraphHash,
    material.resolvedRecipeOrOperationIdentity,
    material.toolchainFingerprint,
    material.algorithmVersionIdentity,
    material.operationParametersIdentity,
    material.semanticNormalizationVersion,
    material.outputFormatEncodingIdentity ?? null,
    material.mask?.sourceContentIdentity ?? null,
    material.mask?.descriptorIdentity ?? null,
    material.mask?.resampleParametersIdentity ?? null,
    material.retarget?.profileIdentity ?? null,
    material.retarget?.targetSkeletonIdentity ?? null,
    material.motionDelivery?.motionDeliveryModeIdentity ?? null,
  ];
}

/**
 * Deterministically computes a {@link CacheKey} from validated cache
 * identity material. Equivalent material always produces an identical key;
 * any materially relevant identity change produces a different key. This
 * is cache identity only -- it is not a claim that translation outputs
 * are bitwise reproducible.
 */
export function computeCacheKey(material: CacheIdentityMaterial): CacheKey {
  const tuple = toCanonicalOrderedTuple(material);
  const serialized = JSON.stringify(tuple);
  const hash = createHash("sha256").update(serialized, "utf8").digest("hex");
  return { formatVersion: CACHE_KEY_FORMAT_VERSION, hash };
}
