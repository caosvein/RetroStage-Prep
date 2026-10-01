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
import { computeLogicalOutputIdentity, computeToolchainIdentity, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import { computeIdentityHash } from "@retrostage-prep/translation-core";
import type { ResolvedRecipe, ResolvedRecipeOperation } from "@retrostage-prep/translation-core";
import { createRecipeHash, type OperationSemanticClass, type RecipeHash, type ToolchainIdentity } from "@retrostage-prep/contracts";
import type { JsonValue } from "@retrostage-prep/project-domain";
import {
  CANDIDATE_LADDER_TIERS,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  isCandidateLadderTier,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  snapshotFrozenGeometryAnalysisIdentity,
  snapshotFrozenSimplification,
  snapshotFrozenPreservationValidationPolicy,
  isGeometryPreservationSimplificationMode,
  isGeometryPreservationFallbackPolicy,
  isSupportedGeometryPreservationAttributeSemantic,
  isGeometryPreservationConstraintViolationDisposition,
  isGeometryPreservationIncompleteEvidenceAction,
  findReferenceViewStructuralInvalidity,
  findDuplicateReferenceViewId,
  findThinPartPolicyInvalidity,
  findGatePolicyInvalidity,
  findGatePolicySemanticInvalidity,
  STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION,
  type CandidateLadderTierIntent,
  type GeometryCandidateLadderPreservationValidationPolicy,
  type GeometryAnalysisIdentity,
  type GeometrySimplificationPreservationIntent,
  type GeometryPreservationAttributeWeight,
  type GeometryPreservationReferenceView,
  type GeometryPreservationThinPartPolicy,
  type GeometryPreservationGatePolicy,
  type GeometryPreservationConstraint,
  type GeometryPreservationAttributeQuantizationRequested,
} from "@retrostage-prep/geometry";

import { SIMPLIFY_MESH_CAPABILITY, SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { findRequestedAttributeQuantizationKinds } from "./geometry-attribute-recipe.ts";
import { assetSafeCleanupOperationIdentityMaterial, inspectAssetSafeCleanupRecipe } from "./asset-safe-cleanup-recipe.ts";
import { findBOperationOrderViolation, INVALID_OPERATION_ORDER, STAGE_30_CLEANUP_BEFORE_SIMPLIFY_RULE } from "./geometry-b-operation-order.ts";

export type CandidateLadderTierParseOutcome =
  | { readonly kind: "PARSED"; readonly tierIntent: CandidateLadderTierIntent }
  | { readonly kind: "IDENTITY_MISMATCH"; readonly reason: string }
  | { readonly kind: "MISSING_SIMPLIFY_MESH_OPERATION"; readonly reason: string }
  | { readonly kind: "DUPLICATE_SIMPLIFY_MESH_OPERATION"; readonly reason: string }
  /** CORR1 BLOCKER 1: the selected enabled `SimplifyMesh` operation exists, but its `semanticClass` is not `BAKED_ASSET_OPERATION` (e.g. `PREVIEW_ONLY` or `DOWNSTREAM_SUGGESTION`) -- fails closed rather than silently treating it as eligible ladder intent. */
  | { readonly kind: "UNSUPPORTED_SEMANTIC_CLASS"; readonly reason: string }
  | { readonly kind: "INVALID_PARAMETERS"; readonly reason: string }
  /**
   * RSP-6G-B CORR1 Blocker 2: the recipe authors an enabled `SimplifyMesh`
   * operation BEFORE an enabled `AssetSafeCleanup` operation. The trusted
   * worker always runs cleanup first (Stage 30), so this authored order
   * would make the resolved AssetTranslationPlan disagree with the order
   * that actually executes -- rejected here, before any worker runs, and
   * never silently reordered (`geometry-b-operation-order.ts`).
   */
  | { readonly kind: "INVALID_OPERATION_ORDER"; readonly reason: string }
  /**
   * CORR2 Blocker 7: this tier requested RSP-6E preservation-aware
   * simplification and/or preservation evaluation, but the caller's own
   * `toolchainCapabilities` manifest does not admit the real,
   * output-relevant RSP-6E implementation(s) this milestone actually
   * runs -- `MESH_SIMPLIFICATION` at
   * `STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION`
   * when preservation-aware simplification was requested,
   * `GEOMETRY_PRESERVATION_EVALUATION` at
   * `RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION` when
   * preservation evaluation was requested. Fails closed rather than
   * blindly trusting an arbitrary caller-supplied `toolchainIdentity` for
   * a preservation-aware tier without proving those capabilities are
   * actually represented in the manifest it was computed from.
   */
  | { readonly kind: "MISSING_REQUIRED_CAPABILITY"; readonly reason: string }
  /**
   * CORR3 Blocker 4/8: the caller's supplied `toolchainIdentity` does not
   * match `computeToolchainIdentity(toolchainManifest)` for the SAME
   * caller-supplied `toolchainManifest` -- i.e. `toolchainIdentity` was
   * NOT actually computed from this manifest (a stale/forged/mismatched
   * identity). This is a DIFFERENT fault than `MISSING_REQUIRED_CAPABILITY`
   * (which fires when the manifest's own admitted capabilities are
   * genuinely insufficient) -- here the manifest may be perfectly correct
   * and still be rejected, because the opaque identity paired with it is
   * not proven to have been computed from it. Fails closed BEFORE
   * `computeLogicalOutputIdentity` is ever called with the untrusted
   * `toolchainIdentity`.
   */
  | { readonly kind: "TOOLCHAIN_IDENTITY_MISMATCH"; readonly reason: string };

export interface ParseCandidateLadderTierIntentInput {
  /** A real, already-resolved recipe carrying exactly one enabled `SimplifyMesh` operation for the tier being parsed (RSP-6D §8.B step 1-2). */
  readonly resolvedRecipe: ResolvedRecipe;
  /** The caller's own already-computed admitted toolchain identity (RSP-6D §8.B step 6) -- reused, never recomputed here. */
  readonly toolchainIdentity: ToolchainIdentity;
  /** The exact primitive this resolved recipe's `SimplifyMesh` operation targets -- orchestration-layer knowledge `ResolvedRecipe` itself does not carry (it has no mesh/primitive locator). Cross-checked against `resolvedRecipe`'s own `sourceGraphHash`/`contentSelectionIdentity` below; a mismatch fails closed. */
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  /**
   * CORR3 Blocker 4/8 (confirmed defect, now fixed): CORR2 accepted a
   * separately-supplied `toolchainCapabilities: CapabilityManifest` and
   * structurally checked IT for the required RSP-6E implementations --
   * but never proved that `toolchainIdentity` above was actually computed
   * FROM that manifest. A caller could supply a perfectly correct RSP-6E
   * capability manifest paired with a stale/unrelated `toolchainIdentity`
   * and still reach `computeLogicalOutputIdentity` using the stale
   * identity. CORR3 closes this by requiring the caller's full, real
   * `ToolchainManifest` (`@retrostage-prep/processing-ir`'s existing
   * `computeToolchainIdentity` input -- no new hash, no second identity
   * system) and RE-DERIVING the expected identity from it below,
   * rejecting the tier as `TOOLCHAIN_IDENTITY_MISMATCH` unless it matches
   * the caller-supplied `toolchainIdentity` exactly (Option B,
   * backward-compatible: `toolchainIdentity` stays an accepted input,
   * never blindly trusted). Required RSP-6E capabilities are read from
   * `toolchainManifest.capabilities` -- there is no longer a second,
   * independently-supplied capabilities source of truth.
   */
  readonly toolchainManifest: ToolchainManifest;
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
const ALLOWED_PARAMETER_KEYS = new Set(["ladderTier", "targetTriangleCount", "targetError", "preservation"]);

/**
 * CORR1 Blocker C: the exact, closed set of keys accepted inside the
 * nested `preservation` object -- mirrors `ALLOWED_PARAMETER_KEYS`'s own
 * "reject unexpected output-relevant keys" discipline one level deeper.
 *
 * `preservation` now nests TWO sub-objects rather than being flat:
 * `simplification` (required whenever `preservation` is present -- the
 * simplifier-side intent: mode/protectPrimitiveBorders/protectUvSeams/
 * attributeWeights/fallback, unchanged from RSP-6E's original flat
 * shape) and `validation` (OPTIONAL -- the evidence-affecting
 * preservation EVALUATION policy: referenceViews/thinPartPolicy/
 * gatePolicy). Both are resolved-recipe-owned data nested inside the
 * SAME `SimplifyMesh.parameters` object, so BOTH participate in the
 * existing `RecipeHash`/`LogicalOutputIdentity` mechanism automatically
 * -- no new hashing (CORR1 Blocker C, RSP-6D §6 extended).
 *
 * Resource/execution budgets (`GeometryPreservationResourceBudget`) are
 * DELIBERATELY not accepted anywhere in this recipe schema -- they are a
 * worker/job-level execution concern the ladder job supplies separately,
 * never resolved-recipe/aesthetic policy (CORR1 Blocker C).
 */
const ALLOWED_PRESERVATION_KEYS = new Set(["simplification", "validation"]);

/** RSP-6E: the exact, closed set of keys accepted inside the nested `preservation.simplification` object (the original flat RSP-6E `preservation` shape, now one level deeper). */
const ALLOWED_SIMPLIFICATION_PRESERVATION_KEYS = new Set(["mode", "protectPrimitiveBorders", "protectUvSeams", "attributeWeights", "fallback"]);

/** RSP-6E: the exact, closed set of keys accepted inside one `attributeWeights` entry. */
const ALLOWED_ATTRIBUTE_WEIGHT_KEYS = new Set(["semantic", "weight"]);

/** CORR1 Blocker C: the exact, closed set of keys accepted inside `preservation.validation`. */
const ALLOWED_VALIDATION_KEYS = new Set(["referenceViews", "thinPartPolicy", "gatePolicy"]);

/** CORR1 Blocker C: the exact, closed set of keys accepted inside one `preservation.validation.referenceViews` entry. */
const ALLOWED_REFERENCE_VIEW_KEYS = new Set(["viewId", "clipFromPreparedPosition", "rasterWidth", "rasterHeight"]);

/** CORR1 Blocker C: the exact, closed set of keys accepted inside `preservation.validation.thinPartPolicy`. */
const ALLOWED_THIN_PART_POLICY_KEYS = new Set(["thinRegionMaxDistancePixels", "minimumLostThinPixelsToFlag"]);

/** CORR1 Blocker C: the exact, closed set of keys accepted inside `preservation.validation.gatePolicy`. */
const ALLOWED_GATE_POLICY_KEYS = new Set([
  "maxSilhouetteXorOverUnion",
  "maxLostSilhouetteRatio",
  "maxFlaggedThinRegionComponentCount",
  "maximumMissingUvSeamEdges",
  "maximumMissingMaterialBoundaryEdges",
  // RSP-6G-C (C2): four ADDITIVE keys -- absent, the canonical parameters
  // JSON (and so RecipeHash) of every pre-RSP-6G-C recipe is unchanged.
  "maximumIntroducedDegeneracy",
  "maximumCollapsedRetainedProtectedEdges",
  "maximumNormalQuantizationAngularDeviationRadians",
  "maximumIntroducedUvDegenerateTriangles",
  "incompleteEvidenceAction",
]);

/** CORR1 Blocker C: the exact, closed set of keys accepted inside one gate-policy constraint entry (e.g. `gatePolicy.maxSilhouetteXorOverUnion`). */
const ALLOWED_GATE_CONSTRAINT_KEYS = new Set(["limit", "onViolation"]);

type PreservationParseOutcome =
  | { readonly kind: "PARSED"; readonly intent: GeometrySimplificationPreservationIntent }
  | { readonly kind: "INVALID"; readonly reason: string };

/**
 * RSP-6E §8/§9: strict, closed-key parsing of the OPTIONAL nested
 * `preservation` object -- validates the intent's own internal
 * consistency (supported semantics, no duplicate semantics, finite
 * non-negative weights, closed enums) only. It deliberately does NOT
 * cross-check `attributeWeights` against real attribute-channel data
 * (component counts, actual accessor presence) -- that requires the
 * runtime-supplied `attributeChannels`/`uvSeamLockedVertexIndices` this
 * parse-time recipe layer never has access to, and is
 * `createStaticGeometryCandidate`'s own responsibility (RSP-6E: "packages/
 * geometry ... validate attribute-channel/weight consistency ... BEFORE
 * calling the simplifier"), not duplicated here.
 */
function parseSimplificationPreservationIntent(value: unknown): PreservationParseOutcome {
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `preservation.simplification must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpectedKeys = Object.keys(value).filter((key) => !ALLOWED_SIMPLIFICATION_PRESERVATION_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return { kind: "INVALID", reason: `preservation.simplification carries unexpected key(s): ${unexpectedKeys.join(", ")}.` };
  }

  const { mode, protectPrimitiveBorders, protectUvSeams, attributeWeights, fallback } = value;

  if (mode === undefined || !isGeometryPreservationSimplificationMode(mode)) {
    return { kind: "INVALID", reason: `preservation.simplification.mode must be "BASELINE" or "ATTRIBUTE_AWARE"; got ${JSON.stringify(mode)}.` };
  }
  if (typeof protectPrimitiveBorders !== "boolean") {
    return { kind: "INVALID", reason: `preservation.simplification.protectPrimitiveBorders must be a boolean; got ${JSON.stringify(protectPrimitiveBorders)}.` };
  }
  if (typeof protectUvSeams !== "boolean") {
    return { kind: "INVALID", reason: `preservation.simplification.protectUvSeams must be a boolean; got ${JSON.stringify(protectUvSeams)}.` };
  }
  if (fallback === undefined || !isGeometryPreservationFallbackPolicy(fallback)) {
    return { kind: "INVALID", reason: `preservation.simplification.fallback must be "NONE" or "PERMISSIVE_IF_TARGET_NOT_REACHED"; got ${JSON.stringify(fallback)}.` };
  }
  if (!Array.isArray(attributeWeights)) {
    return { kind: "INVALID", reason: `preservation.simplification.attributeWeights must be an array; got ${JSON.stringify(attributeWeights)}.` };
  }

  const parsedWeights: GeometryPreservationAttributeWeight[] = [];
  const seenSemantics = new Set<string>();
  for (const entry of attributeWeights) {
    if (!isPlainRecord(entry)) {
      return { kind: "INVALID", reason: `each preservation.simplification.attributeWeights entry must be a plain object; got ${JSON.stringify(entry)}.` };
    }
    const entryUnexpectedKeys = Object.keys(entry).filter((key) => !ALLOWED_ATTRIBUTE_WEIGHT_KEYS.has(key));
    if (entryUnexpectedKeys.length > 0) {
      return { kind: "INVALID", reason: `a preservation.simplification.attributeWeights entry carries unexpected key(s): ${entryUnexpectedKeys.join(", ")}.` };
    }
    const { semantic, weight } = entry;
    if (typeof semantic !== "string" || !isSupportedGeometryPreservationAttributeSemantic(semantic)) {
      return { kind: "INVALID", reason: `preservation.simplification.attributeWeights entry semantic must be NORMAL/TEXCOORD_n/COLOR_n; got ${JSON.stringify(semantic)}.` };
    }
    if (seenSemantics.has(semantic)) {
      return { kind: "INVALID", reason: `preservation.simplification.attributeWeights contains a duplicate semantic "${semantic}".` };
    }
    seenSemantics.add(semantic);
    if (!isFiniteNumber(weight) || weight < 0) {
      return { kind: "INVALID", reason: `preservation.simplification.attributeWeights["${semantic}"].weight must be a finite number >= 0; got ${JSON.stringify(weight)}.` };
    }
    parsedWeights.push({ semantic, weight });
  }

  return {
    kind: "PARSED",
    intent: { mode, protectPrimitiveBorders, protectUvSeams, attributeWeights: parsedWeights, fallback },
  };
}

export type ValidationPolicyParseOutcome =
  | { readonly kind: "PARSED"; readonly policy: GeometryCandidateLadderPreservationValidationPolicy }
  | { readonly kind: "INVALID"; readonly reason: string };

/**
 * CORR1 Blocker C: strict, closed-key parsing of one
 * `preservation.validation.referenceViews` entry. Basic JSON shape
 * (plain object, closed keys) is checked here; the precise per-field
 * numeric/structural validity (finite matrix elements, positive integer
 * raster dimensions, non-empty `viewId`) is delegated to
 * `@retrostage-prep/geometry`'s own `findReferenceViewStructuralInvalidity`
 * -- the SAME function `evaluateGeometryCandidatePreservation` itself
 * uses, never a second, independently-maintained copy of that numeric
 * validation (RSP-6D §21 "reuse existing validation rules").
 */
function parseReferenceViews(value: unknown): { readonly kind: "PARSED"; readonly views: readonly GeometryPreservationReferenceView[] } | { readonly kind: "INVALID"; readonly reason: string } {
  if (!Array.isArray(value)) {
    return { kind: "INVALID", reason: `preservation.validation.referenceViews must be an array; got ${JSON.stringify(value)}.` };
  }
  const views: GeometryPreservationReferenceView[] = [];
  for (const entry of value) {
    if (!isPlainRecord(entry)) {
      return { kind: "INVALID", reason: `each preservation.validation.referenceViews entry must be a plain object; got ${JSON.stringify(entry)}.` };
    }
    const entryUnexpectedKeys = Object.keys(entry).filter((key) => !ALLOWED_REFERENCE_VIEW_KEYS.has(key));
    if (entryUnexpectedKeys.length > 0) {
      return { kind: "INVALID", reason: `a preservation.validation.referenceViews entry carries unexpected key(s): ${entryUnexpectedKeys.join(", ")}.` };
    }
    const candidateView = {
      viewId: entry.viewId,
      clipFromPreparedPosition: entry.clipFromPreparedPosition,
      rasterWidth: entry.rasterWidth,
      rasterHeight: entry.rasterHeight,
    } as GeometryPreservationReferenceView;
    const structuralInvalidity = findReferenceViewStructuralInvalidity(candidateView);
    if (structuralInvalidity !== undefined) {
      return { kind: "INVALID", reason: `preservation.validation.referenceViews entry is invalid: ${structuralInvalidity}` };
    }
    views.push(candidateView);
  }
  const duplicateViewId = findDuplicateReferenceViewId(views);
  if (duplicateViewId !== undefined) {
    return { kind: "INVALID", reason: `preservation.validation.referenceViews contains more than one entry with viewId "${duplicateViewId}"; every viewId must be unique.` };
  }
  return { kind: "PARSED", views };
}

/**
 * CORR1 Blocker C: strict, closed-key parsing of `preservation.validation.thinPartPolicy`
 * -- basic shape here, precise numeric validity delegated to
 * `@retrostage-prep/geometry`'s own `findThinPartPolicyInvalidity`.
 */
function parseThinPartPolicy(value: unknown): { readonly kind: "PARSED"; readonly policy: GeometryPreservationThinPartPolicy } | { readonly kind: "INVALID"; readonly reason: string } {
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `preservation.validation.thinPartPolicy must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpectedKeys = Object.keys(value).filter((key) => !ALLOWED_THIN_PART_POLICY_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return { kind: "INVALID", reason: `preservation.validation.thinPartPolicy carries unexpected key(s): ${unexpectedKeys.join(", ")}.` };
  }
  const candidatePolicy = {
    thinRegionMaxDistancePixels: value.thinRegionMaxDistancePixels,
    minimumLostThinPixelsToFlag: value.minimumLostThinPixelsToFlag,
  } as GeometryPreservationThinPartPolicy;
  const invalidity = findThinPartPolicyInvalidity(candidatePolicy);
  if (invalidity !== undefined) {
    return { kind: "INVALID", reason: `preservation.validation.thinPartPolicy is invalid: ${invalidity}` };
  }
  return { kind: "PARSED", policy: candidatePolicy };
}

function parseGateConstraint(fieldName: string, value: unknown): { readonly kind: "PARSED"; readonly constraint: GeometryPreservationConstraint<number> | undefined } | { readonly kind: "INVALID"; readonly reason: string } {
  if (value === undefined) {
    return { kind: "PARSED", constraint: undefined };
  }
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy.${fieldName} must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpectedKeys = Object.keys(value).filter((key) => !ALLOWED_GATE_CONSTRAINT_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy.${fieldName} carries unexpected key(s): ${unexpectedKeys.join(", ")}.` };
  }
  const { limit, onViolation } = value;
  if (typeof limit !== "number") {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy.${fieldName}.limit must be a number; got ${JSON.stringify(limit)}.` };
  }
  if (!isGeometryPreservationConstraintViolationDisposition(onViolation)) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy.${fieldName}.onViolation is not a recognized disposition: ${JSON.stringify(onViolation)}.` };
  }
  return { kind: "PARSED", constraint: { limit, onViolation } };
}

/**
 * CORR1 Blocker C: strict, closed-key parsing of `preservation.validation.gatePolicy`
 * -- per-constraint shape/enum checks here, precise numeric-range
 * validity (ratio bounds, non-negative integer counts) delegated to
 * `@retrostage-prep/geometry`'s own `findGatePolicyInvalidity`.
 */
function parseGatePolicy(value: unknown): { readonly kind: "PARSED"; readonly policy: GeometryPreservationGatePolicy } | { readonly kind: "INVALID"; readonly reason: string } {
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpectedKeys = Object.keys(value).filter((key) => !ALLOWED_GATE_POLICY_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy carries unexpected key(s): ${unexpectedKeys.join(", ")}.` };
  }

  const ratioFields = ["maxSilhouetteXorOverUnion", "maxLostSilhouetteRatio"] as const;
  // RSP-6G-C (C2): the additive count-valued and radian-valued constraints
  // share the same closed `{limit, onViolation}` entry shape; their numeric
  // ranges are validated by the shared `findGatePolicyInvalidity` below.
  const countFields = [
    "maxFlaggedThinRegionComponentCount",
    "maximumMissingUvSeamEdges",
    "maximumMissingMaterialBoundaryEdges",
    "maximumIntroducedDegeneracy",
    "maximumCollapsedRetainedProtectedEdges",
    "maximumIntroducedUvDegenerateTriangles",
  ] as const;
  const radianFields = ["maximumNormalQuantizationAngularDeviationRadians"] as const;
  const parsedConstraints: Record<string, GeometryPreservationConstraint<number> | undefined> = {};
  for (const field of [...ratioFields, ...countFields, ...radianFields]) {
    const outcome = parseGateConstraint(field, value[field]);
    if (outcome.kind === "INVALID") {
      return outcome;
    }
    parsedConstraints[field] = outcome.constraint;
  }

  const { incompleteEvidenceAction } = value;
  if (incompleteEvidenceAction !== undefined && !isGeometryPreservationIncompleteEvidenceAction(incompleteEvidenceAction)) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy.incompleteEvidenceAction is not a recognized action: ${JSON.stringify(incompleteEvidenceAction)}.` };
  }

  const candidatePolicy: GeometryPreservationGatePolicy = {
    ...(parsedConstraints.maxSilhouetteXorOverUnion === undefined ? {} : { maxSilhouetteXorOverUnion: parsedConstraints.maxSilhouetteXorOverUnion }),
    ...(parsedConstraints.maxLostSilhouetteRatio === undefined ? {} : { maxLostSilhouetteRatio: parsedConstraints.maxLostSilhouetteRatio }),
    ...(parsedConstraints.maxFlaggedThinRegionComponentCount === undefined ? {} : { maxFlaggedThinRegionComponentCount: parsedConstraints.maxFlaggedThinRegionComponentCount }),
    ...(parsedConstraints.maximumMissingUvSeamEdges === undefined ? {} : { maximumMissingUvSeamEdges: parsedConstraints.maximumMissingUvSeamEdges }),
    ...(parsedConstraints.maximumMissingMaterialBoundaryEdges === undefined ? {} : { maximumMissingMaterialBoundaryEdges: parsedConstraints.maximumMissingMaterialBoundaryEdges }),
    ...(parsedConstraints.maximumIntroducedDegeneracy === undefined ? {} : { maximumIntroducedDegeneracy: parsedConstraints.maximumIntroducedDegeneracy }),
    ...(parsedConstraints.maximumCollapsedRetainedProtectedEdges === undefined ? {} : { maximumCollapsedRetainedProtectedEdges: parsedConstraints.maximumCollapsedRetainedProtectedEdges }),
    ...(parsedConstraints.maximumNormalQuantizationAngularDeviationRadians === undefined
      ? {}
      : { maximumNormalQuantizationAngularDeviationRadians: parsedConstraints.maximumNormalQuantizationAngularDeviationRadians }),
    ...(parsedConstraints.maximumIntroducedUvDegenerateTriangles === undefined ? {} : { maximumIntroducedUvDegenerateTriangles: parsedConstraints.maximumIntroducedUvDegenerateTriangles }),
    ...(incompleteEvidenceAction === undefined ? {} : { incompleteEvidenceAction }),
  };
  const invalidity = findGatePolicyInvalidity(candidatePolicy);
  if (invalidity !== undefined) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy is invalid: ${invalidity}` };
  }
  return { kind: "PARSED", policy: candidatePolicy };
}

/**
 * CORR1 Blocker C: strict, closed-key parsing of the OPTIONAL nested
 * `preservation.validation` object -- the evidence-affecting
 * preservation EVALUATION policy. `referenceViews` and `gatePolicy` are
 * both REQUIRED whenever `validation` itself is present (an explicit,
 * even if empty/`{}`, policy -- never a hidden default); `thinPartPolicy`
 * stays optional (mirrors `evaluateGeometryCandidatePreservation`'s own
 * "undefined means thin-part evaluation was not requested").
 */
export function parseValidationPolicy(
  value: unknown,
  protectUvSeamsRequested: boolean,
  attributeQuantizationRequested: GeometryPreservationAttributeQuantizationRequested,
): ValidationPolicyParseOutcome {
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `preservation.validation must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpectedKeys = Object.keys(value).filter((key) => !ALLOWED_VALIDATION_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return { kind: "INVALID", reason: `preservation.validation carries unexpected key(s): ${unexpectedKeys.join(", ")}.` };
  }

  const { referenceViews, thinPartPolicy, gatePolicy } = value;
  if (referenceViews === undefined) {
    return { kind: "INVALID", reason: "preservation.validation.referenceViews is required and was not supplied." };
  }
  const referenceViewsOutcome = parseReferenceViews(referenceViews);
  if (referenceViewsOutcome.kind === "INVALID") {
    return referenceViewsOutcome;
  }

  let parsedThinPartPolicy: GeometryPreservationThinPartPolicy | undefined;
  if (thinPartPolicy !== undefined) {
    const thinPartPolicyOutcome = parseThinPartPolicy(thinPartPolicy);
    if (thinPartPolicyOutcome.kind === "INVALID") {
      return thinPartPolicyOutcome;
    }
    parsedThinPartPolicy = thinPartPolicyOutcome.policy;
  }

  if (gatePolicy === undefined) {
    return { kind: "INVALID", reason: "preservation.validation.gatePolicy is required and was not supplied (an explicit {} with no constraints is accepted -- there is no hidden default)." };
  }
  const gatePolicyOutcome = parseGatePolicy(gatePolicy);
  if (gatePolicyOutcome.kind === "INVALID") {
    return gatePolicyOutcome;
  }

  // CORR3 Blocker 5/§11/§12 (confirmed defect, now fixed): shape/range
  // validity (parseGatePolicy -> findGatePolicyInvalidity, above) is not
  // enough -- a gate policy can pass every per-field check and still
  // express a constraint that can never actually gather the evidence it
  // constrains. Reuses the EXACT SAME shared function
  // evaluateGeometryCandidatePreservation itself enforces at runtime
  // (geometry-preservation-evaluation.ts) -- never a second,
  // independently-maintained copy of this reasoning.
  const semanticInvalidity = findGatePolicySemanticInvalidity(
    gatePolicyOutcome.policy,
    referenceViewsOutcome.views.length,
    parsedThinPartPolicy !== undefined,
    protectUvSeamsRequested,
    attributeQuantizationRequested,
  );
  if (semanticInvalidity !== undefined) {
    return { kind: "INVALID", reason: `preservation.validation.gatePolicy is semantically invalid: ${semanticInvalidity}` };
  }

  return {
    kind: "PARSED",
    policy: {
      referenceViews: referenceViewsOutcome.views,
      ...(parsedThinPartPolicy === undefined ? {} : { thinPartPolicy: parsedThinPartPolicy }),
      gatePolicy: gatePolicyOutcome.policy,
    },
  };
}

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
 * CORR3 Blocker 1: format/version tag for
 * {@link computeTopologyIntermediateRecipeHash} -- a SEPARATE tag from
 * `RECIPE_HASH_FORMAT_TAG` (`"rsp4.recipeHash.v2"`, `recipe-identity.ts`)
 * because the material shape is deliberately narrower (see that
 * function's own doc comment), never because this is a new/parallel
 * IDENTITY MECHANISM -- it is computed with the exact same
 * `computeIdentityHash`/`createRecipeHash` primitives every other RSP-4
 * `RecipeHash` in this repository is built from (RSP-6F-A+B CORR3 §8
 * "no new hash family ... reuse existing machinery").
 */
export const TOPOLOGY_INTERMEDIATE_RECIPE_HASH_FORMAT_TAG = "rsp6f.topologyIntermediateRecipeHash.v1" as const;

/**
 * CORR3 Blocker 1 (confirmed defect, now fixed): before this fix,
 * `parseCandidateLadderTierIntent` computed this tier's own
 * `logicalOutputIdentity` from `resolvedRecipe.recipeHash` -- the
 * WHOLE-RECIPE hash, which already folds in every operation the resolved
 * recipe carries, including an enabled `QuantizeGeometryPositions`
 * operation when one is present. `parseGeometryPrecisionTierIntent`
 * (`geometry-precision-recipe.ts`) computes ITS OWN
 * `logicalOutputIdentity` from that SAME whole-recipe `recipeHash`. When
 * both parsers are fed the same `ResolvedRecipe` and the same
 * `toolchainIdentity` -- exactly the case a real combined ladder+
 * Geometry-Precision tier is parsed in -- `computeLogicalOutputIdentity`
 * is a pure function of {sourceGraphHash, contentSelectionIdentity,
 * recipeHash, toolchainIdentity}, so equal `recipeHash` + equal
 * `toolchainIdentity` produced BYTE-IDENTICAL `logicalOutputIdentity`
 * values for the Stage-30 topology INTERMEDIATE and the Stage-40 FINAL
 * candidate -- an intermediate falsely carrying final-output semantics
 * (RSP-6F-A+B CORR3 Blocker 1).
 *
 * This function derives a narrower, TOPOLOGY-OPERATION-SCOPED
 * `RecipeHash` INPUT for `computeLogicalOutputIdentity` to consume
 * instead, whenever Stage 40 materially exists for this same resolved
 * recipe (see `stage40MateriallyExists` at this function's only call
 * site below) -- reusing the EXISTING `computeIdentityHash` primitive
 * (the same one `computeRecipeHash`/`computeToolchainIdentity`/
 * `computeLogicalOutputIdentity` themselves are built from,
 * `@retrostage-prep/translation-core`) and `createRecipeHash` (the same
 * PURE structural brand constructor `computeRecipeHash` itself calls to
 * wrap its own digest, `@retrostage-prep/contracts`) -- never a new hash
 * family, never a suffix/salt/UUID/timestamp appended to an already-
 * computed identity (RSP-6F-A+B CORR3 §10 "DO NOT SIMPLY RANDOMIZE OR
 * SALT THE IDENTITY").
 *
 * Material is deliberately narrower than `computeRecipeHash`'s own
 * whole-recipe material (RSP-4 task S11): only `sourceGraphHash`,
 * `contentSelectionIdentity`, and THIS ONE topology operation's own
 * `{operationType, enabled, parameters, semanticClass}` -- mirroring
 * `computeRecipeHash`'s own per-operation material shape exactly, scoped
 * down to a single operation (RSP-6F-A+B CORR3 §8: "Source 17 already
 * permits/anticipates: resolved recipe/operation identity + algorithm/
 * version identity + operation parameters for derived/intermediate
 * identity material"). Deliberately EXCLUDES every other operation in
 * `resolvedRecipe.operations` -- including the `QuantizeGeometryPositions`
 * operation that triggered this narrower computation in the first place
 * -- so that changing ONLY that operation's own parameters (e.g. its
 * `position.step`) never changes this topology intermediate's own
 * identity (CORR3 required test ID5: "topology intermediate identity
 * should remain semantically appropriate for the unchanged topology
 * operation"). Also deliberately excludes `operationId` (a record-ID,
 * never semantic content -- same exclusion `computeRecipeHash` itself
 * documents) and `schemaVersion`/`profileComposition` (not available
 * from a `ResolvedRecipe` alone, and not topology-operation-scoped
 * content in the first place).
 *
 * `toolchainIdentity` is deliberately NOT folded into this material --
 * exactly like `computeRecipeHash` itself never folds it in either --
 * because `computeLogicalOutputIdentity` (this function's only caller,
 * one layer up) already adds `toolchainIdentity` as its own, separate,
 * top-level material field.
 */
function computeTopologyIntermediateRecipeHash(
  resolvedRecipe: ResolvedRecipe,
  topologyOperation: ResolvedRecipeOperation,
  assetSafeCleanupOperation?: ResolvedRecipeOperation,
): RecipeHash {
  const material: JsonValue = {
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    contentSelectionIdentity: resolvedRecipe.contentSelectionIdentity,
    operation: {
      operationType: topologyOperation.operationType,
      enabled: topologyOperation.enabled,
      parameters: topologyOperation.parameters,
      semanticClass: topologyOperation.semanticClass,
    },
    // RSP-6G-B1: the Stage-30 topology intermediate is DOWNSTREAM of
    // asset-safe cleanup (cleanup runs first, on the derived Document),
    // so a recipe that requests it must not share this intermediate's
    // identity with the same recipe minus cleanup. Folded in ONLY when
    // present, so every legacy recipe keeps a byte-identical material
    // shape (and therefore a byte-identical identity).
    ...(assetSafeCleanupOperation === undefined ? {} : { assetSafeCleanup: assetSafeCleanupOperationIdentityMaterial(assetSafeCleanupOperation) }),
  };
  return createRecipeHash(computeIdentityHash(TOPOLOGY_INTERMEDIATE_RECIPE_HASH_FORMAT_TAG, material));
}

/**
 * Parses one ladder tier's intent out of `input.resolvedRecipe`'s own
 * `SimplifyMesh` operation. See this module's own doc comment for the
 * full reasoning; see RSP-6D §21 for the exact validation matrix this
 * implements.
 */
export function parseCandidateLadderTierIntent(input: ParseCandidateLadderTierIntentInput): CandidateLadderTierParseOutcome {
  const { resolvedRecipe, toolchainIdentity, geometryAnalysisIdentity, toolchainManifest } = input;

  // CORR3 Blocker 4/8 (confirmed defect, now fixed): prove toolchainIdentity
  // was ACTUALLY computed from toolchainManifest -- reusing the EXISTING
  // computeToolchainIdentity (@retrostage-prep/processing-ir), never a
  // second hash/identity mechanism. Checked unconditionally (not only for
  // preservation-requesting tiers) -- an unproven toolchainIdentity would
  // otherwise corrupt computeLogicalOutputIdentity for ANY resolved
  // recipe, preservation-aware or not.
  const expectedToolchainIdentity = computeToolchainIdentity(toolchainManifest);
  if (expectedToolchainIdentity !== toolchainIdentity) {
    return {
      kind: "TOOLCHAIN_IDENTITY_MISMATCH",
      reason:
        `the supplied toolchainIdentity does not match computeToolchainIdentity(toolchainManifest) for the supplied toolchainManifest -- ` +
        `toolchainIdentity was not proven to have been computed from this manifest (RSP-6E CORR3 Blocker 4). A capability manifest that ` +
        `genuinely admits every required RSP-6E implementation is not sufficient on its own if the opaque toolchainIdentity paired with it ` +
        `is stale or was computed from a different manifest.`,
    };
  }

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

  const { ladderTier, targetTriangleCount, targetError, preservation } = parameters;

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

  // RSP-6E §8/§9: preservation is entirely OPTIONAL -- absence means
  // "legacy / preservation evaluation not requested", never a hidden
  // default (RSP-6E §8 "existing pre-RSP-6E recipes ... must remain valid
  // and behavior-compatible").
  //
  // CORR1 Blocker C: `preservation`, when present, now nests
  // `simplification` (required) and `validation` (optional) -- see
  // `ALLOWED_PRESERVATION_KEYS`'s own doc comment.
  let preservationIntent: GeometrySimplificationPreservationIntent | undefined;
  let preservationValidationPolicy: GeometryCandidateLadderPreservationValidationPolicy | undefined;
  if (preservation !== undefined) {
    if (!isPlainRecord(preservation)) {
      return { kind: "INVALID_PARAMETERS", reason: `preservation must be a plain object; got ${JSON.stringify(preservation)}.` };
    }
    const preservationUnexpectedKeys = Object.keys(preservation).filter((key) => !ALLOWED_PRESERVATION_KEYS.has(key));
    if (preservationUnexpectedKeys.length > 0) {
      return { kind: "INVALID_PARAMETERS", reason: `preservation carries unexpected key(s): ${preservationUnexpectedKeys.join(", ")} (CORR1 Blocker C: preservation now nests "simplification"/"validation").` };
    }
    const { simplification: simplificationPreservation, validation } = preservation;
    if (simplificationPreservation === undefined) {
      return { kind: "INVALID_PARAMETERS", reason: "preservation.simplification is required whenever preservation is supplied and was not present." };
    }
    const preservationOutcome = parseSimplificationPreservationIntent(simplificationPreservation);
    if (preservationOutcome.kind === "INVALID") {
      return { kind: "INVALID_PARAMETERS", reason: preservationOutcome.reason };
    }
    preservationIntent = preservationOutcome.intent;

    if (validation !== undefined) {
      const validationOutcome = parseValidationPolicy(validation, preservationIntent.protectUvSeams, findRequestedAttributeQuantizationKinds(resolvedRecipe));
      if (validationOutcome.kind === "INVALID") {
        return { kind: "INVALID_PARAMETERS", reason: validationOutcome.reason };
      }
      preservationValidationPolicy = validationOutcome.policy;
    }
  }

  // CORR2 Blocker 7 (confirmed defect, now fixed): a preservation-aware
  // tier's admitted toolchain must genuinely include the RSP-6E
  // implementations this milestone actually runs -- checked here, at
  // trusted-layer parse time, BEFORE `logicalOutputIdentity` (which folds
  // in `toolchainIdentity`) is ever computed or used downstream. Uses the
  // EXISTING capability/toolchain system (`CapabilityManifest`) directly
  // -- no second hash, no new identity mechanism.
  if (preservationIntent !== undefined) {
    const meshSimplificationCapability = toolchainManifest.capabilities.get(SIMPLIFY_MESH_CAPABILITY);
    if (meshSimplificationCapability === undefined || meshSimplificationCapability.implementationVersion !== STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION) {
      return {
        kind: "MISSING_REQUIRED_CAPABILITY",
        reason:
          `resolvedRecipe "${resolvedRecipe.recipeId}"'s ladder tier requests RSP-6E preservation-aware simplification, but the supplied toolchainManifest.capabilities does not admit a "${SIMPLIFY_MESH_CAPABILITY}" ` +
          `capability with implementationVersion "${STATIC_GEOMETRY_CANDIDATE_PRESERVATION_SIMPLIFIER_IMPLEMENTATION_VERSION}" (the real preservation-aware meshoptimizer adapter) -- ` +
          (meshSimplificationCapability === undefined
            ? `no "${SIMPLIFY_MESH_CAPABILITY}" capability is admitted at all.`
            : `the admitted capability's implementationVersion is ${JSON.stringify(meshSimplificationCapability.implementationVersion)}.`),
      };
    }
  }
  if (preservationValidationPolicy !== undefined) {
    const preservationEvaluationCapability = toolchainManifest.capabilities.get(GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY);
    if (preservationEvaluationCapability === undefined || preservationEvaluationCapability.implementationVersion !== RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION) {
      return {
        kind: "MISSING_REQUIRED_CAPABILITY",
        reason:
          `resolvedRecipe "${resolvedRecipe.recipeId}"'s ladder tier requests RSP-6E preservation evaluation, but the supplied toolchainManifest.capabilities does not admit a "${GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY}" ` +
          `capability with implementationVersion "${RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION}" -- ` +
          (preservationEvaluationCapability === undefined
            ? `no "${GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY}" capability is admitted at all.`
            : `the admitted capability's implementationVersion is ${JSON.stringify(preservationEvaluationCapability.implementationVersion)}.`),
      };
    }
  }

  // RSP-6G-B1: an enabled `AssetSafeCleanup` operation on this tier's
  // resolved recipe is inspected/validated here (the SAME trusted parse
  // boundary that already sees every other recipe operation) -- fails
  // closed, reusing this outcome union's EXISTING kinds, on any defect;
  // `ABSENT` leaves every legacy code path below byte-for-byte unchanged.
  const assetSafeCleanupInspection = inspectAssetSafeCleanupRecipe({ resolvedRecipe, toolchainManifest });
  if (assetSafeCleanupInspection.kind === "INVALID") {
    return { kind: assetSafeCleanupInspection.innerKind, reason: assetSafeCleanupInspection.reason };
  }
  const assetSafeCleanupOperation = assetSafeCleanupInspection.kind === "REQUESTED" ? assetSafeCleanupInspection.operation : undefined;

  // RSP-6G-B CORR1 Blocker 2: the worker's FIXED Stage-30 order is cleanup
  // -> simplify. The planner orders same-stage operations by AUTHORED
  // order only, so a recipe authoring simplify before cleanup would yield a
  // resolved plan that disagrees with what runs: fail closed (never
  // reorder) BEFORE any worker is dispatched. Absent cleanup (every legacy
  // recipe), the rule cannot bind.
  const stage30OrderViolation = findBOperationOrderViolation(resolvedRecipe, STAGE_30_CLEANUP_BEFORE_SIMPLIFY_RULE);
  if (stage30OrderViolation !== undefined) {
    return { kind: INVALID_OPERATION_ORDER, reason: stage30OrderViolation };
  }

  // CORR3 Blocker 1 (confirmed defect, now fixed): whether Stage 40
  // materially exists for this SAME resolved recipe -- i.e. it ALSO
  // carries an enabled QuantizeGeometryPositions operation, alongside
  // the enabled SimplifyMesh operation already located above as
  // `operation`. Checked here, unconditionally, independent of whether
  // this specific caller happens to also be requesting Stage 40
  // execution for this tier -- the invariant this closes is about what
  // the RESOLVED RECIPE itself represents, not about a caller's
  // execution choice (RSP-6F-A+B CORR3 §9 "This must be true even during
  // the same job").
  // RSP-6G-B2: an enabled QuantizeGeometryAttributes operation is ALSO
  // Stage-40 material -- a legacy recipe (neither operation) is
  // unaffected, and a recipe carrying only QuantizeGeometryPositions
  // computes exactly what it computed before this slice.
  const stage40MateriallyExists = resolvedRecipe.operations.some(
    (candidateOperation) =>
      (candidateOperation.operationType === QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE || candidateOperation.operationType === QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE) &&
      candidateOperation.enabled,
  );
  // RSP-6D §8.B steps 5-7 / CORR3 Blocker 1: reuse the EXISTING
  // ResolvedRecipe.recipeHash (legacy, topology-only case) or the
  // narrower, topology-operation-scoped identity input (see
  // `computeTopologyIntermediateRecipeHash`'s own doc comment, when
  // Stage 40 materially exists) and the caller's own already-computed
  // ToolchainIdentity; compute this tier's real LogicalOutputIdentity
  // with the existing, unmodified RSP-4 computeLogicalOutputIdentity() --
  // no new identity mechanism (RSP-6D §6, RSP-6F-A+B CORR3 §8).
  const identityRecipeHash = stage40MateriallyExists ? computeTopologyIntermediateRecipeHash(resolvedRecipe, operation, assetSafeCleanupOperation) : resolvedRecipe.recipeHash;
  const logicalOutputIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    contentSelectionIdentity: resolvedRecipe.contentSelectionIdentity,
    recipeHash: identityRecipeHash,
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
  const frozenSimplification = snapshotFrozenSimplification({
    targetTriangleCount,
    targetError,
    ...(preservationIntent === undefined ? {} : { preservation: preservationIntent }),
  });
  const tierIntent: CandidateLadderTierIntent = Object.freeze({
    tier: ladderTier,
    geometryAnalysisIdentity: frozenGeometryAnalysisIdentity,
    // CORR3 Blocker 1: this FIELD stays the real, whole-recipe
    // resolvedRecipe.recipeHash, completely unchanged -- its job is
    // proving "this ladder intent and a paired Geometry Precision intent
    // were parsed from the exact same resolved recipe"
    // (geometry-candidate-ladder-job.ts's own
    // findGeometryPrecisionRecipeBindingMismatch/
    // findGeometryPrecisionTierIntentMismatch), which still requires
    // whole-recipe equality. Only `logicalOutputIdentity` above -- the
    // value that names what THIS stage's own output logically is --
    // changes when Stage 40 materially exists.
    recipeHash: resolvedRecipe.recipeHash,
    logicalOutputIdentity,
    // CORR3 Blocker 1: the same toolchainIdentity used to compute
    // logicalOutputIdentity above, carried forward on the returned
    // intent so a caller can cross-check it against a separately-parsed
    // GeometryPrecisionTierIntent without relying on logicalOutputIdentity
    // equality (see CandidateLadderTierIntent.toolchainIdentity's own
    // doc comment).
    toolchainIdentity,
    simplification: frozenSimplification,
    ...(preservationValidationPolicy === undefined
      ? {}
      : { preservationValidation: snapshotFrozenPreservationValidationPolicy(preservationValidationPolicy) }),
    // RSP-6G-B1: recipe-derived, structurally-carried proof that this
    // tier's recipe requested cleanup (absent for every legacy tier).
    ...(assetSafeCleanupOperation === undefined ? {} : { assetSafeCleanupRequested: true as const }),
  });
  return { kind: "PARSED", tierIntent };
}
