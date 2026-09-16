/**
 * RSP-4: `ResolvedRecipe` -- the immutable semantic projection
 * `translation-core` resolves from a canonical `Recipe` plus a
 * caller-supplied source binding and content selection (canonical Source
 * 10 S21: "the canonical resolved recipe is frozen authoring intent";
 * RSP-4 task S14).
 *
 * Why content selection is a RESOLUTION-TIME input, not a `Recipe` field:
 * canonical `Recipe` (RSP-3, `packages/project-domain`) has no
 * content-selection field, and RSP-4's schema-change discipline (task
 * S13) requires preferring "canonical Recipe -> translation-core
 * resolution -> ResolvedRecipe" over gratuitously expanding canonical
 * persistence. A content selector is exactly the kind of resolution-time
 * concern S13 describes: it does not need to be persisted canonically to
 * make later planning deterministic, so `resolveRecipe` takes it as an
 * explicit parameter alongside the canonical `Recipe` and the resolved
 * `SourceResourceGraph` it applies to, rather than requiring an RSP-3
 * schema/migration.
 *
 * `resolveRecipe` does NOT consult mutable external profile defaults
 * (RSP-4 task S14/S11 "the planner must not consult changed/current
 * profile defaults to alter already-resolved recipe intent") -- it
 * carries `recipe.profileComposition`'s references forward completely
 * unresolved (opaque `ProfileId` references only, exactly as RSP-3 stored
 * them); resolving what a `ProfileId` currently means is a later
 * milestone's job (profile engine), not RSP-4's.
 *
 * CORR1: `recipeHash` is now computed FROM `sourceGraphHash` and
 * `contentSelectionIdentity` (both already computed below, before the
 * `computeRecipeHash` call) rather than from `recipe.sourceId`/
 * `recipe.sourceGraphId` alone -- see recipe-identity.ts's doc comment
 * for the full rationale (a `RecipeHash` bound only to the opaque source
 * pointer would not change when the pointed-to content actually changes).
 */

import type { ProfileComposition, Recipe } from "@retrostage-prep/project-domain";
import { deepFreeze, type JsonValue } from "@retrostage-prep/project-domain";
import type {
  ContentSelectionIdentity,
  OperationSemanticClass,
  RecipeHash,
  RecipeOperationId,
  SourceAssetId,
  SourceGraphHash,
  SourceGraphId,
} from "@retrostage-prep/contracts";
import type { SourceResourceGraph } from "@retrostage-prep/project-domain";

import { computeContentSelectionIdentity, createLogicalContentSelector, type LogicalContentSelector } from "./content-selection.ts";
import { classifyRecipeOperations, type OperationClassificationRegistry } from "./operation-classification.ts";
import { computeRecipeHash } from "./recipe-identity.ts";
import { computeSourceGraphHash } from "./source-graph-identity.ts";

export interface ResolvedRecipeOperation {
  /** Record-ID evidence only -- never part of any derived identity (see recipe-identity.ts). */
  readonly operationId: RecipeOperationId;
  readonly operationType: string;
  readonly enabled: boolean;
  readonly semanticClass: OperationSemanticClass;
  readonly parameters: JsonValue;
}

export interface ResolvedRecipe {
  readonly recipeId: Recipe["recipeId"];
  readonly recipeHash: RecipeHash;
  readonly sourceId: SourceAssetId;
  readonly sourceGraphId: SourceGraphId;
  readonly sourceGraphHash: SourceGraphHash;
  readonly contentSelector: LogicalContentSelector;
  readonly contentSelectionIdentity: ContentSelectionIdentity;
  readonly profileComposition: ProfileComposition;
  readonly operations: readonly ResolvedRecipeOperation[];
}

export interface ResolveRecipeInput {
  readonly recipe: Recipe;
  readonly sourceGraph: SourceResourceGraph;
  readonly contentSelector: LogicalContentSelector;
  readonly operationClassificationRegistry: OperationClassificationRegistry;
}

/**
 * Resolves `input.recipe` into an immutable {@link ResolvedRecipe}.
 *
 * Throws `TypeError` if `input.sourceGraph.sourceGraphId` does not match
 * `input.recipe.sourceGraphId` -- resolution must not silently apply a
 * recipe to a graph it was not authored/bound against (mirrors
 * `checkPrepProjectReferentialIntegrity`'s cross-field consistency
 * checking in `project.ts`, at the resolution boundary rather than the
 * canonical-storage boundary).
 */
export function resolveRecipe(input: ResolveRecipeInput): ResolvedRecipe {
  const { recipe, sourceGraph, operationClassificationRegistry } = input;

  if (sourceGraph.sourceGraphId !== recipe.sourceGraphId) {
    throw new TypeError(
      `resolveRecipe: sourceGraph.sourceGraphId "${sourceGraph.sourceGraphId}" does not match ` +
        `recipe.sourceGraphId "${recipe.sourceGraphId}".`,
    );
  }

  const contentSelector = createLogicalContentSelector(input.contentSelector);
  const sourceGraphHash = computeSourceGraphHash(sourceGraph);
  const contentSelectionIdentity = computeContentSelectionIdentity(sourceGraphHash, contentSelector);
  const classifiedOperations = classifyRecipeOperations(
    recipe.operations,
    operationClassificationRegistry,
  );
  const recipeHash = computeRecipeHash(
    recipe,
    classifiedOperations,
    sourceGraphHash,
    contentSelectionIdentity,
  );

  const operations: ResolvedRecipeOperation[] = classifiedOperations.map(
    ({ operation, semanticClass }) => ({
      operationId: operation.operationId,
      operationType: operation.operationType,
      enabled: operation.enabled,
      semanticClass,
      parameters: operation.parameters,
    }),
  );

  const resolved: ResolvedRecipe = {
    recipeId: recipe.recipeId,
    recipeHash,
    sourceId: recipe.sourceId,
    sourceGraphId: recipe.sourceGraphId,
    sourceGraphHash,
    contentSelector,
    contentSelectionIdentity,
    profileComposition: recipe.profileComposition,
    // Authored order preserved exactly, matching Recipe.operations's own
    // ordering contract (see recipe.ts's module doc comment).
    operations: Object.freeze(operations),
  };
  return deepFreeze(resolved);
}
