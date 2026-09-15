/**
 * Preservation feature policy, silent-loss prohibition, and animation
 * semantic baseline (RSP-2E, Source 16 §F/§G/§L/§M).
 *
 * This module represents WHAT must be preserved and under what discipline
 * — it does not implement any transformation, simplification, weight
 * normalization, morph remapping, animation resampling, or retargeting.
 * See the RSP-2E architecture record for the full non-goal list.
 */

const PRESERVATION_FEATURE_VALUES = [
  "positions",
  "normals",
  "tangents",
  "uvSets",
  "vertexColors",
  "customAttributes",
  "skinJointsWeights",
  "morphTargets",
  "animations",
  "cameras",
  "lights",
  "instancing",
  "knownExtensions",
  "unknownExtensions",
  "extrasMetadata",
] as const;

/** Every Source-16-governed preservation feature. */
export type PreservationFeature = (typeof PRESERVATION_FEATURE_VALUES)[number];

export const PRESERVATION_FEATURES: readonly PreservationFeature[] = PRESERVATION_FEATURE_VALUES;

export function isPreservationFeature(value: unknown): value is PreservationFeature {
  return (
    typeof value === "string" &&
    (PRESERVATION_FEATURE_VALUES as readonly string[]).includes(value)
  );
}

const PRESERVATION_SCOPE_VALUES = ["ALWAYS", "WHERE_SUPPORTED", "PREFERRED"] as const;

/** How broadly a feature is expected to be preserved. */
export type PreservationScope = (typeof PRESERVATION_SCOPE_VALUES)[number];

export const PRESERVATION_SCOPES: readonly PreservationScope[] = PRESERVATION_SCOPE_VALUES;

const PRESERVATION_TRANSFORM_POLICY_VALUES = [
  "TRANSFORM_ALLOWED",
  "EXPLICIT_TRANSFORM_ONLY",
  "EXPLICIT_TRANSFORM_OR_REGENERATION",
  "CONDITIONAL_TRANSFORM",
  "DEDICATED_PROOF_REQUIRED_FOR_DESTRUCTIVE_TRANSFORM",
  "LIMITED_TRANSFORMATION",
  "EXPLICIT_MATERIALIZATION_ONLY",
  "GOVERNED_CONDITIONAL_TRANSFORM",
  "EXPLICIT_DROP_ONLY",
  "EXPLICIT_CLEANUP_POLICY",
] as const;

/**
 * How a feature may be transformed. Distinct policies per feature are the
 * point of this contract — Source 16 explicitly rejects collapsing this
 * into one boolean such as `preserve = true`.
 */
export type PreservationTransformPolicy = (typeof PRESERVATION_TRANSFORM_POLICY_VALUES)[number];

export const PRESERVATION_TRANSFORM_POLICIES: readonly PreservationTransformPolicy[] =
  PRESERVATION_TRANSFORM_POLICY_VALUES;

export interface PreservationFeaturePolicy {
  readonly feature: PreservationFeature;
  readonly preservationScope: PreservationScope;
  readonly transformPolicy: PreservationTransformPolicy;
  /**
   * Source-16 §L: skin/joints/weights and morph targets require dedicated
   * proof before a DESTRUCTIVE transformation may be applied — ordinary
   * "generic geometry cleanup" proof is not sufficient.
   */
  readonly requiresDedicatedProofForDestructiveTransform: boolean;
  /** Whether this feature must first be classified before any transform decision (e.g. custom attributes, extensions). */
  readonly requiresClassification: boolean;
  /**
   * Source-16 §G: known preservation-sensitive source semantics may not be
   * silently dropped. `false` for every governed feature in this baseline
   * — see {@link isSilentDropPermitted}.
   */
  readonly silentDropAllowed: false;
  readonly notes: string;
}

const PRESERVATION_FEATURE_POLICIES: Readonly<Record<PreservationFeature, PreservationFeaturePolicy>> =
  {
    positions: {
      feature: "positions",
      preservationScope: "ALWAYS",
      transformPolicy: "TRANSFORM_ALLOWED",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes:
        "Inspect and preserve; transform (e.g. coordinate conversion) is allowed; never silently dropped.",
    },
    normals: {
      feature: "normals",
      preservationScope: "ALWAYS",
      transformPolicy: "EXPLICIT_TRANSFORM_ONLY",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes:
        "Inspect and preserve; transform must be explicit, never an incidental side effect of a positions transform; never silently dropped.",
    },
    tangents: {
      feature: "tangents",
      preservationScope: "ALWAYS",
      transformPolicy: "EXPLICIT_TRANSFORM_OR_REGENERATION",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect and preserve; explicit transform or explicit regeneration; never silently dropped.",
    },
    uvSets: {
      feature: "uvSets",
      preservationScope: "ALWAYS",
      transformPolicy: "EXPLICIT_TRANSFORM_ONLY",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect and preserve; explicit transform; never silently dropped.",
    },
    vertexColors: {
      feature: "vertexColors",
      preservationScope: "ALWAYS",
      transformPolicy: "EXPLICIT_TRANSFORM_ONLY",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect and preserve; explicit transform; never silently dropped.",
    },
    customAttributes: {
      feature: "customAttributes",
      preservationScope: "ALWAYS",
      transformPolicy: "CONDITIONAL_TRANSFORM",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: true,
      silentDropAllowed: false,
      notes: "Inspect and classify; transform is conditional on that classification; never silently dropped.",
    },
    skinJointsWeights: {
      feature: "skinJointsWeights",
      preservationScope: "ALWAYS",
      transformPolicy: "DEDICATED_PROOF_REQUIRED_FOR_DESTRUCTIVE_TRANSFORM",
      requiresDedicatedProofForDestructiveTransform: true,
      requiresClassification: false,
      silentDropAllowed: false,
      notes:
        "Inspect and preserve; a destructive transform requires dedicated proof, distinct from generic geometry cleanup; never silently dropped.",
    },
    morphTargets: {
      feature: "morphTargets",
      preservationScope: "ALWAYS",
      transformPolicy: "DEDICATED_PROOF_REQUIRED_FOR_DESTRUCTIVE_TRANSFORM",
      requiresDedicatedProofForDestructiveTransform: true,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect and preserve; a destructive transform requires dedicated proof; never silently dropped.",
    },
    animations: {
      feature: "animations",
      preservationScope: "ALWAYS",
      transformPolicy: "EXPLICIT_TRANSFORM_ONLY",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect and preserve; transformation only when explicit; never silently dropped.",
    },
    cameras: {
      feature: "cameras",
      preservationScope: "WHERE_SUPPORTED",
      transformPolicy: "LIMITED_TRANSFORMATION",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect and preserve where supported; transformation is limited; never silently dropped.",
    },
    lights: {
      feature: "lights",
      preservationScope: "WHERE_SUPPORTED",
      transformPolicy: "LIMITED_TRANSFORMATION",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect and preserve where supported; transformation is limited; never silently dropped.",
    },
    instancing: {
      feature: "instancing",
      preservationScope: "ALWAYS",
      transformPolicy: "EXPLICIT_MATERIALIZATION_ONLY",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes:
        "Inspect and preserve; materialization (instance to unique geometry) only when explicit; never silently dropped.",
    },
    knownExtensions: {
      feature: "knownExtensions",
      preservationScope: "ALWAYS",
      transformPolicy: "GOVERNED_CONDITIONAL_TRANSFORM",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: true,
      silentDropAllowed: false,
      notes: "Inspect; governed policy per extension; conditional transformation; never silently dropped.",
    },
    unknownExtensions: {
      feature: "unknownExtensions",
      preservationScope: "PREFERRED",
      transformPolicy: "EXPLICIT_DROP_ONLY",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: true,
      silentDropAllowed: false,
      notes:
        "Inspect; preserve or block by default; dropping only through an explicit operation; never silently dropped.",
    },
    extrasMetadata: {
      feature: "extrasMetadata",
      preservationScope: "PREFERRED",
      transformPolicy: "EXPLICIT_CLEANUP_POLICY",
      requiresDedicatedProofForDestructiveTransform: false,
      requiresClassification: false,
      silentDropAllowed: false,
      notes: "Inspect; preservation preferred; cleanup only through an explicit policy; no silent destructive cleanup.",
    },
  };

/** Looks up the {@link PreservationFeaturePolicy} for a governed feature. */
export function getPreservationFeaturePolicy(
  feature: PreservationFeature,
): PreservationFeaturePolicy {
  return PRESERVATION_FEATURE_POLICIES[feature];
}

/** All governed policies, in {@link PRESERVATION_FEATURES} order. */
export function listPreservationFeaturePolicies(): readonly PreservationFeaturePolicy[] {
  return PRESERVATION_FEATURES.map((feature) => PRESERVATION_FEATURE_POLICIES[feature]);
}

/**
 * Source-16 §G, made mechanically observable: whether silent drop is
 * permitted for a known preservation feature. Always `false` for every
 * feature in this baseline — this helper exists so callers query the
 * contract rather than re-encode the rule themselves. There is
 * deliberately no `force: true`-style escape hatch; an explicit future
 * lossy operation is a distinct, separately authorized decision, not a
 * bypass of this query.
 */
export function isSilentDropPermitted(feature: PreservationFeature): boolean {
  return PRESERVATION_FEATURE_POLICIES[feature].silentDropAllowed;
}

const ANIMATION_PRESERVATION_ASPECT_VALUES = [
  "targetIdentity",
  "keyframeOrdering",
  "interpolationType",
  "duration",
  "transformMeaning",
] as const;

/**
 * Source-16 §M: animation preservation is not just "keep the clip" — it
 * covers each of these aspects. RSP-2E represents this vocabulary only; it
 * does not implement animation processing, resampling, or retargeting.
 */
export type AnimationPreservationAspect = (typeof ANIMATION_PRESERVATION_ASPECT_VALUES)[number];

export const ANIMATION_PRESERVATION_ASPECTS: readonly AnimationPreservationAspect[] =
  ANIMATION_PRESERVATION_ASPECT_VALUES;

const ANIMATION_INTERPOLATION_TYPE_VALUES = ["STEP", "LINEAR", "CUBIC_SPLINE"] as const;

/** Known animation interpolation vocabulary (Source 16 §M, glTF-aligned naming). */
export type AnimationInterpolationType = (typeof ANIMATION_INTERPOLATION_TYPE_VALUES)[number];

export const ANIMATION_INTERPOLATION_TYPES: readonly AnimationInterpolationType[] =
  ANIMATION_INTERPOLATION_TYPE_VALUES;
