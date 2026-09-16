/**
 * RSP-3: canonical Recipe model.
 *
 * A Recipe is a named, versioned, ordered set of operations plus a
 * profile composition (which hardware/aesthetic/genre-policy profiles
 * the recipe is authored against). `RecipeOperation.operationType` is
 * intentionally a free-form non-empty string, not a closed enum — like
 * `SourceAssetRecord.assetClass`, the operation catalog is expected to
 * grow across later milestones and `project-domain` must not hard-code
 * it. `RecipeOperation.parameters` is `JsonValue`: this package stores
 * whatever parameter data an operation carries, but has no knowledge of
 * (and does not validate) any individual operation type's parameter
 * schema — that belongs to whichever milestone implements the operation.
 *
 * `Recipe.operations` order is the *authored* order and is preserved
 * exactly as given (never re-sorted): unlike `PrepProject`'s root
 * collections or `SourceResourceGraph.resources` (canonically sorted
 * because they are unordered sets of entities), operation order is
 * semantically meaningful — it is the sequence intended to run. There is
 * deliberately no separate explicit "order" field; the array position
 * *is* the order.
 *
 * `Recipe.sourceId` and `Recipe.sourceGraphId` (RSP-3-CORR1 finding B,
 * corrected by RSP-3-CORR2): canonical Source 10 §5's candidate recipe
 * shape binds a recipe to a source (`"sourceId": "..."`), and §9 states a
 * Variant independently binds "source" and "recipe" as two separate
 * facts. CORR1 stored only `sourceGraphId`, reasoning that the concrete
 * source asset was always derivable from that graph's root resource entry
 * and that a second field would be a second source of truth. RSP-3-CORR2
 * corrects this: the original RSP-3 implementation task required BOTH an
 * explicit source-container binding and a source-graph binding, and
 * `sourceGraphId` alone loses that explicit container identity whenever a
 * graph's root resource has not (yet) resolved a `sourceAssetId`, or is
 * re-pointed at a different resolved asset over time. `Recipe` therefore
 * carries both `sourceId: SourceAssetId` (the source container it targets)
 * and `sourceGraphId: SourceGraphId` (the resolved graph it was authored
 * against) as two independent, caller-supplied, opaque canonical
 * references — neither is derived from the other. See `project.ts`'s
 * referential-integrity checks for how each is validated against
 * `PrepProject.sourceAssets`/`sourceGraphs`, how `sourceId` is
 * cross-checked against the graph's own declared root-resource
 * relationship, and how both are cross-checked against any `Variant` that
 * binds this recipe.
 */

import { type ProfileId, type RecipeId, type RecipeOperationId, type SchemaVersion, type SourceAssetId, type SourceGraphId, isSchemaVersion } from "@retrostage-prep/contracts";

import { deepFreeze, isJsonValue, type JsonValue } from "./json-value.ts";

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

// ---------------------------------------------------------------------------
// ProfileComposition
// ---------------------------------------------------------------------------

export interface ProfileComposition {
  readonly hardwareConstraintRef?: ProfileId;
  readonly aestheticProfileRef: ProfileId;
  readonly genrePolicyRefs: readonly ProfileId[];
}

export interface CreateProfileCompositionInput {
  readonly hardwareConstraintRef?: ProfileId;
  readonly aestheticProfileRef: ProfileId;
  readonly genrePolicyRefs?: readonly ProfileId[];
}

export function createProfileComposition(
  input: CreateProfileCompositionInput,
): ProfileComposition {
  if (typeof input.aestheticProfileRef !== "string" || input.aestheticProfileRef.length === 0) {
    throw new TypeError("ProfileComposition.aestheticProfileRef is required.");
  }
  if (
    input.hardwareConstraintRef !== undefined &&
    (typeof input.hardwareConstraintRef !== "string" || input.hardwareConstraintRef.length === 0)
  ) {
    throw new TypeError("ProfileComposition.hardwareConstraintRef, if present, must be a ProfileId.");
  }
  for (const ref of input.genrePolicyRefs ?? []) {
    if (typeof ref !== "string" || ref.length === 0) {
      throw new TypeError("ProfileComposition.genrePolicyRefs must contain only ProfileId values.");
    }
  }

  // Canonical ordering: genre policy refs are a set of applicable
  // policies, not a meaningfully ordered sequence in this model, so they
  // are sorted for deterministic serialization (see json-value.ts).
  const sortedGenrePolicyRefs = Object.freeze([...(input.genrePolicyRefs ?? [])].sort());

  const composition: ProfileComposition = {
    ...(input.hardwareConstraintRef !== undefined
      ? { hardwareConstraintRef: input.hardwareConstraintRef }
      : {}),
    aestheticProfileRef: input.aestheticProfileRef,
    genrePolicyRefs: sortedGenrePolicyRefs,
  };
  return deepFreeze(composition);
}

export function isProfileComposition(value: unknown): value is ProfileComposition {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.aestheticProfileRef !== "string" || candidate.aestheticProfileRef.length === 0) {
    return false;
  }
  if (
    candidate.hardwareConstraintRef !== undefined &&
    (typeof candidate.hardwareConstraintRef !== "string" || candidate.hardwareConstraintRef.length === 0)
  ) {
    return false;
  }
  if (!Array.isArray(candidate.genrePolicyRefs)) {
    return false;
  }
  return candidate.genrePolicyRefs.every((ref) => typeof ref === "string" && ref.length > 0);
}

// ---------------------------------------------------------------------------
// RecipeOperation
// ---------------------------------------------------------------------------

export interface RecipeOperation {
  readonly operationId: RecipeOperationId;
  readonly operationType: string;
  readonly enabled: boolean;
  readonly parameters: JsonValue;
}

export interface CreateRecipeOperationInput {
  readonly operationId: RecipeOperationId;
  readonly operationType: string;
  readonly enabled: boolean;
  readonly parameters?: JsonValue;
}

export function createRecipeOperation(input: CreateRecipeOperationInput): RecipeOperation {
  if (!isNonEmptyTrimmedString(input.operationType)) {
    throw new TypeError("RecipeOperation.operationType must be a non-empty string.");
  }
  if (typeof input.enabled !== "boolean") {
    throw new TypeError("RecipeOperation.enabled must be a boolean.");
  }
  const parameters = input.parameters ?? {};
  if (!isJsonValue(parameters)) {
    throw new TypeError("RecipeOperation.parameters must be a valid JsonValue.");
  }

  const operation: RecipeOperation = {
    operationId: input.operationId,
    operationType: input.operationType,
    enabled: input.enabled,
    parameters,
  };
  return deepFreeze(operation);
}

export function isRecipeOperation(value: unknown): value is RecipeOperation {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.operationId === "string" &&
    isNonEmptyTrimmedString(candidate.operationType) &&
    typeof candidate.enabled === "boolean" &&
    isJsonValue(candidate.parameters)
  );
}

// ---------------------------------------------------------------------------
// Recipe
// ---------------------------------------------------------------------------

export interface Recipe {
  readonly recipeId: RecipeId;
  readonly schemaVersion: SchemaVersion;
  readonly name: string;
  readonly sourceId: SourceAssetId;
  readonly sourceGraphId: SourceGraphId;
  readonly profileComposition: ProfileComposition;
  readonly operations: readonly RecipeOperation[];
}

export interface CreateRecipeInput {
  readonly recipeId: RecipeId;
  readonly schemaVersion: SchemaVersion;
  readonly name: string;
  readonly sourceId: SourceAssetId;
  readonly sourceGraphId: SourceGraphId;
  readonly profileComposition: ProfileComposition;
  readonly operations: readonly RecipeOperation[];
}

export function createRecipe(input: CreateRecipeInput): Recipe {
  if (!isSchemaVersion(input.schemaVersion)) {
    throw new TypeError("Recipe.schemaVersion must be a valid SchemaVersion.");
  }
  if (!isNonEmptyTrimmedString(input.name)) {
    throw new TypeError("Recipe.name must be a non-empty string.");
  }
  if (typeof input.sourceId !== "string" || input.sourceId.length === 0) {
    throw new TypeError("Recipe.sourceId must be a SourceAssetId.");
  }
  if (typeof input.sourceGraphId !== "string" || input.sourceGraphId.length === 0) {
    throw new TypeError("Recipe.sourceGraphId must be a SourceGraphId.");
  }
  if (!isProfileComposition(input.profileComposition)) {
    throw new TypeError("Recipe.profileComposition must be a valid ProfileComposition.");
  }
  for (const operation of input.operations) {
    if (!isRecipeOperation(operation)) {
      throw new TypeError("Recipe.operations must contain only RecipeOperation values.");
    }
  }

  const recipe: Recipe = {
    recipeId: input.recipeId,
    schemaVersion: input.schemaVersion,
    name: input.name,
    sourceId: input.sourceId,
    sourceGraphId: input.sourceGraphId,
    profileComposition: input.profileComposition,
    // Authored order preserved exactly — see module doc comment.
    operations: Object.freeze([...input.operations]),
  };
  return deepFreeze(recipe);
}

export function isRecipe(value: unknown): value is Recipe {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.recipeId !== "string" || !isSchemaVersion(candidate.schemaVersion)) {
    return false;
  }
  if (!isNonEmptyTrimmedString(candidate.name)) {
    return false;
  }
  if (typeof candidate.sourceId !== "string" || candidate.sourceId.length === 0) {
    return false;
  }
  if (typeof candidate.sourceGraphId !== "string" || candidate.sourceGraphId.length === 0) {
    return false;
  }
  if (!isProfileComposition(candidate.profileComposition)) {
    return false;
  }
  if (!Array.isArray(candidate.operations)) {
    return false;
  }
  return candidate.operations.every((operation) => isRecipeOperation(operation));
}
