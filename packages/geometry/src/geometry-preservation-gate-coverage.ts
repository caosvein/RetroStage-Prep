/**
 * RSP-6G-C (C2): the pure, derived GATE-COVERAGE record.
 *
 * `READY` from the RSP-6E gate means only "no constraint THIS recipe
 * configured was violated" -- a gate policy that configures nothing can
 * only ever say `READY`. The coverage record makes that visible without
 * changing it: it reports which gate KINDS the resolved policy configured,
 * which of those had complete evidence (`MEASURED`, or a genuinely
 * `NOT_APPLICABLE` category such as "no material boundary exists"), and
 * which did not (`UNAVAILABLE` / `SKIPPED_RESOURCE_LIMIT`). A later
 * disposition layer (RSP-6G-E) compares `configuredKinds` with its own
 * versioned list of REQUIRED kinds; this module defines no requirement,
 * no threshold, and no status of its own.
 *
 * INVARIANT (mechanically tested): deriving coverage never changes the
 * gate result -- it is computed from the policy and the per-kind evidence
 * completeness AFTER the gate has run, and the gate module does not import
 * this module's function.
 *
 * Canonical order: every list below is always in
 * {@link GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS} order, never incidental
 * object-key iteration order.
 */
import type { AnalysisCompleteness } from "./analysis-completeness.ts";
import type { GeometryPreservationGatePolicy } from "./geometry-preservation-types.ts";

export const GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS = [
  "SILHOUETTE_XOR_OVER_UNION",
  "LOST_SILHOUETTE_RATIO",
  "THIN_REGION_COMPONENTS",
  "MISSING_UV_SEAM_EDGES",
  "MISSING_MATERIAL_BOUNDARY_EDGES",
  "INTRODUCED_DEGENERACY",
  "COLLAPSED_PROTECTED_EDGES",
  "NORMAL_QUANTIZATION_DEVIATION",
  "INTRODUCED_UV_DEGENERACY",
] as const;
export type GeometryPreservationGateCoverageKind = (typeof GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS)[number];
export function isGeometryPreservationGateCoverageKind(value: unknown): value is GeometryPreservationGateCoverageKind {
  return typeof value === "string" && (GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS as readonly string[]).includes(value);
}

/** The single gate-policy key that configures each coverage kind (one key per kind, one kind per key). */
export const GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS: Readonly<
  Record<GeometryPreservationGateCoverageKind, keyof Omit<GeometryPreservationGatePolicy, "incompleteEvidenceAction">>
> = {
  SILHOUETTE_XOR_OVER_UNION: "maxSilhouetteXorOverUnion",
  LOST_SILHOUETTE_RATIO: "maxLostSilhouetteRatio",
  THIN_REGION_COMPONENTS: "maxFlaggedThinRegionComponentCount",
  MISSING_UV_SEAM_EDGES: "maximumMissingUvSeamEdges",
  MISSING_MATERIAL_BOUNDARY_EDGES: "maximumMissingMaterialBoundaryEdges",
  INTRODUCED_DEGENERACY: "maximumIntroducedDegeneracy",
  COLLAPSED_PROTECTED_EDGES: "maximumCollapsedRetainedProtectedEdges",
  NORMAL_QUANTIZATION_DEVIATION: "maximumNormalQuantizationAngularDeviationRadians",
  INTRODUCED_UV_DEGENERACY: "maximumIntroducedUvDegenerateTriangles",
};

export interface GeometryPreservationGateCoverage {
  /** Kinds whose constraint key the resolved policy set, canonical order. */
  readonly configuredKinds: readonly GeometryPreservationGateCoverageKind[];
  /** Configured kinds whose evidence was `MEASURED` or a genuinely `NOT_APPLICABLE` category, canonical order. */
  readonly evaluatedKinds: readonly GeometryPreservationGateCoverageKind[];
  /** Configured kinds whose evidence was `UNAVAILABLE` or `SKIPPED_RESOURCE_LIMIT`, canonical order. Disjoint from `evaluatedKinds`; together they equal `configuredKinds`. */
  readonly unmeasuredKinds: readonly GeometryPreservationGateCoverageKind[];
  /** `true` exactly when no kind is configured (a legacy `{}` policy, or one that only sets `incompleteEvidenceAction`). */
  readonly isEmpty: boolean;
}

/** The evidence-completeness state of every coverage kind for one evaluation, produced by the gate module from the same evidence the gate acts on. */
export type GeometryPreservationGateEvidenceCompleteness = Readonly<Record<GeometryPreservationGateCoverageKind, AnalysisCompleteness>>;

export function deriveGeometryPreservationGateCoverage(
  gatePolicy: GeometryPreservationGatePolicy,
  evidenceCompleteness: GeometryPreservationGateEvidenceCompleteness,
): GeometryPreservationGateCoverage {
  const configuredKinds: GeometryPreservationGateCoverageKind[] = [];
  const evaluatedKinds: GeometryPreservationGateCoverageKind[] = [];
  const unmeasuredKinds: GeometryPreservationGateCoverageKind[] = [];
  for (const kind of GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS) {
    if (gatePolicy[GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind]] === undefined) {
      continue;
    }
    configuredKinds.push(kind);
    const completeness = evidenceCompleteness[kind];
    if (completeness === "MEASURED" || completeness === "NOT_APPLICABLE") {
      evaluatedKinds.push(kind);
    } else {
      unmeasuredKinds.push(kind);
    }
  }
  return { configuredKinds, evaluatedKinds, unmeasuredKinds, isEmpty: configuredKinds.length === 0 };
}
