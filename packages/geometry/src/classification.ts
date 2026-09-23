/**
 * RSP-6A prompt §12: static vs. preservation-sensitive classification.
 * RSP-6's first quality target is static props/environment; skinned and
 * morph-target geometry are inspectable but their topology-changing
 * eligibility is BLOCKED under current first-loop authority (prompt §12,
 * reinforced by `@retrostage-prep/asset-semantics`'s `skinJointsWeights`/
 * `morphTargets` `DEDICATED_PROOF_REQUIRED_FOR_DESTRUCTIVE_TRANSFORM`
 * policy, which this module reuses rather than re-deciding).
 */
import { getPreservationFeaturePolicy } from "@retrostage-prep/asset-semantics";
import type { GeometryPreservationSensitivity } from "./primitive-input.ts";
import { isSupportedForTopologyChangingTranslation, type GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";

export const GEOMETRY_CLASSIFICATIONS = ["STATIC", "PRESERVATION_SENSITIVE"] as const;
export type GeometryClassification = (typeof GEOMETRY_CLASSIFICATIONS)[number];

export interface ClassificationResult {
  readonly classification: GeometryClassification;
  readonly hasSkinJointsWeights: boolean;
  readonly morphTargetCount: number;
  readonly modeSupportedForTopologyChangingTranslation: boolean;
  readonly skinPolicyNotes: string;
  readonly morphPolicyNotes: string;
}

export function classifyGeometry(
  mode: GeometryPrimitiveMode,
  preservation: GeometryPreservationSensitivity,
): ClassificationResult {
  const isPreservationSensitive = preservation.hasSkinJointsWeights || preservation.morphTargetCount > 0;
  return {
    classification: isPreservationSensitive ? "PRESERVATION_SENSITIVE" : "STATIC",
    hasSkinJointsWeights: preservation.hasSkinJointsWeights,
    morphTargetCount: preservation.morphTargetCount,
    modeSupportedForTopologyChangingTranslation: isSupportedForTopologyChangingTranslation(mode),
    skinPolicyNotes: getPreservationFeaturePolicy("skinJointsWeights").notes,
    morphPolicyNotes: getPreservationFeaturePolicy("morphTargets").notes,
  };
}
