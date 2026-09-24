/**
 * `@retrostage-prep/geometry` -- RSP-6A public package exports.
 *
 * Analysis-only geometry semantics/eligibility for RSP-6 static-geometry
 * translation (prompt §1/§2: "UNDERSTAND FIRST. TRANSFORM LATER."). This
 * package is headless, pure, deterministic, and produces only
 * serializable output -- no glTF-Transform `Document`, Babylon object,
 * native/WASM object, worker handle, or filesystem handle ever appears in
 * any exported contract (prompt §8).
 *
 * Ownership boundary (RSP-6A addendum A): this package does not usurp
 * `@retrostage-prep/contracts` (shared diagnostic types),
 * `@retrostage-prep/asset-semantics` (coordinate/unit conventions,
 * preservation classifications), `@retrostage-prep/inspection` (normalized
 * inspection-result projection), or `@retrostage-prep/processing-ir`
 * (`AssetTranslationPlan`/stage ordering/capability resolution) -- it
 * consumes and reuses each of those, never re-implements them.
 *
 * Entry points:
 *  - `analyzeGeometrySemantics` (`geometry-semantic-report.ts`) -- the
 *    single top-level pure function: one `GeometryAnalysisInput` in, one
 *    `GeometrySemanticReport` out.
 *  - `buildGeometryAnalysisInputsFromInspectionResult`
 *    (`inspection-adapter.ts`) -- builds Level-1 structural
 *    `GeometryAnalysisInput[]` from an `@retrostage-prep/inspection`
 *    `InspectionResult`, correctly expanding one mesh resource into one
 *    input per primitive with one occurrence per referencing scene-graph
 *    node (prompt §26: a mesh instanced under distinct transforms, e.g.
 *    one mirrored, is never collapsed into a single answer).
 *
 * See docs/architecture/RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md for the
 * full implementation record, including the deliberately-deferred raw-
 * buffer wiring boundary and every RSP-6B+/RSP-7 non-goal this package
 * does not implement.
 */

export { GEOMETRY_SEMANTIC_ANALYSIS_VERSION } from "./version.ts";
export type { GeometrySemanticAnalysisVersion } from "./version.ts";

export {
  NEAR_ZERO_DETERMINANT_EPSILON,
  NEAR_ZERO_VECTOR_LENGTH_EPSILON,
  UNIT_VECTOR_LENGTH_RELATIVE_TOLERANCE,
  NON_UNIFORM_SCALE_RELATIVE_TOLERANCE,
  ZERO_AREA_TRIANGLE_EPSILON,
  // CORR1 (2026-09-23): DEFAULT_DEEP_TOPOLOGY_TRIANGLE_BUDGET was removed
  // from constants.ts -- see that module's own doc comment at the removal
  // site. The execution-safety default now lives at the trusted
  // orchestration layer (packages/intake's gltf-transform-job.ts).
} from "./constants.ts";

export {
  ANALYSIS_COMPLETENESS_VALUES,
  isAnalysisCompleteness,
  measured,
  notApplicable,
  unavailable,
  skippedResourceLimit,
  isMeasured,
  mapEvidence,
} from "./analysis-completeness.ts";
export type { AnalysisCompleteness, AnalyzedEvidence } from "./analysis-completeness.ts";

export {
  GEOMETRY_PRIMITIVE_MODES,
  isGeometryPrimitiveMode,
  isTriangleFamilyMode,
  isSupportedForTopologyChangingTranslation,
} from "./geometry-primitive-mode.ts";
export type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";

export {
  GEOMETRY_DIAGNOSTIC_CODES,
  isGeometryDiagnosticCode,
  createGeometryDiagnostic,
} from "./geometry-diagnostic.ts";
export type { GeometryDiagnosticCode } from "./geometry-diagnostic.ts";

export {
  IDENTITY_MATRIX,
  isValidMat4,
  basisColumns,
  vecLength,
  linearDeterminant,
  isSingular,
  isMirrored,
  translationOf,
  matrixApproxEquals,
  trsToMat4,
  transformPoint,
  multiplyMat4,
} from "./matrix-utils.ts";
export type { Mat4, Vec3, Quat } from "./matrix-utils.ts";

// CORR1 (2026-09-23): DEFAULT_GEOMETRY_ANALYSIS_RESOURCE_BUDGET was removed
// from primitive-input.ts -- see that module's own doc comment at the
// removal site. `analyzeGeometrySemantics` now requires an explicit budget.
export { isNumericBuffer } from "./primitive-input.ts";
export type {
  NumericBuffer,
  GeometryPrimitiveGeometry,
  GeometryOccurrenceTransform,
  GeometryAttributePresenceEvidence,
  GeometryDeclaredBounds,
  GeometryPreservationSensitivity,
  GeometryAnalysisIdentity,
  GeometryAnalysisInput,
  GeometryAnalysisResourceBudget,
} from "./primitive-input.ts";

export {
  analyzeOccurrenceTransform,
  analyzeOccurrenceTransforms,
  occurrencesDifferMaterially,
} from "./transform-analysis.ts";
export type { OccurrenceTransformAnalysis } from "./transform-analysis.ts";

export {
  dimensionsOf,
  computeLocalBoundsFromPositions,
  localBoundsFromDeclared,
  computeWorldBoundsForOccurrence,
  worldBoundsForOccurrence,
  countNonFinitePositions,
} from "./bounds-analysis.ts";
export type { AxisAlignedBounds, WorldBoundsEvidence } from "./bounds-analysis.ts";

export { runTriangleScan } from "./triangle-scan.ts";
export type { TriangleScanInput, TriangleScanResult, TriangleScanOutcome } from "./triangle-scan.ts";

export { ORIENTATION_STATES, analyzeOrientation } from "./orientation-analysis.ts";
export type {
  OrientationState,
  ClosedShellSignedVolumeEvidence,
  OrientationAnalysis,
  OrientationAnalysisInput,
} from "./orientation-analysis.ts";

export { analyzeNormalEvidence, analyzeTangentEvidence } from "./normal-tangent-analysis.ts";
export type {
  AttributePresenceEvidence,
  VectorValidityEvidence,
  TangentValidityEvidence,
  NormalEvidence,
  TangentEvidence,
} from "./normal-tangent-analysis.ts";

export { analyzeAttributeStructure, analyzeMaterialBoundary } from "./attribute-evidence.ts";
export type {
  UvSetEvidence,
  VertexColorEvidence,
  CustomAttributeEvidence,
  AttributeStructuralEvidence,
  MaterialBoundaryEvidence,
} from "./attribute-evidence.ts";

export { GEOMETRY_CLASSIFICATIONS, classifyGeometry } from "./classification.ts";
export type { GeometryClassification, ClassificationResult } from "./classification.ts";

export { GEOMETRY_TRANSLATION_ELIGIBILITY_STATUSES, aggregateEligibility } from "./eligibility.ts";
export type {
  GeometryTranslationEligibilityStatus,
  EligibilityReason,
  GeometryTranslationEligibility,
  EligibilityAggregationInput,
} from "./eligibility.ts";

export { analyzeGeometrySemantics } from "./geometry-semantic-report.ts";
export type {
  GeometryLocalBoundsEvidence,
  GeometryWorldBoundsEvidence,
  GeometryOccurrenceBoundsEvidence,
  GeometryMetrics,
  GeometryCoordinateUnitEvidence,
  GeometrySemanticReport,
} from "./geometry-semantic-report.ts";

export {
  buildGeometryAnalysisInputsFromInspectionResult,
  findMeshEntry,
} from "./inspection-adapter.ts";
export type { GeometryInspectionSource } from "./inspection-adapter.ts";

// ---------------------------------------------------------------------------
// RSP-6B: normalization & safe technical repair (see docs/architecture/
// RSP-6B_NORMALIZATION_SAFE_TECHNICAL_REPAIR.md for the full record).
// ---------------------------------------------------------------------------

export { GEOMETRY_PREPARATION_VERSION } from "./preparation-version.ts";
export type { GeometryPreparationVersion } from "./preparation-version.ts";

export {
  isValidSourceConversionBasis,
  isValidMetersPerSourceUnit,
  isValidSourceCoordinateConversionDescriptor,
  conversionReversesParity,
  applyPositionConversion,
  applyDirectionConversion,
  applyTangentConversion,
  GEOMETRY_NORMALIZATION_OUTCOME_KINDS,
  resolveGeometryNormalization,
} from "./coordinate-conversion.ts";
export type {
  SourceConversionBasis,
  SourceCoordinateConversionDescriptor,
  GeometryNormalizationOutcomeKind,
  GeometryNormalizationOutcome,
} from "./coordinate-conversion.ts";

export {
  planDegenerateTriangleRemoval,
  planUnreferencedVertexPrune,
  expandSurvivingTriangleIndicesToFlatVertexIndices,
} from "./vertex-remap-plan.ts";
export type {
  DegenerateTriangleRemovalPlan,
  DegenerateTriangleRemovalNotApplicable,
  DegenerateTriangleRemovalOutcome,
  VertexRemapPlan,
} from "./vertex-remap-plan.ts";

export {
  GEOMETRY_PREPARATION_DISPOSITIONS,
  isGeometryPreparationDisposition,
  GEOMETRY_REPAIR_KINDS,
} from "./preparation-types.ts";
export type {
  GeometryPreparationDisposition,
  GeometryRepairKind,
  GeometryRepairEvidenceReason,
  GeometryRepairAssessment,
  GeometryAppliedRepair,
  VertexStreamKnowledge,
  GeometryPreparationPolicy,
  GeometryPreparationMetrics,
  GeometryPreparationInput,
  GeometryPreparationResult,
  GeometryPreparationTranslationEligibilityEvidence,
} from "./preparation-types.ts";

export {
  assessCoordinateNormalizationRepair,
  assessDegenerateTriangleRemovalRepair,
  assessUnreferencedVertexPruneRepair,
  orderRepairAssessments,
  dispositionAllowsApplication,
} from "./repair-assessment.ts";
export type { KnownInvalidGeometryFacts, DegenerateTriangleRepairAssessmentResult, VertexPruneRepairAssessmentResult } from "./repair-assessment.ts";

export { prepareGeometry } from "./preparation.ts";
