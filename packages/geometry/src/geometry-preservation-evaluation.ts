/**
 * RSP-6E §38/§39/§40: the single, pure, headless top-level preservation-
 * evaluation entry point -- `evaluateGeometryCandidatePreservation`. Ties
 * together `geometry-preservation-raster.ts` (silhouette + thin-part),
 * `geometry-preservation-boundaries.ts` (UV-seam + material-boundary
 * retention), and `geometry-preservation-gate.ts` (precedence/status),
 * under one explicit, caller-supplied resource budget (RSP-6E §24 --
 * cheap metadata checked BEFORE any expensive allocation/scan).
 *
 * Deliberately called SEPARATELY from `createStaticGeometryCandidate`
 * (`static-candidate.ts`), not embedded inside it (RSP-6E §7 "separate
 * how the candidate is generated from how it is judged") -- the intake-
 * layer worker (RSP-6E §40) calls this function only for a `GENERATED`
 * static-geometry-candidate outcome, never fabricating evaluation
 * evidence for `NO_REDUCTION`/`NOT_READY_FOR_SIMPLIFICATION`/etc. (RSP-6E
 * §39).
 */
import type { AnalyzedEvidence } from "./analysis-completeness.ts";
import { measured, notApplicable, unavailable } from "./analysis-completeness.ts";
import {
  detectUvSeamProtectedEdges,
  evaluateMaterialBoundaryEvidence,
  evaluateUvSeamEvidence,
} from "./geometry-preservation-boundaries.ts";
import { evaluatePreservationGate, gateEvidenceCompletenessByKind } from "./geometry-preservation-gate.ts";
import type { EvaluatePreservationGateInput } from "./geometry-preservation-gate.ts";
import { deriveGeometryPreservationGateCoverage } from "./geometry-preservation-gate-coverage.ts";
import type { NormalQuantizationMetrics, TexcoordQuantizationMetrics } from "./geometry-attribute-quantization-types.ts";
import { computeFinalGeometryDegeneracy } from "./geometry-final-integrity.ts";
import {
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
} from "./geometry-preservation-version.ts";
import {
  computeSilhouetteViewMetrics,
  findReferenceViewBudgetViolation,
  findReferenceViewStructuralInvalidity,
  findThinRegionLossComponents,
  rasterizeSilhouetteMask,
} from "./geometry-preservation-raster.ts";
import type {
  GeometryCandidatePreservationEvaluation,
  GeometryCandidatePreservationEvaluationInput,
  GeometryCandidatePreservationEvaluationOutcome,
  GeometryPreservationAttributeQuantizationEvidence,
  GeometryPreservationAttributeQuantizationEvidenceInput,
  GeometryPreservationSilhouetteEvidence,
  GeometryPreservationSilhouetteViewMetrics,
  GeometryPreservationThinPartViewMetrics,
} from "./geometry-preservation-types.ts";
import {
  findAttributeQuantizationEvidenceInvalidity,
  findCandidatePositionsInvalidity,
  findDuplicateReferenceViewId,
  findGatePolicyInvalidity,
  findGatePolicySemanticInvalidity,
  findResourceBudgetInvalidity,
  findThinPartPolicyInvalidity,
} from "./geometry-preservation-validation.ts";

/**
 * RSP-6G-C (C2): projects the caller's explicit attribute-quantization
 * evidence states into completeness-tagged evidence. An absent input is the
 * legacy "no attribute quantization requested" state: both channels
 * `NOT_APPLICABLE`.
 */
function projectAttributeQuantizationEvidence(
  evidence: GeometryPreservationAttributeQuantizationEvidenceInput | undefined,
): GeometryPreservationAttributeQuantizationEvidence {
  if (evidence === undefined) {
    return {
      normal: notApplicable("no attribute-quantization evidence was supplied (NORMAL quantization not requested)."),
      texcoord: notApplicable("no attribute-quantization evidence was supplied (TEXCOORD quantization not requested)."),
    };
  }
  const normalInput = evidence.normal;
  const normal: AnalyzedEvidence<NormalQuantizationMetrics> =
    normalInput.kind === "MEASURED"
      ? measured(normalInput.metrics)
      : normalInput.kind === "UNAVAILABLE"
        ? unavailable(normalInput.reason)
        : notApplicable(normalInput.reason);
  const texcoordInput = evidence.texcoord;
  const texcoord: AnalyzedEvidence<readonly TexcoordQuantizationMetrics[]> =
    texcoordInput.kind === "MEASURED"
      ? measured(texcoordInput.sets)
      : texcoordInput.kind === "UNAVAILABLE"
        ? unavailable(texcoordInput.reason)
        : notApplicable(texcoordInput.reason);
  return { normal, texcoord };
}

export function evaluateGeometryCandidatePreservation(
  input: GeometryCandidatePreservationEvaluationInput,
): GeometryCandidatePreservationEvaluationOutcome {
  // --- Cheap shape validation (RSP-6E §24: before any expensive work). ---
  if (input.preparedPositions.length % 3 !== 0 || input.preparedPositions.length === 0) {
    return { kind: "INVALID_REQUEST", reason: `preparedPositions.length (${String(input.preparedPositions.length)}) must be a positive multiple of 3.` };
  }
  if (input.preparedIndices.length % 3 !== 0 || input.preparedIndices.length === 0) {
    return { kind: "INVALID_REQUEST", reason: `preparedIndices.length (${String(input.preparedIndices.length)}) must be a positive multiple of 3.` };
  }
  if (input.candidateIndices.length % 3 !== 0 || input.candidateIndices.length === 0) {
    return { kind: "INVALID_REQUEST", reason: `candidateIndices.length (${String(input.candidateIndices.length)}) must be a positive multiple of 3.` };
  }
  // RSP-6F-A Section 33/34: `candidatePositions` is OPTIONAL -- its
  // absence is the unchanged legacy path (no new validation needed).
  // When present, it must be shape/finiteness/index-compatible with
  // `candidateIndices` BEFORE any rasterization is attempted, so an
  // out-of-range candidate index against this new buffer can never
  // become a runtime array-access accident.
  if (input.candidatePositions !== undefined) {
    const candidatePositionsInvalidity = findCandidatePositionsInvalidity(input.candidatePositions, input.candidateIndices);
    if (candidatePositionsInvalidity !== undefined) {
      return { kind: "INVALID_REQUEST", reason: candidatePositionsInvalidity };
    }
  }

  // --- CORR1 Blocker D: strict configuration-shape validation, before
  // any per-view/expensive work, and before the existing budget-derived
  // RESOURCE_LIMIT checks below (a malformed budget/policy is an
  // INVALID_REQUEST, never a RESOURCE_LIMIT). ---
  const resourceBudgetInvalidity = findResourceBudgetInvalidity(input.resourceBudget);
  if (resourceBudgetInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: resourceBudgetInvalidity };
  }
  if (input.thinPartPolicy !== undefined) {
    const thinPartPolicyInvalidity = findThinPartPolicyInvalidity(input.thinPartPolicy);
    if (thinPartPolicyInvalidity !== undefined) {
      return { kind: "INVALID_REQUEST", reason: thinPartPolicyInvalidity };
    }
  }
  const gatePolicyInvalidity = findGatePolicyInvalidity(input.gatePolicy);
  if (gatePolicyInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: gatePolicyInvalidity };
  }
  // CORR3 Blocker 5: shape/range validity (immediately above) is not
  // enough -- a gate policy can pass every per-field check and still
  // express a constraint that can never actually gather the evidence it
  // constrains (e.g. a silhouette constraint with zero referenceViews).
  // This is the SAME shared check `parseCandidateLadderTierIntent`
  // (`@retrostage-prep/intake`) reuses at recipe-parse time -- enforced
  // here too so the real, running evaluation path fails closed
  // regardless of caller (RSP-6E CORR3 §11).
  // RSP-6G-C (C2): the optional attribute-quantization evidence is shape-
  // validated before the gate reads it, and which quantizations were
  // REQUESTED (a channel whose kind is not NOT_APPLICABLE; an absent input
  // means none) feeds the semantic-validity check below.
  if (input.attributeQuantizationEvidence !== undefined) {
    const attributeEvidenceInvalidity = findAttributeQuantizationEvidenceInvalidity(input.attributeQuantizationEvidence);
    if (attributeEvidenceInvalidity !== undefined) {
      return { kind: "INVALID_REQUEST", reason: attributeEvidenceInvalidity };
    }
  }
  const gatePolicySemanticInvalidity = findGatePolicySemanticInvalidity(
    input.gatePolicy,
    input.referenceViews.length,
    input.thinPartPolicy !== undefined,
    input.preservationIntent.protectUvSeams,
    {
      normal: input.attributeQuantizationEvidence !== undefined && input.attributeQuantizationEvidence.normal.kind !== "NOT_APPLICABLE",
      texcoord: input.attributeQuantizationEvidence !== undefined && input.attributeQuantizationEvidence.texcoord.kind !== "NOT_APPLICABLE",
    },
  );
  if (gatePolicySemanticInvalidity !== undefined) {
    return { kind: "INVALID_REQUEST", reason: gatePolicySemanticInvalidity };
  }
  const duplicateViewId = findDuplicateReferenceViewId(input.referenceViews);
  if (duplicateViewId !== undefined) {
    return { kind: "INVALID_REQUEST", reason: `referenceViews contains more than one entry with viewId "${duplicateViewId}"; every viewId must be unique.` };
  }

  const preparedTriangleCount = input.preparedIndices.length / 3;
  if (preparedTriangleCount > input.resourceBudget.maxInputTriangleCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `prepared triangle count (${String(preparedTriangleCount)}) exceeds the supplied resourceBudget.maxInputTriangleCount (${String(input.resourceBudget.maxInputTriangleCount)}) -- rejected before any evaluation work (RSP-6E §24).`,
    };
  }
  if (input.referenceViews.length > input.resourceBudget.maxReferenceViewCount) {
    return {
      kind: "RESOURCE_LIMIT",
      reason: `referenceViews.length (${String(input.referenceViews.length)}) exceeds the supplied resourceBudget.maxReferenceViewCount (${String(input.resourceBudget.maxReferenceViewCount)}).`,
    };
  }

  // --- Silhouette + thin-part evaluation, one reference view at a time. ---
  const perViewSilhouette: AnalyzedEvidence<GeometryPreservationSilhouetteViewMetrics>[] = [];
  const perViewThinParts: AnalyzedEvidence<GeometryPreservationThinPartViewMetrics>[] = [];
  let remainingRasterPixelBudget = input.resourceBudget.maxTotalRasterPixels;

  for (const view of input.referenceViews) {
    const structuralInvalidity = findReferenceViewStructuralInvalidity(view);
    if (structuralInvalidity !== undefined) {
      perViewSilhouette.push(unavailable(structuralInvalidity));
      perViewThinParts.push(unavailable(`reference view "${view.viewId}" is structurally invalid: ${structuralInvalidity}`));
      continue;
    }
    const budgetViolation = findReferenceViewBudgetViolation(view, input.resourceBudget, remainingRasterPixelBudget);
    if (budgetViolation !== undefined) {
      perViewSilhouette.push({ completeness: "SKIPPED_RESOURCE_LIMIT", reason: budgetViolation });
      perViewThinParts.push({ completeness: "SKIPPED_RESOURCE_LIMIT", reason: budgetViolation });
      continue;
    }
    remainingRasterPixelBudget -= view.rasterWidth * view.rasterHeight;

    const sourceRender = rasterizeSilhouetteMask(input.preparedPositions, input.preparedIndices, view);
    // RSP-6F-A Section 33/35: the source raster ALWAYS uses preparedPositions
    // (the reference/source geometry is never substituted); the candidate
    // raster uses candidatePositions when the caller supplied one, falling
    // back to preparedPositions -- byte-for-byte the legacy behavior -- when
    // it did not.
    const candidateRender = rasterizeSilhouetteMask(input.candidatePositions ?? input.preparedPositions, input.candidateIndices, view);
    if (sourceRender.kind === "NOT_RENDERABLE" || candidateRender.kind === "NOT_RENDERABLE") {
      const reason = sourceRender.kind === "NOT_RENDERABLE" ? sourceRender.reason : (candidateRender as { readonly reason: string }).reason;
      perViewSilhouette.push(unavailable(reason));
      perViewThinParts.push(unavailable(`view "${view.viewId}" is not renderable: ${reason}`));
      continue;
    }

    const metrics = computeSilhouetteViewMetrics(view.viewId, sourceRender.mask, candidateRender.mask);
    perViewSilhouette.push({ completeness: "MEASURED", value: metrics });

    if (input.thinPartPolicy === undefined) {
      perViewThinParts.push(notApplicable("thinPartPolicy was not supplied (RSP-6E §20 -- no hidden default threshold, so thin-part evaluation was not requested for this evaluation)."));
    } else {
      const thinResult = findThinRegionLossComponents(
        sourceRender.mask,
        candidateRender.mask,
        view.rasterWidth,
        view.rasterHeight,
        view.viewId,
        input.thinPartPolicy.thinRegionMaxDistancePixels,
        input.thinPartPolicy.minimumLostThinPixelsToFlag,
        input.resourceBudget.maxReportedThinRegionLocations,
      );
      perViewThinParts.push({
        completeness: "MEASURED",
        value: { viewId: view.viewId, flaggedLostThinComponentCount: thinResult.totalComponentCount, locations: thinResult.locations },
      });
    }
  }

  let worstMeasuredView: GeometryPreservationSilhouetteViewMetrics | undefined;
  let xorSum = 0;
  let xorCount = 0;
  for (const entry of perViewSilhouette) {
    if (entry.completeness !== "MEASURED") {
      continue;
    }
    if (entry.value.xorOverUnion !== undefined) {
      xorSum += entry.value.xorOverUnion;
      xorCount += 1;
      if (
        worstMeasuredView === undefined ||
        entry.value.xorOverUnion > (worstMeasuredView.xorOverUnion ?? -Infinity) ||
        (entry.value.xorOverUnion === worstMeasuredView.xorOverUnion && entry.value.viewId < worstMeasuredView.viewId)
      ) {
        worstMeasuredView = entry.value;
      }
    }
  }
  const silhouette: GeometryPreservationSilhouetteEvidence = {
    perView: perViewSilhouette,
    worstMeasuredView,
    meanXorOverUnionOfMeasuredViews: xorCount > 0 ? xorSum / xorCount : undefined,
  };

  // RSP-6F-C §9/§21/§22: the SAME final-position fallback already used for
  // the candidate silhouette/thin-part raster above (`input.candidatePositions
  // ?? input.preparedPositions`) -- computed once and reused for UV-seam/
  // material-boundary geometric-collapse detection and for
  // `finalGeometryDegeneracy` below, never a second, independently-
  // maintained copy of this fallback rule.
  const finalPositions = input.candidatePositions ?? input.preparedPositions;

  // --- UV-seam evidence (single call: evaluateUvSeamEvidence itself owns
  // the requested/uvChannel-undefined branching -- CORR1 A1 -- so this is
  // the ONE place that decides UV-seam evidence completeness, never a
  // second, independently-maintained copy of that branching). ---
  const uvSeams = evaluateUvSeamEvidence(
    input.uvSeamInput,
    input.candidateIndices,
    input.resourceBudget.maxProtectedEdgeCount,
    input.resourceBudget.maxReportedMissingEdgeLocations,
    finalPositions,
  );

  // --- Material-boundary evidence (CORR1 A2: explicit discriminated input). ---
  const materialBoundaries = evaluateMaterialBoundaryEvidence(
    input.materialBoundaryInput,
    input.candidateIndices,
    input.resourceBudget.maxProtectedEdgeCount,
    input.resourceBudget.maxReportedMissingEdgeLocations,
    finalPositions,
  );

  // --- Final-geometry degeneracy evidence (RSP-6F-C SS11/13/14/27): does
  // the SAME topology (candidateIndices) still describe non-degenerate
  // geometry once the FINAL positions are in place -- pre-existing
  // Stage-30 damage kept strictly distinct from Stage-40-INTRODUCED
  // damage, exact bit-stable equality only (no invented epsilon), bounded
  // by the SAME two resource-budget fields already governing this
  // evaluator (no new required GeometryPreservationResourceBudget field). ---
  const finalGeometryDegeneracy = computeFinalGeometryDegeneracy(
    input.candidateIndices,
    input.preparedPositions,
    finalPositions,
    input.resourceBudget.maxInputTriangleCount,
    input.resourceBudget.maxReportedMissingEdgeLocations,
  );

  // --- Gate. CORR2 Blocker 4/§9: the gate itself now derives both the
  // measured aggregate thin-part count AND partial-evidence completeness
  // from the raw per-view evidence -- this function no longer pre-reduces
  // it to a single scalar (see evaluatePreservationGate's own doc
  // comment). ---
  //
  // RSP-6G-C (C2): the gate additionally receives the evidence for its four
  // additive constraints -- the retained-but-collapsed protected-edge count
  // per category (with the SAME completeness as the category evidence it
  // derives from), the final-geometry degeneracy evidence, and the projected
  // attribute-quantization evidence. A policy that configures none of the
  // new keys ignores all of it, so a legacy recipe's gate result is
  // unchanged.
  const attributeQuantization = projectAttributeQuantizationEvidence(input.attributeQuantizationEvidence);
  const gateInput: EvaluatePreservationGateInput = {
    silhouette,
    thinParts: perViewThinParts,
    uvSeamsMissingCount:
      uvSeams.completeness === "MEASURED"
        ? { completeness: "MEASURED", value: uvSeams.value.candidateMissingProtectedEdgeCount }
        : uvSeams,
    materialBoundariesMissingCount:
      materialBoundaries.completeness === "MEASURED"
        ? { completeness: "MEASURED", value: materialBoundaries.value.candidateMissingProtectedEdgeCount }
        : materialBoundaries,
    gatePolicy: input.gatePolicy,
    finalGeometryDegeneracy,
    uvSeamsCollapsedRetainedCount:
      uvSeams.completeness === "MEASURED"
        ? { completeness: "MEASURED", value: uvSeams.value.candidateGeometricallyCollapsedRetainedEdgeCount }
        : uvSeams,
    materialBoundariesCollapsedRetainedCount:
      materialBoundaries.completeness === "MEASURED"
        ? { completeness: "MEASURED", value: materialBoundaries.value.candidateGeometricallyCollapsedRetainedEdgeCount }
        : materialBoundaries,
    normalQuantization: attributeQuantization.normal,
    texcoordQuantization: attributeQuantization.texcoord,
  };
  const gateResult = evaluatePreservationGate(gateInput);
  // RSP-6G-C (C2): coverage is derived AFTER the gate, from the same
  // evidence; it is never an input to the gate and never changes its result.
  const gateCoverage = deriveGeometryPreservationGateCoverage(input.gatePolicy, gateEvidenceCompletenessByKind(gateInput));

  const evaluation: GeometryCandidatePreservationEvaluation = {
    version: GEOMETRY_PRESERVATION_EVALUATION_VERSION,
    identity: input.identity,
    logicalOutputIdentity: input.logicalOutputIdentity,
    overallStatus: gateResult.overallStatus,
    silhouette,
    thinParts: perViewThinParts,
    uvSeams,
    materialBoundaries,
    finalGeometryDegeneracy,
    attributeQuantization,
    gateCoverage,
    diagnostics: gateResult.reasons,
    evaluator: {
      implementationCapability: GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
      implementationVersion: RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
      determinismClass: "LOGICALLY_DETERMINISTIC",
    },
  };
  return { kind: "EVALUATED", evaluation };
}

// Re-exported so callers/tests needing raw UV-seam edge detection (e.g.
// to build `provenMaterialBoundaryEdges`-style fixtures, or to assert on
// detection alone without a full evaluation) do not need a second,
// duplicated import path.
export { detectUvSeamProtectedEdges };
