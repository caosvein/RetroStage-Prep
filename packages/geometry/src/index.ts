/**
 * `@retrostage-prep/geometry` -- public package exports, spanning RSP-6A
 * (analysis/eligibility), RSP-6B (normalization & safe technical repair),
 * and RSP-6C (static geometry candidate core). CORR1 (2026-09-24) item
 * 11: this header previously described the package as RSP-6A-analysis-
 * only, which had gone stale -- it now covers all three admitted slices.
 *
 * Headless, pure, deterministic (given the same admitted toolchain), and
 * serializable at every public boundary -- no glTF-Transform `Document`,
 * Babylon object, native/WASM runtime object, worker handle, or
 * filesystem handle ever appears in any exported contract (RSP-6A prompt
 * §8; RSP-6C §7/§16 extends this same discipline to candidate
 * generation). The package remains the ONLY direct meshoptimizer-facing
 * adapter in the repository (RSP-6C §16) -- see the RSP-6C export block
 * below.
 *
 * Ownership boundary (RSP-6A addendum A, still honored by every later
 * slice): this package does not usurp `@retrostage-prep/contracts`
 * (shared diagnostic types, and -- as of RSP-6C CORR1 -- the
 * `LogicalOutputIdentity` this package threads through as an opaque
 * passthrough, never computes), `@retrostage-prep/asset-semantics`
 * (coordinate/unit conventions, preservation classifications),
 * `@retrostage-prep/inspection` (normalized inspection-result
 * projection), or `@retrostage-prep/processing-ir`
 * (`AssetTranslationPlan`/stage ordering/capability resolution) -- it
 * consumes and reuses each of those, never re-implements them.
 *
 * RSP-6A entry points:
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
 * RSP-6B entry point: `prepareGeometry` (`preparation.ts`) -- normalization
 * and safe technical repair over an already RSP-6A-analyzed primitive.
 *
 * RSP-6C entry point: `createStaticGeometryCandidate` (`static-candidate.ts`)
 * -- index-only meshoptimizer-baseline simplification over an already
 * RSP-6B-prepared vertex domain; DERIVED/UNADOPTED evidence only (RSP-6C
 * §32).
 *
 * See docs/architecture/RSP-6A_GEOMETRY_SEMANTICS_ELIGIBILITY.md,
 * docs/architecture/RSP-6B_NORMALIZATION_SAFE_TECHNICAL_REPAIR.md, and
 * docs/architecture/RSP-6C_STATIC_GEOMETRY_CANDIDATE_CORE.md for the full
 * implementation record of each slice, including every non-goal each one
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

// ---------------------------------------------------------------------------
// RSP-6C: static geometry candidate core (see docs/architecture/
// RSP-6C_STATIC_GEOMETRY_CANDIDATE_CORE.md for the full record). This
// package remains the ONLY direct meshoptimizer-facing adapter in the
// repository (RSP-6C §16) -- `meshoptimizer-simplifier.ts`'s own module
// doc comment is the canonical statement of that boundary.
// ---------------------------------------------------------------------------

export { STATIC_GEOMETRY_CANDIDATE_VERSION } from "./static-candidate-version.ts";
export type { StaticGeometryCandidateVersion } from "./static-candidate-version.ts";

export {
  MESHOPTIMIZER_PACKAGE_VERSION,
  RSP6C_SIMPLIFIER_ADAPTER_VERSION,
  STATIC_GEOMETRY_CANDIDATE_SIMPLIFIER_IMPLEMENTATION_VERSION,
  ensureMeshoptimizerSimplifierReady,
} from "./meshoptimizer-simplifier.ts";

export type {
  GeometryCandidateResourceBudget,
  StaticGeometryCandidateSimplificationRequest,
  StaticGeometryCandidateRequest,
  StaticGeometryCandidateMetrics,
  StaticGeometryCandidateEmptyResultMetrics,
  StaticGeometryCandidateSimplifierEvidence,
  StaticGeometryCandidate,
  StaticGeometryCandidateOutcome,
} from "./static-candidate-types.ts";

export { createStaticGeometryCandidate } from "./static-candidate.ts";

// ---------------------------------------------------------------------------
// RSP-6D: candidate-ladder core -- the closed Conservative/Balanced/
// Aggressive tier vocabulary, the pure tier-intent/assembly contract, and
// the deterministic assembly/validation function. See docs/architecture/
// RSP-6D_GEOMETRY_CANDIDATE_LADDER.md for the full record. No product
// numeric presets live here (Source 05 OD-040) -- see
// candidate-ladder-types.ts's own doc comment.
// ---------------------------------------------------------------------------

export {
  CANDIDATE_LADDER_TIERS,
  CANDIDATE_LADDER_VERSION,
  isCandidateLadderTier,
} from "./candidate-ladder-version.ts";
export type { CandidateLadderTier, CandidateLadderVersion } from "./candidate-ladder-version.ts";

export type {
  CandidateLadderTierIntent,
  CandidateLadderAssembly,
  CandidateLadderAssemblyOutcome,
  GeometryCandidateLadderPreservationValidationPolicy,
} from "./candidate-ladder-types.ts";

export {
  assembleCandidateLadder,
  // CORR2: exported so `@retrostage-prep/intake`'s own
  // `parseCandidateLadderTierIntent()` can reuse these SAME narrow
  // snapshot-and-freeze functions as its own parse-time defense-in-depth
  // layer, instead of duplicating the snapshot logic.
  snapshotFrozenGeometryAnalysisIdentity,
  snapshotFrozenSimplification,
  // RSP-6E: the same reuse precedent extended to the nested preservation-
  // intent snapshot function.
  snapshotFrozenPreservationIntent,
  // CORR1 Blocker C: the same reuse precedent extended to the resolved
  // recipe's preservation VALIDATION policy snapshot function.
  snapshotFrozenPreservationValidationPolicy,
} from "./candidate-ladder.ts";

// ---------------------------------------------------------------------------
// RSP-6E: preservation diagnostics & gates (see
// docs/architecture/RSP-6E_PRESERVATION_DIAGNOSTICS_AND_GATES.md for the
// full record). `packages/geometry` remains the ONLY direct meshoptimizer-
// facing adapter in the repository -- `meshoptimizer-simplifier.ts`'s own
// module doc comment states that boundary and its RSP-6E extension.
// ---------------------------------------------------------------------------

export {
  GEOMETRY_PRESERVATION_EVALUATION_VERSION,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
} from "./geometry-preservation-version.ts";
export type { GeometryPreservationEvaluationVersion } from "./geometry-preservation-version.ts";

export {
  GEOMETRY_PRESERVATION_SIMPLIFICATION_MODES,
  isGeometryPreservationSimplificationMode,
  GEOMETRY_PRESERVATION_FALLBACK_POLICIES,
  isGeometryPreservationFallbackPolicy,
  isSupportedGeometryPreservationAttributeSemantic,
  validComponentCountsForAttributeSemantic,
  GEOMETRY_PRESERVATION_PROTECTED_EDGE_CATEGORIES,
  GEOMETRY_PRESERVATION_THIN_REGION_CLASSIFICATIONS,
  GEOMETRY_PRESERVATION_GATE_STATUSES,
  isGeometryPreservationGateStatus,
  GEOMETRY_PRESERVATION_GATE_DISPOSITION_PRECEDENCE,
  isGeometryPreservationConstraintViolationDisposition,
  GEOMETRY_PRESERVATION_INCOMPLETE_EVIDENCE_ACTIONS,
  isGeometryPreservationIncompleteEvidenceAction,
} from "./geometry-preservation-types.ts";
export type {
  GeometryPreservationSimplificationMode,
  GeometryPreservationFallbackPolicy,
  GeometryPreservationAttributeWeight,
  GeometrySimplificationPreservationIntent,
  GeometryPreservationAttributeChannel,
  GeometryPreservationProtectedEdge,
  GeometryPreservationProtectedEdgeCategory,
  GeometryPreservationMaterialBoundaryInput,
  GeometryPreservationUvSeamInput,
  GeometryPreservationReferenceView,
  GeometryPreservationResourceBudget,
  GeometryPreservationThinPartPolicy,
  GeometryPreservationMissingEdgeLocation,
  GeometryPreservationBoundaryRetentionEvidence,
  GeometryPreservationSilhouetteViewMetrics,
  GeometryPreservationSilhouetteEvidence,
  GeometryPreservationThinRegionClassification,
  GeometryPreservationBoundingRectangle,
  GeometryPreservationThinRegionLossLocation,
  GeometryPreservationThinPartViewMetrics,
  GeometryPreservationSimplifierPathEvidence,
  GeometryPreservationGateStatus,
  GeometryPreservationConstraintViolationDisposition,
  GeometryPreservationConstraint,
  GeometryPreservationIncompleteEvidenceAction,
  GeometryPreservationGatePolicy,
  GeometryPreservationGateReason,
  GeometryPreservationNormalQuantizationEvidenceInput,
  GeometryPreservationTexcoordQuantizationEvidenceInput,
  GeometryPreservationAttributeQuantizationEvidenceInput,
  GeometryPreservationAttributeQuantizationEvidence,
  GeometryCandidatePreservationEvaluationInput,
  GeometryCandidatePreservationEvaluation,
  GeometryCandidatePreservationEvaluationOutcome,
} from "./geometry-preservation-types.ts";

export {
  exactPositionKey,
  undirectedEdgeKey,
  detectUvSeamProtectedEdges,
  measureBoundaryRetention,
  evaluateUvSeamEvidence,
  evaluateMaterialBoundaryEvidence,
} from "./geometry-preservation-boundaries.ts";
export type { UvSeamDetectionOutcome } from "./geometry-preservation-boundaries.ts";

export {
  findReferenceViewStructuralInvalidity,
  findReferenceViewBudgetViolation,
  rasterizeSilhouetteMask,
  computeSilhouetteViewMetrics,
  computeManhattanDistanceToBackgroundPixels,
  findThinRegionLossComponents,
} from "./geometry-preservation-raster.ts";
export type { RasterizeSilhouetteMaskOutcome, ThinRegionLossComponentsResult } from "./geometry-preservation-raster.ts";

export { evaluatePreservationGate, gateEvidenceCompletenessByKind, aggregateEvidenceCompleteness } from "./geometry-preservation-gate.ts";
export type { EvaluatePreservationGateInput } from "./geometry-preservation-gate.ts";

// RSP-6G-C (C2): the pure, derived gate-coverage record (never feeds the gate).
export {
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS,
  isGeometryPreservationGateCoverageKind,
  deriveGeometryPreservationGateCoverage,
} from "./geometry-preservation-gate-coverage.ts";
export type {
  GeometryPreservationGateCoverageKind,
  GeometryPreservationGateCoverage,
  GeometryPreservationGateEvidenceCompleteness,
} from "./geometry-preservation-gate-coverage.ts";

export { evaluateGeometryCandidatePreservation } from "./geometry-preservation-evaluation.ts";

// RSP-6F-C: final-geometry degeneracy evidence (SS11/13/14/27) -- does the
// SAME candidate topology still describe non-degenerate geometry once the
// FINAL (post-Stage-40) positions are in place, with pre-existing
// Stage-30 damage kept strictly distinct from Stage-40-introduced damage.
export { computeFinalGeometryDegeneracy } from "./geometry-final-integrity.ts";
export type {
  GeometryFinalIntegrityMeasurement,
  GeometryFinalIntegrityTriangleLocation,
} from "./geometry-final-integrity.ts";

export {
  findResourceBudgetInvalidity,
  findThinPartPolicyInvalidity,
  findGatePolicyInvalidity,
  findGatePolicySemanticInvalidity,
  findDuplicateReferenceViewId,
  findCandidatePositionsInvalidity,
  findAttributeQuantizationEvidenceInvalidity,
  NO_ATTRIBUTE_QUANTIZATION_REQUESTED,
} from "./geometry-preservation-validation.ts";
export type { GeometryPreservationAttributeQuantizationRequested } from "./geometry-preservation-validation.ts";

export {
  RSP6E_PRESERVATION_SIMPLIFIER_ADAPTER_VERSION,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  simplifyStaticTriangleMeshWithPreservation,
} from "./meshoptimizer-simplifier.ts";
export type {
  PreservationAwareAttributeChannel,
  PreservationAwareSimplifyRequest,
  PreservationAwareSimplifyPathEvidence,
  PreservationAwareSimplifyResult,
} from "./meshoptimizer-simplifier.ts";

// ===========================================================================
// RSP-6F-A -- Geometry Precision Contract & Pure Quantization Core. A
// small, pure, format-neutral position-quantization engine (Section 12):
// no glTF/Mesh/Primitive/Material/scene-node concepts anywhere in this
// section's exported contract, no new dependency, no High/Medium/Coarse
// numeric preset table. RSP-6F-A defines and validates the machine;
// RSP-6G supplies calibrated production numbers.
// ===========================================================================

export {
  GEOMETRY_PRECISION_PARAMETERS_VERSION,
  GEOMETRY_QUANTIZATION_VERSION,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
} from "./geometry-precision-version.ts";
export type { GeometryPrecisionParametersVersion, GeometryQuantizationVersion } from "./geometry-precision-version.ts";

export { isGeometryPrecisionIntent } from "./geometry-precision-types.ts";
export type {
  GeometryPrecisionIntent,
  PositionQuantizationAxisBasis,
  PositionQuantizationBasis,
  ResolvedPositionQuantizationPolicy,
  ResolvedGeometryPrecisionParameters,
  GeometryQuantizationResourceBudget,
  PositionBounds,
  PositionQuantizationMetrics,
  PositionQuantizationRequest,
  PositionQuantizationResult,
  PositionQuantizationOutcome,
} from "./geometry-precision-types.ts";

export {
  findPositionQuantizationBasisInvalidity,
  findResolvedPositionQuantizationPolicyInvalidity,
  findGeometryQuantizationResourceBudgetInvalidity,
  findResolvedGeometryPrecisionParametersInvalidity,
} from "./geometry-precision-validation.ts";

export { roundHalfAwayFromZero, canonicalizeZero, quantizeComponent, quantizePositions } from "./geometry-quantization.ts";

// ===========================================================================
// RSP-6F-B -- Stage-40 Geometry Precision candidate: the real, glTF-
// neutral wrapper around RSP-6F-A's pure quantizer that turns an already-
// resolved basis + already-resolved parameters into a real, identity-
// carrying candidate over an already-prepared/topology-resolved vertex
// domain. Still no glTF/Mesh/Primitive/Accessor concept anywhere in this
// section's exported contract (RSP-6F-B Section 10) -- basis resolution
// itself lives in the intake layer (packages/intake), never here.
// ===========================================================================

export {
  GEOMETRY_PRECISION_CANDIDATE_VERSION,
} from "./geometry-precision-candidate-version.ts";
export type { GeometryPrecisionCandidateVersion } from "./geometry-precision-candidate-version.ts";

export { isGeometryPrecisionTopologyBasisKind } from "./geometry-precision-candidate-types.ts";
export type {
  GeometryPrecisionTopologyBasisKind,
  GeometryPrecisionCandidateRequest,
  GeometryPrecisionCandidate,
  GeometryPrecisionCandidateOutcome,
} from "./geometry-precision-candidate-types.ts";

export { createGeometryPrecisionCandidate } from "./geometry-precision-candidate.ts";

// ---------------------------------------------------------------------------
// RSP-6F-D -- tangent correctness & MikkTSpace interoperability (see
// docs/architecture/RSP-6F-D_TANGENT_CORRECTNESS_MIKKTSPACE_INTEROPERABILITY.md
// for the full record). `meshoptimizer-tangents.ts` is the SECOND file in
// this package (after `meshoptimizer-simplifier.ts`) that imports the
// third-party `meshoptimizer` package directly -- both live in this same
// package, which remains the ONLY direct meshoptimizer-facing adapter in
// the repository.
// ---------------------------------------------------------------------------

export {
  TANGENT_REGENERATION_CONTRACT_VERSION,
  TANGENT_REGENERATION_CAPABILITY,
} from "./tangent-regeneration-version.ts";
export type { TangentRegenerationContractVersion, TangentRegenerationCapability } from "./tangent-regeneration-version.ts";

export {
  ensureMeshoptimizerTangentsReady,
  generateCornerTangents,
  MESHOPTIMIZER_TANGENTS_PACKAGE_VERSION,
  RSP6FD_TANGENTS_ADAPTER_VERSION,
  TANGENT_REGENERATION_IMPLEMENTATION_VERSION,
} from "./meshoptimizer-tangents.ts";
export type { CornerTangentGenerationRequest } from "./meshoptimizer-tangents.ts";

export { evaluateTangentNecessity } from "./tangent-necessity.ts";
export type { TangentNecessityEvidence, TangentNecessityDecision } from "./tangent-necessity-types.ts";

export { collapseCornerTangentsToVertexDomain } from "./tangent-corner-domain.ts";
export type { CornerTangentCollapseOutcome, CollapseCornerTangentsInput } from "./tangent-corner-domain.ts";

export type {
  TangentRegenerationResourceBudget,
  TangentRepairRequest,
  TangentRegenerationGeneratorEvidence,
  TangentRegenerationCandidate,
  TangentRepairOutcome,
  VertexDomainSplitMetrics,
} from "./tangent-regeneration-types.ts";

export { repairTangentsForCandidate } from "./tangent-regeneration.ts";

// ---------------------------------------------------------------------------
// RSP-6G-B1 -- Asset-Safe Cleanup / Prune / Dedup: the PURE planner. No
// glTF-Transform `Document`, source byte, or filesystem handle appears in any
// exported contract; the derived-Document snapshot/apply adapter lives in
// `packages/intake` (see docs/architecture/RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md).
// ---------------------------------------------------------------------------

export {
  ASSET_SAFE_CLEANUP_CAPABILITY,
  ASSET_SAFE_CLEANUP_EVIDENCE_VERSION,
  ASSET_SAFE_CLEANUP_PLAN_VERSION,
  ASSET_SAFE_CLEANUP_SNAPSHOT_VERSION,
  RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION,
} from "./asset-safe-cleanup-version.ts";
export type { AssetSafeCleanupEvidenceVersion, AssetSafeCleanupPlanVersion, AssetSafeCleanupSnapshotVersion } from "./asset-safe-cleanup-version.ts";

export {
  ASSET_SAFE_CLEANUP_MUTABLE_CLASSES,
  ASSET_SAFE_CLEANUP_RESOURCE_CLASS_ORDER,
} from "./asset-safe-cleanup-types.ts";
export type {
  AssetSafeCleanupAccessorFact,
  AssetSafeCleanupAccessorReferrer,
  AssetSafeCleanupAction,
  AssetSafeCleanupClassSummary,
  AssetSafeCleanupCounts,
  AssetSafeCleanupDisposition,
  AssetSafeCleanupEvidence,
  AssetSafeCleanupImageFact,
  AssetSafeCleanupMaterialFact,
  AssetSafeCleanupOpaqueExtensionBlock,
  AssetSafeCleanupPlan,
  AssetSafeCleanupPlanItem,
  AssetSafeCleanupPlanResult,
  AssetSafeCleanupReasonCode,
  AssetSafeCleanupReportFact,
  AssetSafeCleanupResourceClass,
  AssetSafeCleanupSamplerFact,
  AssetSafeCleanupSnapshot,
  AssetSafeCleanupTextureDeclarationFact,
} from "./asset-safe-cleanup-types.ts";

export {
  accessorReferrerRoleSignature,
  accessorReferrerRoleToken,
  assetSafeCleanupLocator,
  findAssetSafeCleanupEvidenceInvalidity,
  findAssetSafeCleanupPlanInvalidity,
  findAssetSafeCleanupSnapshotInvalidity,
  listAssetSafeCleanupMutations,
  planAssetSafeCleanup,
} from "./asset-safe-cleanup.ts";

// ---------------------------------------------------------------------------
// RSP-6G-B2 -- minimum safe STATIC ATTRIBUTE quantization: NORMAL
// (deterministic octahedral-grid snap -> reconstruct -> normalize) and
// TEXCOORD_n (per-axis UV-unit grid snap over explicitly selected sets).
// Static-value quantization in existing Float32 storage only -- never a
// storage encoding. Pure and format-neutral: no glTF concept appears in
// any exported contract; the glTF adapter lives in `packages/intake`.
// See docs/architecture/RSP-6G-B_CANONICAL_GEOMETRY_COMPLETENESS.md.
// ---------------------------------------------------------------------------

export {
  GEOMETRY_ATTRIBUTE_CANDIDATE_VERSION,
  GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_CAPABILITY,
  GEOMETRY_ATTRIBUTE_QUANTIZATION_VERSION,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
} from "./geometry-attribute-quantization-version.ts";
export type {
  GeometryAttributeCandidateVersion,
  GeometryAttributeParametersVersion,
  GeometryAttributeQuantizationVersion,
} from "./geometry-attribute-quantization-version.ts";

export { NORMAL_QUANTIZATION_MAX_LEVELS, TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO, TEXCOORD_QUANTIZATION_MAX_SET_INDEX } from "./geometry-attribute-quantization-types.ts";
export type {
  GeometryAttributeCandidate,
  GeometryAttributeCandidateOutcome,
  GeometryAttributeCandidateRequest,
  GeometryAttributeDomainClassification,
  GeometryAttributeNotAdmittedCategory,
  GeometryAttributeResourceBudget,
  NormalQuantizationMetrics,
  NormalQuantizationOutcome,
  NormalQuantizationPolicy,
  NormalQuantizationRequest,
  NormalQuantizationResult,
  ResolvedGeometryAttributeParameters,
  TexcoordQuantizationMetrics,
  TexcoordQuantizationOutcome,
  TexcoordQuantizationPolicy,
  TexcoordQuantizationRequest,
  TexcoordQuantizationResult,
} from "./geometry-attribute-quantization-types.ts";

export {
  findGeometryAttributeResourceBudgetInvalidity,
  findNormalQuantizationPolicyInvalidity,
  findResolvedGeometryAttributeParametersInvalidity,
  findTexcoordQuantizationPolicyInvalidity,
  findTexcoordSetsInvalidity,
} from "./geometry-attribute-validation.ts";

export {
  classifyGeometryAttributeDomain,
  createGeometryAttributeCandidate,
  quantizeNormals,
  quantizeTexcoords,
} from "./geometry-attribute-quantization.ts";

// ---------------------------------------------------------------------------
// RSP-6G-C: Geometry Preservation Reference View Rig + role/relevance
// vocabulary. Pure, headless, orthographic; every raster size is
// caller-supplied (no production raster numbers). The rig version is
// provenance/evidence (embedded in every `viewId`), never `ToolchainIdentity`
// material; the emitted matrices/viewIds/raster sizes are recipe material.
// See docs/architecture/RSP-6G-C_PRESERVATION_POLICY_MECHANICS.md.
// ---------------------------------------------------------------------------

export { GEOMETRY_ASSET_ROLES, GEOMETRY_POLICY_MECHANICS_VERSION, GEOMETRY_RELEVANCE_HINTS, isGeometryAssetRole, isGeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";
export type { GeometryAssetRole, GeometryPolicyMechanicsVersion, GeometryRelevanceHint } from "./geometry-policy-vocabulary.ts";

export {
  GEOMETRY_REFERENCE_RIG_FRAMING_MARGIN_FRACTION,
  GEOMETRY_REFERENCE_RIG_MATRIX_SIGNIFICANT_DIGITS,
  GEOMETRY_REFERENCE_RIG_VERSION,
  GEOMETRY_REFERENCE_RIG_VIEW_ID_PREFIX,
} from "./geometry-reference-rig-version.ts";
export type { GeometryReferenceRigVersion } from "./geometry-reference-rig-version.ts";

export { GEOMETRY_REFERENCE_RIG_INVALID_CODES, GEOMETRY_REFERENCE_RIG_RASTER_RULES } from "./geometry-reference-rig-types.ts";
export type {
  GeometryReferenceRig,
  GeometryReferenceRigBounds,
  GeometryReferenceRigDirection,
  GeometryReferenceRigInvalidCode,
  GeometryReferenceRigOutcome,
  GeometryReferenceRigRasterBudget,
  GeometryReferenceRigRasterPolicy,
  GeometryReferenceRigRasterRule,
  GeometryReferenceRigRasterSize,
  GeometryReferenceRigRequest,
  GeometryReferenceRigVec3,
  GeometryReferenceRigViewKind,
} from "./geometry-reference-rig-types.ts";

export {
  GEOMETRY_REFERENCE_RIG_AXIS_DIRECTIONS,
  GEOMETRY_REFERENCE_RIG_DIRECTIONS,
  GEOMETRY_REFERENCE_RIG_OBLIQUE_DIRECTIONS,
  GEOMETRY_REFERENCE_RIG_VIEW_COUNT,
  buildGeometryReferenceRig,
  findGeometryReferenceRigRasterPolicyInvalidity,
  resolveGeometryReferenceRigRasterSize,
} from "./geometry-reference-rig.ts";

// RSP-6G-C (C3): the explicit full-coverage gate-policy builder for NEW 6G recipes (pure; every constraint value is caller-supplied, no product default).
export {
  FULL_COVERAGE_BASE_GATE_KINDS,
  FULL_COVERAGE_GATE_POLICY_INVALID_CODES,
  FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS,
  buildFullCoverageGatePolicy,
  findMissingRequiredGateCoverageKinds,
  findRequiredGateCoverageKinds,
  isFullCoverageIncompleteEvidenceAction,
} from "./geometry-full-coverage-gate-policy.ts";
export type {
  FullCoverageConstraintValues,
  FullCoverageGatePolicyInvalidCode,
  FullCoverageGatePolicyOutcome,
  FullCoverageGatePolicyRequest,
  FullCoverageIncompleteEvidenceAction,
  FullCoverageTierShape,
} from "./geometry-full-coverage-gate-policy.ts";

// RSP-6G-C (H): the candidate-disposition VOCABULARY -- constants, types and guards only (RSP-6G-E owns any evaluator).
export {
  GEOMETRY_CANDIDATE_DISPOSITIONS,
  GEOMETRY_CANDIDATE_DISPOSITION_REASON_CODES,
  GEOMETRY_CANDIDATE_DISPOSITION_VERSION,
  GEOMETRY_DISPOSITION_RULES_VERSION,
  isGeometryCandidateDisposition,
  isGeometryCandidateDispositionReasonCode,
} from "./geometry-candidate-disposition-vocabulary.ts";
export type {
  GeometryCandidateDisposition,
  GeometryCandidateDispositionReasonCode,
  GeometryCandidateDispositionVersion,
  GeometryDispositionRulesVersion,
} from "./geometry-candidate-disposition-vocabulary.ts";

// RSP-6G-E (Layer 1): the pure CANDIDATE DISPOSITION evaluator (one slot -> one closed disposition + every reason + structured evidence). It chooses no candidate, ranks nothing and adopts nothing.
export {
  GEOMETRY_DISPOSITION_ADMISSION_OUTCOMES,
  GEOMETRY_DISPOSITION_EVIDENCE_SOURCES,
  GEOMETRY_DISPOSITION_EXECUTION_STAGES,
  GEOMETRY_DISPOSITION_INTEGRITY_STAGES,
  GEOMETRY_DISPOSITION_INTEGRITY_STANDINGS,
  GEOMETRY_DISPOSITION_INVALID_INPUT_CODES,
} from "./geometry-candidate-disposition-types.ts";
export type {
  GeometryCandidateAbsentFact,
  GeometryCandidateDispositionEvaluation,
  GeometryCandidateDispositionInput,
  GeometryCandidateDispositionOutcome,
  GeometryCandidateExecutionFact,
  GeometryCandidateGeneratedFact,
  GeometryCandidateNoTransformFact,
  GeometryCandidateNotEvaluatedFact,
  GeometryDispositionAdmissionFacts,
  GeometryDispositionAdmissionOutcome,
  GeometryDispositionCatalogFacts,
  GeometryDispositionCatalogNumberFact,
  GeometryDispositionEvidenceSource,
  GeometryDispositionExecutionStage,
  GeometryDispositionGateFacts,
  GeometryDispositionInformationBudgetFacts,
  GeometryDispositionIntegrityCondition,
  GeometryDispositionIntegrityStage,
  GeometryDispositionIntegrityStanding,
  GeometryDispositionInvalidInputCode,
  GeometryDispositionPreservationFacts,
  GeometryDispositionScaleRiskEvidence,
  GeometryDispositionScaleRiskFacts,
  GeometryDispositionSourceEvidence,
} from "./geometry-candidate-disposition-types.ts";
export {
  GEOMETRY_DISPOSITION_REASON_ORDER,
  GEOMETRY_GATE_DIAGNOSTIC_CLASSIFICATION,
  GEOMETRY_GENERATED_DISPOSITION_RULES,
  evaluateGeometryCandidateDisposition,
} from "./geometry-candidate-disposition.ts";
export type { GeometryGateDiagnosticClass, GeometryGateDiagnosticRule } from "./geometry-candidate-disposition.ts";
export { GEOMETRY_ACTIVE_NUMBER_MISMATCH_CODES, selectActiveGeometryPolicyNumbers } from "./geometry-candidate-catalog-evidence.ts";
export type { GeometryActiveNumberMismatchCode, GeometryActiveNumberSlot, GeometryActiveNumbersOutcome } from "./geometry-candidate-catalog-evidence.ts";

// RSP-6G-E (Layer 2): the pure EXPLICIT-INTENT candidate suggestion. The intent is always caller-supplied (no default tier, no default intent); it consumes only final dispositions; it ranks nothing globally and adopts nothing.
export {
  GEOMETRY_CANDIDATE_SUGGESTION_VERSION,
  GEOMETRY_SELECTION_INTENT_KINDS,
  GEOMETRY_SELECTION_INTENT_VERSION,
  GEOMETRY_SUGGESTION_CONTEXT_KEYS,
  GEOMETRY_SUGGESTION_INVALID_INPUT_CODES,
  GEOMETRY_SUGGESTION_REASON_CODES,
  GEOMETRY_TIER_DISTINGUISHABILITY_VERDICTS,
} from "./geometry-candidate-suggestion-types.ts";
export type {
  GeometryCandidateSuggestionConsideredSlot,
  GeometryCandidateSuggestionInput,
  GeometryCandidateSuggestionOutcome,
  GeometryCandidateSuggestionSlot,
  GeometryCandidateSuggestionVersion,
  GeometrySelectionIntent,
  GeometrySelectionIntentKind,
  GeometrySelectionIntentVersion,
  GeometrySuggestionContextKey,
  GeometrySuggestionInvalidInputCode,
  GeometrySuggestionReasonCode,
  GeometrySuggestionSlotContext,
  GeometryTierDistinguishabilityEvidence,
  GeometryTierDistinguishabilityPair,
  GeometryTierDistinguishabilityVerdict,
} from "./geometry-candidate-suggestion-types.ts";
export { suggestGeometryCandidate } from "./geometry-candidate-suggestion.ts";

// RSP-6G-C (C4): DF-1 (Option A) pure target-resolution mechanics -- exact-prepared-basis target resolution, explicit NO_REDUCTION_NEEDED, and the fail-closed basis check. No calibrated number: the retention table is caller-supplied.
export {
  GEOMETRY_NO_REDUCTION_NEEDED_REASONS,
  GEOMETRY_TARGET_RESOLUTION_INVALID_CODES,
  GEOMETRY_TARGET_RESOLUTION_VERSION,
  checkGeometryPreparedBasis,
  findGeometryTargetResolutionPolicyInvalidity,
  resolveGeometryTargetRetentionFraction,
  resolveGeometryTierExecutionShape,
  resolveGeometryTopologyTarget,
} from "./geometry-target-resolution.ts";
export type {
  GeometryNoReductionNeededReason,
  GeometryPreparedBasisCheckOutcome,
  GeometryPreparedBasisObservation,
  GeometryPreparedTriangleBasis,
  GeometryResolvedTopologyTarget,
  GeometryTargetResolutionInvalidCode,
  GeometryTargetResolutionOutcome,
  GeometryTargetResolutionPolicy,
  GeometryTargetResolutionRecord,
  GeometryTargetResolutionRelevanceRule,
  GeometryTargetResolutionRequest,
  GeometryTargetResolutionVersion,
  GeometryTargetRetentionTable,
  GeometryTierExecutionShape,
} from "./geometry-target-resolution.ts";

// RSP-6G-D: calibrated Geometry Policy Catalog V1 contracts, the pure policy resolver, and the first-pass information-budget diagnostics. The catalog is DATA (generated from the calibration evidence); the resolver looks cells up and invents nothing. No profile mapping, no recommendation, no candidate disposition.
export {
  GEOMETRY_CALIBRATION_SELECTION_RULE_VERSION,
  GEOMETRY_INFORMATION_BUDGET_VERSION,
  GEOMETRY_POLICY_CATALOG_STATUS_LABEL,
  GEOMETRY_POLICY_CATALOG_VERSION,
  GEOMETRY_POLICY_RESOLVER_VERSION,
} from "./geometry-policy-version.ts";
export type {
  GeometryCalibrationSelectionRuleVersion,
  GeometryInformationBudgetVersion,
  GeometryPolicyCatalogStatusLabel,
  GeometryPolicyCatalogVersion,
  GeometryPolicyResolverVersion,
} from "./geometry-policy-version.ts";
export {
  GEOMETRY_POLICY_CALIBRATION_STATUSES,
  GEOMETRY_POLICY_DERIVATIONS,
  GEOMETRY_POLICY_RESOLUTION_INVALID_CODES,
  isGeometryPolicyCalibrationStatus,
  isGeometryPolicyDerivation,
} from "./geometry-policy-types.ts";
export type {
  GeometryPolicyAttributePresence,
  GeometryPolicyCalibrationStatus,
  GeometryPolicyCatalog,
  GeometryPolicyCatalogEntry,
  GeometryPolicyCatalogFamily,
  GeometryPolicyDerivation,
  GeometryPolicyGateKind,
  GeometryPolicyProvenanceRecord,
  GeometryPolicyResolution,
  GeometryPolicyResolutionInvalidCode,
  GeometryPolicyResolutionOutcome,
  GeometryPolicyResolutionRequest,
  GeometryPolicyValue,
  GeometryResolvedNormalPolicy,
  GeometryResolvedNumberReference,
  GeometryResolvedPositionPolicy,
  GeometryResolvedPrecision,
  GeometryResolvedSimplificationIntent,
  GeometryResolvedTexcoordPolicy,
  GeometryResolvedThinPartPolicy,
  GeometryResolvedTierPolicy,
} from "./geometry-policy-types.ts";
export {
  GEOMETRY_POLICY_PARAMETER_ID_PREFIX,
  findGeometryPolicyCatalogInvalidity,
  findGeometryPolicyProvenance,
  geometryPolicyParameterId,
  listGeometryPolicyProvenance,
  resolveGeometryAbsoluteCountLimit,
  resolveGeometryAbsolutePositionStep,
  resolveGeometryPolicy,
} from "./geometry-policy-resolver.ts";
export { GEOMETRY_POLICY_CATALOG_V1 } from "./geometry-policy-catalog.ts";
export {
  GEOMETRY_INFORMATION_BUDGET_EVIDENCE_AVAILABILITIES,
  GEOMETRY_INFORMATION_BUDGET_MISSING_EVIDENCE_KINDS,
  buildGeometryInformationBudgetMaterialBoundaryChannel,
  buildGeometryInformationBudgetRecord,
  buildGeometryInformationBudgetSilhouetteChannel,
  geometryInformationBudgetChannelFromAnalyzedEvidence,
} from "./geometry-information-budget.ts";
export type {
  GeometryInformationBudgetChannel,
  GeometryInformationBudgetEvidenceAvailability,
  GeometryInformationBudgetEvidenceCoverage,
  GeometryInformationBudgetInput,
  GeometryInformationBudgetMaterialFacts,
  GeometryInformationBudgetMissingEvidenceKind,
  GeometryInformationBudgetPosition,
  GeometryInformationBudgetRecord,
  GeometryInformationBudgetSilhouetteFacts,
  GeometryInformationBudgetTierRecord,
} from "./geometry-information-budget.ts";
// RSP-6G-D CORR1: mesh-local position-precision SCALE-RISK evidence (pure, plain-data, diagnostic only; never recipe, identity or catalog material).
export { GEOMETRY_MESH_LOCAL_PRECISION_SCALE_EVIDENCE_VERSION } from "./geometry-policy-version.ts";
export type { GeometryMeshLocalPrecisionScaleEvidenceVersion } from "./geometry-policy-version.ts";
export {
  MESH_LOCAL_PRECISION_SCALE_DIAGNOSTIC_CODE,
  MESH_LOCAL_PRECISION_SCALE_EVIDENCE_AVAILABILITIES,
  MESH_LOCAL_PRECISION_SCALE_REVIEW_REASONS,
  MESH_LOCAL_PRECISION_SCALE_STATUSES,
  MESH_LOCAL_SCALE_CONTEXT_KINDS,
  buildMeshLocalPrecisionScaleEvidence,
} from "./geometry-precision-scale-risk.ts";
export type {
  GeometryMeshLocalPrecisionScaleDiagnostic,
  GeometryMeshLocalPrecisionScaleEvidence,
  GeometryMeshLocalPrecisionScaleInput,
  GeometryMeshLocalScaleContext,
  MeshLocalPrecisionScaleEvidenceAvailability,
  MeshLocalPrecisionScaleReviewReason,
  MeshLocalPrecisionScaleStatus,
  MeshLocalScaleContextKind,
} from "./geometry-precision-scale-risk.ts";
