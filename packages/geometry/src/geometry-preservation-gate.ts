/**
 * RSP-6E §25-29: the deterministic gate-precedence evaluator. Combines
 * already-measured preservation evidence with an explicit, resolved-
 * intent-owned {@link import("./geometry-preservation-types.ts").GeometryPreservationGatePolicy}
 * into one overall status plus every triggered reason (RSP-6E §25 "ALL
 * triggered reasons must be recorded, not only the strongest"). This
 * module defines NO threshold of its own -- every comparison uses a
 * `limit` the caller supplied; a policy with no constraints configured
 * can only ever produce `READY` (RSP-6E §25/§28 "no hard-coded universal
 * thresholds").
 */
import type {
  GeometryPreservationConstraint,
  GeometryPreservationConstraintViolationDisposition,
  GeometryPreservationGatePolicy,
  GeometryPreservationGateReason,
  GeometryPreservationGateStatus,
  GeometryPreservationSilhouetteEvidence,
  GeometryPreservationThinPartViewMetrics,
} from "./geometry-preservation-types.ts";
import { GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE } from "./geometry-preservation-types.ts";
import type { AnalysisCompleteness, AnalyzedEvidence } from "./analysis-completeness.ts";
import { unavailable } from "./analysis-completeness.ts";
import type { GeometryFinalIntegrityMeasurement } from "./geometry-final-integrity.ts";
import type { NormalQuantizationMetrics, TexcoordQuantizationMetrics } from "./geometry-attribute-quantization-types.ts";
import type { GeometryPreservationGateEvidenceCompleteness } from "./geometry-preservation-gate-coverage.ts";

export interface EvaluatePreservationGateInput {
  readonly silhouette: GeometryPreservationSilhouetteEvidence;
  /**
   * CORR2 Blocker 4/§9: raw per-view thin-part evidence (same order as
   * `referenceViews`) -- the gate itself derives BOTH the measured
   * aggregate flagged-component count AND whether every applicable view
   * was actually measured, so a partially-measured set of views (e.g. one
   * MEASURED, one UNAVAILABLE) can never be silently reported as fully
   * complete evidence merely because SOME views produced a value (see
   * `viewEvidenceCompleteness` below).
   */
  readonly thinParts: readonly AnalyzedEvidence<GeometryPreservationThinPartViewMetrics>[];
  readonly uvSeamsMissingCount: AnalyzedEvidence<number>;
  readonly materialBoundariesMissingCount: AnalyzedEvidence<number>;
  readonly gatePolicy: GeometryPreservationGatePolicy;
  /**
   * RSP-6G-C (C2): evidence for the four ADDITIVE constraints. Every field is
   * optional so a caller that predates RSP-6G-C (and never configures one of
   * the new policy keys) is unaffected; when a new constraint IS configured
   * and its evidence is absent, that reads as `UNAVAILABLE` -- never as a pass.
   */
  readonly finalGeometryDegeneracy?: AnalyzedEvidence<GeometryFinalIntegrityMeasurement>;
  /** Retained-but-collapsed protected-edge count of the UV-seam category (same completeness as the UV-seam evidence it derives from). */
  readonly uvSeamsCollapsedRetainedCount?: AnalyzedEvidence<number>;
  /** Retained-but-collapsed protected-edge count of the material-boundary category. */
  readonly materialBoundariesCollapsedRetainedCount?: AnalyzedEvidence<number>;
  readonly normalQuantization?: AnalyzedEvidence<NormalQuantizationMetrics>;
  readonly texcoordQuantization?: AnalyzedEvidence<readonly TexcoordQuantizationMetrics[]>;
}

function dispositionRank(disposition: GeometryPreservationConstraintViolationDisposition): number {
  const index = GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE.indexOf(disposition);
  if (index < 0) {
    throw new Error(`geometry-preservation-gate: unknown disposition "${disposition}".`);
  }
  return index;
}

function statusForStrongestDisposition(strongest: GeometryPreservationConstraintViolationDisposition | undefined): GeometryPreservationGateStatus {
  if (strongest === undefined) {
    return "READY";
  }
  if (strongest === "WARN") {
    return "READY_WITH_WARNINGS";
  }
  return strongest;
}

function worstSilhouetteBy(
  perView: GeometryPreservationSilhouetteEvidence["perView"],
  select: (metrics: { readonly xorOverUnion: number | undefined; readonly lostOverSource: number | undefined }) => number | undefined,
): number | undefined {
  let worst: number | undefined;
  for (const entry of perView) {
    if (entry.completeness !== "MEASURED") {
      continue;
    }
    const value = select(entry.value);
    if (value === undefined) {
      continue;
    }
    if (worst === undefined || value > worst) {
      worst = value;
    }
  }
  return worst;
}

/**
 * CORR2 Blocker 4/§8/§9: derives ONE aggregate completeness signal for a
 * set of per-reference-view `AnalyzedEvidence` entries (silhouette or
 * thin-part) -- separate from, and never conflated with, "did at least
 * one view produce a usable numeric value" (which `worstSilhouetteBy`/the
 * thin-part summation below answer on their own). "Fully complete" means
 * every entry is `MEASURED` or `NOT_APPLICABLE` -- a genuinely
 * non-applicable view is never treated as a completeness failure (RSP-6E
 * §25: "Keep NOT_APPLICABLE semantically distinct"). Any entry that is
 * `UNAVAILABLE` or `SKIPPED_RESOURCE_LIMIT` makes the WHOLE set
 * incomplete, even when another entry in the same set was genuinely
 * `MEASURED` -- this is exactly the "1 MEASURED view + 2 UNAVAILABLE
 * views must not read as fully complete evidence" fix CORR2 Blocker 4
 * requires. When incomplete, `UNAVAILABLE` is reported in preference to
 * `SKIPPED_RESOURCE_LIMIT` only to pick ONE stable label for a
 * potentially-mixed set; the underlying per-view evidence (still present
 * in the returned `GeometryCandidatePreservationEvaluation`) keeps the
 * full, ungeneralized detail for every individual view.
 */
function viewEvidenceCompleteness<T>(perView: readonly AnalyzedEvidence<T>[]): AnalyzedEvidence<unknown>["completeness"] {
  return aggregateEvidenceCompleteness(perView.map((entry) => entry.completeness));
}

/**
 * The single aggregation rule shared by the per-view sets above and by the
 * RSP-6G-C (C2) multi-category collapsed-protected-edge evidence: empty is
 * `NOT_APPLICABLE`; all `MEASURED`/`NOT_APPLICABLE` is complete (`MEASURED`
 * when any entry was measured, else `NOT_APPLICABLE`); any other entry makes
 * the whole set incomplete, `UNAVAILABLE` preferred over
 * `SKIPPED_RESOURCE_LIMIT` as the one stable label. Behavior is identical to
 * the pre-RSP-6G-C `viewEvidenceCompleteness` body it was lifted from.
 */
export function aggregateEvidenceCompleteness(completenesses: readonly AnalysisCompleteness[]): AnalysisCompleteness {
  if (completenesses.length === 0) {
    return "NOT_APPLICABLE";
  }
  const allApplicableOrMeasured = completenesses.every((entry) => entry === "MEASURED" || entry === "NOT_APPLICABLE");
  if (allApplicableOrMeasured) {
    return completenesses.some((entry) => entry === "MEASURED") ? "MEASURED" : "NOT_APPLICABLE";
  }
  return completenesses.some((entry) => entry === "UNAVAILABLE") ? "UNAVAILABLE" : "SKIPPED_RESOURCE_LIMIT";
}

function pushIfViolated<T>(
  reasons: GeometryPreservationGateReason[],
  code: string,
  constraint: GeometryPreservationConstraint<T> | undefined,
  measuredValue: T | undefined,
  isViolation: (measured: T, limit: T) => boolean,
  message: (measured: T, limit: T) => string,
): void {
  if (constraint === undefined || measuredValue === undefined) {
    return;
  }
  if (isViolation(measuredValue, constraint.limit)) {
    reasons.push({ code, message: message(measuredValue, constraint.limit), disposition: constraint.onViolation });
  }
}

function pushIfIncomplete(
  reasons: GeometryPreservationGateReason[],
  code: string,
  category: string,
  completeness: AnalyzedEvidence<unknown>["completeness"],
  incompleteEvidenceAction: GeometryPreservationGatePolicy["incompleteEvidenceAction"],
  reason: string | undefined,
): void {
  if (completeness === "NOT_APPLICABLE" || completeness === "MEASURED") {
    return;
  }
  const action = incompleteEvidenceAction ?? "IGNORE";
  if (action === "IGNORE") {
    return;
  }
  reasons.push({
    code,
    message: `${category} evidence is "${completeness}"${reason !== undefined ? `: ${reason}` : ""}; the resolved policy's incompleteEvidenceAction ("${action}") applies.`,
    disposition: action,
  });
}

function incompleteReasonOf(evidence: AnalyzedEvidence<unknown>): string | undefined {
  return evidence.completeness === "MEASURED" || evidence.completeness === "NOT_APPLICABLE" ? undefined : evidence.reason;
}

const ADDITIVE_EVIDENCE_NOT_SUPPLIED = "the evidence this constraint needs was not supplied to the gate";

interface ResolvedAdditiveEvidence {
  readonly degeneracy: AnalyzedEvidence<GeometryFinalIntegrityMeasurement>;
  readonly uvSeamsCollapsedRetained: AnalyzedEvidence<number>;
  readonly materialBoundariesCollapsedRetained: AnalyzedEvidence<number>;
  readonly normal: AnalyzedEvidence<NormalQuantizationMetrics>;
  readonly texcoord: AnalyzedEvidence<readonly TexcoordQuantizationMetrics[]>;
}

/**
 * RSP-6G-C (C2): the ONE place the additive evidence's "not supplied" default
 * is decided -- absent evidence is `UNAVAILABLE`, never a pass and never a
 * silent zero. Shared by the gate's reasons and by
 * {@link gateEvidenceCompletenessByKind}, so the coverage record can never
 * disagree with the gate about what was and was not measured.
 */
function resolveAdditiveEvidence(input: EvaluatePreservationGateInput): ResolvedAdditiveEvidence {
  return {
    degeneracy: input.finalGeometryDegeneracy ?? unavailable(ADDITIVE_EVIDENCE_NOT_SUPPLIED),
    uvSeamsCollapsedRetained: input.uvSeamsCollapsedRetainedCount ?? unavailable(ADDITIVE_EVIDENCE_NOT_SUPPLIED),
    materialBoundariesCollapsedRetained: input.materialBoundariesCollapsedRetainedCount ?? unavailable(ADDITIVE_EVIDENCE_NOT_SUPPLIED),
    normal: input.normalQuantization ?? unavailable(ADDITIVE_EVIDENCE_NOT_SUPPLIED),
    texcoord: input.texcoordQuantization ?? unavailable(ADDITIVE_EVIDENCE_NOT_SUPPLIED),
  };
}

/**
 * RSP-6G-C (C2): the evidence completeness of every gate-coverage kind, from
 * the SAME evidence (and the same aggregation rules) the gate acts on. Pure
 * and read-only -- it neither reads nor changes the gate result; the caller
 * feeds it to `deriveGeometryPreservationGateCoverage`.
 */
export function gateEvidenceCompletenessByKind(input: EvaluatePreservationGateInput): GeometryPreservationGateEvidenceCompleteness {
  const additive = resolveAdditiveEvidence(input);
  const silhouetteCompleteness = viewEvidenceCompleteness(input.silhouette.perView);
  return {
    SILHOUETTE_XOR_OVER_UNION: silhouetteCompleteness,
    LOST_SILHOUETTE_RATIO: silhouetteCompleteness,
    THIN_REGION_COMPONENTS: viewEvidenceCompleteness(input.thinParts),
    MISSING_UV_SEAM_EDGES: input.uvSeamsMissingCount.completeness,
    MISSING_MATERIAL_BOUNDARY_EDGES: input.materialBoundariesMissingCount.completeness,
    INTRODUCED_DEGENERACY: additive.degeneracy.completeness,
    COLLAPSED_PROTECTED_EDGES: aggregateEvidenceCompleteness([additive.uvSeamsCollapsedRetained.completeness, additive.materialBoundariesCollapsedRetained.completeness]),
    NORMAL_QUANTIZATION_DEVIATION: additive.normal.completeness,
    INTRODUCED_UV_DEGENERACY: additive.texcoord.completeness,
  };
}

/**
 * RSP-6E §25: deterministic gate ordering -- reasons are always emitted
 * in the fixed category order (silhouette-xor, silhouette-lost,
 * thin-part, UV-seam, material-boundary, then each category's own
 * incomplete-evidence reason), never incidental object-key iteration
 * order. `overallStatus` is the STRONGEST triggered disposition (RSP-6E
 * §25 precedence); every triggered reason is still returned, not only the
 * strongest.
 */
export function evaluatePreservationGate(input: EvaluatePreservationGateInput): {
  readonly overallStatus: GeometryPreservationGateStatus;
  readonly reasons: readonly GeometryPreservationGateReason[];
} {
  const { gatePolicy } = input;
  const reasons: GeometryPreservationGateReason[] = [];

  // CORR2 SS8 (fix silhouette incomplete policy for BOTH constraints):
  // completeness is evaluated ONCE, from the raw per-view evidence,
  // independent of which silhouette constraint field(s) are configured --
  // never tied specifically to `maxSilhouetteXorOverUnion` the way this
  // gate previously (incorrectly) was. `pushIfIncomplete` itself already
  // no-ops for MEASURED/NOT_APPLICABLE, so calling it once whenever
  // EITHER constraint is configured can never double-report merely
  // because both are configured (CORR2 SS8 "never duplicated").
  //
  // CORR2 Blocker 4: this completeness check no longer depends on
  // whether a worst MEASURED value happens to exist -- 1 MEASURED view +
  // N UNAVAILABLE/SKIPPED_RESOURCE_LIMIT views still yields a real
  // `worstXorOverUnion`/`worstLostOverSource` (evaluated below, unchanged)
  // AND a real incomplete-evidence reason (this block), simultaneously.
  const silhouetteRequested = gatePolicy.maxSilhouetteXorOverUnion !== undefined || gatePolicy.maxLostSilhouetteRatio !== undefined;
  if (silhouetteRequested) {
    pushIfIncomplete(
      reasons,
      "SILHOUETTE_EVIDENCE_INCOMPLETE",
      "silhouette",
      viewEvidenceCompleteness(input.silhouette.perView),
      gatePolicy.incompleteEvidenceAction,
      "not every reference view produced MEASURED (or genuinely NOT_APPLICABLE) silhouette evidence",
    );
  }

  const worstXorOverUnion = worstSilhouetteBy(input.silhouette.perView, (m) => m.xorOverUnion);
  pushIfViolated(
    reasons,
    "SILHOUETTE_XOR_OVER_UNION_EXCEEDED",
    gatePolicy.maxSilhouetteXorOverUnion,
    worstXorOverUnion,
    (measuredValue, limit) => measuredValue > limit,
    (measuredValue, limit) => `worst measured silhouette xorOverUnion (${String(measuredValue)}) exceeds the resolved limit (${String(limit)}).`,
  );

  const worstLostOverSource = worstSilhouetteBy(input.silhouette.perView, (m) => m.lostOverSource);
  pushIfViolated(
    reasons,
    "SILHOUETTE_LOST_RATIO_EXCEEDED",
    gatePolicy.maxLostSilhouetteRatio,
    worstLostOverSource,
    (measuredValue, limit) => measuredValue > limit,
    (measuredValue, limit) => `worst measured lostOverSource (${String(measuredValue)}) exceeds the resolved limit (${String(limit)}).`,
  );

  // CORR2 SS9 (fix thin-part partial-evidence semantics): the measured
  // aggregate and the completeness signal are computed SEPARATELY from
  // the raw per-view evidence -- never collapse "some view measured" into
  // "fully complete" the way the earlier `undefined`-only check did.
  // Usable measured evidence is never discarded merely because another
  // view was not measured (RSP-6E CORR2 SS9 "never discard usable
  // measured evidence").
  let totalFlaggedThinRegionComponentCount: number | undefined;
  for (const entry of input.thinParts) {
    if (entry.completeness === "MEASURED") {
      totalFlaggedThinRegionComponentCount = (totalFlaggedThinRegionComponentCount ?? 0) + entry.value.flaggedLostThinComponentCount;
    }
  }
  pushIfViolated(
    reasons,
    "THIN_REGION_COMPONENT_COUNT_EXCEEDED",
    gatePolicy.maxFlaggedThinRegionComponentCount,
    totalFlaggedThinRegionComponentCount,
    (measuredValue, limit) => measuredValue > limit,
    (measuredValue, limit) => `total flagged thin-region-loss component count (${String(measuredValue)}) exceeds the resolved limit (${String(limit)}).`,
  );
  if (gatePolicy.maxFlaggedThinRegionComponentCount !== undefined) {
    pushIfIncomplete(
      reasons,
      "THIN_PART_EVIDENCE_INCOMPLETE",
      "thin-part",
      viewEvidenceCompleteness(input.thinParts),
      gatePolicy.incompleteEvidenceAction,
      "not every reference view produced MEASURED (or genuinely NOT_APPLICABLE) thin-part evidence",
    );
  }

  const uvSeamsMissing = input.uvSeamsMissingCount;
  pushIfViolated(
    reasons,
    "UV_SEAM_EDGES_MISSING",
    gatePolicy.maximumMissingUvSeamEdges,
    uvSeamsMissing.completeness === "MEASURED" ? uvSeamsMissing.value : undefined,
    (measuredValue, limit) => measuredValue > limit,
    (measuredValue, limit) => `${String(measuredValue)} protected UV-seam edge(s) are missing from the candidate, exceeding the resolved limit (${String(limit)}).`,
  );
  // CORR4 Blocker 4 (§6): incompleteEvidenceAction must govern only a
  // category THIS POLICY actually constrains -- mirrors the
  // silhouetteRequested/maxFlaggedThinRegionComponentCount guards above.
  // Without this guard, an UNAVAILABLE/SKIPPED_RESOURCE_LIMIT UV-seam
  // evidence completeness could push a reason (and drive overallStatus)
  // even when no maximumMissingUvSeamEdges constraint was ever configured.
  if (gatePolicy.maximumMissingUvSeamEdges !== undefined) {
    pushIfIncomplete(
      reasons,
      "UV_SEAM_EVIDENCE_INCOMPLETE",
      "UV-seam",
      uvSeamsMissing.completeness,
      gatePolicy.incompleteEvidenceAction,
      uvSeamsMissing.completeness === "MEASURED" || uvSeamsMissing.completeness === "NOT_APPLICABLE" ? undefined : uvSeamsMissing.reason,
    );
  }

  const materialBoundariesMissing = input.materialBoundariesMissingCount;
  pushIfViolated(
    reasons,
    "MATERIAL_BOUNDARY_EDGES_MISSING",
    gatePolicy.maximumMissingMaterialBoundaryEdges,
    materialBoundariesMissing.completeness === "MEASURED" ? materialBoundariesMissing.value : undefined,
    (measuredValue, limit) => measuredValue > limit,
    (measuredValue, limit) => `${String(measuredValue)} proven material-boundary edge(s) are missing from the candidate, exceeding the resolved limit (${String(limit)}).`,
  );
  // CORR4 Blocker 4 (§6): same guard as UV-seam above, for material-boundary.
  if (gatePolicy.maximumMissingMaterialBoundaryEdges !== undefined) {
    pushIfIncomplete(
      reasons,
      "MATERIAL_BOUNDARY_EVIDENCE_INCOMPLETE",
      "material-boundary",
      materialBoundariesMissing.completeness,
      gatePolicy.incompleteEvidenceAction,
      materialBoundariesMissing.completeness === "MEASURED" || materialBoundariesMissing.completeness === "NOT_APPLICABLE" ? undefined : materialBoundariesMissing.reason,
    );
  }

  // RSP-6G-C (C2): the four ADDITIVE constraints. Every block below is
  // guarded by its own policy key, so a policy that never sets one (every
  // pre-RSP-6G-C recipe) emits nothing here -- the legacy reasons above,
  // and their order, are untouched. New reasons are appended AFTER every
  // legacy reason, in this fixed order: introduced degeneracy, collapsed
  // retained protected edges, NORMAL deviation, introduced UV degeneracy.
  const additive = resolveAdditiveEvidence(input);

  const introducedDegeneracy = gatePolicy.maximumIntroducedDegeneracy;
  if (introducedDegeneracy !== undefined) {
    const measurement = additive.degeneracy.completeness === "MEASURED" ? additive.degeneracy.value : undefined;
    pushIfViolated(
      reasons,
      "INTRODUCED_ZERO_AREA_TRIANGLES_EXCEEDED",
      introducedDegeneracy,
      measurement?.introducedZeroAreaTriangleCount,
      (measuredValue, limit) => measuredValue > limit,
      (measuredValue, limit) => `${String(measuredValue)} zero-area triangle(s) were introduced after topology reduction, exceeding the resolved limit (${String(limit)}).`,
    );
    pushIfViolated(
      reasons,
      "INTRODUCED_COLLAPSED_EDGES_EXCEEDED",
      introducedDegeneracy,
      measurement?.introducedCollapsedEdgeCount,
      (measuredValue, limit) => measuredValue > limit,
      (measuredValue, limit) => `${String(measuredValue)} edge(s) were collapsed to coincident endpoints after topology reduction, exceeding the resolved limit (${String(limit)}).`,
    );
    pushIfIncomplete(
      reasons,
      "INTRODUCED_DEGENERACY_EVIDENCE_INCOMPLETE",
      "final-geometry degeneracy",
      additive.degeneracy.completeness,
      gatePolicy.incompleteEvidenceAction,
      incompleteReasonOf(additive.degeneracy),
    );
  }

  const collapsedProtected = gatePolicy.maximumCollapsedRetainedProtectedEdges;
  if (collapsedProtected !== undefined) {
    let totalCollapsedRetained: number | undefined;
    for (const entry of [additive.uvSeamsCollapsedRetained, additive.materialBoundariesCollapsedRetained]) {
      if (entry.completeness === "MEASURED") {
        totalCollapsedRetained = (totalCollapsedRetained ?? 0) + entry.value;
      }
    }
    pushIfViolated(
      reasons,
      "COLLAPSED_RETAINED_PROTECTED_EDGES_EXCEEDED",
      collapsedProtected,
      totalCollapsedRetained,
      (measuredValue, limit) => measuredValue > limit,
      (measuredValue, limit) => `${String(measuredValue)} protected edge(s) are still present in the candidate topology but geometrically collapsed, exceeding the resolved limit (${String(limit)}).`,
    );
    pushIfIncomplete(
      reasons,
      "COLLAPSED_PROTECTED_EDGE_EVIDENCE_INCOMPLETE",
      "collapsed-protected-edge",
      aggregateEvidenceCompleteness([additive.uvSeamsCollapsedRetained.completeness, additive.materialBoundariesCollapsedRetained.completeness]),
      gatePolicy.incompleteEvidenceAction,
      incompleteReasonOf(additive.uvSeamsCollapsedRetained) ?? incompleteReasonOf(additive.materialBoundariesCollapsedRetained),
    );
  }

  const normalDeviation = gatePolicy.maximumNormalQuantizationAngularDeviationRadians;
  if (normalDeviation !== undefined) {
    pushIfViolated(
      reasons,
      "NORMAL_QUANTIZATION_DEVIATION_EXCEEDED",
      normalDeviation,
      additive.normal.completeness === "MEASURED" ? additive.normal.value.maxAngularDeviationRadians : undefined,
      (measuredValue, limit) => measuredValue > limit,
      (measuredValue, limit) => `worst NORMAL quantization angular deviation (${String(measuredValue)} rad) exceeds the resolved limit (${String(limit)} rad).`,
    );
    pushIfIncomplete(
      reasons,
      "NORMAL_QUANTIZATION_EVIDENCE_INCOMPLETE",
      "NORMAL-quantization",
      additive.normal.completeness,
      gatePolicy.incompleteEvidenceAction,
      incompleteReasonOf(additive.normal),
    );
  }

  const uvDegeneracy = gatePolicy.maximumIntroducedUvDegenerateTriangles;
  if (uvDegeneracy !== undefined) {
    let totalIntroducedUvDegenerate: number | undefined;
    if (additive.texcoord.completeness === "MEASURED") {
      totalIntroducedUvDegenerate = 0;
      for (const set of additive.texcoord.value) {
        totalIntroducedUvDegenerate += set.introducedUvDegenerateTriangleCount;
      }
    }
    pushIfViolated(
      reasons,
      "INTRODUCED_UV_DEGENERACY_EXCEEDED",
      uvDegeneracy,
      totalIntroducedUvDegenerate,
      (measuredValue, limit) => measuredValue > limit,
      (measuredValue, limit) => `${String(measuredValue)} triangle(s) became UV-degenerate through TEXCOORD quantization, exceeding the resolved limit (${String(limit)}).`,
    );
    pushIfIncomplete(
      reasons,
      "UV_QUANTIZATION_EVIDENCE_INCOMPLETE",
      "TEXCOORD-quantization",
      additive.texcoord.completeness,
      gatePolicy.incompleteEvidenceAction,
      incompleteReasonOf(additive.texcoord),
    );
  }

  let strongest: GeometryPreservationConstraintViolationDisposition | undefined;
  for (const reason of reasons) {
    if (strongest === undefined || dispositionRank(reason.disposition) < dispositionRank(strongest)) {
      strongest = reason.disposition;
    }
  }

  return { overallStatus: statusForStrongestDisposition(strongest), reasons };
}
