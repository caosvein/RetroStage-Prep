/**
 * `@retrostage-prep/translation-core` -- public package exports (RSP-4).
 *
 * Canonical-to-semantic resolution: `ResolvedRecipe` construction, source
 * resource-graph/content-selection/recipe identity, operation semantic
 * classification, and the immutable source/reference (non-destructive)
 * policy. Also hosts the shared identity-hashing foundation
 * (`computeIdentityHash`) that this package and
 * `@retrostage-prep/processing-ir` both build on. Deliberately contains
 * NO executable stage ordering, no `AssetTranslationPlan`, no capability
 * execution, no filesystem access, no real translation algorithms -- see
 * docs/architecture/RSP-4_SOURCE_IDENTITY_RECIPE_FOUNDATION.md.
 */

export { computeIdentityHash, extractIdentityHashFormatTag } from "./hashing.ts";

export {
  computeSourceGraphHash,
  SOURCE_GRAPH_HASH_FORMAT_TAG,
} from "./source-graph-identity.ts";

export {
  computeContentSelectionIdentity,
  createLogicalContentSelector,
  isLogicalContentSelector,
  CONTENT_SELECTION_IDENTITY_FORMAT_TAG,
} from "./content-selection.ts";
export type { LogicalContentSelector } from "./content-selection.ts";

export {
  classifyRecipeOperation,
  classifyRecipeOperations,
  createOperationClassificationRegistry,
  UnclassifiedOperationTypeError,
} from "./operation-classification.ts";
export type {
  ClassifiedRecipeOperation,
  OperationClassificationRegistry,
} from "./operation-classification.ts";

export { computeRecipeHash, RECIPE_HASH_FORMAT_TAG } from "./recipe-identity.ts";

export {
  adviseSourceReconciliation,
  evaluateSourceFreshness,
  findReferenceRelocationCandidates,
  SOURCE_FRESHNESS_REASONS,
} from "./source-freshness.ts";
export type {
  ReferenceRelocationCandidate,
  SourceFreshnessReason,
  SourceFreshnessResult,
  SourceFreshnessSnapshot,
  SourceReconciliationAdvice,
} from "./source-freshness.ts";

export { resolveRecipe } from "./resolved-recipe.ts";
export type {
  ResolvedRecipe,
  ResolvedRecipeOperation,
  ResolveRecipeInput,
} from "./resolved-recipe.ts";
