/**
 * `@retrostage-prep/processing-ir` -- public package exports (RSP-4).
 *
 * Executable processing semantics behind canonical Source 18: transient,
 * noncanonical processing-stage vocabulary, operation preconditions/
 * invalidation, capability resolution, required technical-repair
 * insertion, toolchain identity, logical output identity, and
 * deterministic `AssetTranslationPlan`/`PreviewPlan`/
 * `DownstreamSuggestionSet` resolution from a `ResolvedRecipe`. Consumes
 * a `ResolvedRecipe` (`@retrostage-prep/translation-core`); does not
 * resolve aesthetic profiles, does not execute real translation
 * algorithms, does not become a public interchange format -- see
 * docs/architecture/RSP-4_SOURCE_IDENTITY_RECIPE_FOUNDATION.md.
 */

export {
  compareProcessingStages,
  isProcessingStageName,
  processingStageOrder,
  PROCESSING_STAGES,
} from "./stages.ts";
export type { ProcessingStage, ProcessingStageName } from "./stages.ts";

export {
  createPlanningFacts,
  createPreconditionRequirement,
  evaluatePreconditions,
  isUnsatisfiedPreconditionPolicy,
  UNSATISFIED_PRECONDITION_POLICIES,
} from "./preconditions.ts";
export type {
  PlanningFacts,
  PreconditionEvaluationResult,
  PreconditionRequirement,
  UnsatisfiedPreconditionPolicy,
} from "./preconditions.ts";

export { createInvalidationTags } from "./invalidation.ts";

export {
  createCapabilityDescriptor,
  createCapabilityManifest,
  DETERMINISM_CLASSES,
  isDeterminismClass,
  resolveCapability,
} from "./capability.ts";
export type {
  CapabilityDescriptor,
  CapabilityManifest,
  CapabilityResolutionResult,
  DeterminismClass,
} from "./capability.ts";

export {
  createOperationDefinitionRegistry,
  createProcessingOperationDefinition,
  evaluateOperationPreconditions,
  requireOperationDefinition,
  resolveOperationCapability,
  UnknownOperationTypeError,
} from "./operation-definition.ts";
export type {
  OperationDefinitionRegistry,
  ProcessingOperationDefinition,
} from "./operation-definition.ts";

export { computeToolchainIdentity, TOOLCHAIN_IDENTITY_FORMAT_TAG } from "./toolchain-identity.ts";
export type { ToolchainManifest } from "./toolchain-identity.ts";

export {
  computeLogicalOutputIdentity,
  LOGICAL_OUTPUT_IDENTITY_FORMAT_TAG,
} from "./output-identity.ts";
export type { LogicalOutputIdentityInput } from "./output-identity.ts";

export {
  createTechnicalRepairRegistry,
  createTechnicalRepairRule,
  resolveRequiredRepairs,
} from "./technical-repair.ts";
export type {
  RepairInsertion,
  TechnicalRepairRegistry,
  TechnicalRepairRule,
} from "./technical-repair.ts";

export {
  ASSET_TRANSLATION_PLAN_IMPLEMENTATION_VERSION,
  PLAN_BLOCK_REASONS,
  resolveAssetTranslationPlan,
} from "./asset-translation-plan.ts";
export type {
  AssetTranslationPlan,
  PlanBlockedEntry,
  PlanBlockReason,
  PlannedOperationStep,
  PlannedRepairStep,
  PlannedStep,
  ResolveAssetTranslationPlanInput,
} from "./asset-translation-plan.ts";

export { resolveDownstreamSuggestionSet, resolvePreviewPlan } from "./preview-downstream.ts";
export type {
  DownstreamSuggestion,
  DownstreamSuggestionSet,
  PreviewPlan,
  PreviewPlanStep,
} from "./preview-downstream.ts";
