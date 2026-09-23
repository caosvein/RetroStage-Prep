/**
 * RSP-6A prompt §10/§33: aggregates every evidence layer into one
 * explainable ELIGIBLE / REVIEW_REQUIRED / BLOCKED outcome for later
 * RSP-6 topology-changing translation. This is a PRE-topology semantic
 * eligibility axis only (RSP-6A addendum C) -- it is not, and must never
 * be read as, a Source 11 candidate-quality tier
 * (READY/READY_WITH_WARNINGS/REVIEW_REQUIRED/UNSAFE_TO_AUTO_TRANSLATE/
 * BLOCKED), which applies to an actual translated candidate that does not
 * exist yet at RSP-6A.
 *
 * Reasons are appended in one fixed, hardcoded evaluation order (never
 * Map/Set iteration order) so the same evidence always yields the same
 * `reasons` array (RSP-6A prompt §29/§33 determinism).
 */
import type { GeometryDiagnosticCode } from "./geometry-diagnostic.ts";
import type { ClassificationResult } from "./classification.ts";
import type { OccurrenceTransformAnalysis } from "./transform-analysis.ts";
import type { OrientationAnalysis } from "./orientation-analysis.ts";
import type { NormalEvidence, TangentEvidence } from "./normal-tangent-analysis.ts";
import type { AttributeStructuralEvidence } from "./attribute-evidence.ts";
import type { AnalyzedEvidence } from "./analysis-completeness.ts";

export const GEOMETRY_TRANSLATION_ELIGIBILITY_STATUSES = ["ELIGIBLE", "REVIEW_REQUIRED", "BLOCKED"] as const;
export type GeometryTranslationEligibilityStatus = (typeof GEOMETRY_TRANSLATION_ELIGIBILITY_STATUSES)[number];

export interface EligibilityReason {
  readonly code: GeometryDiagnosticCode;
  readonly message: string;
}

export interface GeometryTranslationEligibility {
  readonly status: GeometryTranslationEligibilityStatus;
  /** Deterministically ordered; empty only when `status === "ELIGIBLE"`. */
  readonly reasons: readonly EligibilityReason[];
}

export interface EligibilityAggregationInput {
  readonly classification: ClassificationResult;
  readonly occurrenceTransforms: readonly OccurrenceTransformAnalysis[];
  readonly orientation: OrientationAnalysis;
  readonly normals: NormalEvidence;
  readonly tangents: TangentEvidence;
  readonly attributes: AttributeStructuralEvidence;
  /**
   * CORR2 (blocker A): independent review found that known invalid
   * required geometry -- non-finite POSITION data, out-of-range/non-
   * integer triangle indices -- produced diagnostics but did not
   * necessarily affect `aggregateEligibility()`'s own status. Both counts
   * are supplied here (mirroring `GeometrySemanticReport`'s own top-level
   * `nonFinitePositionCount`/`invalidIndexTriangleCount` fields, computed
   * once by the caller and passed in rather than re-derived) so this
   * function can BLOCK on them directly, deterministically, rather than
   * leaving malformed geometry as merely a visual warning.
   */
  readonly nonFinitePositionCount: AnalyzedEvidence<number>;
  readonly invalidIndexTriangleCount: AnalyzedEvidence<number>;
}

export function aggregateEligibility(input: EligibilityAggregationInput): GeometryTranslationEligibility {
  const blocked: EligibilityReason[] = [];
  const review: EligibilityReason[] = [];

  if (!input.classification.modeSupportedForTopologyChangingTranslation) {
    blocked.push({
      code: "GEOMETRY_UNSUPPORTED_PRIMITIVE_MODE",
      message: "Primitive mode is not a supported triangle-family mode for RSP-6 topology-changing translation.",
    });
  }
  if (input.classification.hasSkinJointsWeights) {
    blocked.push({
      code: "GEOMETRY_SKINNED_TOPOLOGY_TRANSLATION_UNSUPPORTED",
      message: "Skinned geometry (joints/weights present); topology-changing translation is blocked for RSP-6's first loop pending a dedicated supported path.",
    });
  }
  if (input.classification.morphTargetCount > 0) {
    blocked.push({
      code: "GEOMETRY_MORPH_TARGET_TOPOLOGY_TRANSLATION_REQUIRES_PROOF",
      message: `Geometry carries ${String(input.classification.morphTargetCount)} morph target(s); topology-changing simplification requires dedicated proof (Source 16) not yet available.`,
    });
  }
  if (input.occurrenceTransforms.some((o) => o.singular)) {
    blocked.push({
      code: "GEOMETRY_SINGULAR_TRANSFORM",
      message: "At least one occurrence's transform is numerically singular; topology translation semantics cannot be resolved safely under it.",
    });
  }
  // CORR2 (blocker C): a LOCAL occurrence transform can be identity while
  // a PARENT in the scene hierarchy introduces mirroring/singularity, so
  // eligibility must not rely on local flags alone -- see
  // `transform-analysis.ts`'s `world` evidence and this same function's
  // REVIEW_REQUIRED checks below for the non-blocking world-mirrored/
  // world-non-uniform-scale counterparts. A world-singular transform is
  // blocking for the same reason a local-singular one already is: the
  // EFFECTIVE (world) transform this occurrence actually renders under is
  // numerically degenerate, whatever its own local matrix says.
  if (input.occurrenceTransforms.some((o) => o.world.completeness === "MEASURED" && o.world.value.singular)) {
    blocked.push({
      code: "GEOMETRY_SINGULAR_TRANSFORM",
      message: "At least one occurrence's EFFECTIVE (world) transform is numerically singular, even though its own local transform is not; topology translation semantics cannot be resolved safely under it.",
    });
  }
  // CORR2 (blocker A): known invalid required geometry must prevent
  // topology-changing translation, not merely produce a diagnostic.
  // Gated on MEASURED (never on SKIPPED_RESOURCE_LIMIT/UNAVAILABLE, which
  // already correctly elevate to REVIEW_REQUIRED below via
  // `orientation.state`'s own completeness) -- this only fires when the
  // scan genuinely ran and genuinely found invalid data, never when it
  // simply didn't run.
  if (input.nonFinitePositionCount.completeness === "MEASURED" && input.nonFinitePositionCount.value > 0) {
    blocked.push({
      code: "GEOMETRY_NON_FINITE_POSITION",
      message: `${String(input.nonFinitePositionCount.value)} vertex position(s) contain non-finite (NaN/Infinity) components; topology-changing translation cannot proceed on invalid required geometry.`,
    });
  }
  if (input.invalidIndexTriangleCount.completeness === "MEASURED" && input.invalidIndexTriangleCount.value > 0) {
    blocked.push({
      code: "GEOMETRY_INVALID_INDEX",
      message: `${String(input.invalidIndexTriangleCount.value)} triangle(s) reference an out-of-range or non-integer index; topology-changing translation cannot proceed on invalid required geometry.`,
    });
  }

  if (blocked.length === 0) {
    if (input.occurrenceTransforms.some((o) => o.mirrored)) {
      review.push({
        code: "GEOMETRY_MIRRORED_TRANSFORM",
        message: "At least one occurrence has a mirrored (negative-determinant) transform.",
      });
    }
    // CORR2 (blocker C): world-mirrored evidence, distinct from the
    // local-mirrored check above -- a parent transform can introduce
    // mirroring even when this occurrence's own local matrix does not
    // (test: parent mirrored + child local identity). Both are reported;
    // neither replaces the other, since they answer different questions
    // ("is THIS node's own transform mirrored" vs. "is what actually
    // renders on screen mirrored").
    else if (input.occurrenceTransforms.some((o) => o.world.completeness === "MEASURED" && o.world.value.mirrored)) {
      review.push({
        code: "GEOMETRY_MIRRORED_TRANSFORM",
        message: "At least one occurrence's EFFECTIVE (world) transform is mirrored, even though its own local transform is not.",
      });
    }
    if (input.occurrenceTransforms.some((o) => o.nonUniformScale)) {
      review.push({
        code: "GEOMETRY_NON_UNIFORM_SCALE",
        message: "At least one occurrence has non-uniform scale across its transform's basis columns.",
      });
    }
    // CORR2 (blocker C): world-non-uniform-scale evidence, only reported
    // when it can be reliably measured (a resolved world matrix was
    // available) -- see `transform-analysis.ts`'s `world` evidence shape.
    else if (input.occurrenceTransforms.some((o) => o.world.completeness === "MEASURED" && o.world.value.nonUniformScale)) {
      review.push({
        code: "GEOMETRY_NON_UNIFORM_SCALE",
        message: "At least one occurrence's EFFECTIVE (world) transform has non-uniform scale, even though its own local transform does not.",
      });
    }
    if (input.orientation.state.completeness === "MEASURED" && input.orientation.state.value === "SUSPICIOUS") {
      review.push({
        code: "GEOMETRY_WINDING_INCONSISTENT",
        message: "Adjacent-triangle winding is inconsistent on at least one shared edge.",
      });
    } else if (input.orientation.state.completeness === "MEASURED" && input.orientation.state.value === "AMBIGUOUS") {
      review.push({
        code: "GEOMETRY_ORIENTATION_AMBIGUOUS",
        message: "Open boundary and/or non-manifold edges are present; a unique 'outside' cannot be safely inferred.",
      });
    } else if (input.orientation.state.completeness === "SKIPPED_RESOURCE_LIMIT") {
      review.push({
        code: "GEOMETRY_DIAGNOSTIC_SKIPPED_RESOURCE_LIMIT",
        message: "Deep topology/orientation analysis was skipped because triangle count exceeds the execution-safety budget.",
      });
    } else if (input.orientation.state.completeness === "UNAVAILABLE") {
      review.push({
        code: "GEOMETRY_DIAGNOSTIC_SKIPPED_RESOURCE_LIMIT",
        message: "Deep topology/orientation analysis was not completed: raw geometry buffers were not supplied to this analysis.",
      });
    }
    if (input.attributes.customAttributes.length > 0) {
      review.push({
        code: "GEOMETRY_CUSTOM_ATTRIBUTE_PRESERVATION_UNRESOLVED",
        message: `${String(input.attributes.customAttributes.length)} custom attribute(s) present and not yet classified as safe across a future topology remap.`,
      });
    }
    if (
      input.normals.validity.completeness === "MEASURED" &&
      (input.normals.validity.value.nonFiniteCount > 0 || input.normals.validity.value.nearZeroLengthCount > 0)
    ) {
      review.push({
        code: "GEOMETRY_NORMALS_INVALID",
        message: "Existing normal data contains non-finite or near-zero-length values.",
      });
    }
    if (input.tangents.materialUsesNormalMap === true) {
      const presenceKnown = input.tangents.presence.completeness === "MEASURED";
      const isPresent = presenceKnown && input.tangents.presence.completeness === "MEASURED" && input.tangents.presence.value.present;
      const invalidMeasured =
        input.tangents.validity.completeness === "MEASURED" &&
        (input.tangents.validity.value.nonFiniteCount > 0 ||
          input.tangents.validity.value.nearZeroLengthCount > 0 ||
          input.tangents.validity.value.invalidHandednessCount > 0);
      const tangentsMissingOrInvalid = (presenceKnown && !isPresent) || invalidMeasured;
      if (tangentsMissingOrInvalid) {
        review.push({
          code: "GEOMETRY_TANGENTS_INVALID",
          message: "Assigned material uses tangent-space normal mapping, but tangent data is missing or invalid; future technical repair may be required.",
        });
      }
    }
  }

  if (blocked.length > 0) {
    return { status: "BLOCKED", reasons: blocked };
  }
  if (review.length > 0) {
    return { status: "REVIEW_REQUIRED", reasons: review };
  }
  return { status: "ELIGIBLE", reasons: [] };
}
