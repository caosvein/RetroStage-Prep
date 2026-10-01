/**
 * RSP-6E §24 / CORR1 Blocker D: strict, fail-closed shape validation for
 * `evaluateGeometryCandidatePreservation`'s own CONFIGURATION inputs --
 * the resource budget, the thin-part policy, and the gate policy -- plus
 * the one cross-reference-view check (`referenceViews` duplicate
 * `viewId` detection) that cannot live inside the existing single-view
 * `findReferenceViewStructuralInvalidity` (`geometry-preservation-
 * raster.ts`), since it is inherently a whole-array concern.
 *
 * Every check here is cheap (pure scalar/array-shape inspection, no
 * geometry work) and runs BEFORE any per-view rasterization or boundary
 * detection -- CORR1 Blocker D's "reject NaN/Infinity/negative/
 * fractional/unknown values with no silent coercion", applied to the
 * evaluation's own inputs, not just the eventual measured evidence.
 */
import type {
  GeometryPreservationAttributeQuantizationEvidenceInput,
  GeometryPreservationConstraint,
  GeometryPreservationGatePolicy,
  GeometryPreservationReferenceView,
  GeometryPreservationResourceBudget,
  GeometryPreservationThinPartPolicy,
} from "./geometry-preservation-types.ts";
import { isGeometryPreservationConstraintViolationDisposition, isGeometryPreservationIncompleteEvidenceAction } from "./geometry-preservation-types.ts";
import type { NumericBuffer } from "./primitive-input.ts";

/**
 * RSP-6G-C (C2): which Stage-40 attribute quantizations the candidate's
 * resolved recipe REQUESTED. Read by `findGatePolicySemanticInvalidity` only;
 * `NO_ATTRIBUTE_QUANTIZATION_REQUESTED` is the value every pre-RSP-6G-C
 * (four-argument) call implicitly means.
 */
export interface GeometryPreservationAttributeQuantizationRequested {
  readonly normal: boolean;
  readonly texcoord: boolean;
}
export const NO_ATTRIBUTE_QUANTIZATION_REQUESTED: GeometryPreservationAttributeQuantizationRequested = { normal: false, texcoord: false };

function isPositiveFiniteInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value > 0;
}
function isNonNegativeFiniteInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}
function isUnitIntervalFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

const RESOURCE_BUDGET_POSITIVE_INTEGER_FIELDS: readonly (keyof GeometryPreservationResourceBudget)[] = [
  "maxInputTriangleCount",
  "maxProtectedEdgeCount",
  "maxReferenceViewCount",
  "maxRasterWidth",
  "maxRasterHeight",
  "maxTotalRasterPixels",
  "maxAttributeScalarCount",
  "maxEdgeRecordsForPreservationAnalysis",
  "maxReportedMissingEdgeLocations",
  "maxReportedThinRegionLocations",
];

/**
 * CORR1 Blocker D: the ENTIRE `GeometryPreservationResourceBudget` shape
 * -- every field is a positive finite integer, no exceptions, no silent
 * coercion of `NaN`/`Infinity`/negative/fractional/non-number values.
 */
export function findResourceBudgetInvalidity(budget: GeometryPreservationResourceBudget): string | undefined {
  for (const field of RESOURCE_BUDGET_POSITIVE_INTEGER_FIELDS) {
    const value: unknown = budget[field];
    if (!isPositiveFiniteInteger(value)) {
      return `resourceBudget.${field} must be a positive finite integer; got ${String(value)}.`;
    }
  }
  return undefined;
}

/**
 * CORR1 Blocker D: thin-part policy validation -- `thinRegionMaxDistancePixels`
 * is a non-negative integer (`0` is a legitimate "only directly-adjacent-
 * to-background pixels count as thin" policy value); `minimumLostThinPixelsToFlag`
 * is a positive integer (a `0` threshold would flag every lost pixel
 * trivially and is rejected as meaningless, not silently accepted).
 */
export function findThinPartPolicyInvalidity(policy: GeometryPreservationThinPartPolicy): string | undefined {
  if (!isNonNegativeFiniteInteger(policy.thinRegionMaxDistancePixels)) {
    return `thinPartPolicy.thinRegionMaxDistancePixels must be a non-negative finite integer; got ${String(policy.thinRegionMaxDistancePixels)}.`;
  }
  if (!isPositiveFiniteInteger(policy.minimumLostThinPixelsToFlag)) {
    return `thinPartPolicy.minimumLostThinPixelsToFlag must be a positive finite integer; got ${String(policy.minimumLostThinPixelsToFlag)}.`;
  }
  return undefined;
}

function findRatioConstraintInvalidity(name: string, constraint: GeometryPreservationConstraint<number> | undefined): string | undefined {
  if (constraint === undefined) {
    return undefined;
  }
  if (!isUnitIntervalFiniteNumber(constraint.limit)) {
    return `gatePolicy.${name}.limit must be a finite number in [0, 1]; got ${String(constraint.limit)}.`;
  }
  if (!isGeometryPreservationConstraintViolationDisposition(constraint.onViolation)) {
    return `gatePolicy.${name}.onViolation is not a recognized disposition: ${String(constraint.onViolation)}.`;
  }
  return undefined;
}

/** RSP-6G-C (C2): an angle between two directions lies in `[0, PI]` radians; a limit outside that range is rejected, never clamped. */
function findRadianConstraintInvalidity(name: string, constraint: GeometryPreservationConstraint<number> | undefined): string | undefined {
  if (constraint === undefined) {
    return undefined;
  }
  if (typeof constraint.limit !== "number" || !Number.isFinite(constraint.limit) || constraint.limit < 0 || constraint.limit > Math.PI) {
    return `gatePolicy.${name}.limit must be a finite number of radians in [0, PI]; got ${String(constraint.limit)}.`;
  }
  if (!isGeometryPreservationConstraintViolationDisposition(constraint.onViolation)) {
    return `gatePolicy.${name}.onViolation is not a recognized disposition: ${String(constraint.onViolation)}.`;
  }
  return undefined;
}

function findCountConstraintInvalidity(name: string, constraint: GeometryPreservationConstraint<number> | undefined): string | undefined {
  if (constraint === undefined) {
    return undefined;
  }
  if (!isNonNegativeFiniteInteger(constraint.limit)) {
    return `gatePolicy.${name}.limit must be a non-negative finite integer; got ${String(constraint.limit)}.`;
  }
  if (!isGeometryPreservationConstraintViolationDisposition(constraint.onViolation)) {
    return `gatePolicy.${name}.onViolation is not a recognized disposition: ${String(constraint.onViolation)}.`;
  }
  return undefined;
}

/**
 * CORR1 Blocker D: gate-policy constraint validation -- ratio-valued
 * constraints (`maxSilhouetteXorOverUnion`, `maxLostSilhouetteRatio`)
 * must have a finite `limit` in `[0, 1]`; count-valued constraints
 * (`maxFlaggedThinRegionComponentCount`, `maximumMissingUvSeamEdges`,
 * `maximumMissingMaterialBoundaryEdges`) must have a non-negative
 * integer `limit`; every constraint's `onViolation`, and the policy's
 * own `incompleteEvidenceAction` when supplied, must be one of the
 * recognized disposition/action enum values -- never an unrecognized
 * string silently treated as some default.
 */
export function findGatePolicyInvalidity(gatePolicy: GeometryPreservationGatePolicy): string | undefined {
  return (
    findRatioConstraintInvalidity("maxSilhouetteXorOverUnion", gatePolicy.maxSilhouetteXorOverUnion) ??
    findRatioConstraintInvalidity("maxLostSilhouetteRatio", gatePolicy.maxLostSilhouetteRatio) ??
    findCountConstraintInvalidity("maxFlaggedThinRegionComponentCount", gatePolicy.maxFlaggedThinRegionComponentCount) ??
    findCountConstraintInvalidity("maximumMissingUvSeamEdges", gatePolicy.maximumMissingUvSeamEdges) ??
    findCountConstraintInvalidity("maximumMissingMaterialBoundaryEdges", gatePolicy.maximumMissingMaterialBoundaryEdges) ??
    // RSP-6G-C (C2): the four additive constraints, validated with the SAME
    // helpers/discipline as the legacy five -- appended after them so the
    // legacy validation order (and its first-error message) is unchanged.
    findCountConstraintInvalidity("maximumIntroducedDegeneracy", gatePolicy.maximumIntroducedDegeneracy) ??
    findCountConstraintInvalidity("maximumCollapsedRetainedProtectedEdges", gatePolicy.maximumCollapsedRetainedProtectedEdges) ??
    findRadianConstraintInvalidity("maximumNormalQuantizationAngularDeviationRadians", gatePolicy.maximumNormalQuantizationAngularDeviationRadians) ??
    findCountConstraintInvalidity("maximumIntroducedUvDegenerateTriangles", gatePolicy.maximumIntroducedUvDegenerateTriangles) ??
    (gatePolicy.incompleteEvidenceAction !== undefined && !isGeometryPreservationIncompleteEvidenceAction(gatePolicy.incompleteEvidenceAction)
      ? `gatePolicy.incompleteEvidenceAction is not a recognized action: ${String(gatePolicy.incompleteEvidenceAction)}.`
      : undefined)
  );
}

/**
 * CORR3 Blocker 5 (confirmed defect, now fixed): per-field shape/range
 * validity (`findGatePolicyInvalidity` above) is not enough -- a gate
 * policy can pass every one of those checks and still express a
 * constraint that can NEVER actually gather the evidence it constrains.
 * This is a genuinely CROSS-policy check (it needs `referenceViews`/
 * `thinPartPolicy`/`protectUvSeams`, none of which `GeometryPreservationGatePolicy`
 * itself carries), so it cannot live inside `findGatePolicyInvalidity`.
 * Reused identically by both `evaluateGeometryCandidatePreservation`
 * (`geometry-preservation-evaluation.ts`, the real running evaluation
 * path) and `parseCandidateLadderTierIntent`
 * (`@retrostage-prep/intake`'s `geometry-candidate-ladder-recipe.ts`, the
 * recipe-parse-time path) -- never two independently-maintained copies of
 * this reasoning.
 *
 * CORR3 §11.1: a configured silhouette constraint
 * (`maxSilhouetteXorOverUnion`/`maxLostSilhouetteRatio`) requires at
 * least one reference view -- silhouette evidence is rasterized per
 * reference view; zero views means it can only ever be `NOT_APPLICABLE`,
 * never a real measurement the constraint could act on.
 *
 * CORR3 §11.2: a configured `maxFlaggedThinRegionComponentCount`
 * requires BOTH a supplied `thinPartPolicy` (thin-part evaluation is
 * `NOT_APPLICABLE` whenever no policy was supplied at all -- RSP-6E §20)
 * AND at least one reference view, for the same reason as §11.1.
 *
 * CORR3 §11.3: a configured `maximumMissingUvSeamEdges` requires
 * `preservationIntent.protectUvSeams === true` -- UV-seam evidence is
 * `NOT_APPLICABLE` whenever seam protection was not requested (RSP-6E
 * §13), so a constraint on it with `protectUvSeams: false` could never be
 * evaluated against real evidence. `maximumMissingMaterialBoundaryEdges`
 * has no equivalent precondition -- material-boundary evidence is derived
 * structurally from sibling-primitive data whenever applicable, with no
 * boolean intent flag gating it the way `protectUvSeams` gates UV-seam
 * evidence, so CORR3 deliberately adds no analogous check for it (§11
 * "do NOT add a new policy axis merely for this correction").
 *
 * CORR3 §11.4: when the policy configures ANY real constraint (any of the
 * five fields above), `incompleteEvidenceAction` must be explicitly
 * supplied -- `gatePolicy.ts`'s own `incompleteEvidenceAction ?? "IGNORE"`
 * fallback is a legitimate default at THAT layer only for a policy with
 * no real constraint to act on; a policy that DOES constrain evidence but
 * silently relies on the hidden default is rejected here instead. An
 * entirely unconstrained `{}` policy remains valid without it (no
 * evidence could ever affect such a gate, so there is nothing for
 * `incompleteEvidenceAction` to govern). `IGNORE` itself remains a fully
 * valid, deliberate choice -- it must simply be written down.
 *
 * Returns a reason string when `gatePolicy` is semantically empty/
 * inconsistent relative to the supplied context; `undefined` when it is
 * coherent.
 */
export function findGatePolicySemanticInvalidity(
  gatePolicy: GeometryPreservationGatePolicy,
  referenceViewCount: number,
  thinPartPolicyPresent: boolean,
  uvSeamProtectionRequested: boolean,
  attributeQuantizationRequested: GeometryPreservationAttributeQuantizationRequested = NO_ATTRIBUTE_QUANTIZATION_REQUESTED,
): string | undefined {
  const silhouetteConfigured = gatePolicy.maxSilhouetteXorOverUnion !== undefined || gatePolicy.maxLostSilhouetteRatio !== undefined;
  if (silhouetteConfigured && referenceViewCount === 0) {
    return (
      "gatePolicy configures a silhouette constraint (maxSilhouetteXorOverUnion/maxLostSilhouetteRatio) but referenceViews is empty -- " +
      "silhouette evidence can never be measured with zero reference views (RSP-6E CORR3 §11.1)."
    );
  }
  if (gatePolicy.maxFlaggedThinRegionComponentCount !== undefined) {
    if (!thinPartPolicyPresent) {
      return (
        "gatePolicy configures maxFlaggedThinRegionComponentCount but no thinPartPolicy was supplied -- " +
        "thin-part evidence can never be measured without one (RSP-6E CORR3 §11.2)."
      );
    }
    if (referenceViewCount === 0) {
      return (
        "gatePolicy configures maxFlaggedThinRegionComponentCount but referenceViews is empty -- " +
        "thin-part evidence can never be measured with zero reference views (RSP-6E CORR3 §11.2)."
      );
    }
  }
  if (gatePolicy.maximumMissingUvSeamEdges !== undefined && !uvSeamProtectionRequested) {
    return (
      "gatePolicy configures maximumMissingUvSeamEdges but preservation.simplification.protectUvSeams is not true -- " +
      "UV-seam evidence is NOT_APPLICABLE whenever seam protection was not requested, so this constraint could never be " +
      "evaluated against real evidence (RSP-6E CORR3 §11.3)."
    );
  }
  // RSP-6G-C (C2): the two attribute-quantization constraints can only ever
  // act on evidence a requested quantization produces (same reasoning as
  // CORR3 §11.3 for UV seams). The legacy call shape (four arguments) means
  // "no attribute quantization requested", so it rejects them too.
  if (gatePolicy.maximumNormalQuantizationAngularDeviationRadians !== undefined && !attributeQuantizationRequested.normal) {
    return (
      "gatePolicy configures maximumNormalQuantizationAngularDeviationRadians but NORMAL quantization was not requested -- " +
      "NORMAL-quantization evidence is NOT_APPLICABLE without it, so this constraint could never be evaluated (RSP-6G-C C2)."
    );
  }
  if (gatePolicy.maximumIntroducedUvDegenerateTriangles !== undefined && !attributeQuantizationRequested.texcoord) {
    return (
      "gatePolicy configures maximumIntroducedUvDegenerateTriangles but TEXCOORD quantization was not requested -- " +
      "TEXCOORD-quantization evidence is NOT_APPLICABLE without it, so this constraint could never be evaluated (RSP-6G-C C2)."
    );
  }
  const anyRealConstraint =
    silhouetteConfigured ||
    gatePolicy.maxFlaggedThinRegionComponentCount !== undefined ||
    gatePolicy.maximumMissingUvSeamEdges !== undefined ||
    gatePolicy.maximumMissingMaterialBoundaryEdges !== undefined ||
    gatePolicy.maximumIntroducedDegeneracy !== undefined ||
    gatePolicy.maximumCollapsedRetainedProtectedEdges !== undefined ||
    gatePolicy.maximumNormalQuantizationAngularDeviationRadians !== undefined ||
    gatePolicy.maximumIntroducedUvDegenerateTriangles !== undefined;
  if (anyRealConstraint && gatePolicy.incompleteEvidenceAction === undefined) {
    return (
      "gatePolicy configures at least one real constraint but does not explicitly supply incompleteEvidenceAction -- " +
      'omission must never silently mean "IGNORE" (RSP-6E CORR3 §11.4); supply it explicitly ("IGNORE" remains a valid, deliberate choice).'
    );
  }
  return undefined;
}

/**
 * RSP-6G-C (C2): fail-closed shape validation of the optional
 * `attributeQuantizationEvidence` input BEFORE the gate ever reads it -- a
 * `MEASURED` channel carrying a `NaN`/negative/fractional figure would make
 * every gate comparison false and silently read as a pass. Returns a reason
 * string, or `undefined` when the evidence is well-formed.
 */
export function findAttributeQuantizationEvidenceInvalidity(evidence: GeometryPreservationAttributeQuantizationEvidenceInput): string | undefined {
  const normal = evidence.normal as { readonly kind?: unknown; readonly reason?: unknown; readonly metrics?: unknown };
  if (normal.kind === "MEASURED") {
    const metrics = normal.metrics as { readonly maxAngularDeviationRadians?: unknown } | null | undefined;
    const deviation = metrics?.maxAngularDeviationRadians;
    if (typeof deviation !== "number" || !Number.isFinite(deviation) || deviation < 0) {
      return `attributeQuantizationEvidence.normal.metrics.maxAngularDeviationRadians must be a finite non-negative number; got ${String(deviation)}.`;
    }
  } else if (normal.kind !== "NOT_APPLICABLE" && normal.kind !== "UNAVAILABLE") {
    return `attributeQuantizationEvidence.normal.kind is not recognized: ${String(normal.kind)}.`;
  } else if (typeof normal.reason !== "string") {
    return `attributeQuantizationEvidence.normal.reason must be a string for kind "${normal.kind}".`;
  }
  const texcoord = evidence.texcoord as { readonly kind?: unknown; readonly reason?: unknown; readonly sets?: unknown };
  if (texcoord.kind === "MEASURED") {
    if (!Array.isArray(texcoord.sets)) {
      return "attributeQuantizationEvidence.texcoord.sets must be an array for kind \"MEASURED\".";
    }
    for (const set of texcoord.sets as readonly ({ readonly introducedUvDegenerateTriangleCount?: unknown } | null | undefined)[]) {
      const count = set?.introducedUvDegenerateTriangleCount;
      if (!isNonNegativeFiniteInteger(count)) {
        return `attributeQuantizationEvidence.texcoord.sets[].introducedUvDegenerateTriangleCount must be a non-negative finite integer; got ${String(count)}.`;
      }
    }
  } else if (texcoord.kind !== "NOT_APPLICABLE" && texcoord.kind !== "UNAVAILABLE") {
    return `attributeQuantizationEvidence.texcoord.kind is not recognized: ${String(texcoord.kind)}.`;
  } else if (typeof texcoord.reason !== "string") {
    return `attributeQuantizationEvidence.texcoord.reason must be a string for kind "${texcoord.kind}".`;
  }
  return undefined;
}

/**
 * CORR1 Blocker D: cross-array `referenceViews` duplicate-`viewId`
 * detection -- `findReferenceViewStructuralInvalidity` (raster.ts)
 * validates one view in isolation and cannot see a duplicate across the
 * array; a duplicate `viewId` would silently corrupt any per-view
 * lookup/report keyed by `viewId`, so it is rejected outright rather
 * than deduplicated or last-write-wins merged.
 */
export function findDuplicateReferenceViewId(referenceViews: readonly GeometryPreservationReferenceView[]): string | undefined {
  const seen = new Set<string>();
  for (const view of referenceViews) {
    if (typeof view.viewId !== "string") {
      continue; // per-view structural validation reports this; not this function's concern.
    }
    if (seen.has(view.viewId)) {
      return view.viewId;
    }
    seen.add(view.viewId);
  }
  return undefined;
}

/**
 * RSP-6F-A Section 33/34: proactive validation for the new, OPTIONAL
 * `GeometryCandidatePreservationEvaluationInput.candidatePositions` field
 * -- called from `evaluateGeometryCandidatePreservation` only when that
 * field is present (its absence is the unchanged legacy path and needs no
 * new validation). Checks, in order: `candidatePositions` is a real
 * array-like of numbers whose length is a non-negative multiple of 3;
 * every one of its components is finite (no silent NaN/Infinity
 * tolerance); and every value `candidateIndices` contains is a genuinely
 * in-bounds vertex index against `candidatePositions`' own vertex count.
 *
 * This last check is the one genuinely NEW risk this field introduces:
 * `preparedPositions` (the legacy, always-present buffer) is already
 * guaranteed index-compatible with `candidateIndices` by this module's
 * existing structural checks, but `candidatePositions` is an
 * independently-supplied buffer that could legitimately have a different
 * vertex count. `rasterizeSilhouetteMask`'s own internal `readVertex`
 * already fails gracefully (returns `undefined`, silently skipping the
 * triangle) for an out-of-range position read, but Section 34 asks for
 * something more explicit than a silent under-render -- so an
 * incompatible `candidatePositions` is rejected outright, here, before
 * any rasterization is attempted.
 */
export function findCandidatePositionsInvalidity(candidatePositions: NumericBuffer, candidateIndices: NumericBuffer): string | undefined {
  if (candidatePositions === null || typeof candidatePositions !== "object" || typeof (candidatePositions as { length?: unknown }).length !== "number") {
    // Do not String(candidatePositions) here -- its static type is the
    // NumericBuffer interface, an object type with no guaranteed
    // meaningful toString (no-base-to-string). At this point the value
    // has already failed the array-like/numeric-length check, so it
    // could be almost anything at runtime; report only safe primitive
    // metadata (typeof, and whether it is specifically null).
    const candidatePositionsTypeDescription = candidatePositions === null ? "null" : typeof candidatePositions;
    return `candidatePositions must be an array-like object with a numeric length; got a value of type "${candidatePositionsTypeDescription}".`;
  }
  const scalarCount = candidatePositions.length;
  if (!Number.isInteger(scalarCount) || scalarCount < 0) {
    return `candidatePositions.length must be a non-negative integer; got ${String(scalarCount)}.`;
  }
  if (scalarCount % 3 !== 0) {
    return `candidatePositions.length must be a multiple of 3 (one scalar per x/y/z component); got ${scalarCount}.`;
  }
  for (let i = 0; i < scalarCount; i++) {
    const value = candidatePositions[i];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return `candidatePositions[${i}] must be a finite number; got ${String(value)}.`;
    }
  }
  const vertexCount = scalarCount / 3;

  const indexCount = candidateIndices.length;
  if (!Number.isInteger(indexCount) || indexCount < 0) {
    return `candidateIndices.length must be a non-negative integer; got ${String(indexCount)}.`;
  }
  for (let i = 0; i < indexCount; i++) {
    const rawIndex = candidateIndices[i];
    if (typeof rawIndex !== "number" || !Number.isFinite(rawIndex)) {
      return `candidateIndices[${i}] must be a finite number; got ${String(rawIndex)}.`;
    }
    if (rawIndex < 0 || rawIndex >= vertexCount) {
      return (
        `candidateIndices[${i}] (${rawIndex}) is out of range for candidatePositions, which has only ${vertexCount} ` +
        "vertices -- candidatePositions cannot safely satisfy the candidate's own index references."
      );
    }
  }
  return undefined;
}
