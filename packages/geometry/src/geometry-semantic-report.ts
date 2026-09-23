/**
 * RSP-6A prompt §9/§33: assembles every evidence layer into one
 * deterministic, serializable `GeometrySemanticReport` and its
 * `GeometryTranslationEligibility` aggregate -- the single top-level
 * entry point this package exports for a caller to run.
 */
import { NEUTRAL_GEOMETRY_CONVENTION, type NeutralGeometryConvention } from "@retrostage-prep/asset-semantics";
import type { Diagnostic, DiagnosticSeverity } from "@retrostage-prep/contracts";
import { GEOMETRY_SEMANTIC_ANALYSIS_VERSION } from "./version.ts";
import type {
  GeometryAnalysisIdentity,
  GeometryAnalysisInput,
  GeometryAnalysisResourceBudget,
} from "./primitive-input.ts";
import { isTriangleFamilyMode, type GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import { classifyGeometry, type ClassificationResult } from "./classification.ts";
import {
  analyzeOccurrenceTransforms,
  occurrencesDifferMaterially,
  type OccurrenceTransformAnalysis,
} from "./transform-analysis.ts";
import { analyzeOrientation, type OrientationAnalysis } from "./orientation-analysis.ts";
import {
  analyzeNormalEvidence,
  analyzeTangentEvidence,
  type NormalEvidence,
  type TangentEvidence,
} from "./normal-tangent-analysis.ts";
import {
  analyzeAttributeStructure,
  analyzeMaterialBoundary,
  type AttributeStructuralEvidence,
  type MaterialBoundaryEvidence,
} from "./attribute-evidence.ts";
import {
  computeLocalBoundsFromPositions,
  computeWorldBoundsForOccurrence,
  countNonFinitePositions,
  dimensionsOf,
  localBoundsFromDeclared,
  type AxisAlignedBounds,
} from "./bounds-analysis.ts";
import { aggregateEligibility, type GeometryTranslationEligibility } from "./eligibility.ts";
import { measured, notApplicable, unavailable, mapEvidence, type AnalyzedEvidence } from "./analysis-completeness.ts";
import { createGeometryDiagnostic } from "./geometry-diagnostic.ts";

export interface GeometryLocalBoundsEvidence {
  readonly bounds: AxisAlignedBounds;
  readonly dimensions: readonly [number, number, number];
  readonly source: "DECLARED_ONLY" | "COMPUTED_FROM_POSITIONS";
}

export interface GeometryWorldBoundsEvidence {
  readonly bounds: AxisAlignedBounds;
  readonly dimensions: readonly [number, number, number];
  readonly approximation: "AABB_OF_TRANSFORMED_LOCAL_CORNERS";
}

export interface GeometryOccurrenceBoundsEvidence {
  readonly occurrenceId: string;
  readonly world: AnalyzedEvidence<GeometryWorldBoundsEvidence>;
}

export interface GeometryMetrics {
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  readonly triangleCount?: number;
  readonly occurrenceCount: number;
  readonly instanced: boolean;
  readonly occurrencesDifferMaterially: boolean;
}

export interface GeometryCoordinateUnitEvidence {
  readonly processingConvention: NeutralGeometryConvention;
  /** RSP-6A never normalizes -- this is always `"NOT_PERFORMED_BY_THIS_ANALYSIS"`; RSP-6B owns normalization (RSP-6A prompt §13). */
  readonly normalization: "NOT_PERFORMED_BY_THIS_ANALYSIS";
  /**
   * CORR2 (gap 1): the source format's own known/declared convention
   * (`GeometryAnalysisInput.sourceCoordinateConvention`), recorded as
   * evidence -- `UNAVAILABLE` only when the caller did not supply one,
   * never fabricated or inferred from this primitive's own position data.
   */
  readonly sourceConvention: AnalyzedEvidence<NeutralGeometryConvention>;
  /**
   * CORR2 (gap 1): whether `sourceConvention` (when known) matches
   * `processingConvention`, compared field-by-field -- a declared FORMAT
   * fact, never a measurement of whether this primitive's actual
   * authored data numerically honors it (that would be exactly the
   * "guess units from physical size" RSP-6A prompt §14 forbids; bounds/
   * dimensions evidence stays fully independent of this field).
   */
  readonly matchesProcessingConvention: AnalyzedEvidence<boolean>;
}

export interface GeometrySemanticReport {
  readonly analysisVersion: typeof GEOMETRY_SEMANTIC_ANALYSIS_VERSION;
  readonly identity: GeometryAnalysisIdentity;
  readonly classification: ClassificationResult;
  readonly metrics: GeometryMetrics;
  readonly coordinateUnitEvidence: GeometryCoordinateUnitEvidence;
  readonly localBounds: AnalyzedEvidence<GeometryLocalBoundsEvidence>;
  readonly perOccurrenceWorldBounds: readonly GeometryOccurrenceBoundsEvidence[];
  readonly transforms: readonly OccurrenceTransformAnalysis[];
  readonly orientation: OrientationAnalysis;
  readonly degenerateTriangles: AnalyzedEvidence<{
    readonly degenerateTriangleCount: number;
    readonly zeroAreaTriangleCount: number;
  }>;
  readonly nonFinitePositionCount: AnalyzedEvidence<number>;
  readonly invalidIndexTriangleCount: AnalyzedEvidence<number>;
  readonly normals: NormalEvidence;
  readonly tangents: TangentEvidence;
  readonly attributes: AttributeStructuralEvidence;
  readonly materialBoundary: MaterialBoundaryEvidence;
  readonly eligibility: GeometryTranslationEligibility;
  /** Deterministically ordered; the fuller, human/debug-readable detail behind `eligibility.reasons`. */
  readonly diagnostics: readonly Diagnostic[];
}

function attributeCount(input: GeometryAnalysisInput, semantic: string): number | undefined {
  return input.attributePresence.find((a) => a.semantic === semantic)?.count;
}

function buildOrientationAnalysis(
  input: GeometryAnalysisInput,
  budget: GeometryAnalysisResourceBudget,
): OrientationAnalysis {
  if (!isTriangleFamilyMode(input.mode)) {
    const reason = `primitive mode ${input.mode} is not a triangle-family mode`;
    return { state: notApplicable(reason), topology: notApplicable(reason), closedShellSignedVolume: notApplicable(reason) };
  }
  if (input.geometry === undefined) {
    const reason = "raw geometry buffers were not supplied to this analysis";
    return { state: unavailable(reason), topology: unavailable(reason), closedShellSignedVolume: unavailable(reason) };
  }
  return analyzeOrientation({
    mode: input.mode,
    indexed: input.indexed,
    vertexCount: input.vertexCount,
    positions: input.geometry.positions,
    ...(input.geometry.indices !== undefined ? { indices: input.geometry.indices } : {}),
    ...(input.geometry.normals !== undefined ? { normals: input.geometry.normals } : {}),
    maxTriangleCount: budget.maxTriangleCountForDeepTopologyAnalysis,
  });
}

function buildLocalBounds(input: GeometryAnalysisInput): AnalyzedEvidence<GeometryLocalBoundsEvidence> {
  if (input.geometry !== undefined) {
    const raw = computeLocalBoundsFromPositions(input.geometry.positions);
    if (raw === undefined) {
      return unavailable("positions buffer contained no finite vertices");
    }
    return measured({ bounds: raw, dimensions: dimensionsOf(raw), source: "COMPUTED_FROM_POSITIONS" });
  }
  if (input.declaredBounds !== undefined) {
    const declared = localBoundsFromDeclared(input.declaredBounds);
    if (declared === undefined) {
      return unavailable("declared bounds were malformed");
    }
    return measured({ bounds: declared, dimensions: dimensionsOf(declared), source: "DECLARED_ONLY" });
  }
  return unavailable("no raw positions and no declared bounds were supplied");
}

function buildPerOccurrenceWorldBounds(
  input: GeometryAnalysisInput,
  localBounds: AnalyzedEvidence<GeometryLocalBoundsEvidence>,
): readonly GeometryOccurrenceBoundsEvidence[] {
  return input.occurrences.map((occurrence) => {
    if (localBounds.completeness !== "MEASURED") {
      return { occurrenceId: occurrence.occurrenceId, world: unavailable<GeometryWorldBoundsEvidence>("local bounds unavailable") };
    }
    if (occurrence.worldMatrix === undefined) {
      return {
        occurrenceId: occurrence.occurrenceId,
        world: unavailable<GeometryWorldBoundsEvidence>("occurrence did not supply a resolved world matrix"),
      };
    }
    const evidence = computeWorldBoundsForOccurrence(localBounds.value.bounds, occurrence.worldMatrix);
    return {
      occurrenceId: occurrence.occurrenceId,
      world: measured({
        bounds: evidence.bounds,
        dimensions: dimensionsOf(evidence.bounds),
        approximation: evidence.approximation,
      }),
    };
  });
}

function buildDiagnostics(params: {
  readonly eligibility: GeometryTranslationEligibility;
  readonly degenerateTriangles: GeometrySemanticReport["degenerateTriangles"];
  readonly orientation: OrientationAnalysis;
  readonly normals: NormalEvidence;
  readonly tangents: TangentEvidence;
  readonly attributes: AttributeStructuralEvidence;
  readonly occurrencesDifferMaterially: boolean;
  readonly nonFinitePositionCount: AnalyzedEvidence<number>;
  readonly invalidIndexTriangleCount: AnalyzedEvidence<number>;
}): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const eligibilitySeverity: DiagnosticSeverity = params.eligibility.status === "BLOCKED" ? "error" : "warning";
  for (const reason of params.eligibility.reasons) {
    diagnostics.push(createGeometryDiagnostic(eligibilitySeverity, reason.code, reason.message));
  }
  if (
    params.nonFinitePositionCount.completeness === "MEASURED" &&
    params.nonFinitePositionCount.value > 0
  ) {
    diagnostics.push(
      createGeometryDiagnostic(
        "error",
        "GEOMETRY_NON_FINITE_POSITION",
        `${String(params.nonFinitePositionCount.value)} vertex position(s) contain non-finite (NaN/Infinity) components.`,
      ),
    );
  }
  if (
    params.invalidIndexTriangleCount.completeness === "MEASURED" &&
    params.invalidIndexTriangleCount.value > 0
  ) {
    diagnostics.push(
      createGeometryDiagnostic(
        "error",
        "GEOMETRY_INVALID_INDEX",
        `${String(params.invalidIndexTriangleCount.value)} triangle(s) reference an out-of-range or non-integer index.`,
      ),
    );
  }
  if (params.degenerateTriangles.completeness === "MEASURED" && params.degenerateTriangles.value.degenerateTriangleCount > 0) {
    diagnostics.push(
      createGeometryDiagnostic(
        "info",
        "GEOMETRY_DEGENERATE_TRIANGLES_PRESENT",
        `${String(params.degenerateTriangles.value.degenerateTriangleCount)} degenerate triangle(s) (repeated vertex index) found; cleanup, if any, belongs to a later RSP-6B pass.`,
      ),
    );
  }
  if (
    params.orientation.closedShellSignedVolume.completeness === "MEASURED" &&
    params.orientation.closedShellSignedVolume.value.classification === "POSSIBLY_INVERTED"
  ) {
    diagnostics.push(
      createGeometryDiagnostic(
        "warning",
        "GEOMETRY_CLOSED_SHELL_POSSIBLY_INVERTED",
        "This closed shell's signed volume is negative, which may indicate a globally inverted winding relative to the outward-normal convention; advisory only, no repair performed.",
      ),
    );
  }
  if (params.normals.presence.completeness === "MEASURED" && !params.normals.presence.value.present) {
    diagnostics.push(
      createGeometryDiagnostic("info", "GEOMETRY_NORMALS_MISSING", "No NORMAL attribute is present on this primitive."),
    );
  }
  if (
    params.tangents.presence.completeness === "MEASURED" &&
    !params.tangents.presence.value.present &&
    params.tangents.materialUsesNormalMap === true
  ) {
    diagnostics.push(
      createGeometryDiagnostic(
        "info",
        "GEOMETRY_TANGENTS_MISSING",
        "No TANGENT attribute is present, and the assigned material uses tangent-space normal mapping; future technical repair may be required.",
      ),
    );
  }
  if (params.attributes.vertexColors.present) {
    diagnostics.push(
      createGeometryDiagnostic(
        "info",
        "GEOMETRY_CUSTOM_ATTRIBUTE_PRESERVATION_UNRESOLVED",
        `Vertex color set(s) present (${params.attributes.vertexColors.semantics.join(", ")}); preservation-sensitive, never silently dropped.`,
      ),
    );
  }
  if (params.occurrencesDifferMaterially) {
    diagnostics.push(
      createGeometryDiagnostic(
        "info",
        "GEOMETRY_MULTIPLE_OCCURRENCES_DIFFER",
        "This mesh resource is referenced by multiple scene-graph occurrences whose transform diagnostics differ (e.g. one mirrored, one not); each occurrence's own evidence is preserved, never collapsed.",
      ),
    );
  }
  return diagnostics;
}

/**
 * CORR1 (2026-09-23): `budget` is now a REQUIRED argument -- this
 * function previously defaulted it to a hardcoded
 * `DEFAULT_GEOMETRY_ANALYSIS_RESOURCE_BUDGET` (500,000 triangles),
 * baked into this pure package. Independent review rejected that as an
 * unexplained product-like default owned in the wrong place -- see
 * `primitive-input.ts`'s and `constants.ts`'s own doc comments at the
 * site of the removed constants. Every caller (production orchestration
 * layer or test) must now decide and supply its own execution-safety
 * budget explicitly; this package no longer has an opinion about what
 * that number should be.
 */
export function analyzeGeometrySemantics(
  input: GeometryAnalysisInput,
  budget: GeometryAnalysisResourceBudget,
): GeometrySemanticReport {
  const classification = classifyGeometry(input.mode, input.preservation);
  const transforms = analyzeOccurrenceTransforms(input.occurrences);
  const orientation = buildOrientationAnalysis(input, budget);

  const degenerateTriangles: GeometrySemanticReport["degenerateTriangles"] = mapEvidence(
    orientation.topology,
    (result) => ({
      degenerateTriangleCount: result.degenerateTriangleCount,
      zeroAreaTriangleCount: result.zeroAreaTriangleCount,
    }),
  );

  const invalidIndexTriangleCount: AnalyzedEvidence<number> = mapEvidence(
    orientation.topology,
    (result) => result.invalidIndexTriangleCount,
  );

  const nonFinitePositionCount: AnalyzedEvidence<number> =
    input.geometry !== undefined
      ? measured(countNonFinitePositions(input.geometry.positions))
      : unavailable("raw position buffer was not supplied to this analysis");

  const normals = analyzeNormalEvidence({
    declaredPresent: attributeCount(input, "NORMAL") !== undefined,
    declaredCount: attributeCount(input, "NORMAL"),
    vertexCount: input.vertexCount,
    rawNormals: input.geometry?.normals,
  });
  const tangents = analyzeTangentEvidence({
    declaredPresent: attributeCount(input, "TANGENT") !== undefined,
    declaredCount: attributeCount(input, "TANGENT"),
    vertexCount: input.vertexCount,
    rawTangents: input.geometry?.tangents,
    materialUsesNormalMap: input.materialUsesNormalMap,
  });
  const attributes = analyzeAttributeStructure(input.attributePresence);
  const materialBoundary = analyzeMaterialBoundary(input.materialLocatorValue);
  // CORR2 (gap 1): recorded as evidence, never computed/guessed -- see
  // GeometryCoordinateUnitEvidence's own doc comment.
  const sourceConvention: AnalyzedEvidence<NeutralGeometryConvention> =
    input.sourceCoordinateConvention !== undefined
      ? measured(input.sourceCoordinateConvention)
      : unavailable("source format coordinate/unit convention was not supplied to this analysis");
  const matchesProcessingConvention: AnalyzedEvidence<boolean> =
    input.sourceCoordinateConvention !== undefined
      ? measured(
          input.sourceCoordinateConvention.lengthUnit === NEUTRAL_GEOMETRY_CONVENTION.lengthUnit &&
            input.sourceCoordinateConvention.upAxis === NEUTRAL_GEOMETRY_CONVENTION.upAxis &&
            input.sourceCoordinateConvention.handedness === NEUTRAL_GEOMETRY_CONVENTION.handedness,
        )
      : unavailable("source format coordinate/unit convention was not supplied to this analysis");
  const localBounds = buildLocalBounds(input);
  const perOccurrenceWorldBounds = buildPerOccurrenceWorldBounds(input, localBounds);
  const differMaterially = occurrencesDifferMaterially(transforms);

  const eligibility = aggregateEligibility({
    classification,
    occurrenceTransforms: transforms,
    orientation,
    normals,
    tangents,
    attributes,
    // CORR2 (blocker A): these are computed above, before this call, and
    // consumed directly here so invalid required geometry can BLOCK
    // eligibility rather than only surfacing as a diagnostic.
    nonFinitePositionCount,
    invalidIndexTriangleCount,
  });

  const diagnostics = buildDiagnostics({
    eligibility,
    degenerateTriangles,
    orientation,
    normals,
    tangents,
    attributes,
    occurrencesDifferMaterially: differMaterially,
    nonFinitePositionCount,
    invalidIndexTriangleCount,
  });

  return {
    analysisVersion: GEOMETRY_SEMANTIC_ANALYSIS_VERSION,
    identity: input.identity,
    classification,
    metrics: {
      mode: input.mode,
      indexed: input.indexed,
      vertexCount: input.vertexCount,
      ...(input.triangleCount !== undefined ? { triangleCount: input.triangleCount } : {}),
      occurrenceCount: input.occurrences.length,
      instanced: input.occurrences.length > 1,
      occurrencesDifferMaterially: differMaterially,
    },
    coordinateUnitEvidence: {
      processingConvention: NEUTRAL_GEOMETRY_CONVENTION,
      normalization: "NOT_PERFORMED_BY_THIS_ANALYSIS",
      sourceConvention,
      matchesProcessingConvention,
    },
    localBounds,
    perOccurrenceWorldBounds,
    transforms,
    orientation,
    degenerateTriangles,
    nonFinitePositionCount,
    invalidIndexTriangleCount,
    normals,
    tangents,
    attributes,
    materialBoundary,
    eligibility,
    diagnostics,
  };
}
