/**
 * RSP-6E: the pure, Prep-owned, format-neutral preservation-intent,
 * resource-budget, evidence, and gate contracts. Mirrors every earlier
 * RSP-6A/6B/6C/6D module's own discipline exactly (RSP-6E §7/§8): plain,
 * serializable data only -- no glTF-Transform `Document`/`Primitive`/
 * `Material`, no meshoptimizer runtime object, no Babylon/DOM/Electron
 * object, ever appears here.
 *
 * NO SECOND POLICY SYSTEM (RSP-6E §8): this module does not define a
 * profile engine, a recipe system, or a second identity hierarchy.
 * `GeometrySimplificationPreservationIntent` is one more explicit,
 * caller-supplied nested field of the EXISTING
 * `StaticGeometryCandidateSimplificationRequest.preservation`
 * (`static-candidate-types.ts`'s own RSP-6E addition) -- it is part of
 * the already-resolved tier/operation intent, never a parallel mechanism.
 *
 * NO PRODUCTION NUMERIC DEFAULTS (RSP-6E §9/§24/§28, Source 05 OD-040):
 * every threshold, weight, budget, and reference view below is an
 * EXPLICIT, caller-supplied value. This module defines no
 * Conservative/Balanced/Aggressive preset, no attribute-weight default
 * (e.g. NORMAL=1.0), no reference-view default (front/back/near/mid/far),
 * and no gate threshold default. A test-only numeric value used by this
 * package's own test suite is always named `TEST_ONLY_...` there, never
 * exported from here as a product preset.
 *
 * EVIDENCE-COMPLETENESS VOCABULARY REUSE (RSP-6E §23): every measured-or-
 * not preservation evidence field below reuses `analysis-completeness.ts`'s
 * existing `AnalyzedEvidence<T>` (`MEASURED`/`NOT_APPLICABLE`/
 * `UNAVAILABLE`/`SKIPPED_RESOURCE_LIMIT`) rather than inventing a second,
 * near-duplicate completeness vocabulary.
 *
 * IDENTITY (RSP-6E §34): this module never computes a `RecipeHash`,
 * `ToolchainIdentity`, or `LogicalOutputIdentity` -- `identity` and
 * `logicalOutputIdentity` below are opaque, caller-supplied PASSTHROUGH
 * values, exactly like every earlier RSP-6C/6D contract's own
 * `logicalOutputIdentity` field (CORR1 precedent).
 */
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";
import type { AnalyzedEvidence } from "./analysis-completeness.ts";
import type { GeometryAnalysisIdentity, NumericBuffer } from "./primitive-input.ts";
import type { GeometryPreservationEvaluationVersion } from "./geometry-preservation-version.ts";
import type { GeometryFinalIntegrityMeasurement } from "./geometry-final-integrity.ts";
import type { NormalQuantizationMetrics, TexcoordQuantizationMetrics } from "./geometry-attribute-quantization-types.ts";
import type { GeometryPreservationGateCoverage } from "./geometry-preservation-gate-coverage.ts";

// ---------------------------------------------------------------------------
// Preservation intent (RSP-6E §8/§9) -- output-affecting, participates in
// RecipeHash via the resolved recipe's `SimplifyMesh` operation
// parameters (see `@retrostage-prep/intake`'s
// `geometry-candidate-ladder-recipe.ts` RSP-6E extension).
// ---------------------------------------------------------------------------

export const GEOMETRY_PRESERVATION_SIMPLIFICATION_MODES = ["BASELINE", "ATTRIBUTE_AWARE"] as const;
export type GeometryPreservationSimplificationMode = (typeof GEOMETRY_PRESERVATION_SIMPLIFICATION_MODES)[number];
export function isGeometryPreservationSimplificationMode(value: unknown): value is GeometryPreservationSimplificationMode {
  return typeof value === "string" && (GEOMETRY_PRESERVATION_SIMPLIFICATION_MODES as readonly string[]).includes(value);
}

export const GEOMETRY_PRESERVATION_FALLBACK_POLICIES = ["NONE", "PERMISSIVE_IF_TARGET_NOT_REACHED"] as const;
export type GeometryPreservationFallbackPolicy = (typeof GEOMETRY_PRESERVATION_FALLBACK_POLICIES)[number];
export function isGeometryPreservationFallbackPolicy(value: unknown): value is GeometryPreservationFallbackPolicy {
  return typeof value === "string" && (GEOMETRY_PRESERVATION_FALLBACK_POLICIES as readonly string[]).includes(value);
}

/**
 * RSP-6E §9: "initially support only NORMAL/TEXCOORD_n/COLOR_n" -- an
 * open-ended `_n` suffix (never a closed enumeration of a fixed number of
 * UV/color sets), and deliberately excludes TANGENT/JOINTS_n/WEIGHTS_n/
 * morph targets/unknown custom attributes (RSP-6E §9 explicit exclusion --
 * those never silently enter attribute-aware error merely because they
 * exist).
 */
export function isSupportedGeometryPreservationAttributeSemantic(value: unknown): value is string {
  return typeof value === "string" && (value === "NORMAL" || /^TEXCOORD_\d+$/.test(value) || /^COLOR_\d+$/.test(value));
}

/**
 * RSP-6E §9: the real, per-glTF-accessor-type component count for a
 * supported semantic -- `NORMAL` is always VEC3; `TEXCOORD_n` is always
 * VEC2; `COLOR_n` may be VEC3 or VEC4 (glTF spec), so this function
 * returns the CLOSED set of valid counts for that semantic rather than a
 * single number, and the caller-supplied channel's own `componentCount`
 * (real evidence from the actual accessor, never guessed by this pure
 * package) is checked for membership.
 */
export function validComponentCountsForAttributeSemantic(semantic: string): readonly number[] {
  if (semantic === "NORMAL") {
    return [3];
  }
  if (/^TEXCOORD_\d+$/.test(semantic)) {
    return [2];
  }
  if (/^COLOR_\d+$/.test(semantic)) {
    return [3, 4];
  }
  return [];
}

export interface GeometryPreservationAttributeWeight {
  readonly semantic: string;
  /** RSP-6E §9: finite, `>= 0` -- no negative weight, no NaN/Infinity. */
  readonly weight: number;
}

/**
 * RSP-6E §8/§9: the one explicit nested preservation-intent object this
 * milestone adds to the existing strict `SimplifyMesh.parameters`
 * contract. Absence (on the containing
 * `StaticGeometryCandidateSimplificationRequest.preservation` field)
 * means "legacy / preservation evaluation not requested" -- never "use
 * some hidden default."
 */
export interface GeometrySimplificationPreservationIntent {
  readonly mode: GeometryPreservationSimplificationMode;
  readonly protectPrimitiveBorders: boolean;
  readonly protectUvSeams: boolean;
  /** RSP-6E §9: ONLY explicit caller-resolved values -- never a production default. May be empty (no attribute channels weighted) even under `ATTRIBUTE_AWARE` mode. */
  readonly attributeWeights: readonly GeometryPreservationAttributeWeight[];
  readonly fallback: GeometryPreservationFallbackPolicy;
}

// ---------------------------------------------------------------------------
// Attribute-channel / protected-edge input (RSP-6E §12/§13/§14) --
// projected into plain, format-neutral Prep-owned shapes by the intake-
// layer glTF adapter; `packages/geometry` never sees a glTF `Accessor`/
// `Primitive`/`Material`.
// ---------------------------------------------------------------------------

/** RSP-6E §12: a narrow, Prep-owned, format-neutral attribute channel -- real evidence from an actual accessor (`componentCount`), never assumed by this pure package. `values` is flattened, length must equal `vertexCount * componentCount` over the SAME prepared vertex domain the candidate's indices reference. */
export interface GeometryPreservationAttributeChannel {
  readonly semantic: string;
  readonly componentCount: number;
  readonly values: NumericBuffer;
}

/** RSP-6E §13/§14/§15: one protected source edge, expressed as a pair of vertex indices into the PREPARED vertex domain (undirected -- `{a,b}` and `{b,a}` denote the same edge). */
export interface GeometryPreservationProtectedEdge {
  readonly vertexIndexA: number;
  readonly vertexIndexB: number;
}

export const GEOMETRY_PRESERVATION_PROTECTED_EDGE_CATEGORIES = ["UV_SEAM", "MATERIAL_BOUNDARY"] as const;
export type GeometryPreservationProtectedEdgeCategory = (typeof GEOMETRY_PRESERVATION_PROTECTED_EDGE_CATEGORIES)[number];

/**
 * CORR1 item A2/Blocker A2, extended by CORR2 Blocker 6: an explicit,
 * four-way adapter-to-core input state for material-boundary evidence --
 * replaces the earlier `readonly GeometryPreservationProtectedEdge[] |
 * undefined` shape, which overloaded a single `undefined` value to mean
 * both "no applicable sibling-primitive material split exists for this
 * primitive" and "boundary evidence should exist but the adapter could
 * not derive it". Those are genuinely different states with different
 * gate implications, so they are distinct, caller-supplied variants:
 *
 *  - `NOT_APPLICABLE`: the format-aware adapter determined this
 *    primitive has no sibling primitives sharing a mesh with a differing
 *    material (there is nothing to prove) -- evidence reports
 *    `NOT_APPLICABLE`, never a fabricated zero.
 *  - `UNAVAILABLE`: a material-boundary check was relevant but the
 *    adapter could not complete the proof for a reason OTHER than a
 *    resource budget (e.g. missing/malformed sibling accessor data) --
 *    evidence reports `UNAVAILABLE`.
 *  - `SKIPPED_RESOURCE_LIMIT` (CORR2 Blocker 6, confirmed defect fixed):
 *    the data needed for the proof exists, but the adapter intentionally
 *    skipped the analysis because completing it would exceed the
 *    supplied `resourceBudget.maxEdgeRecordsForPreservationAnalysis` --
 *    this is NOT "unavailable" (the evidence is not missing, it was
 *    deliberately not computed under an explicit execution-safety
 *    budget) and must stay distinguishable from `UNAVAILABLE` all the
 *    way through to the final evidence/gate reason, mirroring
 *    `analysis-completeness.ts`'s own `SKIPPED_RESOURCE_LIMIT` vs
 *    `UNAVAILABLE` distinction (RSP-6A prompt §11/§27/§46).
 *  - `PROVEN`: the adapter ran its real first-loop proof (topological
 *    border edge + geometrically-matching sibling border edge +
 *    different material identity, all agreeing) and supplies the
 *    resulting edge list, which may legitimately be empty (a primitive
 *    with siblings but no actual material-differing shared boundary) --
 *    evidence then reports `MEASURED` with `sourceProtectedEdgeCount: 0`,
 *    never `NOT_APPLICABLE`.
 */
export type GeometryPreservationMaterialBoundaryInput =
  | { readonly kind: "NOT_APPLICABLE"; readonly reason: string }
  | { readonly kind: "UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "SKIPPED_RESOURCE_LIMIT"; readonly reason: string }
  | { readonly kind: "PROVEN"; readonly edges: readonly GeometryPreservationProtectedEdge[] };

/**
 * CORR3 Blocker 3 (confirmed defect, now fixed): the single-source-of-
 * truth counterpart of {@link GeometryPreservationMaterialBoundaryInput}
 * for UV-seam evidence. Before CORR3, `GeometryCandidatePreservationEvaluationInput`
 * carried only a raw `uvChannelForSeamDetection` channel, and
 * `evaluateUvSeamEvidence` independently called `detectUvSeamProtectedEdges`
 * on it to (re-)discover the SOURCE seam edges a second time -- even
 * though the intake-layer adapter had already called that same detection
 * exactly once, before simplification, to build the simplifier's own
 * vertex lock (CORR2 §3's own "single source of truth" contract, which
 * this silently violated: two independent seam-detection runs against the
 * same source data, not one). This type instead carries the ALREADY-
 * PROVEN source protected edges themselves (or an honest reason none
 * exist), exactly mirroring `GeometryPreservationMaterialBoundaryInput`'s
 * own four-way shape and the same ownership discipline: the format-aware
 * adapter (or, for UV seams, `resolveGeometryPreservationUvSeamInputs`)
 * performs the one real `detectUvSeamProtectedEdges` call BEFORE
 * simplification; `evaluateUvSeamEvidence` only ever MEASURES retention of
 * an already-proven edge list against the candidate's own topology,
 * exactly like `evaluateMaterialBoundaryEvidence` already does -- never a
 * second, independent rediscovery of what the source seam edges are.
 *
 *  - `NOT_APPLICABLE`: `protectUvSeams` was not requested by the resolved
 *    preservation intent -- there is nothing to prove.
 *  - `UNAVAILABLE`: seam protection WAS requested but no usable UV
 *    channel existed, or a supplied channel was structurally
 *    incompatible.
 *  - `SKIPPED_RESOURCE_LIMIT`: a usable channel existed, but completing
 *    the seam scan would have exceeded the supplied resource budget.
 *  - `PROVEN`: the ONE real seam-detection run already completed (before
 *    simplification) and supplies its resulting edge list, which may
 *    legitimately be empty (a genuinely seamless UV layout) -- evidence
 *    then reports `MEASURED` with `sourceProtectedEdgeCount: 0`, never
 *    `NOT_APPLICABLE`.
 */
export type GeometryPreservationUvSeamInput =
  | { readonly kind: "NOT_APPLICABLE"; readonly reason: string }
  | { readonly kind: "UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "SKIPPED_RESOURCE_LIMIT"; readonly reason: string }
  | { readonly kind: "PROVEN"; readonly edges: readonly GeometryPreservationProtectedEdge[] };

// ---------------------------------------------------------------------------
// Reference views (RSP-6E §16/§36) -- explicit caller-supplied inputs
// only; this package never invents a camera model or a built-in default
// view.
// ---------------------------------------------------------------------------

/** RSP-6E §16: the caller precomposes occurrence/view/projection transforms into one 4x4 clip-from-prepared-position matrix (column-major, glTF convention -- matches `matrix-utils.ts`'s own `Mat4`); `packages/geometry` never invents a camera model. */
export interface GeometryPreservationReferenceView {
  readonly viewId: string;
  /** 16 finite numbers, column-major 4x4. */
  readonly clipFromPreparedPosition: readonly number[];
  readonly rasterWidth: number;
  readonly rasterHeight: number;
}

// ---------------------------------------------------------------------------
// Resource budget (RSP-6E §24) -- explicit, caller-supplied, no pure-
// package default.
// ---------------------------------------------------------------------------

export interface GeometryPreservationResourceBudget {
  readonly maxInputTriangleCount: number;
  readonly maxProtectedEdgeCount: number;
  readonly maxReferenceViewCount: number;
  readonly maxRasterWidth: number;
  readonly maxRasterHeight: number;
  readonly maxTotalRasterPixels: number;
  readonly maxAttributeScalarCount: number;
  /**
   * CORR1 item 13: an explicit, caller-supplied upper bound on the number
   * of directed edge-records (`3 * triangleCount`) `detectUvSeamProtectedEdges`
   * may accumulate into its position-pair grouping map BEFORE any
   * dedup/output-budget check runs. Checked cheaply (a single
   * multiplication) before that map is ever constructed -- never inspect
   * a truncated subset and call it complete; exceeding this bound is a
   * real `RESOURCE_LIMIT`, not a silent partial scan.
   */
  readonly maxEdgeRecordsForPreservationAnalysis: number;
  /**
   * CORR1 item 12: an explicit, caller-supplied cap on how many
   * `GeometryPreservationMissingEdgeLocation` entries a single
   * boundary-retention evidence result may report (UV-seam or material-
   * boundary). This is a resource/evidence-reporting bound only -- it
   * never affects `candidateMissingProtectedEdgeCount` (the true count is
   * always reported in full), and it is never a hidden implementation
   * constant (CORR1 item 12 "must not be the hidden evidence-budget
   * authority").
   */
  readonly maxReportedMissingEdgeLocations: number;
  /**
   * CORR1 item 12: the same reporting-bound discipline as
   * `maxReportedMissingEdgeLocations`, for the number of
   * `GeometryPreservationThinRegionLossLocation` entries reported per
   * view's thin-part evidence. Never affects `flaggedLostThinComponentCount`
   * (always the true count).
   */
  readonly maxReportedThinRegionLocations: number;
}

// ---------------------------------------------------------------------------
// Thin-part validation policy (RSP-6E §20-22) -- explicit, no default.
// ---------------------------------------------------------------------------

export interface GeometryPreservationThinPartPolicy {
  /** CORR1 item 11: a non-negative integer (Manhattan/chamfer pixel distance) -- `0` is a legitimate policy value (only pixels directly adjacent to background count as "thin"), validated by `evaluateGeometryCandidatePreservation` before any expensive work. */
  readonly thinRegionMaxDistancePixels: number;
  /** CORR1 item 11: a positive integer (a `0` threshold would flag every lost pixel trivially and is rejected). */
  readonly minimumLostThinPixelsToFlag: number;
}

// ---------------------------------------------------------------------------
// Evidence shapes (RSP-6E §15/§17-22).
// ---------------------------------------------------------------------------

export interface GeometryPreservationMissingEdgeLocation {
  readonly vertexIndexA: number;
  readonly vertexIndexB: number;
}

/** RSP-6E §15: per-category boundary retention -- a protected source edge is "preserved" only when its EDGE RELATIONSHIP (not merely both endpoint vertices) still exists in the candidate's own index-derived topology. */
export interface GeometryPreservationBoundaryRetentionEvidence {
  readonly category: GeometryPreservationProtectedEdgeCategory;
  readonly sourceProtectedEdgeCount: number;
  readonly candidateRetainedEdgeCount: number;
  readonly candidateMissingProtectedEdgeCount: number;
  /** Bounded (RSP-6E §15/§24 resource-budget discipline) -- when the missing-edge count exceeds a bounded reporting cap, the count above still reflects the true total; only the LOCATION list is capped. */
  readonly missingEdgeLocations: readonly GeometryPreservationMissingEdgeLocation[];
  /**
   * RSP-6F-C §21/§22: of the `candidateRetainedEdgeCount` edges counted
   * above as topologically RETAINED (the edge relationship still exists
   * in the candidate's own index-derived topology), the number whose two
   * endpoints' FINAL positions (Stage-40-quantized when Geometry
   * Precision was requested and reached GENERATED, otherwise identical
   * to the prepared positions) are exactly, bit-stably coincident --
   * `exactPositionKey`-equal, the SAME equality this module already uses
   * elsewhere, never a second, epsilon-based definition. A retained-but-
   * geometrically-collapsed edge is never folded into
   * `candidateMissingProtectedEdgeCount` (RSP-6F-C §24: existing
   * topological "missing" evidence stays truthful and unchanged) -- it is
   * additional, explicit evidence a caller with a real gate policy may
   * choose to act on later, not a redefinition of "missing". `0` when no
   * final-position buffer was supplied to the evaluation that produced
   * this evidence (byte-for-byte legacy value for a caller that never
   * passes one).
   */
  readonly candidateGeometricallyCollapsedRetainedEdgeCount: number;
  /** Bounded (RSP-6F-C §16/§18), same discipline as `missingEdgeLocations` -- the count above is always the true total; only this location list is capped. */
  readonly geometricallyCollapsedRetainedEdgeLocations: readonly GeometryPreservationMissingEdgeLocation[];
}

/** RSP-6E §18: one reference view's real, measured silhouette-deviation evidence. `xorOverUnion` is a first-loop IMAGE-SPACE silhouette-area deviation measure -- never called "Hausdorff distance", "certified geometric distance", or "exact contour distance", and never the same value as `StaticGeometryCandidateMetrics.meshoptimizerResultError` (RSP-6E §7/§18). */
export interface GeometryPreservationSilhouetteViewMetrics {
  readonly viewId: string;
  readonly sourceCoveredPixels: number;
  readonly candidateCoveredPixels: number;
  readonly intersectionPixels: number;
  readonly unionPixels: number;
  readonly xorPixels: number;
  readonly lostPixels: number;
  readonly gainedPixels: number;
  /** `xorPixels / unionPixels`; `undefined` only when `unionPixels === 0` (both masks empty -- the ratio has no valid denominator; RSP-6E §18 "derive explicit ratios where denominators are valid"). */
  readonly xorOverUnion: number | undefined;
  /** `lostPixels / sourceCoveredPixels`; `undefined` when `sourceCoveredPixels === 0`. */
  readonly lostOverSource: number | undefined;
  /** `gainedPixels / sourceCoveredPixels`; `undefined` when `sourceCoveredPixels === 0`. */
  readonly gainedOverSource: number | undefined;
}

/** RSP-6E §19: per-view evidence, the worst MEASURED view, and a deterministic aggregate -- never collapsed into a single opaque score without also keeping every per-view value. */
export interface GeometryPreservationSilhouetteEvidence {
  /** Same order as the caller's own `referenceViews` input (RSP-6E §37 -- authored/canonical order, never incidental iteration order). */
  readonly perView: readonly AnalyzedEvidence<GeometryPreservationSilhouetteViewMetrics>[];
  /** The MEASURED view with the highest `xorOverUnion` (ties broken by `viewId` ascending, for determinism); `undefined` when no view was MEASURED. */
  readonly worstMeasuredView: GeometryPreservationSilhouetteViewMetrics | undefined;
  /** Deterministic mean of every MEASURED view's `xorOverUnion` (views with an `undefined` ratio, i.e. empty union, excluded from the mean); `undefined` when no view has a defined ratio. */
  readonly meanXorOverUnionOfMeasuredViews: number | undefined;
}

export const GEOMETRY_PRESERVATION_THIN_REGION_CLASSIFICATIONS = [
  "THIN_REGION_LOSS",
  "INTERIOR_PUNCTURE_RISK",
  "ISOLATED_FEATURE_LOSS",
] as const;
export type GeometryPreservationThinRegionClassification = (typeof GEOMETRY_PRESERVATION_THIN_REGION_CLASSIFICATIONS)[number];

export interface GeometryPreservationBoundingRectangle {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** RSP-6E §22: bounded, plain-data location evidence for one flagged lost-thin connected component -- geometry evidence only, never an inferred semantic label ("blade"/"wire"/"railing"). */
export interface GeometryPreservationThinRegionLossLocation {
  readonly viewId: string;
  readonly pixelCount: number;
  readonly boundingRectangle: GeometryPreservationBoundingRectangle;
  readonly classification: GeometryPreservationThinRegionClassification;
}

/** RSP-6E §21: one view's thin-part evidence -- `manhattanDistanceToBackgroundPixels`-based (RSP-6E §21 "clearly documented distance metric"), never called Euclidean thickness. */
export interface GeometryPreservationThinPartViewMetrics {
  readonly viewId: string;
  readonly flaggedLostThinComponentCount: number;
  /** Bounded (RSP-6E §24) -- see `GeometryPreservationBoundaryRetentionEvidence.missingEdgeLocations`'s own doc comment for the same discipline. */
  readonly locations: readonly GeometryPreservationThinRegionLossLocation[];
}

// ---------------------------------------------------------------------------
// Simplifier-path evidence (RSP-6E §32) -- extends
// `StaticGeometryCandidateSimplifierEvidence` (`static-candidate-types.ts`)
// with which preservation-aware code path actually ran. Plain data only --
// no unbounded per-vertex lock array (a summary/configuration only).
// ---------------------------------------------------------------------------

export interface GeometryPreservationSimplifierPathEvidence {
  readonly mode: GeometryPreservationSimplificationMode;
  readonly lockBorderActive: boolean;
  readonly uvSeamProtectionActive: boolean;
  readonly attributeSemanticsUsed: readonly string[];
  readonly attributeWeightsUsed: readonly GeometryPreservationAttributeWeight[];
  readonly permissiveFallbackRequested: boolean;
  readonly permissiveFallbackActuallyUsed: boolean;
}

// ---------------------------------------------------------------------------
// Gate model (RSP-6E §25-29) -- explicit, per-resolved-intent policy;
// never a hard-coded universal threshold.
// ---------------------------------------------------------------------------

export const GEOMETRY_PRESERVATION_GATE_STATUSES = [
  "READY",
  "READY_WITH_WARNINGS",
  "REVIEW_REQUIRED",
  "UNSAFE_TO_AUTO_TRANSLATE",
  "BLOCKED",
] as const;
export type GeometryPreservationGateStatus = (typeof GEOMETRY_PRESERVATION_GATE_STATUSES)[number];
export function isGeometryPreservationGateStatus(value: unknown): value is GeometryPreservationGateStatus {
  return typeof value === "string" && (GEOMETRY_PRESERVATION_GATE_STATUSES as readonly string[]).includes(value);
}

/** RSP-6E §25: gate precedence order, strongest first -- `BLOCKED > UNSAFE_TO_AUTO_TRANSLATE > REVIEW_REQUIRED > READY_WITH_WARNINGS(WARN) > READY`. Exported so `geometry-preservation-gate.ts` and its tests share one canonical ranking, never two independently-maintained copies. */
export const GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE = ["BLOCKED", "UNSAFE_TO_AUTO_TRANSLATE", "REVIEW_REQUIRED", "WARN"] as const;
export type GeometryPreservationConstraintViolationDisposition = (typeof GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE)[number];
export function isGeometryPreservationConstraintViolationDisposition(value: unknown): value is GeometryPreservationConstraintViolationDisposition {
  return typeof value === "string" && (GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE as readonly string[]).includes(value);
}

/** RSP-6E §25: one explicit, resolved-intent-owned threshold -- `packages/geometry` freezes no numeric law of its own; every `limit`/`onViolation` pair is supplied by the caller (ultimately, a resolved recipe/RSP-6D tier's own resolved preservation policy). */
export interface GeometryPreservationConstraint<T> {
  readonly limit: T;
  readonly onViolation: GeometryPreservationConstraintViolationDisposition;
}

export type GeometryPreservationIncompleteEvidenceAction = GeometryPreservationConstraintViolationDisposition | "IGNORE";
export const GEOMETRY_PRESERVATION_INCOMPLETE_EVIDENCE_ACTIONS = [...GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE, "IGNORE"] as const;
export function isGeometryPreservationIncompleteEvidenceAction(value: unknown): value is GeometryPreservationIncompleteEvidenceAction {
  return typeof value === "string" && (GEOMETRY_PRESERVATION_INCOMPLETE_EVIDENCE_ACTIONS as readonly string[]).includes(value);
}

/**
 * RSP-6E §25/§28: the explicit, smallest-clear-contract gate policy this
 * slice implements. Every field is OPTIONAL -- a caller supplying no
 * constraints gets a gate that can only ever report `READY` (no violation
 * is possible without a threshold to violate), never a hidden universal
 * default threshold. `incompleteEvidenceAction` governs what happens when
 * a category THIS POLICY constrains is not `MEASURED` (e.g. `UNAVAILABLE`/
 * `SKIPPED_RESOURCE_LIMIT`); omitted means `"IGNORE"` (incomplete evidence
 * for that category contributes no gate reason on its own -- an explicit,
 * documented choice, never a silent one).
 */
export interface GeometryPreservationGatePolicy {
  readonly maxSilhouetteXorOverUnion?: GeometryPreservationConstraint<number>;
  readonly maxLostSilhouetteRatio?: GeometryPreservationConstraint<number>;
  readonly maxFlaggedThinRegionComponentCount?: GeometryPreservationConstraint<number>;
  readonly maximumMissingUvSeamEdges?: GeometryPreservationConstraint<number>;
  readonly maximumMissingMaterialBoundaryEdges?: GeometryPreservationConstraint<number>;
  /**
   * RSP-6G-C (C2): the four ADDITIVE constraints below. Each is optional and,
   * when absent, contributes nothing to any gate reason, status, or
   * `gateCoverage.configuredKinds` -- so every recipe that never sets one of
   * these keys (every pre-RSP-6G-C recipe) keeps its exact previous gate
   * behavior and RecipeHash. No numeric value is ever defaulted here: a
   * `limit` is always an explicit caller-supplied value.
   *
   * `maximumIntroducedDegeneracy`: a non-negative integer limit applied,
   * independently, to BOTH `finalGeometryDegeneracy.introducedZeroAreaTriangleCount`
   * and `finalGeometryDegeneracy.introducedCollapsedEdgeCount` (each violation
   * is its own reason; pre-existing Stage-30 degeneracy is never counted).
   */
  readonly maximumIntroducedDegeneracy?: GeometryPreservationConstraint<number>;
  /**
   * RSP-6G-C (C2): a non-negative integer limit on the total number of protected
   * edges (UV-seam plus material-boundary categories, summed) that are still
   * topologically RETAINED but whose two endpoints' final positions coincide
   * (`candidateGeometricallyCollapsedRetainedEdgeCount`). Distinct from, and never
   * folded into, the missing-edge constraints above (a retained-but-collapsed
   * edge is not a missing edge).
   */
  readonly maximumCollapsedRetainedProtectedEdges?: GeometryPreservationConstraint<number>;
  /**
   * RSP-6G-C (C2): a finite limit in `[0, PI]` radians on the worst
   * (`maxAngularDeviationRadians`) NORMAL quantization deviation. Meaningful only
   * when NORMAL quantization was requested (see `findGatePolicySemanticInvalidity`).
   */
  readonly maximumNormalQuantizationAngularDeviationRadians?: GeometryPreservationConstraint<number>;
  /**
   * RSP-6G-C (C2): a non-negative integer limit on the total number of triangles
   * (summed over every quantized TEXCOORD set) that TEXCOORD quantization made
   * UV-degenerate but the source was not (`introducedUvDegenerateTriangleCount`).
   * Meaningful only when TEXCOORD quantization was requested.
   */
  readonly maximumIntroducedUvDegenerateTriangles?: GeometryPreservationConstraint<number>;
  readonly incompleteEvidenceAction?: GeometryPreservationIncompleteEvidenceAction;
}

export interface GeometryPreservationGateReason {
  readonly code: string;
  readonly message: string;
  readonly disposition: GeometryPreservationConstraintViolationDisposition;
}

// ---------------------------------------------------------------------------
// RSP-6G-C (C2): attribute-quantization evidence the gate may act on. The
// caller (the intake-layer worker) projects the already-measured Stage-40
// attribute-candidate metrics (B2) into these plain, format-neutral states;
// this package never quantizes anything here and never re-measures it.
// ---------------------------------------------------------------------------

/**
 * The explicit, caller-supplied state of NORMAL-quantization evidence:
 *  - `NOT_APPLICABLE`: NORMAL quantization was not requested for this candidate.
 *  - `UNAVAILABLE`: it WAS requested but no metrics exist (e.g. the attribute
 *    stage did not reach GENERATED) -- never read as "no deviation".
 *  - `MEASURED`: the real B2 metrics of the emitted NORMAL values.
 */
export type GeometryPreservationNormalQuantizationEvidenceInput =
  | { readonly kind: "NOT_APPLICABLE"; readonly reason: string }
  | { readonly kind: "UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "MEASURED"; readonly metrics: NormalQuantizationMetrics };

/** The TEXCOORD counterpart of {@link GeometryPreservationNormalQuantizationEvidenceInput}; `sets` are the per-set B2 metrics in ascending set order. */
export type GeometryPreservationTexcoordQuantizationEvidenceInput =
  | { readonly kind: "NOT_APPLICABLE"; readonly reason: string }
  | { readonly kind: "UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "MEASURED"; readonly sets: readonly TexcoordQuantizationMetrics[] };

export interface GeometryPreservationAttributeQuantizationEvidenceInput {
  readonly normal: GeometryPreservationNormalQuantizationEvidenceInput;
  readonly texcoord: GeometryPreservationTexcoordQuantizationEvidenceInput;
}

/** RSP-6G-C (C2): the evaluated, completeness-tagged form of {@link GeometryPreservationAttributeQuantizationEvidenceInput}, reported on every evaluation. */
export interface GeometryPreservationAttributeQuantizationEvidence {
  readonly normal: AnalyzedEvidence<NormalQuantizationMetrics>;
  readonly texcoord: AnalyzedEvidence<readonly TexcoordQuantizationMetrics[]>;
}

// ---------------------------------------------------------------------------
// Top-level evaluation contract (RSP-6E §38/§39).
// ---------------------------------------------------------------------------

export interface GeometryCandidatePreservationEvaluationInput {
  readonly identity: GeometryAnalysisIdentity;
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /** The PREPARED vertex domain positions (same basis the candidate's own indices reference), flattened vec3. Never mutated. */
  readonly preparedPositions: NumericBuffer;
  /** The prepared (pre-simplification) triangle index buffer -- the SOURCE topology this evaluation measures loss against. */
  readonly preparedIndices: NumericBuffer;
  /** The derived candidate's own triangle index buffer (post-simplification), over the SAME prepared vertex domain. */
  readonly candidateIndices: NumericBuffer;
  /**
   * RSP-6F-A Section 33/34/35: an OPTIONAL candidate-specific position
   * buffer, added so this evaluator can measure preservation loss for a
   * candidate whose VERTEX positions were also transformed (e.g. by
   * RSP-6F-A position quantization), not merely re-indexed. Backward
   * compatible by construction: when `undefined` (the default, and the
   * only possibility before this field existed), the candidate render
   * continues to use `preparedPositions` for both the source and
   * candidate rasterizations -- byte-for-byte the same legacy behavior as
   * every RSP-6A-6E caller. When present, the candidate raster uses
   * `candidatePositions` while the source raster continues to use
   * `preparedPositions` -- the reference/source geometry is never
   * substituted or mutated (Section 33's "must never modify the source/
   * reference geometry").
   *
   * Section 34: before this buffer is ever consumed, `findCandidatePositionsInvalidity`
   * (`geometry-preservation-validation.ts`) proactively validates its
   * component-count compatibility, that every `candidateIndices` value it
   * is indexed by is in-bounds against it, and that every component is
   * finite -- so a malformed or incompatible `candidatePositions` can
   * never become a runtime array-access accident (the existing
   * `rasterizeSilhouetteMask` internally treats an out-of-range POSITION
   * read as a silent skipped-triangle, not a thrown error, which is
   * insufficiently explicit for this new, caller-supplied buffer).
   *
   * This field carries only a numeric buffer, never a glTF/format-aware
   * concept -- Section 37's "no intake/glTF mutation yet" boundary is
   * unaffected; a format-aware adapter is what will eventually populate
   * this field from a real accessor (RSP-6F-B's job, not this slice's).
   */
  readonly candidatePositions?: NumericBuffer;
  readonly preservationIntent: GeometrySimplificationPreservationIntent;
  /**
   * CORR3 Blocker 3: the explicit, caller-supplied, ALREADY-PROVEN
   * UV-seam input state (see {@link GeometryPreservationUvSeamInput}'s own
   * doc comment) -- REQUIRED, never optional, mirroring
   * `materialBoundaryInput`'s own required-ness immediately below. Replaces
   * the earlier `uvChannelForSeamDetection?: GeometryPreservationAttributeChannel`
   * field, which let this module silently re-run `detectUvSeamProtectedEdges`
   * itself (a second, redundant source-seam-detection call CORR3 Blocker 3
   * fixes).
   */
  readonly uvSeamInput: GeometryPreservationUvSeamInput;
  /**
   * CORR1 item A2: the explicit, three-way material-boundary input state
   * (see {@link GeometryPreservationMaterialBoundaryInput}'s own doc
   * comment) -- REQUIRED, never optional, so a caller can no longer
   * accidentally omit it and have it silently mean "not applicable" (the
   * earlier `undefined`-overloaded shape this replaces).
   */
  readonly materialBoundaryInput: GeometryPreservationMaterialBoundaryInput;
  readonly referenceViews: readonly GeometryPreservationReferenceView[];
  /** `undefined` means thin-part evaluation was not requested (RSP-6E §20 -- no hidden default threshold); every view then reports `UNAVAILABLE` for thin-part evidence. */
  readonly thinPartPolicy?: GeometryPreservationThinPartPolicy;
  readonly resourceBudget: GeometryPreservationResourceBudget;
  readonly gatePolicy: GeometryPreservationGatePolicy;
  /**
   * RSP-6G-C (C2): OPTIONAL Stage-40 attribute-quantization evidence. Absent
   * (every pre-RSP-6G-C caller) means neither NORMAL nor TEXCOORD quantization
   * was requested: the evaluation reports both channels `NOT_APPLICABLE`, and
   * `findGatePolicySemanticInvalidity` then rejects (INVALID_REQUEST) a gate
   * policy that configures the NORMAL-deviation or UV-degeneracy constraint --
   * such a constraint could never gather the evidence it constrains. A channel
   * whose `kind` is `UNAVAILABLE` counts as REQUESTED: the constraint is valid
   * and its evidence reads `UNAVAILABLE`, never as a pass.
   */
  readonly attributeQuantizationEvidence?: GeometryPreservationAttributeQuantizationEvidenceInput;
}

export interface GeometryCandidatePreservationEvaluation {
  readonly version: GeometryPreservationEvaluationVersion;
  readonly identity: GeometryAnalysisIdentity;
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  readonly overallStatus: GeometryPreservationGateStatus;
  readonly silhouette: GeometryPreservationSilhouetteEvidence;
  /** Same order as `referenceViews` input. */
  readonly thinParts: readonly AnalyzedEvidence<GeometryPreservationThinPartViewMetrics>[];
  readonly uvSeams: AnalyzedEvidence<GeometryPreservationBoundaryRetentionEvidence>;
  readonly materialBoundaries: AnalyzedEvidence<GeometryPreservationBoundaryRetentionEvidence>;
  /**
   * RSP-6F-C §11: real, bounded, deterministic final-geometry degeneracy
   * evidence -- zero-area triangles and collapsed edges measured directly
   * against `candidateIndices`, comparing the pre-Stage-40 (prepared)
   * position domain against the final (Stage-40-quantized-when-requested)
   * position domain, with Stage-40-INTRODUCED degeneracy explicitly
   * distinguished from degeneracy the Stage-30 topology candidate already
   * had (RSP-6F-C §12/§27). `SKIPPED_RESOURCE_LIMIT` only -- this
   * evidence is never `NOT_APPLICABLE`/`UNAVAILABLE` (it is unconditional
   * core evidence over data this evaluation already requires, not gated
   * by any separate caller intent flag) -- see `geometry-final-
   * integrity.ts`'s own doc comment.
   */
  readonly finalGeometryDegeneracy: AnalyzedEvidence<GeometryFinalIntegrityMeasurement>;
  /** RSP-6G-C (C2): the Stage-40 attribute-quantization evidence the gate may act on (see {@link GeometryPreservationAttributeQuantizationEvidence}). Additive; evaluator v3. */
  readonly attributeQuantization: GeometryPreservationAttributeQuantizationEvidence;
  /**
   * RSP-6G-C (C2): pure, derived record of which gate kinds the resolved policy
   * configured, which of those had complete evidence, and which did not. It
   * is computed from the same evidence and policy as the gate but NEVER feeds
   * back into `overallStatus` (see `geometry-preservation-gate-coverage.ts`).
   */
  readonly gateCoverage: GeometryPreservationGateCoverage;
  /** RSP-6E §25: every triggered gate reason, not only the strongest (deterministic order -- see `geometry-preservation-gate.ts`). */
  readonly diagnostics: readonly GeometryPreservationGateReason[];
  /** CORR1 item 10: real, version-distinguishing capability evidence -- mirrors `StaticGeometryCandidateSimplifierEvidence`'s own `implementationCapability`/`implementationVersion`/`determinismClass` shape exactly, so an orchestration-layer caller can admit this as a real `CapabilityManifest` entry (see `geometry-preservation-version.ts`'s own `GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY` doc comment). */
  readonly evaluator: {
    readonly implementationCapability: "GEOMETRY_PRESERVATION_EVALUATION";
    readonly implementationVersion: string;
    readonly determinismClass: "LOGICALLY_DETERMINISTIC";
  };
}

/** RSP-6E §12/§24: an explicit discriminated outcome, mirroring every earlier RSP-6C/6D pure-function's own discipline. */
export type GeometryCandidatePreservationEvaluationOutcome =
  | { readonly kind: "EVALUATED"; readonly evaluation: GeometryCandidatePreservationEvaluation }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };
