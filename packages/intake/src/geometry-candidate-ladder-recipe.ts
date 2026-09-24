/**
 * RSP-6D §8.B: the trusted intake/orchestration-layer parser that turns
 * one real, already-resolved `ResolvedRecipe` (carrying exactly one
 * enabled `SimplifyMesh` operation whose `parameters` encode one ladder
 * tier's intent) into an immutable
 * {@link import("@retrostage-prep/geometry").CandidateLadderTierIntent}.
 *
 * This is the ONLY place in the repository that reads a `ladderTier`
 * field out of a recipe operation's parameters -- `@retrostage-prep/geometry`
 * itself never sees a `Recipe`/`ResolvedRecipe` (see that package's own
 * `candidate-ladder-types.ts` doc comment for the ownership boundary this
 * mirrors from RSP-6C's own `geometry-candidate-operation-definition.ts`/
 * adapter split).
 *
 * DOES NOT EDIT THE CANONICAL RECIPE SCHEMA (RSP-6D §8.B): `ladderTier`
 * lives inside the EXISTING, generic `RecipeOperation.parameters: JsonValue`
 * field the real `SimplifyMesh` operation already carries (RSP-6C §33) --
 * exactly the same mechanism `geometry-candidate-operation-definition.test.ts`'s
 * own identity-propagation tests already proved makes an operation
 * parameter participate in `RecipeHash` (`recipe-identity.ts`'s own
 * `operationsMaterial` -- `operationType`, `enabled`, `parameters`,
 * `semanticClass`). Adding `ladderTier` as one more key inside that same
 * `parameters` object therefore makes "changing only the tier value
 * changes `RecipeHash`" (RSP-6D §6) a direct, automatic consequence of the
 * EXISTING RSP-4 identity mechanism -- this module adds NO new hashing.
 *
 * NO MUTABLE PROFILE DEFAULTS (RSP-6D §8.B): this parser reads only the
 * already-resolved `ResolvedRecipe` and an already-computed
 * `ToolchainIdentity` the caller supplies -- it never consults a current/
 * mutable profile default to fill in a missing value (mirrors
 * `resolveRecipe`'s own "frozen authoring intent" discipline, Source 10
 * S21 / PD-033).
 */
import { computeLogicalOutputIdentity } from "@retrostage-prep/processing-ir";
import type { OperationSemanticClass, ToolchainIdentity } from "@retrostage-prep/contracts";
import type { ResolvedRecipe } from "@retrostage-prep/translation-core";
import {
  CANDIDATE_LADDER_TIERS,
  isCandidateLadderTier,
  snapshotFrozenGeometryAnalysisIdentity,
  snapshotFrozenSimplification,
  type CandidateLadderTierIntent,
  type GeometryAnalysisIdentity,
} from "@retrostage-prep/geometry";

import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";

export type CandidateLadderTierParseOutcome =
  | { readonly kind: "PARSED"; readonly tierIntent: CandidateLadderTierIntent }
  | { readonly kind: "IDENTITY_MISMATCH"; readonly reason: string }
  | { readonly kind: "MISSING_SIMPLIFY_MESH_OPERATION"; readonly reason: string }
  | { readonly kind: "DUPLICATE_SIMPLIFY_MESH_OPERATION"; readonly reason: string }
  /** CORR1 BLOCKER 1: the selected enabled `SimplifyMesh` operation exists, but its `semanticClass` is not `BAKED_ASSET_OPERATION` (e.g. `PREVIEW_ONLY` or `DOWNSTREAM_SUGGESTION`) -- fails closed rather than silently treating it as eligible ladder intent. */
  | { readonly kind: "UNSUPPORTED_SEMANTIC_CLASS"; readonly reason: string }
  | { readonly kind: "INVALID_PARAMETERS"; readonly reason: string };

export interface ParseCandidateLadderTierIntentInput {
  /** A real, already-resolved recipe carrying exactly one enabled `SimplifyMesh` operation for the tier being parsed (RSP-6D §8.B step 1-2). */
  readonly resolvedRecipe: ResolvedRecipe;
  /** The caller's own already-computed admitted toolchain identity (RSP-6D §8.B step 6) -- reused, never recomputed here. */
  readonly toolchainIdentity: ToolchainIdentity;
  /** The exact primitive this resolved recipe's `SimplifyMesh` operation targets -- orchestration-layer knowledge `ResolvedRecipe` itself does not carry (it has no mesh/primitive locator). Cross-checked against `resolvedRecipe`'s own `sourceGraphHash`/`contentSelectionIdentity` below; a mismatch fails closed. */
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** RSP-6D §21: the exact, closed set of parameter keys this parser accepts -- any other key on the `SimplifyMesh` operation's `parameters` is an output-relevant field this parser would otherwise silently ignore, so it is rejected instead (RSP-6D §21 "reject unexpected output-relevant parameter keys"). */
const ALLOWED_PARAMETER_KEYS = new Set(["ladderTier", "targetTriangleCount", "targetError"]);

/**
 * CORR1 BLOCKER 1: RSP-6D's ladder contract is authorized for exactly one
 * enabled, `BAKED_ASSET_OPERATION`-classified `SimplifyMesh` operation.
 * The other two RSP-4 execution domains (`PREVIEW_ONLY`,
 * `DOWNSTREAM_SUGGESTION`) are real, governing classifications a
 * `ResolvedRecipe`'s own `operationClassificationRegistry` may legitimately
 * assign to a `SimplifyMesh`-typed operation for OTHER purposes (a preview-
 * only projection, or a non-authoritative downstream suggestion) -- an
 * enabled operation in either of those domains is never eligible for
 * RSP-6D ladder execution, and this parser never silently coerces one into
 * the other. Declared as a typed constant (not a bare string literal) so a
 * typo here would fail to compile rather than silently comparing against
 * the wrong value.
 */
const REQUIRED_SEMANTIC_CLASS: OperationSemanticClass = "BAKED_ASSET_OPERATION";

/**
 * Parses one ladder tier's intent out of `input.resolvedRecipe`'s own
 * `SimplifyMesh` operation. See this module's own doc comment for the
 * full reasoning; see RSP-6D §21 for the exact validation matrix this
 * implements.
 */
export function parseCandidateLadderTierIntent(input: ParseCandidateLadderTierIntentInput): CandidateLadderTierParseOutcome {
  const { resolvedRecipe, toolchainIdentity, geometryAnalysisIdentity } = input;

  // RSP-6D §22 (pushed down to the earliest point it is checkable): the
  // caller-supplied primitive identity must genuinely belong to the
  // resolved recipe it is being paired with -- never silently trusted
  // (mirrors RSP-6C static-candidate.ts step 2's own identitiesMatch
  // discipline).
  if (geometryAnalysisIdentity.sourceGraphHash !== resolvedRecipe.sourceGraphHash) {
    return {
      kind: "IDENTITY_MISMATCH",
      reason: `geometryAnalysisIdentity.sourceGraphHash ("${geometryAnalysisIdentity.sourceGraphHash}") does not match resolvedRecipe.sourceGraphHash ("${resolvedRecipe.sourceGraphHash}").`,
    };
  }
  if (geometryAnalysisIdentity.contentSelectionIdentityValue !== resolvedRecipe.contentSelectionIdentity) {
    return {
      kind: "IDENTITY_MISMATCH",
      reason: `geometryAnalysisIdentity.contentSelectionIdentityValue ("${String(geometryAnalysisIdentity.contentSelectionIdentityValue)}") does not match resolvedRecipe.contentSelectionIdentity ("${String(resolvedRecipe.contentSelectionIdentity)}").`,
    };
  }

  // RSP-6D §8.B step 1 / §21 (duplicate check): locate the relevant
  // SimplifyMesh operation using the EXISTING operation vocabulary
  // (RSP-6C's own SIMPLIFY_MESH_OPERATION_TYPE, never a new/near-duplicate
  // name). Only ENABLED operations count -- a disabled SimplifyMesh
  // operation expresses no intent.
  const simplifyMeshOperations = resolvedRecipe.operations.filter(
    (operation) => operation.operationType === SIMPLIFY_MESH_OPERATION_TYPE && operation.enabled,
  );
  if (simplifyMeshOperations.length === 0) {
    return {
      kind: "MISSING_SIMPLIFY_MESH_OPERATION",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" has no enabled "${SIMPLIFY_MESH_OPERATION_TYPE}" operation; RSP-6D requires exactly one to parse a ladder tier intent from.`,
    };
  }
  if (simplifyMeshOperations.length > 1) {
    return {
      kind: "DUPLICATE_SIMPLIFY_MESH_OPERATION",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" has ${String(simplifyMeshOperations.length)} enabled "${SIMPLIFY_MESH_OPERATION_TYPE}" operations; RSP-6D requires exactly one (RSP-6D §21 "duplicate relevant SimplifyMesh intent ... rejected").`,
    };
  }
  const operation = simplifyMeshOperations[0];
  if (operation === undefined) {
    throw new Error("parseCandidateLadderTierIntent: internal invariant violation -- simplifyMeshOperations has length 1 but index 0 is undefined.");
  }

  // CORR1 BLOCKER 1: the selected operation must ALSO be classified
  // BAKED_ASSET_OPERATION by the resolved recipe's own, unmodified RSP-4
  // operation-classification registry -- an enabled SimplifyMesh operation
  // classified PREVIEW_ONLY or DOWNSTREAM_SUGGESTION fails closed here,
  // never silently treated as eligible ladder intent. This reuses the
  // EXISTING, authoritative `semanticClass` the real `resolveRecipe()` /
  // `classifyRecipeOperations()` stack already computed -- RSP-6D never
  // re-derives or second-guesses that classification.
  if (operation.semanticClass !== REQUIRED_SEMANTIC_CLASS) {
    return {
      kind: "UNSUPPORTED_SEMANTIC_CLASS",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}"'s enabled "${SIMPLIFY_MESH_OPERATION_TYPE}" operation "${operation.operationId}" is classified "${operation.semanticClass}", but RSP-6D's ladder contract requires the selected operation to be classified "${REQUIRED_SEMANTIC_CLASS}" -- "PREVIEW_ONLY" and "DOWNSTREAM_SUGGESTION" operations are never eligible for ladder execution, and no implicit semantic-class coercion is ever performed.`,
    };
  }

  // RSP-6D §8.B step 2-3 / §21: strictly validate the RSP-6D parameter
  // object -- reject unknown/missing output-relevant fields rather than
  // silently ignoring them. Reuses RSP-6C's own targetTriangleCount/
  // targetError bounds exactly (static-candidate.ts's own cheap-shape
  // validation; RSP-6D §21 "reuse existing RSP-6C validation rules; do
  // not create contradictory bounds") -- never a second, looser copy.
  const { parameters } = operation;
  if (!isPlainRecord(parameters)) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `"${SIMPLIFY_MESH_OPERATION_TYPE}" operation parameters must be a plain object carrying ladderTier/targetTriangleCount/targetError; got ${JSON.stringify(parameters)}.`,
    };
  }
  const unexpectedKeys = Object.keys(parameters).filter((key) => !ALLOWED_PARAMETER_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `"${SIMPLIFY_MESH_OPERATION_TYPE}" operation parameters carry unexpected key(s) that would otherwise be silently ignored: ${unexpectedKeys.join(", ")} (RSP-6D §21).`,
    };
  }

  const { ladderTier, targetTriangleCount, targetError } = parameters;

  if (ladderTier === undefined) {
    return { kind: "INVALID_PARAMETERS", reason: "ladderTier is required and was not supplied." };
  }
  if (!isCandidateLadderTier(ladderTier)) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `ladderTier must be one of ${CANDIDATE_LADDER_TIERS.join(", ")}; got ${JSON.stringify(ladderTier)}. No implicit coercion (e.g. an unsupported string) is ever accepted.`,
    };
  }

  if (targetTriangleCount === undefined) {
    return { kind: "INVALID_PARAMETERS", reason: "targetTriangleCount is required and was not supplied." };
  }
  if (!isPositiveInteger(targetTriangleCount)) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `targetTriangleCount must be a positive integer; got ${JSON.stringify(targetTriangleCount)}. No loose coercion (e.g. "100" -> 100) is ever accepted.`,
    };
  }

  if (targetError === undefined) {
    return { kind: "INVALID_PARAMETERS", reason: "targetError is required and was not supplied." };
  }
  if (!isFiniteNumber(targetError) || targetError < 0 || targetError > 1) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `targetError must be a finite number within [0, 1]; got ${JSON.stringify(targetError)}.`,
    };
  }

  // RSP-6D §8.B steps 5-7: reuse the EXISTING ResolvedRecipe.recipeHash
  // and the caller's own already-computed ToolchainIdentity; compute this
  // tier's real LogicalOutputIdentity with the existing, unmodified RSP-4
  // computeLogicalOutputIdentity() -- no new identity mechanism (RSP-6D §6).
  const logicalOutputIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    contentSelectionIdentity: resolvedRecipe.contentSelectionIdentity,
    recipeHash: resolvedRecipe.recipeHash,
    toolchainIdentity,
  });

  // RSP-6D §8.B step 8 / CORR2: return an immutable tier intent/evidence
  // object -- CORR1 froze only this top-level object, leaving the nested
  // `geometryAnalysisIdentity` (a caller-owned reference) and
  // `simplification` (a plain object literal) mutable between parse and
  // `assembleCandidateLadder()`. This parser now owns its OWN stable
  // snapshot of both, at parse time, using the exact same narrow,
  // explicit-field snapshot-and-freeze functions `assembleCandidateLadder()`
  // itself uses (`snapshotFrozenGeometryAnalysisIdentity`/
  // `snapshotFrozenSimplification`, reused from `@retrostage-prep/geometry`
  // -- not a generic deep-freeze utility, not a new identity mechanism).
  // `assembleCandidateLadder()`'s own CORR1 snapshot/freeze at the
  // assembly boundary is deliberately left in place as a second,
  // independent defense-in-depth layer (it must not assume its input was
  // already frozen by this parser -- a caller could construct a
  // `CandidateLadderTierIntent` value directly without going through this
  // parser at all).
  const frozenGeometryAnalysisIdentity = snapshotFrozenGeometryAnalysisIdentity(geometryAnalysisIdentity);
  const frozenSimplification = snapshotFrozenSimplification({ targetTriangleCount, targetError });
  const tierIntent: CandidateLadderTierIntent = Object.freeze({
    tier: ladderTier,
    geometryAnalysisIdentity: frozenGeometryAnalysisIdentity,
    recipeHash: resolvedRecipe.recipeHash,
    logicalOutputIdentity,
    simplification: frozenSimplification,
  });
  return { kind: "PARSED", tierIntent };
}
