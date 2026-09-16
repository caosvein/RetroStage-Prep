/**
 * RSP-4: deterministic `RecipeHash` computation (canonical Source 10 S11;
 * RSP-4 task S11).
 *
 * CORR1 correction: `RecipeHash` now binds to the RESOLVED source
 * (`SourceGraphHash` + `ContentSelectionIdentity`), not to the opaque
 * `sourceId`/`sourceGraphId` record pointers the previous revision used.
 * Rationale: `sourceGraphId`/`sourceId` are stable POINTERS -- "which
 * tracked graph/asset slot" -- that survive a content edit at that same
 * slot; a `RecipeHash` computed only from the pointer would stay
 * identical before and after the pointed-to content actually changed,
 * which is wrong for a hash meant to represent "this recipe's semantic
 * intent as resolved against this specific resolved content" (the value
 * `resolveRecipe` needs for `ResolvedRecipe.recipeHash`, and the value
 * `AssetTranslationPlan.recipeHash` / a cache's
 * `resolvedRecipeOrOperationIdentity` field ultimately carry on their
 * own, independent of any sibling `sourceGraphHash` field a caller might
 * separately have on hand). Binding to the DERIVED `SourceGraphHash`/
 * `ContentSelectionIdentity` instead means two resolutions of the same
 * canonical recipe against materially different resolved content always
 * produce different `RecipeHash` values, and two resolutions against the
 * same resolved content always produce the same one -- consistent with
 * every other RSP-4 derived identity (never a repurposed record ID, see
 * `@retrostage-prep/contracts`'s `derived-identity.ts`).
 *
 * Material (RSP-4 task S11 -- "the pieces that affect intended result";
 * CORR1 Rule B):
 *  - `sourceGraphHash` (derived, caller-supplied -- see `resolveRecipe`,
 *    which is the only production caller and always passes the
 *    `SourceGraphHash` it just computed for the same resolution);
 *  - `contentSelectionIdentity` (derived, caller-supplied -- likewise
 *    always the `ContentSelectionIdentity` `resolveRecipe` computed for
 *    the same resolution; already itself bound to `sourceGraphHash`, see
 *    content-selection.ts, so this is a deliberate, harmless doubling of
 *    source-graph sensitivity, not a redundancy bug);
 *  - `schemaVersion` (major.minor.patch);
 *  - `profileComposition` (`hardwareConstraintRef`, `aestheticProfileRef`,
 *    `genrePolicyRefs` -- already canonically sorted by
 *    `createProfileComposition`, re-sorted here defensively);
 *  - every operation, in AUTHORED ORDER (never re-sorted -- operation
 *    order is semantically meaningful, per `recipe.ts`'s own module doc
 *    comment, and the RSP-4 task explicitly requires order changes to
 *    change the hash): `operationType`, `enabled`, `parameters`, and its
 *    resolved `OperationSemanticClass` ("operation semantic
 *    classification where part of resolved intent").
 *
 * Deliberately EXCLUDED (RSP-4 task S11 hard rules, CORR1 Rule B --
 * "must NOT make identity depend on cosmetic/evidence-only fields", "must
 * not depend merely on ... SourceAssetId; SourceGraphId"):
 *  - `recipeId` / `RecipeOperation.operationId` -- record IDs, not
 *    semantic content (this module's whole point is that `RecipeHash !=
 *    RecipeId`: two differently-`recipeId`'d records, with differently-
 *    `operationId`'d operations, but equal semantic content and equal
 *    resolved source, share one `RecipeHash`);
 *  - `recipe.sourceId` (`SourceAssetId`) / `recipe.sourceGraphId`
 *    (`SourceGraphId`) -- opaque record pointers (CORR1: removed; see the
 *    rationale above -- superseded by the derived `sourceGraphHash`/
 *    `contentSelectionIdentity` material);
 *  - `Recipe.name` -- a display/cosmetic field, not justified as semantic
 *    here (S11: "display name unless you can justify it as semantic");
 *  - wall-clock time, runtime object identity, insertion order of any
 *    unordered collection (already normalized before this module sees it
 *    by `createRecipe`/`createProfileComposition`).
 *
 * `assetClass` (CORR1 Question 3 -- "assetClass change -> correct
 * documented identity result"): canonical `Recipe` has no `assetClass`
 * field of its own -- `assetClass` lives on `SourceAssetRecord`
 * (`project-domain/src/source-record.ts`), and neither `computeRecipeHash`
 * nor its only caller, `resolveRecipe`, receives a `SourceAssetRecord` as
 * input (only a `Recipe` and a `SourceResourceGraph`). `assetClass`
 * therefore CANNOT currently participate in `RecipeHash` material --
 * there is no value available at this resolution boundary to include.
 * This is the correct, current, documented result: if a future milestone
 * wires `SourceAssetRecord` into `resolveRecipe` (e.g. to let a recipe's
 * resolved intent vary by asset class), `assetClass`'s participation
 * should be revisited then, as a deliberate, separately-reviewed change --
 * not silently assumed here.
 */

import {
  createRecipeHash,
  type ContentSelectionIdentity,
  type RecipeHash,
  type SourceGraphHash,
} from "@retrostage-prep/contracts";
import type { JsonValue, ProfileComposition, Recipe } from "@retrostage-prep/project-domain";

import type { ClassifiedRecipeOperation } from "./operation-classification.ts";
import { computeIdentityHash } from "./hashing.ts";

/** Format/version tag for {@link computeRecipeHash}. CORR1 bumped v1 -> v2 when `sourceGraphHash`/`contentSelectionIdentity` were added to the material and the opaque `sourceId`/`sourceGraphId` fields were removed (see this module's doc comment). */
export const RECIPE_HASH_FORMAT_TAG = "rsp4.recipeHash.v2" as const;

function profileCompositionMaterial(composition: ProfileComposition): JsonValue {
  return {
    hardwareConstraintRef: composition.hardwareConstraintRef ?? null,
    aestheticProfileRef: composition.aestheticProfileRef,
    genrePolicyRefs: [...composition.genrePolicyRefs].sort(),
  };
}

/**
 * Computes the deterministic {@link RecipeHash} for `recipe` as resolved
 * against `sourceGraphHash`/`contentSelectionIdentity`, given its
 * already-resolved operation classifications (see
 * `classifyRecipeOperations` in operation-classification.ts).
 *
 * Throws `TypeError` if `classifiedOperations` does not correspond
 * exactly (same length, same order) to `recipe.operations` -- this
 * function does not silently reconcile a mismatched classification list.
 */
export function computeRecipeHash(
  recipe: Recipe,
  classifiedOperations: readonly ClassifiedRecipeOperation[],
  sourceGraphHash: SourceGraphHash,
  contentSelectionIdentity: ContentSelectionIdentity,
): RecipeHash {
  if (classifiedOperations.length !== recipe.operations.length) {
    throw new TypeError(
      "computeRecipeHash: classifiedOperations must have exactly one entry per recipe.operations, in the same order.",
    );
  }
  const operationsMaterial: JsonValue[] = recipe.operations.map((operation, index) => {
    const classified = classifiedOperations[index];
    if (classified === undefined || classified.operation !== operation) {
      throw new TypeError(
        `computeRecipeHash: classifiedOperations[${String(index)}] does not correspond to recipe.operations[${String(index)}].`,
      );
    }
    return {
      operationType: operation.operationType,
      enabled: operation.enabled,
      parameters: operation.parameters,
      semanticClass: classified.semanticClass,
    };
  });

  const material: JsonValue = {
    sourceGraphHash,
    contentSelectionIdentity,
    schemaVersion: {
      major: recipe.schemaVersion.major,
      minor: recipe.schemaVersion.minor,
      patch: recipe.schemaVersion.patch,
    },
    profileComposition: profileCompositionMaterial(recipe.profileComposition),
    operations: operationsMaterial,
  };
  return createRecipeHash(computeIdentityHash(RECIPE_HASH_FORMAT_TAG, material));
}
