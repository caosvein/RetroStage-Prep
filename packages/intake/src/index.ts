/**
 * `@retrostage-prep/intake` -- public package exports (RSP-5).
 *
 * Node-only GLB/glTF intake: bounded preflight, local-only resource-graph
 * resolution bound to RSP-4's `SourceGraphHash`, extension-support
 * gating, Khronos-validator worker integration, and glTF-Transform
 * read-only structural inspection. See this package's own module doc
 * comments and
 * docs/architecture/RSP-5_GLTF_INTAKE_INSPECTION_PREVIEW_PACKAGE_DESIGN.md
 * for the exact scope and security discipline each module implements.
 *
 * Status (RSP-5 Headless Core Checkpoint B, in progress): preflight,
 * local resource-graph resolution, extension gate, and SourceGraphHash
 * binding (§6 steps 1-3, plus the identity half of step 6) are
 * implemented; Khronos Validator worker integration (§6 step 4) via
 * `startGltfValidatorJob` is implemented; glTF-Transform read-only
 * structural inspection (§6 step 5) via `startGltfTransformJob` is
 * implemented -- both validator and gltf-transform run inside their own
 * `@retrostage-prep/processing-jobs` worker thread, never on the caller's
 * thread, and never resolve an external resource outside the
 * caller-supplied governed resource map; `createIntakeTrustedWorkerEntrypoints()`
 * registers both. glTF-Transform's structural pass deliberately does not
 * yet populate `textures`/`images` (index-correspondence limitation) or
 * `lights` (no `KHR_lights_punctual` extension class registered) -- see
 * `gltf-transform-worker-protocol.ts`'s and `gltf-transform-worker.ts`'s
 * own doc comments. The full immutable `InspectionResult` assembly (§6
 * step 6's remaining half) is implemented via `assembleInspectionResult`
 * (`inspection-assembly.ts`) -- pure, synchronous, and honestly degraded
 * (never fabricated) when no glTF-Transform structural projection is
 * available, per that module's own doc comment. The
 * `IntakeInspectionCandidate` orchestration tying every step together (§6
 * step 7) is implemented via `startIntakeInspectionCandidate`
 * (`intake-inspection-candidate.ts`): the single governed entry point
 * running preflight, resource-graph resolution, both worker jobs
 * (sequentially, on one shared `ProcessingJobRunner`), and assembly, per
 * that module's own doc comment.
 *
 * CORR1 corrections (2026-09-18), reconciling this package against the
 * full original RSP-5 prompt rather than only the prior pass's own report:
 *  - CORR1-A: an unsafe/hostile declared resource reference now fails the
 *    WHOLE candidate closed (`BLOCKED_UNSAFE_REFERENCE`) before the
 *    Khronos Validator or glTF-Transform ever run -- see
 *    `intake-inspection-candidate.ts`'s and `resource-graph.ts`'s own doc
 *    comments. A prior pass let such a candidate reach `INSPECTED` with
 *    the violation merely recorded as evidence; that was wrong and has
 *    been corrected.
 *  - CORR1-B: `packages/inspection`'s locator scheme (renamed
 *    `InspectionStructuralLocator`, formerly `InspectionContentId`) is
 *    documented and typed as a non-authoritative, inspection-local key --
 *    never RSP-4 selection identity. `content-selection-identity.ts`
 *    (this package) is the real composition boundary that reuses
 *    `@retrostage-prep/translation-core`'s `LogicalContentSelector` /
 *    `computeContentSelectionIdentity` authority for a genuine
 *    `ContentSelectionIdentity` per logical item. A prior pass presented
 *    the structural locator itself as an accepted substitute for that
 *    authority; that was wrong and has been corrected.
 */

export {
  DEFAULT_INTAKE_PREFLIGHT_BUDGET,
  INTAKE_DETECTED_FORMAT_VALUES,
  preflightSource,
} from "./preflight.ts";
// `PreflightAdmitted`/`PreflightBlocked` (RSP-5 correction, 2026-09-22):
// exported alongside the union so `apps/desktop/src/main/preview-
// snapshot-staging.ts` can name the large-source route's own
// `ADMITTED`/`BLOCKED` outcome shapes directly, the same way
// large-source-job.ts's own `LargeSourcePreflightJobOutcome` already
// carries them -- see `isOversizedGltfRootJsonBlock`'s own export note
// below.
export type {
  IntakeDetectedFormat,
  IntakePreflightBudget,
  IntakePreflightResult,
  PreflightAdmitted,
  PreflightBlocked,
} from "./preflight.ts";

export { buildTrivialResourceGraph, DEFAULT_RESOLVED_RESOURCE_BYTES_BUDGET, resolveGltfResourceGraph } from "./resource-graph.ts";
export type {
  BlockedReferenceCategory,
  GltfResourceGraphResolution,
  ResourceChangeEvidence,
  UnsafeReferenceEvidence,
} from "./resource-graph.ts";

export { classifySourceExtensions } from "./extension-gate.ts";

export { CONTENT_HASH_ALGORITHM_TAG, hashBuffer, hashFileStreaming } from "./content-hash.ts";

export {
  createIntakeTrustedWorkerEntrypoints,
  DEFAULT_VALIDATOR_DIAGNOSTIC_BUDGET,
  DEFAULT_VALIDATOR_JOB_TIMEOUT_MS,
  GLTF_VALIDATOR_WORKER_ENTRYPOINT,
  startGltfValidatorJob,
} from "./validator-job.ts";
export type {
  StartGltfValidatorJobInput,
  ValidatorJobHandle,
  ValidatorJobOutcome,
} from "./validator-job.ts";

export {
  createGltfTransformOnlyTrustedWorkerEntrypoints,
  DEFAULT_GLTF_TRANSFORM_JOB_TIMEOUT_MS,
  gltfTransformWorkerEntrypointUrl,
  GLTF_TRANSFORM_WORKER_ENTRYPOINT,
  startGltfTransformJob,
} from "./gltf-transform-job.ts";
export type {
  GltfTransformInspection,
  GltfTransformJobHandle,
  GltfTransformJobOutcome,
  StartGltfTransformJobInput,
} from "./gltf-transform-job.ts";

export type {
  GeometryAnalysisBudgetWire,
  GltfTransformProjectionCounts,
  GltfTransformProjectionData,
  GltfTransformProjectionDiagnostic,
  GltfTransformProjectionGeometry,
  GltfTransformWorkerPayload,
  GltfTransformWorkerResult,
  PrimitiveGeometrySemanticsEntry,
} from "./gltf-transform-worker-protocol.ts";

// RSP-6B CORR1 blocker 1 (2026-09-24): the real production job/worker
// path for @retrostage-prep/geometry's normalization/safe-technical-
// repair assessment -- see geometry-preparation-job.ts's own doc
// comment for why this is a dedicated 5th job/worker/protocol trio
// rather than an extension of gltf-transform-job.ts/-worker.ts.
export {
  createGeometryPreparationOnlyTrustedWorkerEntrypoints,
  DEFAULT_GEOMETRY_PREPARATION_JOB_TIMEOUT_MS,
  geometryPreparationWorkerEntrypointUrl,
  GEOMETRY_PREPARATION_WORKER_ENTRYPOINT,
  startGeometryPreparationJob,
} from "./geometry-preparation-job.ts";
export type {
  GeometryPreparationJobHandle,
  GeometryPreparationJobOutcome,
  StartGeometryPreparationJobInput,
} from "./geometry-preparation-job.ts";

export {
  isGeometryPreparationWorkerPayload,
  isGeometryPreparationWorkerResult,
} from "./geometry-preparation-worker-protocol.ts";
export type {
  GeometryPreparationPrimitiveLocator,
  GeometryPreparationResultWire,
  GeometryPreparationVertexRemapPlanWire,
  GeometryPreparationWorkerPayload,
  GeometryPreparationWorkerPayloadGlb,
  GeometryPreparationWorkerPayloadGltf,
  GeometryPreparationWorkerResult,
} from "./geometry-preparation-worker-protocol.ts";

// RSP-6G-B1: the real production job/worker path for Asset-Safe Cleanup
// -- see asset-safe-cleanup-job.ts's own doc comment. The Document-facing
// adapter (asset-safe-cleanup-adapter.ts) and the processing-ir operation
// definition/recipe modules are consumed by direct relative import, exactly
// like the RSP-6B/6C/6F equivalents -- never re-exported from here.
export {
  ASSET_SAFE_CLEANUP_WORKER_ENTRYPOINT,
  assetSafeCleanupWorkerEntrypointUrl,
  createAssetSafeCleanupOnlyTrustedWorkerEntrypoints,
  DEFAULT_ASSET_SAFE_CLEANUP_JOB_TIMEOUT_MS,
  startAssetSafeCleanupJob,
} from "./asset-safe-cleanup-job.ts";
export type {
  AssetSafeCleanupJobHandle,
  AssetSafeCleanupJobOutcome,
  StartAssetSafeCleanupJobInput,
} from "./asset-safe-cleanup-job.ts";

export {
  isAssetSafeCleanupResourceBudget,
  isAssetSafeCleanupWorkerPayload,
  isAssetSafeCleanupWorkerResult,
} from "./asset-safe-cleanup-protocol.ts";
export type {
  AssetSafeCleanupFailureCode,
  AssetSafeCleanupResourceBudget,
  AssetSafeCleanupSourceIdentity,
  AssetSafeCleanupWorkerPayload,
  AssetSafeCleanupWorkerPayloadGlb,
  AssetSafeCleanupWorkerPayloadGltf,
  AssetSafeCleanupWorkerResult,
} from "./asset-safe-cleanup-protocol.ts";

// RSP-6C (2026-09-24): the real production job/worker path for the
// static-geometry-candidate core (@retrostage-prep/geometry's
// meshoptimizer-backed `createStaticGeometryCandidate`) -- see
// geometry-candidate-job.ts's own doc comment for why this is a
// dedicated 6th job/worker/protocol trio rather than an extension of
// geometry-preparation-job.ts/-worker.ts. Deliberately mirrors exactly
// which files RSP-6B's own trio exports here: the job/worker-protocol
// surface is public; the pure adapter
// (geometry-candidate-adapter.ts) and the processing-ir operation
// definition (geometry-candidate-operation-definition.ts) are
// consumed directly by relative import (by geometry-candidate-worker.ts
// and by a caller's own operation-definition registry respectively),
// exactly as geometry-preparation-adapter.ts and
// geometry-preparation-operation-definition.ts already are -- never
// re-exported from this package's own public surface.
export {
  createGeometryCandidateOnlyTrustedWorkerEntrypoints,
  DEFAULT_GEOMETRY_CANDIDATE_JOB_TIMEOUT_MS,
  geometryCandidateWorkerEntrypointUrl,
  GEOMETRY_CANDIDATE_WORKER_ENTRYPOINT,
  startGeometryCandidateJob,
} from "./geometry-candidate-job.ts";
export type {
  GeometryCandidateJobHandle,
  GeometryCandidateJobOutcome,
  StartGeometryCandidateJobInput,
} from "./geometry-candidate-job.ts";

export {
  isGeometryCandidateWorkerPayload,
  isGeometryCandidateWorkerResult,
} from "./geometry-candidate-worker-protocol.ts";
export type {
  GeometryAttributeRequestWire,
  GeometryAttributeWorkerOutcome,
  GeometryCandidateAssetSafeCleanupRequestWire,
  GeometryCandidateExpectedPreparedBasisWire,
  GeometryCandidatePrimitiveLocator,
  GeometryCandidateResourceBudgetWire,
  GeometryCandidateSimplificationRequestWire,
  GeometryCandidateWorkerPayload,
  GeometryCandidateWorkerPayloadGlb,
  GeometryCandidateWorkerPayloadGltf,
  GeometryCandidateWorkerResult,
} from "./geometry-candidate-worker-protocol.ts";

// RSP-6D (2026-09-24): the candidate-ladder recipe parser and host-side
// ladder orchestrator -- turns a real, already-resolved `ResolvedRecipe`
// carrying one ladder tier's `SimplifyMesh` intent into a
// `CandidateLadderTierIntent` (`parseCandidateLadderTierIntent`), and
// runs an already-assembled `CandidateLadderAssembly`'s three tiers
// sequentially through the EXISTING, unmodified RSP-6C
// `startGeometryCandidateJob()` (`startCandidateLadderJob`). Both are
// public caller-facing entry points for the ladder feature (there is no
// other way to reach either), unlike geometry-candidate-operation-
// definition.ts above, which is an internal registration detail
// consumed only by an operation-classification registry within this
// same package.
// RSP-6G-B CORR1 Blocker 2: the stable `kind` a trusted recipe parser
// (`parseCandidateLadderTierIntent`, `parseGeometryPrecisionTierIntent`,
// and `parseGeometryPrecisionRecipeBinding` as its `PARSE_FAILED.innerKind`)
// returns for a B recipe whose same-stage operation order the worker cannot
// honor. Rejected before any worker runs; never silently reordered.
export { INVALID_OPERATION_ORDER } from "./geometry-b-operation-order.ts";
export { parseCandidateLadderTierIntent } from "./geometry-candidate-ladder-recipe.ts";
export type {
  CandidateLadderTierParseOutcome,
  ParseCandidateLadderTierIntentInput,
} from "./geometry-candidate-ladder-recipe.ts";

// CORR2 (2026-09-26) Blocker 1: `parseGeometryPrecisionTierIntent` is the
// SAME "trusted recipe parser" pattern as `parseCandidateLadderTierIntent`
// immediately above, extended to the RSP-6F-B `QuantizeGeometryPositions`
// operation -- before CORR2 this parser was reachable only from its own
// test file, never from real production orchestration. It is now the
// required, public way to construct a `startCandidateLadderJob`
// `geometryPrecisionByTier` entry (see that function's own doc comment) --
// a Geometry Precision execution request built any other way (a raw,
// hand-assembled wire object) is never structurally bound to the
// recipe-derived identity its output is returned under.
export { isTrustedGeometryPrecisionRecipeBinding, parseGeometryPrecisionTierIntent, parseGeometryPrecisionRecipeBinding } from "./geometry-precision-recipe.ts";
export type {
  GeometryPrecisionRecipeBinding,
  GeometryPrecisionRecipeBindingParseOutcome,
  GeometryPrecisionRecipePositionPolicy,
  GeometryPrecisionTierIntent,
  GeometryPrecisionTierParseOutcome,
  ParseGeometryPrecisionTierIntentInput,
} from "./geometry-precision-recipe.ts";

export { startCandidateLadderJob } from "./geometry-candidate-ladder-job.ts";
export type {
  CandidateLadderBasePayload,
  CandidateLadderProgressEvent,
  CandidateLadderRunHandle,
  CandidateLadderRunResult,
  CandidateLadderTierExecutionResult,
  StartCandidateLadderJobInput,
} from "./geometry-candidate-ladder-job.ts";

export { assembleInspectionResult } from "./inspection-assembly.ts";
export type { AdmittedIntakePreflightResult, AssembleInspectionResultInput } from "./inspection-assembly.ts";

export {
  computeInspectionContentSelectionIdentities,
  contentSelectionIdentityForLocator,
} from "./content-selection-identity.ts";

export { isOversizedGltfRootJsonBlock, startIntakeInspectionCandidate } from "./intake-inspection-candidate.ts";
export type {
  IntakeInspectionCandidateHandle,
  IntakeInspectionCandidateOutcome,
  IntakeInspectionJobFailure,
  StartIntakeInspectionCandidateInput,
  ValidationBlockReason,
} from "./intake-inspection-candidate.ts";

// RSP-5 large-source route -- see large-source-job.ts's and
// large-source-worker.ts's own doc comments, and
// docs/security/RSP-5_LARGE_SOURCE_PROCESS_ISOLATION.md.
export {
  createLargeSourceTrustedProcessEntrypoints,
  DEFAULT_LARGE_SOURCE_JOB_TIMEOUT_MS,
  DEFAULT_MAX_LARGE_ROOT_JSON_BYTES,
  LARGE_SOURCE_WORKER_ENTRYPOINT,
  startLargeSourcePreflightJob,
} from "./large-source-job.ts";
export type {
  LargeSourcePreflightJobHandle,
  LargeSourcePreflightJobOutcome,
  StartLargeSourcePreflightJobInput,
} from "./large-source-job.ts";

// RSP-5 FINAL CORRECTION §4/§7/§9/§10 -- bounded multi-content preview,
// "Tier 2" (see preview-subset-prune.ts's own doc comment for "Tier 1"
// vs "Tier 2").
export { pruneDocumentToSelectedNodes } from "./preview-subset-prune.ts";
export type { PruneDocumentToSelectedNodesResult } from "./preview-subset-prune.ts";

export {
  createPreviewSubsetPruneOnlyTrustedWorkerEntrypoints,
  DEFAULT_PREVIEW_SUBSET_PRUNE_JOB_TIMEOUT_MS,
  previewSubsetPruneWorkerEntrypointUrl,
  PREVIEW_SUBSET_PRUNE_WORKER_ENTRYPOINT,
  startPreviewSubsetPruneJob,
} from "./preview-subset-prune-job.ts";
export type {
  PreviewSubsetPruneJobHandle,
  PreviewSubsetPruneJobOutcome,
  StartPreviewSubsetPruneJobInput,
} from "./preview-subset-prune-job.ts";

export {
  isPreviewSubsetPruneWorkerPayload,
  isPreviewSubsetPruneWorkerResult,
} from "./preview-subset-prune-worker-protocol.ts";
export type {
  PreviewSubsetPruneWorkerPayload,
  PreviewSubsetPruneWorkerPayloadGlb,
  PreviewSubsetPruneWorkerPayloadGltf,
  PreviewSubsetPruneWorkerResult,
} from "./preview-subset-prune-worker-protocol.ts";

// RSP-6G-C (C4): DF-1 exact-prepared-basis target resolution -- runs the
// existing bounded RSP-6B preparation job, resolves every ladder tier's
// absolute target (or an explicit NO_REDUCTION_NEEDED) from the exact
// prepared triangle count, and offers the host-side basis check.
export {
  checkGeometryCandidateOutcomeAgainstResolutionBasis,
  computeGeometryPreparationEvidenceIdentity,
  GEOMETRY_PREPARATION_EVIDENCE_IDENTITY_FORMAT_TAG,
  resolveGeometryTargetsFromExactPreparation,
} from "./geometry-prepared-target-resolution.ts";
export type {
  GeometryCandidateOutcomeBasisCheck,
  GeometryExactPreparationResolutionInput,
  GeometryExactPreparationResolutionOutcome,
  GeometryPreparedBasisMismatchStanding,
} from "./geometry-prepared-target-resolution.ts";

// RSP-6G-C (DI-1): the PRECISION-ONLY / NO-TOPOLOGY-REDUCTION tier shape --
// trusted parser (no `SimplifyMesh`, full-coverage gate policy, closed
// `preservation` anchor), the topology-stage resolution that never invokes
// the simplifier, and the host job that dispatches it and re-verifies the
// result. Evidence only: no adoption, no persistence.
export {
  GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION,
  isTrustedPrecisionOnlyTierIntent,
  parsePrecisionOnlyTierIntent,
} from "./geometry-precision-only-recipe.ts";
export type {
  ParsePrecisionOnlyTierIntentInput,
  PrecisionOnlyTierIntent,
  PrecisionOnlyTierParseOutcome,
} from "./geometry-precision-only-recipe.ts";
export {
  GEOMETRY_PRECISION_ONLY_TOPOLOGY_STAGE_KINDS,
  resolveGeometryPrecisionOnlyTopologyStage,
} from "./geometry-precision-only-topology-stage.ts";
export type { GeometryPrecisionOnlyTopologyStage } from "./geometry-precision-only-topology-stage.ts";
export { findPrecisionOnlyResultInconsistency, startGeometryPrecisionOnlyCandidateJob } from "./geometry-precision-only-job.ts";
export type {
  GeometryPrecisionOnlyBasePayload,
  GeometryPrecisionOnlyExecution,
  GeometryPrecisionOnlyJobHandle,
  GeometryPrecisionOnlyJobOutcome,
  GeometryPrecisionOnlyOutcomeEvidence,
  StartGeometryPrecisionOnlyCandidateJobInput,
} from "./geometry-precision-only-job.ts";

// RSP-6G-D: the calibrated-catalog recipe builder (resolution + DF-1 target
// -> recipe operations through the existing rig and full-coverage gate
// builders; only absolute numbers enter an operation) and the pure,
// fail-closed heavy-source admission mechanics. Evidence/mechanics only: no
// profile mapping, no recommendation, no adoption, no persistence.
export {
  buildGeometryCalibratedTierRecipeOperations,
  GEOMETRY_CALIBRATED_RECIPE_BUILDER_VERSION,
  GEOMETRY_CALIBRATED_RECIPE_INVALID_CODES,
} from "./geometry-calibrated-recipe-builder.ts";
export type {
  GeometryCalibratedOperationParameters,
  GeometryCalibratedRecipeInvalidCode,
  GeometryCalibratedTierRecipeInput,
  GeometryCalibratedTierRecipeOutcome,
} from "./geometry-calibrated-recipe-builder.ts";
export {
  evaluateGeometryAdmission,
  findGeometryAdmissionBoundsInvalidity,
  findGeometryAdmissionFactsInvalidity,
  GEOMETRY_ADMISSION_BOUND_NAMES,
  GEOMETRY_ADMISSION_OUTCOMES,
  GEOMETRY_ADMISSION_REASON_CODES,
  GEOMETRY_ADMISSION_VERSION,
  geometryAdmissionBoundParameterId,
  isGeometryAdmissionOutcome,
  resolveGeometryAdmissionBoundsFromCatalog,
} from "./geometry-admission-policy.ts";
export type {
  GeometryAdmissionBoundName,
  GeometryAdmissionBounds,
  GeometryAdmissionBoundsFromCatalogOutcome,
  GeometryAdmissionDecision,
  GeometryAdmissionFacts,
  GeometryAdmissionOutcome,
  GeometryAdmissionReason,
  GeometryAdmissionReasonCode,
} from "./geometry-admission-policy.ts";

// RSP-6G-E: the thin adapter from the real runtime outcome unions to the pure candidate-disposition evaluator's facts, and the ladder assembly that connects it to the explicit-intent suggestion. Nothing here chooses, ranks, adopts, persists or exports.
export {
  GEOMETRY_ATTRIBUTE_OUTCOME_CLASS,
  GEOMETRY_JOB_STATE_CLASS,
  GEOMETRY_PRECISION_ONLY_JOB_STATE_CLASS,
  GEOMETRY_PRECISION_ONLY_TOPOLOGY_CLASS,
  GEOMETRY_PRECISION_OUTCOME_CLASS,
  GEOMETRY_PRESERVATION_OUTCOME_CLASS,
  GEOMETRY_SLOT_INVALID_INPUT_CODES,
  GEOMETRY_STATIC_OUTCOME_CLASS,
  GEOMETRY_TANGENT_OUTCOME_STANDING,
  assessGeometryCandidateSlotDisposition,
  deriveQuantizationRequestFromPrecisionTierIntent,
  deriveQuantizationRequestFromResolution,
  projectGeometryCandidateSlotToDispositionInput,
} from "./geometry-candidate-disposition-adapter.ts";
export type {
  GeometryCandidateSlotAssessment,
  GeometryCandidateSlotInput,
  GeometryCandidateSlotProjection,
  GeometryCatalogEvidenceInput,
  GeometryDispositionQuantizationRequest,
  GeometryJobStateClass,
  GeometrySlotInvalidInputCode,
  GeometrySlotRun,
  GeometryStageOutcomeClass,
  GeometryTopologyOutcomeClass,
} from "./geometry-candidate-disposition-adapter.ts";
// RSP-6G-E CORR1: the narrow candidate <-> calibrated-policy binding proof (the ACTUAL resolved recipe was authored from the D resolution) that a slot's catalog evidence must carry.
// RSP-6G-E CORR2: the same module also authenticates the D authority (the governed catalog and the resolver-produced resolution) BEFORE the recipe proof.
export {
  GEOMETRY_CATALOG_AUTHENTICATION_RULES,
  GEOMETRY_CATALOG_BINDING_INVALID_CODES,
  GEOMETRY_CATALOG_CANDIDATE_BINDING_VERSION,
  GEOMETRY_CATALOG_RESOLUTION_AUTHENTICATION_REASONS,
  authenticateGeometryPolicyResolution,
  bindGeometryCandidateToCatalogResolution,
  findGeometryCatalogBindingCatalogMismatch,
  findGeometryCatalogBindingRecordMismatch,
  findGovernedGeometryPolicyCatalogMismatch,
  isTrustedGeometryCatalogCandidateBinding,
} from "./geometry-candidate-catalog-binding.ts";
export type {
  AuthenticateGeometryPolicyResolutionInput,
  BindGeometryCandidateToCatalogResolutionInput,
  GeometryBoundQuantizationRequest,
  GeometryCatalogBindingInvalidCode,
  GeometryCatalogBindingRecipeInput,
  GeometryCatalogCandidateBinding,
  GeometryCatalogCandidateBindingOutcome,
  GeometryCatalogCandidateBindingVersion,
  GeometryCatalogResolutionAuthenticationReason,
  GeometryPolicyResolutionAuthenticationOutcome,
} from "./geometry-candidate-catalog-binding.ts";
export {
  GEOMETRY_LADDER_DISPOSITION_INVALID_CODES,
  assessGeometryLadderDispositions,
  slotRunFromLadderTierResult,
  suggestFromAssessedGeometryLadder,
} from "./geometry-candidate-ladder-disposition.ts";
export type {
  GeometryLadderAssessedSlot,
  GeometryLadderDispositionInput,
  GeometryLadderDispositionInvalidCode,
  GeometryLadderDispositionOutcome,
  GeometryLadderTierSlotInput,
} from "./geometry-candidate-ladder-disposition.ts";
