/**
 * RSP-6G-C (DI-1): the trusted intake-layer parser for the PRECISION-ONLY /
 * NO-TOPOLOGY-REDUCTION tier shape.
 *
 * WHY A SEPARATE SHAPE. A legacy ladder tier is exactly one enabled
 * `SimplifyMesh` operation (the tier's topology target) plus optional
 * Stage-40 operations, and "exactly one enabled SimplifyMesh" stays true for
 * every real simplification tier. A tier that needs NO topology reduction
 * (for example, a prepared primitive already at or below the resolved target,
 * DF-1 `NO_REDUCTION_NEEDED`) but still wants a meaningful precision
 * reduction (position and/or attribute quantization) must be representable
 * WITHOUT a fake simplification: no invented `targetTriangleCount`, no
 * "prepared - 1" micro-reduction, no relaxed `SimplifyMesh` rule. This shape
 * is that representation:
 *
 * - NO enabled `SimplifyMesh` operation (an enabled one is rejected);
 * - exactly one enabled `QuantizeGeometryPositions` operation (position policy
 *   `NONE` is legitimate when the meaningful work is attribute quantization),
 *   optionally one `QuantizeGeometryAttributes` operation, in the existing
 *   valid B order (positions before attributes, `INVALID_OPERATION_ORDER`);
 * - at least one MEANINGFUL Stage-40 precision request (position `QUANTIZE`
 *   and/or an attribute policy that quantizes something) -- a precision-only
 *   tier that changes nothing is not a tier;
 * - a `preservation` anchor on the position operation carrying the tier's
 *   evidence intent (`evidence.protectUvSeams`) and its `validation` policy.
 *   There is no `SimplifyMesh` operation to carry them, so the position
 *   operation (always present in this shape) is the anchor; the recipe schema
 *   is untouched (the anchor lives inside the existing generic
 *   `RecipeOperation.parameters`), and the legacy Stage-40 parser still rejects
 *   a `preservation` key exactly as before;
 * - a FULL-COVERAGE gate policy: every required gate dimension configured
 *   (`findMissingRequiredGateCoverageKinds`) and a fail-closed
 *   `incompleteEvidenceAction`. This is stricter than the legacy shape (whose
 *   policy may be partial) on purpose: the shape is new, so it is constructed
 *   under the full-coverage rule from its first day.
 *
 * IDENTITY. No new identity mechanism. The recipe's `RecipeHash` already folds
 * in every operation's `parameters` (including the anchor), so changing the
 * anchor, the position policy or the attribute policy changes `RecipeHash` and
 * therefore `LogicalOutputIdentity`; this shape's output identity is the
 * whole-recipe `computeLogicalOutputIdentity` -- exactly the Stage-40 final
 * identity a legacy Stage-40 tier carries. `RECIPE_HASH_FORMAT_TAG` is
 * unchanged, and no legacy recipe's `RecipeHash` moves. The shape version below
 * is evidence for reports and tests; it is never hashed.
 *
 * TRUST. A {@link PrecisionOnlyTierIntent} can only be produced by
 * {@link parsePrecisionOnlyTierIntent}; object identity is registered in a
 * module-private `WeakSet` (the same pattern as
 * `geometry-precision-recipe.ts`'s recipe binding), so the job layer can prove
 * a tier intent came from the trusted parser and was not hand-built.
 */
import {
  findMissingRequiredGateCoverageKinds,
  GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY,
  isFullCoverageIncompleteEvidenceAction,
  RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION,
  snapshotFrozenPreservationValidationPolicy,
  type GeometryCandidateLadderPreservationValidationPolicy,
  type GeometryPreservationGateCoverageKind,
  type GeometrySimplificationPreservationIntent,
} from "@retrostage-prep/geometry";

import { inspectAssetSafeCleanupRecipe } from "./asset-safe-cleanup-recipe.ts";
import { findRequestedAttributeQuantizationKinds } from "./geometry-attribute-recipe.ts";
import { parseValidationPolicy } from "./geometry-candidate-ladder-recipe.ts";
import { SIMPLIFY_MESH_OPERATION_TYPE } from "./geometry-candidate-operation-definition.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";
import {
  parseGeometryPrecisionTierIntent,
  PRECISION_ONLY_PRESERVATION_ANCHOR_KEY,
  type GeometryPrecisionTierIntent,
  type GeometryPrecisionTierParseOutcome,
  type ParseGeometryPrecisionTierIntentInput,
} from "./geometry-precision-recipe.ts";

/** Evidence-only version of the precision-only tier shape (never hashed, never part of any identity). */
export const GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION = "rsp6g.precisionOnlyTier.v1" as const;

/** The closed key set of the `preservation` anchor on the position operation. */
const ALLOWED_ANCHOR_KEYS: ReadonlySet<string> = new Set(["evidence", "validation"]);
/** The closed key set of `preservation.evidence`. */
const ALLOWED_ANCHOR_EVIDENCE_KEYS: ReadonlySet<string> = new Set(["protectUvSeams"]);

export interface PrecisionOnlyTierIntent {
  readonly shapeVersion: typeof GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION;
  /** The Stage-40 tier intent (identities, toolchain identity, precision intent, position policy, optional attribute policy) -- the SAME value a legacy Stage-40 tier carries, parsed by the SAME parser. */
  readonly precisionTierIntent: GeometryPrecisionTierIntent;
  /**
   * The preservation evidence intent the evaluator consumes, DERIVED from the
   * closed anchor -- `BASELINE`, no attribute weights, fallback `NONE`,
   * `protectPrimitiveBorders: false` -- never authored, never a default an
   * author could tune (there is no simplification for any of those to govern).
   * Only `protectUvSeams` varies, and it comes from the recipe.
   */
  readonly preservationIntent: GeometrySimplificationPreservationIntent;
  readonly preservationValidation: GeometryCandidateLadderPreservationValidationPolicy;
  /**
   * Recipe-derived proof that this tier's recipe requested B1 asset-safe
   * cleanup (an enabled `AssetSafeCleanup` operation, validated by the same
   * inspection a legacy tier uses). Absent for a recipe that did not. The
   * cleanup operation needs no extra identity material here: the tier's
   * output identity is the whole-recipe hash, which already covers it.
   */
  readonly assetSafeCleanupRequested?: true;
}

export type PrecisionOnlyTierParseOutcome =
  | { readonly kind: "PARSED"; readonly tierIntent: PrecisionOnlyTierIntent }
  /** An enabled `SimplifyMesh` operation is present: this is not a precision-only tier (and is never silently treated as one). */
  | { readonly kind: "SIMPLIFY_MESH_PRESENT"; readonly reason: string }
  /** Position policy `NONE` and no attribute policy that quantizes anything: nothing meaningful is requested. */
  | { readonly kind: "NO_MEANINGFUL_PRECISION_OPERATION"; readonly reason: string }
  /** The gate policy does not configure every required dimension (or its incomplete-evidence action is not fail-closed). */
  | { readonly kind: "GATE_COVERAGE_INCOMPLETE"; readonly reason: string; readonly missingKinds: readonly GeometryPreservationGateCoverageKind[] }
  | Exclude<GeometryPrecisionTierParseOutcome, { readonly kind: "PARSED" }>;

export type ParsePrecisionOnlyTierIntentInput = Omit<ParseGeometryPrecisionTierIntentInput, "allowPrecisionOnlyPreservationAnchor">;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const trustedPrecisionOnlyTierIntents = new WeakSet<object>();

/** True iff `value` is the exact object identity of a tier intent {@link parsePrecisionOnlyTierIntent} minted. A structurally identical copy is never trusted. */
export function isTrustedPrecisionOnlyTierIntent(value: PrecisionOnlyTierIntent | undefined): boolean {
  return value !== undefined && trustedPrecisionOnlyTierIntents.has(value);
}

function invalidParameters(reason: string): PrecisionOnlyTierParseOutcome {
  return { kind: "INVALID_PARAMETERS", reason };
}

/**
 * Parses one resolved recipe into a precision-only tier intent, or returns the
 * first applicable named refusal. Check order (fixed, so the refusal for a
 * given recipe is deterministic): enabled `SimplifyMesh`; everything the
 * Stage-40 parser itself checks (toolchain identity, source/selection
 * identity, single enabled position operation, semantic class, parameters,
 * capabilities, B order); the anchor; meaningful precision; the evaluator
 * capability; the validation policy; full gate coverage.
 */
export function parsePrecisionOnlyTierIntent(input: ParsePrecisionOnlyTierIntentInput): PrecisionOnlyTierParseOutcome {
  const { resolvedRecipe, toolchainManifest } = input;

  if (resolvedRecipe.operations.some((operation) => operation.operationType === SIMPLIFY_MESH_OPERATION_TYPE && operation.enabled)) {
    return {
      kind: "SIMPLIFY_MESH_PRESENT",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" has an enabled "${SIMPLIFY_MESH_OPERATION_TYPE}" operation; a precision-only tier requires none (a recipe that simplifies is a simplification tier).`,
    };
  }

  const precisionOutcome = parseGeometryPrecisionTierIntent({ ...input, allowPrecisionOnlyPreservationAnchor: true });
  if (precisionOutcome.kind !== "PARSED") {
    return precisionOutcome;
  }
  const precisionTierIntent = precisionOutcome.tierIntent;

  const positionOperation = resolvedRecipe.operations.find((operation) => operation.operationType === QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE && operation.enabled);
  if (positionOperation === undefined || !isPlainRecord(positionOperation.parameters)) {
    // The Stage-40 parser already proved exactly one enabled position
    // operation with plain-record parameters; this is an invariant guard.
    throw new Error("parsePrecisionOnlyTierIntent: internal invariant violation -- the Stage-40 parser accepted the recipe but no enabled position operation with plain parameters was found.");
  }

  // --- the anchor -------------------------------------------------------
  const anchor = positionOperation.parameters[PRECISION_ONLY_PRESERVATION_ANCHOR_KEY];
  if (anchor === undefined) {
    return invalidParameters(
      `"${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}".parameters.${PRECISION_ONLY_PRESERVATION_ANCHOR_KEY} is required for a precision-only tier (it carries the tier's evidence intent and validation policy) and was not supplied.`,
    );
  }
  if (!isPlainRecord(anchor)) {
    return invalidParameters(`preservation must be a plain object; got ${JSON.stringify(anchor)}.`);
  }
  const unexpectedAnchorKeys = Object.keys(anchor).filter((key) => !ALLOWED_ANCHOR_KEYS.has(key));
  if (unexpectedAnchorKeys.length > 0) {
    return invalidParameters(`preservation carries unexpected key(s): ${unexpectedAnchorKeys.join(", ")} (a precision-only tier accepts only "evidence" and "validation").`);
  }
  const { evidence, validation } = anchor;
  if (!isPlainRecord(evidence)) {
    return invalidParameters(`preservation.evidence is required and must be a plain object; got ${JSON.stringify(evidence)}.`);
  }
  const unexpectedEvidenceKeys = Object.keys(evidence).filter((key) => !ALLOWED_ANCHOR_EVIDENCE_KEYS.has(key));
  if (unexpectedEvidenceKeys.length > 0) {
    return invalidParameters(`preservation.evidence carries unexpected key(s): ${unexpectedEvidenceKeys.join(", ")} (a precision-only tier accepts only "protectUvSeams").`);
  }
  const { protectUvSeams } = evidence;
  if (typeof protectUvSeams !== "boolean") {
    return invalidParameters(`preservation.evidence.protectUvSeams must be a boolean; got ${JSON.stringify(protectUvSeams)}.`);
  }
  if (validation === undefined) {
    return invalidParameters("preservation.validation is required for a precision-only tier (an ungated precision reduction is never representable) and was not supplied.");
  }

  // --- meaningful precision ---------------------------------------------
  const attributePolicy = precisionTierIntent.attributePolicy;
  const attributesQuantize = attributePolicy !== undefined && (attributePolicy.normal.kind === "QUANTIZE" || attributePolicy.texcoord.kind === "QUANTIZE");
  if (precisionTierIntent.positionPolicy.kind === "NONE" && !attributesQuantize) {
    return {
      kind: "NO_MEANINGFUL_PRECISION_OPERATION",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" requests position.policy "NONE" and no attribute quantization: a precision-only tier must request at least one meaningful Stage-40 precision operation.`,
    };
  }

  // --- the evaluator capability (validation is required in this shape) ---
  const evaluatorCapability = toolchainManifest.capabilities.get(GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY);
  if (evaluatorCapability === undefined || evaluatorCapability.implementationVersion !== RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION) {
    return {
      kind: "MISSING_REQUIRED_CAPABILITY",
      reason:
        `resolvedRecipe "${resolvedRecipe.recipeId}"'s precision-only tier requires the supplied toolchainManifest.capabilities to admit a "${GEOMETRY_PRESERVATION_EVALUATION_CAPABILITY}" ` +
        `capability with implementationVersion "${RSP6E_PRESERVATION_EVALUATOR_IMPLEMENTATION_VERSION}" -- ` +
        (evaluatorCapability === undefined ? "no such capability is admitted at all." : `the admitted capability's implementationVersion is ${JSON.stringify(evaluatorCapability.implementationVersion)}.`),
    };
  }

  // --- optional B1 cleanup (the SAME inspection a legacy tier uses) --------
  const cleanupInspection = inspectAssetSafeCleanupRecipe({ resolvedRecipe, toolchainManifest });
  if (cleanupInspection.kind === "INVALID") {
    return { kind: cleanupInspection.innerKind, reason: cleanupInspection.reason };
  }

  // --- the validation policy (the SAME parser a legacy tier uses) ---------
  const requestedAttributeKinds = findRequestedAttributeQuantizationKinds(resolvedRecipe);
  const validationOutcome = parseValidationPolicy(validation, protectUvSeams, requestedAttributeKinds);
  if (validationOutcome.kind === "INVALID") {
    return invalidParameters(validationOutcome.reason);
  }

  // --- full gate coverage -------------------------------------------------
  const gatePolicy = validationOutcome.policy.gatePolicy;
  const missingKinds = findMissingRequiredGateCoverageKinds(gatePolicy, { attributeQuantizationRequested: requestedAttributeKinds });
  if (missingKinds.length > 0) {
    return {
      kind: "GATE_COVERAGE_INCOMPLETE",
      reason: `a precision-only tier requires a full-coverage gate policy; these required dimensions are not configured: ${missingKinds.join(", ")}.`,
      missingKinds,
    };
  }
  if (!isFullCoverageIncompleteEvidenceAction(gatePolicy.incompleteEvidenceAction)) {
    return {
      kind: "GATE_COVERAGE_INCOMPLETE",
      reason: `a precision-only tier requires gatePolicy.incompleteEvidenceAction to be a fail-closed action (REVIEW_REQUIRED, UNSAFE_TO_AUTO_TRANSLATE or BLOCKED); got ${JSON.stringify(gatePolicy.incompleteEvidenceAction)} (IGNORE/WARN/absent would let an unmeasured required dimension read as a pass).`,
      missingKinds: [],
    };
  }

  const preservationIntent: GeometrySimplificationPreservationIntent = Object.freeze({
    mode: "BASELINE",
    protectPrimitiveBorders: false,
    protectUvSeams,
    attributeWeights: Object.freeze([]),
    fallback: "NONE",
  });
  const tierIntent: PrecisionOnlyTierIntent = Object.freeze({
    shapeVersion: GEOMETRY_PRECISION_ONLY_TIER_SHAPE_VERSION,
    precisionTierIntent,
    preservationIntent,
    preservationValidation: snapshotFrozenPreservationValidationPolicy(validationOutcome.policy),
    ...(cleanupInspection.kind === "REQUESTED" ? { assetSafeCleanupRequested: true as const } : {}),
  });
  trustedPrecisionOnlyTierIntents.add(tierIntent);
  return { kind: "PARSED", tierIntent };
}
