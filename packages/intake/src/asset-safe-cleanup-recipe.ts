/**
 * RSP-6G-B1: the trusted intake-layer inspector that turns one real,
 * already-resolved `ResolvedRecipe` into an explicit statement of whether
 * it requests `AssetSafeCleanup`, and (if so) validates that request
 * strictly. Mirrors `geometry-precision-recipe.ts` /
 * `geometry-candidate-ladder-recipe.ts`'s discipline exactly: only
 * ENABLED operations count, exactly-one enforcement, semantic-class
 * enforcement, closed-key parameter validation, exact-version capability
 * verification against the caller's own `ToolchainManifest` -- no second
 * identity mechanism anywhere.
 *
 * WHY THIS OPERATION HAS NO PARAMETERS: cleanup policy is a fixed,
 * conservative proof table (`@retrostage-prep/geometry`'s
 * `planAssetSafeCleanup`), never a recipe-tunable aggressiveness. The
 * closed parameter key set is therefore EMPTY -- any parameter key is an
 * output-relevant field this parser would otherwise silently ignore, so
 * it is rejected instead. The operation's presence (and its
 * `{operationType, enabled, parameters, semanticClass}` material) is
 * what represents "this recipe requests cleanup" in identity.
 *
 * IDENTITY DISCIPLINE: the whole-recipe `RecipeHash`
 * (`recipe-identity.ts`, unmodified) already folds an enabled
 * `AssetSafeCleanup` operation in via its generic `operationsMaterial`
 * hashing. The ONLY place a narrower, operation-scoped hash exists is the
 * Stage-30 topology-intermediate hash
 * (`geometry-candidate-ladder-recipe.ts`), which folds the cleanup
 * operation's material in ONLY when present -- so a legacy recipe (no
 * cleanup) keeps a byte-identical intermediate identity. The capability's
 * `implementationVersion` is folded into `ToolchainIdentity` by the
 * caller's own manifest (`computeToolchainIdentity`), never by this
 * module: this inspector only PROVES the manifest admits the exact
 * implementation version this build runs.
 */
import type { OperationSemanticClass } from "@retrostage-prep/contracts";
import type { ToolchainManifest } from "@retrostage-prep/processing-ir";
import type { ResolvedRecipe, ResolvedRecipeOperation } from "@retrostage-prep/translation-core";
import type { JsonValue } from "@retrostage-prep/project-domain";
import { RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION } from "@retrostage-prep/geometry";

import { ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY, ASSET_SAFE_CLEANUP_OPERATION_TYPE } from "./asset-safe-cleanup-operation-definition.ts";

const REQUIRED_SEMANTIC_CLASS: OperationSemanticClass = "BAKED_ASSET_OPERATION";

/** The failure kinds a cleanup-bearing recipe can fail closed with -- deliberately a strict subset of `CandidateLadderTierParseOutcome`'s existing kinds so callers never need a new outcome vocabulary. */
export type AssetSafeCleanupRecipeInvalidKind = "INVALID_PARAMETERS" | "UNSUPPORTED_SEMANTIC_CLASS" | "MISSING_REQUIRED_CAPABILITY";

export type AssetSafeCleanupRecipeInspection =
  | { readonly kind: "ABSENT" }
  | { readonly kind: "REQUESTED"; readonly operation: ResolvedRecipeOperation }
  | { readonly kind: "INVALID"; readonly innerKind: AssetSafeCleanupRecipeInvalidKind; readonly reason: string };

export interface InspectAssetSafeCleanupRecipeInput {
  readonly resolvedRecipe: ResolvedRecipe;
  readonly toolchainManifest: ToolchainManifest;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * RSP-6G-B1: inspects `resolvedRecipe` for an enabled `AssetSafeCleanup`
 * operation. `ABSENT` means the recipe GENUINELY carries none (a disabled
 * operation expresses no intent). Every defect in a PRESENT operation
 * fails closed as `INVALID` -- never silently reinterpreted as `ABSENT`.
 */
export function inspectAssetSafeCleanupRecipe(input: InspectAssetSafeCleanupRecipeInput): AssetSafeCleanupRecipeInspection {
  const { resolvedRecipe, toolchainManifest } = input;
  const operations = resolvedRecipe.operations.filter((operation) => operation.operationType === ASSET_SAFE_CLEANUP_OPERATION_TYPE && operation.enabled);
  if (operations.length === 0) {
    return { kind: "ABSENT" };
  }
  if (operations.length > 1) {
    return {
      kind: "INVALID",
      innerKind: "INVALID_PARAMETERS",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" has ${String(operations.length)} enabled "${ASSET_SAFE_CLEANUP_OPERATION_TYPE}" operations; exactly one is allowed (a duplicate cleanup request is ambiguous identity).`,
    };
  }
  const operation = operations[0];
  if (operation === undefined) {
    throw new Error("inspectAssetSafeCleanupRecipe: internal invariant violation -- operations has length 1 but index 0 is undefined.");
  }
  if (operation.semanticClass !== REQUIRED_SEMANTIC_CLASS) {
    return {
      kind: "INVALID",
      innerKind: "UNSUPPORTED_SEMANTIC_CLASS",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}"'s enabled "${ASSET_SAFE_CLEANUP_OPERATION_TYPE}" operation "${operation.operationId}" is classified "${operation.semanticClass}", but "${REQUIRED_SEMANTIC_CLASS}" is required -- no implicit semantic-class coercion is ever performed.`,
    };
  }
  const { parameters } = operation;
  if (!isPlainRecord(parameters)) {
    return {
      kind: "INVALID",
      innerKind: "INVALID_PARAMETERS",
      reason: `"${ASSET_SAFE_CLEANUP_OPERATION_TYPE}" operation parameters must be a plain (empty) object; got ${JSON.stringify(parameters)}.`,
    };
  }
  const unexpectedKeys = Object.keys(parameters);
  if (unexpectedKeys.length > 0) {
    return {
      kind: "INVALID",
      innerKind: "INVALID_PARAMETERS",
      reason: `"${ASSET_SAFE_CLEANUP_OPERATION_TYPE}" accepts no parameters (its policy is a fixed conservative proof table); unexpected key(s) that would otherwise be silently ignored: ${unexpectedKeys.join(", ")}.`,
    };
  }
  const capability = toolchainManifest.capabilities.get(ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY);
  if (capability === undefined || capability.implementationVersion !== RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION) {
    return {
      kind: "INVALID",
      innerKind: "MISSING_REQUIRED_CAPABILITY",
      reason:
        `resolvedRecipe "${resolvedRecipe.recipeId}" requests "${ASSET_SAFE_CLEANUP_OPERATION_TYPE}", which requires the supplied toolchainManifest.capabilities to admit a "${ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY}" ` +
        `capability with implementationVersion "${RSP6GB_ASSET_SAFE_CLEANUP_IMPLEMENTATION_VERSION}" -- ` +
        (capability === undefined ? `no "${ASSET_SAFE_CLEANUP_OPERATION_CAPABILITY}" capability is admitted at all.` : `the admitted capability's implementationVersion is ${JSON.stringify(capability.implementationVersion)}.`),
    };
  }
  return { kind: "REQUESTED", operation };
}

/**
 * RSP-6G-B1: the operation's own identity material -- exactly
 * `computeRecipeHash`'s per-operation shape
 * (`{operationType, enabled, parameters, semanticClass}`; never
 * `operationId`, a record-ID) so the Stage-30 topology-intermediate hash
 * can fold it in. Only ever called for a `REQUESTED` inspection.
 */
export function assetSafeCleanupOperationIdentityMaterial(operation: ResolvedRecipeOperation): JsonValue {
  return {
    operationType: operation.operationType,
    enabled: operation.enabled,
    parameters: operation.parameters,
    semanticClass: operation.semanticClass,
  };
}
