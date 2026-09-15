/**
 * Compressed-source feature compatibility policy (RSP-2E, Source 16 §J).
 *
 * RSP-2E admits NO decoder for any compressed source feature. This module
 * represents the compatibility RULE future intake must obey — it does not
 * implement Draco, KTX2/Basis, or any other decoder, and it does not
 * partially interpret compressed content.
 */

const COMPRESSED_SOURCE_FEATURE_VALUES = [
  "KHR_draco_mesh_compression",
  "KHR_texture_basisu",
] as const;

/** Compressed glTF source features Source 16 requires a compatibility rule for. */
export type CompressedSourceFeature = (typeof COMPRESSED_SOURCE_FEATURE_VALUES)[number];

export const COMPRESSED_SOURCE_FEATURES: readonly CompressedSourceFeature[] =
  COMPRESSED_SOURCE_FEATURE_VALUES;

export function isCompressedSourceFeature(value: unknown): value is CompressedSourceFeature {
  return (
    typeof value === "string" &&
    (COMPRESSED_SOURCE_FEATURE_VALUES as readonly string[]).includes(value)
  );
}

/**
 * RSP-2E's admitted source-decoder set: empty. Admitting a decoder is a
 * separately authorized, future decision — see the RSP-2E architecture
 * record's explicit non-goals.
 */
export const ADMITTED_SOURCE_DECODERS: readonly CompressedSourceFeature[] = [];

/**
 * Source decoding requires a separately admitted decoder capability.
 * Output encoding/"cooking" (Prep re-compressing content it produces) is a
 * distinct responsibility with its own separate admission — admitting a
 * feature here for SOURCE DECODE never implies output-encoding admission.
 */
export const COMPRESSED_SOURCE_POLICY_SCOPE = "source-decode-only" as const;
export type CompressedSourcePolicyScope = typeof COMPRESSED_SOURCE_POLICY_SCOPE;

const SOURCE_FEATURE_COMPATIBILITY_STATUS_VALUES = [
  "SUPPORTED_SOURCE_FEATURE",
  "UNSUPPORTED_SOURCE_FEATURE",
] as const;

export type SourceFeatureCompatibilityStatus =
  (typeof SOURCE_FEATURE_COMPATIBILITY_STATUS_VALUES)[number];

export const SOURCE_FEATURE_COMPATIBILITY_STATUSES: readonly SourceFeatureCompatibilityStatus[] =
  SOURCE_FEATURE_COMPATIBILITY_STATUS_VALUES;

/**
 * Resolves whether a compressed source feature is currently usable, given
 * an admitted-decoder set (defaulting to {@link ADMITTED_SOURCE_DECODERS},
 * which is empty in RSP-2E). Pure and deterministic: without an admitted
 * decoder, affected source content is `UNSUPPORTED_SOURCE_FEATURE` —
 * never partially interpreted, never silently treated as absent/optional.
 */
export function resolveSourceFeatureCompatibility(
  feature: CompressedSourceFeature,
  admittedDecoders: readonly CompressedSourceFeature[] = ADMITTED_SOURCE_DECODERS,
): SourceFeatureCompatibilityStatus {
  return admittedDecoders.includes(feature)
    ? "SUPPORTED_SOURCE_FEATURE"
    : "UNSUPPORTED_SOURCE_FEATURE";
}
