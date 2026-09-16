/**
 * RSP-4: `PreviewPlan` / `DownstreamSuggestionSet` domain separation
 * (canonical Source 10 S21 "Preview configuration and downstream
 * suggestions are resolved separately and are not part of
 * AssetTranslationPlan stage execution"; RSP-4 task S24).
 *
 * Both are resolved from the SAME `ResolvedRecipe.operations` list as
 * `asset-translation-plan.ts`, filtered by the complementary semantic
 * classes (`PREVIEW_ONLY` / `DOWNSTREAM_SUGGESTION`) -- proving by
 * construction that these operations can never reach
 * `AssetTranslationPlan.steps` (which only ever consumes
 * `BAKED_ASSET_OPERATION`, see asset-translation-plan.ts). Neither
 * resolver here has a processing-stage/precondition/capability/repair
 * concept: a preview/suggestion operation is not planned for execution,
 * only carried as evidence of authored intent -- Babylon preview
 * execution and RetroStage Maker downstream consumption are later
 * milestones (RSP-5+), not RSP-4.
 */

import type { JsonValue } from "@retrostage-prep/project-domain";
import type { ResolvedRecipe, ResolvedRecipeOperation } from "@retrostage-prep/translation-core";

export interface PreviewPlanStep {
  readonly operationId: ResolvedRecipeOperation["operationId"];
  readonly operationType: string;
  readonly parameters: JsonValue;
}

export interface PreviewPlan {
  readonly recipeId: ResolvedRecipe["recipeId"];
  /** Authored order preserved -- matches ResolvedRecipe.operations's own ordering contract. */
  readonly steps: readonly PreviewPlanStep[];
}

export interface DownstreamSuggestion {
  readonly operationId: ResolvedRecipeOperation["operationId"];
  readonly operationType: string;
  readonly parameters: JsonValue;
}

export interface DownstreamSuggestionSet {
  readonly recipeId: ResolvedRecipe["recipeId"];
  /** Authored order preserved -- matches ResolvedRecipe.operations's own ordering contract. */
  readonly suggestions: readonly DownstreamSuggestion[];
}

function toStepShape(operation: ResolvedRecipeOperation): {
  readonly operationId: ResolvedRecipeOperation["operationId"];
  readonly operationType: string;
  readonly parameters: JsonValue;
} {
  return {
    operationId: operation.operationId,
    operationType: operation.operationType,
    parameters: operation.parameters,
  };
}

/** Resolves the `PREVIEW_ONLY`, enabled subset of `resolvedRecipe.operations` -- never overlaps with AssetTranslationPlan.steps. */
export function resolvePreviewPlan(resolvedRecipe: ResolvedRecipe): PreviewPlan {
  const steps = resolvedRecipe.operations
    .filter((operation) => operation.enabled && operation.semanticClass === "PREVIEW_ONLY")
    .map(toStepShape);
  return Object.freeze({
    recipeId: resolvedRecipe.recipeId,
    steps: Object.freeze(steps),
  });
}

/** Resolves the `DOWNSTREAM_SUGGESTION`, enabled subset of `resolvedRecipe.operations` -- never overlaps with AssetTranslationPlan.steps. */
export function resolveDownstreamSuggestionSet(resolvedRecipe: ResolvedRecipe): DownstreamSuggestionSet {
  const suggestions = resolvedRecipe.operations
    .filter((operation) => operation.enabled && operation.semanticClass === "DOWNSTREAM_SUGGESTION")
    .map(toStepShape);
  return Object.freeze({
    recipeId: resolvedRecipe.recipeId,
    suggestions: Object.freeze(suggestions),
  });
}
