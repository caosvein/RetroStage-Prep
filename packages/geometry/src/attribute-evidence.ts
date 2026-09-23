/**
 * RSP-6A prompt §21/§22: UV/material structural evidence and vertex-color/
 * custom-attribute classification. Reuses
 * `@retrostage-prep/asset-semantics`'s `PreservationFeature` policy
 * (`uvSets`, `vertexColors`, `customAttributes`) rather than inventing a
 * second preservation vocabulary (RSP-6A prompt §22/architecture §4:
 * `asset-semantics` remains the authority for preservation
 * classification). This module never regenerates UVs, never atlases,
 * never performs seam-aware decimation (that is RSP-6E's candidate-
 * preservation evidence, not RSP-6A's -- prompt §21/§41).
 */
import { getPreservationFeaturePolicy, type PreservationFeaturePolicy } from "@retrostage-prep/asset-semantics";
import type { GeometryAttributePresenceEvidence } from "./primitive-input.ts";

export interface UvSetEvidence {
  readonly count: number;
  readonly semantics: readonly string[];
  readonly policy: PreservationFeaturePolicy;
}

export interface VertexColorEvidence {
  readonly present: boolean;
  readonly semantics: readonly string[];
  readonly policy: PreservationFeaturePolicy;
}

/**
 * A custom attribute (glTF application-specific `_`-prefixed semantic) is
 * always classified, never silently dropped (RSP-6A prompt §22): RSP-6A
 * itself cannot prove a custom attribute is safe across a future topology
 * remap, so every one found here is reported `UNRESOLVED` -- eligibility
 * aggregation (`eligibility.ts`) treats that as review-worthy, not as an
 * automatic pass.
 */
export interface CustomAttributeEvidence {
  readonly semantic: string;
  readonly count: number;
  readonly classification: "UNRESOLVED_REQUIRES_REVIEW";
}

export interface AttributeStructuralEvidence {
  readonly uvSets: UvSetEvidence;
  readonly vertexColors: VertexColorEvidence;
  readonly customAttributes: readonly CustomAttributeEvidence[];
  readonly jointsWeightsSemantics: readonly string[];
}

function isUvSemantic(semantic: string): boolean {
  return semantic.startsWith("TEXCOORD_");
}
function isColorSemantic(semantic: string): boolean {
  return semantic.startsWith("COLOR_");
}
function isJointsOrWeightsSemantic(semantic: string): boolean {
  return semantic.startsWith("JOINTS_") || semantic.startsWith("WEIGHTS_");
}
function isKnownCoreSemantic(semantic: string): boolean {
  return (
    semantic === "POSITION" ||
    semantic === "NORMAL" ||
    semantic === "TANGENT" ||
    isUvSemantic(semantic) ||
    isColorSemantic(semantic) ||
    isJointsOrWeightsSemantic(semantic)
  );
}
/** glTF custom application-specific attributes are `_`-prefixed by convention. */
function isCustomSemantic(semantic: string): boolean {
  return semantic.startsWith("_") || !isKnownCoreSemantic(semantic);
}

export function analyzeAttributeStructure(
  attributePresence: readonly GeometryAttributePresenceEvidence[],
): AttributeStructuralEvidence {
  const uvSemantics = attributePresence.filter((a) => isUvSemantic(a.semantic)).map((a) => a.semantic).sort();
  const colorSemantics = attributePresence.filter((a) => isColorSemantic(a.semantic)).map((a) => a.semantic).sort();
  const jointsWeightsSemantics = attributePresence
    .filter((a) => isJointsOrWeightsSemantic(a.semantic))
    .map((a) => a.semantic)
    .sort();
  const customAttributes: CustomAttributeEvidence[] = attributePresence
    .filter((a) => isCustomSemantic(a.semantic))
    .map((a) => ({ semantic: a.semantic, count: a.count, classification: "UNRESOLVED_REQUIRES_REVIEW" as const }))
    .sort((a, b) => a.semantic.localeCompare(b.semantic));

  return {
    uvSets: { count: uvSemantics.length, semantics: uvSemantics, policy: getPreservationFeaturePolicy("uvSets") },
    vertexColors: {
      present: colorSemantics.length > 0,
      semantics: colorSemantics,
      policy: getPreservationFeaturePolicy("vertexColors"),
    },
    customAttributes,
    jointsWeightsSemantics,
  };
}

export interface MaterialBoundaryEvidence {
  readonly materialLocatorValue: string | undefined;
  readonly hasMaterial: boolean;
}

export function analyzeMaterialBoundary(materialLocatorValue: string | undefined): MaterialBoundaryEvidence {
  return { materialLocatorValue, hasMaterial: materialLocatorValue !== undefined };
}
