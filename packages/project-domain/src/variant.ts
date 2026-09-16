/**
 * RSP-3: canonical Variant model.
 *
 * A Variant is deliberately minimal: it records the intent "prepare this
 * source graph using this recipe", plus (once one exists) which prepared
 * output that intent produced. It intentionally does NOT carry
 * diagnostic-id or evidence arrays of its own — diagnostics relating to a
 * variant are represented as `ProjectDiagnostic` records whose `scope`
 * references the `variantId` (see project-diagnostic.ts), and execution
 * evidence (timings, engine/tool versions, hashes, pass/fail results)
 * belongs to `PreparedOutputManifest` (see output-manifest.ts) once an
 * output exists. Duplicating either of those onto `Variant` itself would
 * create two sources of truth for the same facts.
 *
 * `Variant.sourceId` and `Variant.sourceGraphId` (RSP-3-CORR2): Source
 * 10 defines a Variant as binding source + recipe + output state, and the
 * original RSP-3 implementation task required a Variant to bind the
 * relevant source identity explicitly, not only via its recipe/graph
 * references. `Variant.sourceId: SourceAssetId` records which source
 * container this variant prepares; `Variant.sourceGraphId: SourceGraphId`
 * (retained from RSP-3/CORR1) records which resolved source graph it
 * binds — every preparable source, even one with no external resource
 * dependencies, is represented as a `SourceResourceGraph` (possibly with
 * an empty `resources` array), so `sourceGraphId` remains one consistent
 * reference kind for "the thing being prepared" rather than a union of
 * two. Neither field is derived from the other; both are caller-supplied
 * opaque canonical references.
 *
 * RSP-3-CORR1 finding C, extended by RSP-3-CORR2: `Variant.sourceId` and
 * `Variant.sourceGraphId` are each validated at the `PrepProject` level to
 * agree with the corresponding field recorded on the `Recipe` this
 * variant binds (`Recipe.sourceId`/`Recipe.sourceGraphId`, see recipe.ts)
 * — both individually existing is not enough; a variant bound to a recipe
 * that targets a *different* source or was resolved against a *different*
 * source graph is a logically contradictory canonical state and is
 * rejected by `checkPrepProjectReferentialIntegrity`.
 */

import { type OutputId, type RecipeId, type SourceAssetId, type SourceGraphId, type VariantId } from "@retrostage-prep/contracts";

import { deepFreeze } from "./json-value.ts";

export interface Variant {
  readonly variantId: VariantId;
  readonly sourceId: SourceAssetId;
  readonly sourceGraphId: SourceGraphId;
  readonly recipeId: RecipeId;
  readonly outputId?: OutputId;
}

export interface CreateVariantInput {
  readonly variantId: VariantId;
  readonly sourceId: SourceAssetId;
  readonly sourceGraphId: SourceGraphId;
  readonly recipeId: RecipeId;
  readonly outputId?: OutputId;
}

export function createVariant(input: CreateVariantInput): Variant {
  if (typeof input.sourceId !== "string" || input.sourceId.length === 0) {
    throw new TypeError("Variant.sourceId must be a SourceAssetId.");
  }
  if (typeof input.sourceGraphId !== "string" || input.sourceGraphId.length === 0) {
    throw new TypeError("Variant.sourceGraphId must be a SourceGraphId.");
  }
  if (typeof input.recipeId !== "string" || input.recipeId.length === 0) {
    throw new TypeError("Variant.recipeId must be a RecipeId.");
  }
  if (input.outputId !== undefined && (typeof input.outputId !== "string" || input.outputId.length === 0)) {
    throw new TypeError("Variant.outputId, if present, must be an OutputId.");
  }

  const variant: Variant = {
    variantId: input.variantId,
    sourceId: input.sourceId,
    sourceGraphId: input.sourceGraphId,
    recipeId: input.recipeId,
    ...(input.outputId !== undefined ? { outputId: input.outputId } : {}),
  };
  return deepFreeze(variant);
}

export function isVariant(value: unknown): value is Variant {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.variantId !== "string" ||
    typeof candidate.sourceId !== "string" ||
    typeof candidate.sourceGraphId !== "string" ||
    typeof candidate.recipeId !== "string"
  ) {
    return false;
  }
  if (candidate.outputId !== undefined && typeof candidate.outputId !== "string") {
    return false;
  }
  return true;
}
