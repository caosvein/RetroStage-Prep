/**
 * RSP-6B prompt §2/§18: `prepareGeometry` -- the single top-level pure
 * function this module exports, mirroring `geometry-semantic-report.ts`'s
 * own "one input in, one result out" shape. Resolves coordinate
 * normalization, assesses every implemented repair kind, and -- only
 * when `policy.applyAutoSafeRepairs` is true -- applies the AUTO_SAFE
 * ones (degenerate-triangle removal, then cascading unreferenced-vertex
 * pruning) to produce a deterministic {@link GeometryPreparationResult}.
 *
 * This is NORMALIZATION & SAFE TECHNICAL REPAIR only (RSP-6B §2): no
 * simplification/decimation, no low-poly target, no aesthetic candidate
 * generation. A triangle/vertex-count reduction here is ALWAYS
 * attributable solely to proven technical-degeneracy removal, never
 * called "low poly" (RSP-6B §12).
 */
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import { resolveGeometryNormalization } from "./coordinate-conversion.ts";
import {
  assessCoordinateNormalizationRepair,
  assessDegenerateTriangleRemovalRepair,
  assessUnreferencedVertexPruneRepair,
  dispositionAllowsApplication,
  orderRepairAssessments,
  type KnownInvalidGeometryFacts,
} from "./repair-assessment.ts";
import { GEOMETRY_PREPARATION_VERSION } from "./preparation-version.ts";
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";
import type { AnalyzedEvidence } from "./analysis-completeness.ts";
import type {
  GeometryAppliedRepair,
  GeometryPreparationInput,
  GeometryPreparationPolicy,
  GeometryPreparationResult,
  GeometryRepairEvidenceReason,
} from "./preparation-types.ts";

function triangleCountForModeAndCount(mode: GeometryPrimitiveMode, indexed: boolean, indexCount: number, vertexCount: number): number | undefined {
  const n = indexed ? indexCount : vertexCount;
  switch (mode) {
    case "TRIANGLES":
      return Math.floor(n / 3);
    case "TRIANGLE_STRIP":
    case "TRIANGLE_FAN":
      return Math.max(0, n - 2);
    default:
      return undefined;
  }
}

/**
 * RSP-6B CORR3 (2026-09-24): proves a supplied
 * `GeometryPreparationTranslationEligibilityEvidence` actually belongs to
 * the primitive being prepared, using only the existing RSP-4/RSP-6A
 * identity model already on both sides (never a new hash system) --
 * every field `GeometryAnalysisIdentity` declares participates, including
 * `contentSelectionIdentityValue` (CORR2 left this field deliberately
 * uncompared, which independent review correctly flagged: it is the
 * governed RSP-4 logical-content selection authority RSP-6A production
 * already binds into geometry semantic reports, so two identities that
 * agree on structural position but disagree on logical-content selection
 * must NOT be treated as "the same primitive"). Exact `===` comparison on
 * an optional string field already gives the required fail-closed
 * semantics with no extra branching: `undefined === undefined` is a match
 * (both omit it), equal strings match, and `undefined` vs. a present
 * string -- or two different present strings -- never match.
 */
function identitiesMatch(a: GeometryAnalysisIdentity, b: GeometryAnalysisIdentity): boolean {
  return (
    a.sourceGraphHash === b.sourceGraphHash &&
    a.primitiveLocatorValue === b.primitiveLocatorValue &&
    a.meshLocatorValue === b.meshLocatorValue &&
    a.contentSelectionIdentityValue === b.contentSelectionIdentityValue
  );
}

/**
 * RSP-6B CORR2 (2026-09-24): "we did not check it" must never become "it
 * passed" (this package's own `AnalyzedEvidence` discipline). `MEASURED`
 * (a definite answer was actually computed) and `NOT_APPLICABLE` (the
 * check genuinely does not apply to this primitive) both count as
 * POSITIVELY complete; `SKIPPED_RESOURCE_LIMIT` and `UNAVAILABLE` do not
 * -- both mean the check was needed but never actually ran.
 */
function isRequiredEvidencePositivelyComplete(evidence: AnalyzedEvidence<number>): boolean {
  return evidence.completeness === "MEASURED" || evidence.completeness === "NOT_APPLICABLE";
}

/**
 * RSP-6B §2/§4/§18: the single top-level entry point. `input` reuses
 * RSP-6A-produced evidence (never re-derives classification/eligibility);
 * `policy` controls whether AUTO_SAFE repairs are actually applied
 * (mutation) or only assessed (dry run/report mode -- RSP-6B §26 note:
 * this function itself never touches git, the filesystem, or any real
 * attribute array -- "applying" a repair here means computing the
 * INDEX-ONLY plan a format-specific adapter will later use, per RSP-6B
 * §9's ownership split; see `packages/intake`'s adapter for the part that
 * actually mutates real accessor data).
 */
export function prepareGeometry(
  input: GeometryPreparationInput,
  policy: GeometryPreparationPolicy,
): GeometryPreparationResult {
  const knownInvalidGeometry: KnownInvalidGeometryFacts = {
    nonFinitePositionCount: input.nonFinitePositionCount,
    invalidIndexTriangleCount: input.invalidIndexTriangleCount,
  };

  const normalization = resolveGeometryNormalization({
    ...(input.sourceCoordinateConvention !== undefined ? { sourceConvention: input.sourceCoordinateConvention } : {}),
    ...(input.explicitConversionDescriptor !== undefined ? { explicitConversionDescriptor: input.explicitConversionDescriptor } : {}),
  });

  const coordinateAssessment = assessCoordinateNormalizationRepair({
    normalization,
    mode: input.mode,
    hasSkinJointsWeights: input.hasSkinJointsWeights,
    morphTargetCount: input.morphTargetCount,
    knownInvalidGeometry,
  });

  const degenerateResult = assessDegenerateTriangleRemovalRepair({
    mode: input.mode,
    indexed: input.indexed,
    vertexCount: input.vertexCount,
    indices: input.indices,
    knownInvalidGeometry,
  });

  const pruneResult = assessUnreferencedVertexPruneRepair({
    vertexCount: input.vertexCount,
    knownInvalidGeometry,
    vertexStreamKnowledge: input.vertexStreamKnowledge,
    degenerateTriangleOutcome: degenerateResult.plan,
    indexed: input.indexed,
    indices: input.indices,
  });

  const repairAssessments = orderRepairAssessments([coordinateAssessment, degenerateResult.assessment, pruneResult.assessment]);

  const appliedRepairs: GeometryAppliedRepair[] = [];
  const indexCountBefore = input.indices !== undefined ? input.indices.length : 0;
  const triangleCountBefore = triangleCountForModeAndCount(input.mode, input.indexed, indexCountBefore, input.vertexCount);

  let vertexCountAfter = input.vertexCount;
  let triangleCountAfter = triangleCountBefore;
  let vertexRemapPlan: GeometryPreparationResult["vertexRemapPlan"];
  let countsChangedOnlyDueToTechnicalCleanup = false;

  if (policy.applyAutoSafeRepairs) {
    if (
      dispositionAllowsApplication(degenerateResult.assessment.disposition) &&
      degenerateResult.plan !== undefined &&
      degenerateResult.plan.applicable &&
      degenerateResult.plan.removedTriangleIndices.length > 0
    ) {
      appliedRepairs.push({
        kind: "DEGENERATE_TRIANGLE_REMOVAL",
        summary: `Removed ${String(degenerateResult.plan.removedTriangleIndices.length)} repeated-index degenerate triangle(s).`,
        countsBefore: { triangleCount: degenerateResult.plan.originalTriangleCount },
        countsAfter: { triangleCount: degenerateResult.plan.survivingTriangleIndices.length },
      });
      triangleCountAfter = degenerateResult.plan.survivingTriangleIndices.length;
      countsChangedOnlyDueToTechnicalCleanup = true;
    }

    if (
      dispositionAllowsApplication(pruneResult.assessment.disposition) &&
      pruneResult.plan !== undefined &&
      pruneResult.plan.survivingOriginalVertexIndices.length < pruneResult.plan.originalVertexCount
    ) {
      const prunedCount = pruneResult.plan.originalVertexCount - pruneResult.plan.survivingOriginalVertexIndices.length;
      appliedRepairs.push({
        kind: "UNREFERENCED_VERTEX_PRUNE",
        summary: `Pruned ${String(prunedCount)} vertex(es) unreferenced by any surviving triangle; every declared vertex-domain stream remapped consistently.`,
        countsBefore: { vertexCount: pruneResult.plan.originalVertexCount },
        countsAfter: { vertexCount: pruneResult.plan.survivingOriginalVertexIndices.length },
      });
      vertexCountAfter = pruneResult.plan.survivingOriginalVertexIndices.length;
      vertexRemapPlan = pruneResult.plan;
      countsChangedOnlyDueToTechnicalCleanup = true;
    }
  }

  const reviewRequiredReasons: GeometryRepairEvidenceReason[] = [];
  const blockedReasons: GeometryRepairEvidenceReason[] = [];
  for (const assessment of repairAssessments) {
    if (assessment.disposition === "REVIEW_REQUIRED") {
      reviewRequiredReasons.push(...assessment.reasons);
    } else if (assessment.disposition === "UNSAFE_TO_REPAIR") {
      blockedReasons.push(...assessment.reasons);
    }
  }

  const hasKnownInvalidGeometry =
    (input.nonFinitePositionCount.completeness === "MEASURED" && input.nonFinitePositionCount.value > 0) ||
    (input.invalidIndexTriangleCount.completeness === "MEASURED" && input.invalidIndexTriangleCount.value > 0);

  // RSP-6B CORR1 blocker 4 (2026-09-24): "ready for RSP-6C" must reflect
  // whether the REQUIRED normalization prerequisite actually holds, not
  // merely "no known-invalid required geometry." Independent review
  // correctly found the previous formula (`!hasKnownInvalidGeometry`
  // alone) could report READY while coordinate normalization was
  // UNSAFE_TO_REPAIR (preservation-sensitive content uncovered) or
  // REVIEW_REQUIRED (an unproven/ambiguous source convention) -- i.e.
  // while no normalized derived basis had actually been established.
  //
  // `coordinateAssessment.disposition === "AUTO_SAFE"` is, by
  // construction after the CORR1 blocker-2 correction above, true in
  // exactly one case: `ALREADY_NEUTRAL_NO_OP` (a declared source
  // convention proven to already match neutral -- "the admitted adapter
  // has independently established neutral semantics"). Every other
  // normalization outcome (SOURCE_CONVENTION_UNKNOWN,
  // INVALID_CONVERSION_DESCRIPTOR, or any EXPLICIT_CONVERSION_RESOLVED
  // case at all, since that repair kind can no longer resolve AUTO_SAFE)
  // correctly makes this `false`.
  //
  // This deliberately does NOT gate on the degenerate-triangle-removal or
  // unreferenced-vertex-prune assessments' own dispositions: those are
  // OPTIONAL technical-cleanup evidence, not a normalization prerequisite
  // -- a primitive with a fully-established neutral basis but an
  // unproven-safe-to-prune vertex-stream set is still a valid, ready
  // basis for RSP-6C to consume; the unresolved cleanup item is surfaced
  // in `reviewRequiredReasons`, never treated as blocking readiness (this
  // is the same distinction the RSP-6B prompt's own test-matrix item L
  // and this file's own now-corrected `readyForDownstreamSimplification`
  // test draw explicitly).
  //
  // RSP-6B CORR2 (2026-09-24) -- the final downstream-readiness blocker:
  // the formula above is still insufficient on its own, because it says
  // nothing about whether RSP-6C's later TOPOLOGY-CHANGING translation is
  // itself semantically permitted for this primitive (skinned geometry,
  // morph targets, a singular/mirrored effective transform, unresolved
  // orientation, etc. -- evidence this format-neutral module was never
  // given and must not re-derive from positions/indices/coordinate
  // convention alone), and because "no invalid index/position was
  // MEASURED" is not the same claim as "this primitive's malformed-
  // geometry evidence was actually checked." Both gaps are closed below,
  // entirely additively -- neither reopens the CORR1 formula above, which
  // remains a necessary (but no longer sufficient) condition.
  const downstreamReadinessBlockedReasons: GeometryRepairEvidenceReason[] = [];

  const nonFiniteEvidenceComplete = isRequiredEvidencePositivelyComplete(input.nonFinitePositionCount);
  const invalidIndexEvidenceComplete = isRequiredEvidencePositivelyComplete(input.invalidIndexTriangleCount);
  if (!nonFiniteEvidenceComplete) {
    downstreamReadinessBlockedReasons.push({
      code: "GEOMETRY_PREP_REQUIRED_EVIDENCE_INCOMPLETE",
      message: `Non-finite-position evidence was not positively established (completeness: ${input.nonFinitePositionCount.completeness}); "not checked" is never treated as "checked and safe" for RSP-6C readiness.`,
    });
  }
  if (!invalidIndexEvidenceComplete) {
    downstreamReadinessBlockedReasons.push({
      code: "GEOMETRY_PREP_REQUIRED_EVIDENCE_INCOMPLETE",
      message: `Invalid-index-triangle evidence was not positively established (completeness: ${input.invalidIndexTriangleCount.completeness}); "not checked" is never treated as "checked and safe" for RSP-6C readiness.`,
    });
  }

  let translationEligibilityPermitsReadiness = false;
  if (input.translationEligibility === undefined) {
    downstreamReadinessBlockedReasons.push({
      code: "GEOMETRY_PREP_TRANSLATION_ELIGIBILITY_NOT_SUPPLIED",
      message: "No RSP-6A translation-eligibility evidence was supplied for this primitive; readiness for RSP-6C's topology-changing translation cannot be established without RSP-6A's own accepted eligibility decision.",
    });
  } else if (!identitiesMatch(input.translationEligibility.identity, input.identity)) {
    downstreamReadinessBlockedReasons.push({
      code: "GEOMETRY_PREP_TRANSLATION_ELIGIBILITY_IDENTITY_MISMATCH",
      message: "The supplied RSP-6A translation-eligibility evidence is bound to a different primitive identity than this preparation input; it is treated as not supplied rather than trusted for the wrong primitive.",
    });
  } else if (input.translationEligibility.eligibility.status === "ELIGIBLE") {
    translationEligibilityPermitsReadiness = true;
  } else {
    // BLOCKED or REVIEW_REQUIRED: RSP-6A's own accepted decision is
    // never overridden here -- neither status is automatic readiness,
    // and RSP-6A's own reasons are passed through verbatim so a caller
    // sees exactly why (skinned geometry, morph targets, a singular/
    // mirrored world transform, unresolved orientation, etc.).
    downstreamReadinessBlockedReasons.push(...input.translationEligibility.eligibility.reasons);
  }

  const readyForDownstreamSimplification =
    !hasKnownInvalidGeometry &&
    coordinateAssessment.disposition === "AUTO_SAFE" &&
    nonFiniteEvidenceComplete &&
    invalidIndexEvidenceComplete &&
    translationEligibilityPermitsReadiness;

  return {
    preparationVersion: GEOMETRY_PREPARATION_VERSION,
    identity: input.identity,
    normalization,
    repairAssessments,
    appliedRepairs,
    vertexRemapPlan,
    metrics: {
      vertexCountBefore: input.vertexCount,
      vertexCountAfter,
      triangleCountBefore,
      triangleCountAfter,
      countsChangedOnlyDueToTechnicalCleanup,
    },
    readyForDownstreamSimplification,
    reviewRequiredReasons,
    blockedReasons,
    downstreamReadinessBlockedReasons,
  };
}
