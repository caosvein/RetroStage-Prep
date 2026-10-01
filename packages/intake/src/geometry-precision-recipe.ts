/**
 * RSP-6F-B §15-18/§53/§54: the trusted intake/orchestration-layer parser
 * that turns one real, already-resolved `ResolvedRecipe` (carrying
 * exactly one enabled `QuantizeGeometryPositions` operation) into an
 * immutable {@link GeometryPrecisionTierIntent} -- mirrors
 * `geometry-candidate-ladder-recipe.ts`'s own `parseCandidateLadderTierIntent`
 * shape and discipline exactly (this is the SAME "trusted recipe parser"
 * pattern, extended to a second, independent operation): locate the one
 * enabled operation of the target type, verify semanticClass, strictly
 * validate parameters against a closed key-set, cross-check identity
 * evidence, re-derive and verify ToolchainIdentity, verify required
 * capabilities at exact versions, then compute LogicalOutputIdentity
 * through the EXISTING, unmodified RSP-4 exit equation -- no new identity
 * mechanism anywhere in this module (§13).
 *
 * DOES NOT EDIT THE CANONICAL RECIPE SCHEMA: `geometryPrecisionIntent`/
 * `position` live inside the EXISTING, generic
 * `RecipeOperation.parameters: JsonValue` field the real
 * `QuantizeGeometryPositions` operation already carries -- the exact same
 * mechanism that makes "changing only `geometryPrecisionIntent` or only
 * the position step changes `RecipeHash`" (§54) a direct, automatic
 * consequence of the EXISTING `recipe-identity.ts` `operationsMaterial`
 * hashing (`operationType`, `enabled`, `parameters`, `semanticClass`).
 *
 * BASIS ORIGIN IS DELIBERATELY NOT PARSED HERE (§19-26): this parser
 * reads ONLY the recipe-authored, semantic STEP value -- the mesh-shared
 * ORIGIN is a glTF-layer, source-geometry-derived fact resolved separately
 * by `geometry-precision-adapter.ts`'s `resolveMeshSharedPositionQuantizationOrigin`,
 * from a real `Mesh`'s primitives this parser has no access to (a
 * `ResolvedRecipe` carries no mesh/primitive data at all). The caller
 * (`geometry-candidate-worker.ts`) combines this parser's own parsed
 * `positionPolicy.step` with the adapter's own resolved origin into the
 * final `PositionQuantizationBasis` passed to
 * `createGeometryPrecisionCandidate`. Deliberately NOT hashing the origin
 * into `RecipeHash` either: the origin is a DERIVED geometric fact of the
 * source content (already covered by `sourceGraphHash`) plus the
 * basis-resolution ALGORITHM version (covered by `ToolchainIdentity` via
 * {@link GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY} below), never an
 * independently-authored recipe value -- mirrors how RSP-6C's own
 * candidate INDICES are never separately hashed either (they are a
 * deterministic function of source + toolchain + recipe intent already
 * captured elsewhere).
 *
 * NO IMPLICIT INTENT<->POLICY COUPLING (§16): `geometryPrecisionIntent`
 * and `position` (the resolved execution policy) are parsed and validated
 * completely independently -- `"PRECISION_HIGH"` never implies
 * `position.policy === "NONE"`, and no ladder-tier intent
 * (Conservative/Balanced/Aggressive) is ever read or coupled to either.
 * Both axes remain fully representable in every combination (§16
 * "Conservative+Coarse, Conservative+High, Aggressive+High,
 * Aggressive+Coarse must all be representable" -- trivially true here,
 * since this parser never even looks at the ladder-tier operation at
 * all).
 */
import { computeLogicalOutputIdentity, computeToolchainIdentity, type ToolchainManifest } from "@retrostage-prep/processing-ir";
import type { OperationSemanticClass, RecipeHash, ToolchainIdentity, LogicalOutputIdentity } from "@retrostage-prep/contracts";
import type { ResolvedRecipe } from "@retrostage-prep/translation-core";
import {
  GEOMETRY_POSITION_QUANTIZATION_CAPABILITY,
  isGeometryPrecisionIntent,
  RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION,
  snapshotFrozenGeometryAnalysisIdentity,
  type GeometryAnalysisIdentity,
  type GeometryPrecisionIntent,
} from "@retrostage-prep/geometry";

import { inspectGeometryAttributeRecipe, type GeometryAttributeRecipePolicy } from "./geometry-attribute-recipe.ts";
import { findBOperationOrderViolation, INVALID_OPERATION_ORDER, STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE } from "./geometry-b-operation-order.ts";
import { QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";
import { GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY, GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION } from "./geometry-precision-adapter.ts";
import { QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE } from "./geometry-precision-operation-definition.ts";

/** §16: the fully-resolved, execution-ready POSITION policy this parser produces -- deliberately mirrors RSP-6F-A's own `ResolvedPositionQuantizationPolicy` `"kind"` discriminant, but carries only a `step` (never an `origin` -- see this module's own doc comment, "BASIS ORIGIN IS DELIBERATELY NOT PARSED HERE"). */
export type GeometryPrecisionRecipePositionPolicy = { readonly kind: "NONE" } | { readonly kind: "QUANTIZE"; readonly step: number };

/**
 * §10/§53: the immutable, parsed Stage-40 tier intent -- mirrors
 * `CandidateLadderTierIntent`'s own evidence-object shape. Lives in
 * `packages/intake` (not `@retrostage-prep/geometry`) because, unlike
 * `CandidateLadderTierIntent` (a genuine input to a packages/geometry
 * assembly function), this value is consumed only by
 * `geometry-candidate-worker.ts` -- itself an intake-layer module -- which
 * combines it with the adapter's own resolved basis origin before ever
 * calling into `@retrostage-prep/geometry`.
 */
export interface GeometryPrecisionTierIntent {
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  readonly recipeHash: RecipeHash;
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /**
   * CORR3 Blocker 1/4: this tier's OWN already-computed `ToolchainIdentity`
   * -- the SAME value used to produce `logicalOutputIdentity` above.
   * Reused/passthrough only, never recomputed here. Mirrors
   * `CandidateLadderTierIntent.toolchainIdentity`'s own doc comment --
   * lets a caller prove, via direct equality, that a ladder tier intent
   * and this Geometry Precision tier intent were computed against the
   * same admitted toolchain, independent of whether their two
   * `logicalOutputIdentity` values happen to be equal (after CORR3 they
   * legitimately are not, whenever Stage 40 materially exists).
   */
  readonly toolchainIdentity: ToolchainIdentity;
  readonly geometryPrecisionIntent: GeometryPrecisionIntent;
  readonly positionPolicy: GeometryPrecisionRecipePositionPolicy;
  /**
   * RSP-6G-B2: the parsed, fully-resolved `QuantizeGeometryAttributes`
   * request for this same Stage-40 candidate -- PRESENT only when the
   * resolved recipe carries an enabled `QuantizeGeometryAttributes`
   * operation (ABSENT, as a missing KEY, for every legacy recipe, so a
   * legacy tier intent is structurally unchanged). Its
   * `geometryPrecisionIntent` always equals this intent's own (a
   * disagreement fails the whole parse closed). Position and attribute
   * work share ONE Stage-40 candidate and ONE `logicalOutputIdentity`.
   */
  readonly attributePolicy?: GeometryAttributeRecipePolicy;
}

export type GeometryPrecisionTierParseOutcome =
  | { readonly kind: "PARSED"; readonly tierIntent: GeometryPrecisionTierIntent }
  | { readonly kind: "IDENTITY_MISMATCH"; readonly reason: string }
  | { readonly kind: "MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION"; readonly reason: string }
  | { readonly kind: "DUPLICATE_QUANTIZE_GEOMETRY_POSITIONS_OPERATION"; readonly reason: string }
  | { readonly kind: "UNSUPPORTED_SEMANTIC_CLASS"; readonly reason: string }
  | { readonly kind: "INVALID_PARAMETERS"; readonly reason: string }
  /**
   * RSP-6G-B CORR1 Blocker 2: the recipe authors an enabled
   * `QuantizeGeometryAttributes` operation BEFORE an enabled
   * `QuantizeGeometryPositions` operation. Stage 40's worker always runs the
   * position half first, so this authored order would make the resolved
   * AssetTranslationPlan disagree with the order that actually executes --
   * rejected here, before any worker runs, and never silently reordered
   * (`geometry-b-operation-order.ts`).
   */
  | { readonly kind: "INVALID_OPERATION_ORDER"; readonly reason: string }
  | { readonly kind: "MISSING_REQUIRED_CAPABILITY"; readonly reason: string }
  | { readonly kind: "TOOLCHAIN_IDENTITY_MISMATCH"; readonly reason: string };

export interface ParseGeometryPrecisionTierIntentInput {
  readonly resolvedRecipe: ResolvedRecipe;
  readonly toolchainIdentity: ToolchainIdentity;
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  readonly toolchainManifest: ToolchainManifest;
  /**
   * RSP-6G-C (DI-1): opt-in for the PRECISION-ONLY tier shape
   * (`geometry-precision-only-recipe.ts`), whose Stage-40 position operation
   * additionally carries a `preservation` anchor (the tier's evidence intent
   * and validation policy; there is no `SimplifyMesh` operation to carry
   * them). Absent/false (every legacy caller) keeps the parameter key set
   * closed to `geometryPrecisionIntent`/`position`, so a `preservation` key
   * on a legacy Stage-40 operation is still rejected exactly as before. This
   * flag only PERMITS the key; its content is parsed and validated solely by
   * the precision-only parser, never here.
   */
  readonly allowPrecisionOnlyPreservationAnchor?: boolean;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** §15-18: the exact, closed set of parameter keys this parser accepts on the `QuantizeGeometryPositions` operation -- any other key is an output-relevant field this parser would otherwise silently ignore, so it is rejected instead. */
const ALLOWED_PARAMETER_KEYS = new Set(["geometryPrecisionIntent", "position"]);

/** RSP-6G-C (DI-1): the precision-only tier's additional, opt-in parameter key (see {@link ParseGeometryPrecisionTierIntentInput.allowPrecisionOnlyPreservationAnchor}). */
export const PRECISION_ONLY_PRESERVATION_ANCHOR_KEY = "preservation" as const;

/** §15-18: the exact, closed set of keys accepted inside the `position` object, regardless of `policy`. */
const ALLOWED_POSITION_KEYS = new Set(["policy", "step"]);

const REQUIRED_SEMANTIC_CLASS: OperationSemanticClass = "BAKED_ASSET_OPERATION";

type PositionPolicyParseOutcome =
  | { readonly kind: "PARSED"; readonly policy: GeometryPrecisionRecipePositionPolicy }
  | { readonly kind: "INVALID"; readonly reason: string };

/**
 * §15-18: strict, closed-key parsing of the required `position` object.
 * `"NONE"` is a legitimate, explicit no-op (§17 "explicit NONE no-op is
 * legitimate"); `"QUANTIZE"` requires a finite, strictly-positive `step`
 * (mirrors `PositionQuantizationAxisBasis.step`'s own "must be finite and
 * strictly greater than zero" requirement one layer up, so an invalid
 * step is rejected here, at parse time, rather than reaching the pure
 * quantizer's own validator with a value this layer could have caught).
 * Fails closed on any unknown `policy` string, missing `step` under
 * `"QUANTIZE"`, or NaN/Infinity/non-positive `step` (§17/§75).
 */
function parsePositionPolicy(value: unknown): PositionPolicyParseOutcome {
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `position must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpectedKeys = Object.keys(value).filter((key) => !ALLOWED_POSITION_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return { kind: "INVALID", reason: `position carries unexpected key(s) that would otherwise be silently ignored: ${unexpectedKeys.join(", ")}.` };
  }
  const { policy, step } = value;
  if (policy === "NONE") {
    if (step !== undefined) {
      return { kind: "INVALID", reason: `position.step must not be supplied when position.policy is "NONE"; got ${JSON.stringify(step)}.` };
    }
    return { kind: "PARSED", policy: { kind: "NONE" } };
  }
  if (policy === "QUANTIZE") {
    if (!isPositiveFiniteNumber(step)) {
      return { kind: "INVALID", reason: `position.step must be a finite number strictly greater than 0 when position.policy is "QUANTIZE"; got ${JSON.stringify(step)}.` };
    }
    return { kind: "PARSED", policy: { kind: "QUANTIZE", step } };
  }
  return { kind: "INVALID", reason: `position.policy must be "NONE" or "QUANTIZE"; got ${JSON.stringify(policy)}. No implicit coercion is ever accepted.` };
}

/**
 * §15-18/§53/§54: parses one resolved recipe's single enabled
 * `QuantizeGeometryPositions` operation into an immutable
 * {@link GeometryPrecisionTierIntent}. See this module's own doc comment
 * for the full reasoning.
 */
export function parseGeometryPrecisionTierIntent(input: ParseGeometryPrecisionTierIntentInput): GeometryPrecisionTierParseOutcome {
  const { resolvedRecipe, toolchainIdentity, geometryAnalysisIdentity, toolchainManifest } = input;

  // Prove toolchainIdentity was ACTUALLY computed from toolchainManifest
  // -- reusing the EXISTING computeToolchainIdentity, never a second
  // hash/identity mechanism. Mirrors geometry-candidate-ladder-recipe.ts's
  // own CORR3 Blocker 4/8 fix exactly.
  const expectedToolchainIdentity = computeToolchainIdentity(toolchainManifest);
  if (expectedToolchainIdentity !== toolchainIdentity) {
    return {
      kind: "TOOLCHAIN_IDENTITY_MISMATCH",
      reason:
        "the supplied toolchainIdentity does not match computeToolchainIdentity(toolchainManifest) for the supplied toolchainManifest -- " +
        "toolchainIdentity was not proven to have been computed from this manifest.",
    };
  }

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

  const quantizeOperations = resolvedRecipe.operations.filter(
    (operation) => operation.operationType === QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE && operation.enabled,
  );
  if (quantizeOperations.length === 0) {
    // RSP-6G-B2: an enabled QuantizeGeometryAttributes operation WITHOUT
    // a QuantizeGeometryPositions operation is a defect, NEVER "not
    // requested": returning MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION
    // here would let `parseGeometryPrecisionRecipeBinding` bind
    // NOT_REQUESTED and silently ignore an enabled, output-changing
    // operation. Stage 40 is one candidate with one identity, so an
    // attribute-only request must still carry an explicit position
    // operation (use position.policy "NONE" to leave positions unchanged).
    if (resolvedRecipe.operations.some((candidate) => candidate.operationType === QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE && candidate.enabled)) {
      return {
        kind: "INVALID_PARAMETERS",
        reason:
          `resolvedRecipe "${resolvedRecipe.recipeId}" has an enabled "${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}" operation but no enabled "${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" operation; ` +
          `Stage 40 is one candidate with one identity, so an attribute-only request must carry an explicit "${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" operation (position.policy "NONE" leaves positions unchanged).`,
      };
    }
    return {
      kind: "MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" has no enabled "${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" operation; RSP-6F-B requires exactly one to parse a Geometry Precision tier intent from.`,
    };
  }
  if (quantizeOperations.length > 1) {
    return {
      kind: "DUPLICATE_QUANTIZE_GEOMETRY_POSITIONS_OPERATION",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" has ${String(quantizeOperations.length)} enabled "${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" operations; RSP-6F-B requires exactly one.`,
    };
  }
  const operation = quantizeOperations[0];
  if (operation === undefined) {
    throw new Error("parseGeometryPrecisionTierIntent: internal invariant violation -- quantizeOperations has length 1 but index 0 is undefined.");
  }

  if (operation.semanticClass !== REQUIRED_SEMANTIC_CLASS) {
    return {
      kind: "UNSUPPORTED_SEMANTIC_CLASS",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}"'s enabled "${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" operation "${operation.operationId}" is classified "${operation.semanticClass}", but RSP-6F-B requires "${REQUIRED_SEMANTIC_CLASS}" -- "PREVIEW_ONLY" and "DOWNSTREAM_SUGGESTION" operations are never eligible for execution, and no implicit semantic-class coercion is ever performed.`,
    };
  }

  const { parameters } = operation;
  if (!isPlainRecord(parameters)) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `"${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" operation parameters must be a plain object carrying geometryPrecisionIntent/position; got ${JSON.stringify(parameters)}.`,
    };
  }
  const unexpectedKeys = Object.keys(parameters).filter(
    (key) => !ALLOWED_PARAMETER_KEYS.has(key) && !(input.allowPrecisionOnlyPreservationAnchor === true && key === PRECISION_ONLY_PRESERVATION_ANCHOR_KEY),
  );
  if (unexpectedKeys.length > 0) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `"${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}" operation parameters carry unexpected key(s) that would otherwise be silently ignored: ${unexpectedKeys.join(", ")}.`,
    };
  }

  const { geometryPrecisionIntent, position } = parameters;
  if (geometryPrecisionIntent === undefined) {
    return { kind: "INVALID_PARAMETERS", reason: "geometryPrecisionIntent is required and was not supplied." };
  }
  if (!isGeometryPrecisionIntent(geometryPrecisionIntent)) {
    return {
      kind: "INVALID_PARAMETERS",
      reason: `geometryPrecisionIntent must be one of "PRECISION_NONE"/"PRECISION_HIGH"/"PRECISION_MEDIUM"/"PRECISION_COARSE"; got ${JSON.stringify(geometryPrecisionIntent)}. No implicit coercion is ever accepted, and "PRECISION_HIGH" never implicitly resolves to a "NONE" execution policy.`,
    };
  }

  if (position === undefined) {
    return { kind: "INVALID_PARAMETERS", reason: "position is required and was not supplied." };
  }
  const positionOutcome = parsePositionPolicy(position);
  if (positionOutcome.kind === "INVALID") {
    return { kind: "INVALID_PARAMETERS", reason: `position is invalid: ${positionOutcome.reason}` };
  }

  // §24/§54: verify required capabilities are admitted at the EXACT
  // expected implementation version -- the quantizer is always required
  // (even a "NONE" policy still runs the real quantizer core, which
  // always returns a real GENERATED candidate, never a distinct
  // "nothing happened" outcome -- RSP-6F-A's own established convention);
  // the basis resolver is required ONLY when QUANTIZE actually needs a
  // basis origin resolved.
  const quantizerCapability = toolchainManifest.capabilities.get(GEOMETRY_POSITION_QUANTIZATION_CAPABILITY);
  if (quantizerCapability === undefined || quantizerCapability.implementationVersion !== RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION) {
    return {
      kind: "MISSING_REQUIRED_CAPABILITY",
      reason:
        `resolvedRecipe "${resolvedRecipe.recipeId}"'s Geometry Precision tier requires the supplied toolchainManifest.capabilities to admit a "${GEOMETRY_POSITION_QUANTIZATION_CAPABILITY}" ` +
        `capability with implementationVersion "${RSP6F_POSITION_QUANTIZATION_IMPLEMENTATION_VERSION}" -- ` +
        (quantizerCapability === undefined ? `no "${GEOMETRY_POSITION_QUANTIZATION_CAPABILITY}" capability is admitted at all.` : `the admitted capability's implementationVersion is ${JSON.stringify(quantizerCapability.implementationVersion)}.`),
    };
  }
  if (positionOutcome.policy.kind === "QUANTIZE") {
    const basisCapability = toolchainManifest.capabilities.get(GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY);
    if (basisCapability === undefined || basisCapability.implementationVersion !== GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION) {
      return {
        kind: "MISSING_REQUIRED_CAPABILITY",
        reason:
          `resolvedRecipe "${resolvedRecipe.recipeId}"'s Geometry Precision tier requests position.policy "QUANTIZE", which requires the supplied toolchainManifest.capabilities to admit a ` +
          `"${GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY}" capability with implementationVersion "${GEOMETRY_PRECISION_BASIS_RESOLUTION_IMPLEMENTATION_VERSION}" -- ` +
          (basisCapability === undefined ? `no "${GEOMETRY_PRECISION_BASIS_RESOLUTION_CAPABILITY}" capability is admitted at all.` : `the admitted capability's implementationVersion is ${JSON.stringify(basisCapability.implementationVersion)}.`),
      };
    }
  }

  // RSP-6G-B2: the optional, separate QuantizeGeometryAttributes
  // operation -- inspected/validated strictly here (the SAME trusted
  // parse boundary that sees every other recipe operation), including
  // its own capability at the exact implementation version. `ABSENT`
  // leaves every legacy code path below byte-for-byte unchanged.
  const attributeInspection = inspectGeometryAttributeRecipe({ resolvedRecipe, toolchainManifest });
  if (attributeInspection.kind === "INVALID") {
    if (attributeInspection.innerKind === "UNSUPPORTED_SEMANTIC_CLASS" || attributeInspection.innerKind === "MISSING_REQUIRED_CAPABILITY") {
      return { kind: attributeInspection.innerKind, reason: attributeInspection.reason };
    }
    return { kind: "INVALID_PARAMETERS", reason: attributeInspection.reason };
  }
  if (attributeInspection.kind === "REQUESTED" && attributeInspection.policy.geometryPrecisionIntent !== geometryPrecisionIntent) {
    return {
      kind: "INVALID_PARAMETERS",
      reason:
        `"${QUANTIZE_GEOMETRY_POSITIONS_OPERATION_TYPE}".geometryPrecisionIntent (${JSON.stringify(geometryPrecisionIntent)}) and "${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}".geometryPrecisionIntent ` +
        `(${JSON.stringify(attributeInspection.policy.geometryPrecisionIntent)}) must agree: Stage 40 is one candidate with one precision intent, and a disagreement is ambiguous identity.`,
    };
  }

  // RSP-6G-B CORR1 Blocker 2: the worker's FIXED Stage-40 order is
  // positions -> attributes. The planner orders same-stage operations by
  // AUTHORED order only, so a recipe authoring attributes before positions
  // would yield a resolved plan that disagrees with what runs: fail closed
  // (never reorder) BEFORE any worker is dispatched. With no enabled
  // attribute operation (every legacy recipe) the rule cannot bind.
  const stage40OrderViolation = findBOperationOrderViolation(resolvedRecipe, STAGE_40_POSITIONS_BEFORE_ATTRIBUTES_RULE);
  if (stage40OrderViolation !== undefined) {
    return { kind: INVALID_OPERATION_ORDER, reason: stage40OrderViolation };
  }

  // §13/§53: reuse the EXISTING ResolvedRecipe.recipeHash and the
  // caller's own already-computed ToolchainIdentity; compute this tier's
  // real LogicalOutputIdentity with the existing, unmodified RSP-4
  // computeLogicalOutputIdentity() -- no new identity mechanism.
  const logicalOutputIdentity = computeLogicalOutputIdentity({
    sourceGraphHash: resolvedRecipe.sourceGraphHash,
    contentSelectionIdentity: resolvedRecipe.contentSelectionIdentity,
    recipeHash: resolvedRecipe.recipeHash,
    toolchainIdentity,
  });

  const frozenGeometryAnalysisIdentity = snapshotFrozenGeometryAnalysisIdentity(geometryAnalysisIdentity);
  const tierIntent: GeometryPrecisionTierIntent = Object.freeze({
    geometryAnalysisIdentity: frozenGeometryAnalysisIdentity,
    recipeHash: resolvedRecipe.recipeHash,
    logicalOutputIdentity,
    toolchainIdentity,
    geometryPrecisionIntent,
    positionPolicy: Object.freeze(positionOutcome.policy),
    ...(attributeInspection.kind === "REQUESTED" ? { attributePolicy: attributeInspection.policy } : {}),
  });
  return { kind: "PARSED", tierIntent };
}

/**
 * CORR3 Blocker 2: the explicit, per-tier, recipe-derived statement of
 * whether Geometry Precision execution was requested at all -- see this
 * module's own doc comment addition below, and
 * `geometry-candidate-ladder-job.ts`'s own `findGeometryPrecisionRecipeBindingMismatch`
 * for how this binding is cross-checked against a ladder tier intent
 * before either is ever used to build a worker payload.
 *
 * `"NOT_REQUESTED"` is NEVER "the caller omitted a map entry" -- it is
 * produced ONLY by {@link parseGeometryPrecisionRecipeBinding} below,
 * after that trusted parser has ACTUALLY INSPECTED the same
 * `ResolvedRecipe` `parseGeometryPrecisionTierIntent` would have parsed
 * and confirmed it genuinely carries no enabled
 * `QuantizeGeometryPositions` operation. Callers must never hand-
 * construct a `"NOT_REQUESTED"` value directly (mirrors
 * `GeometryPrecisionTierIntent`/`CandidateLadderTierIntent`'s own
 * "always via the trusted parser" discipline) -- the three evidence
 * fields it carries (`geometryAnalysisIdentity`/`recipeHash`/
 * `toolchainIdentity`) exist so the execution layer can structurally
 * PROVE this binding came from the exact same resolved recipe as the
 * ladder tier intent it is paired with, exactly like `"REQUESTED"`'s own
 * `intent` already lets it prove for the requested case.
 */
/**
 * CORR4 §4-18: the compile-time-only brand that makes
 * {@link GeometryPrecisionRecipeBinding} unforgeable BY THE TYPE SYSTEM
 * ALONE -- deliberately NOT exported, so no module outside this file can
 * ever produce a value the type checker accepts as a
 * `GeometryPrecisionRecipeBinding` without an explicit, visible `as
 * unknown as GeometryPrecisionRecipeBinding` escape hatch (a `unique
 * symbol` field can never be structurally replicated by an ordinary
 * object literal). This alone is NOT sufficient -- an `as unknown as`
 * cast defeats it trivially -- so it is combined with the runtime
 * `WeakSet` provenance registry below; the brand catches accidental
 * misuse at compile time, the WeakSet catches deliberate forgery at
 * runtime, and any caller that must actually VERIFY trust (e.g.
 * `startCandidateLadderJob`) relies on {@link isTrustedGeometryPrecisionRecipeBinding}
 * (the WeakSet), never the brand alone.
 */
declare const trustedGeometryPrecisionRecipeBindingBrand: unique symbol;

/**
 * CORR4 §4-18: the discriminated union's own DATA shape, unbranded --
 * kept as a distinct, module-private type so {@link parseGeometryPrecisionRecipeBinding}
 * (and nothing else) can construct a plain data object with this shape,
 * then mint it into a trusted, branded, frozen `GeometryPrecisionRecipeBinding`
 * via `mintTrustedGeometryPrecisionRecipeBinding` below.
 */
type GeometryPrecisionRecipeBindingData =
  | {
      readonly kind: "NOT_REQUESTED";
      readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
      readonly recipeHash: RecipeHash;
      readonly toolchainIdentity: ToolchainIdentity;
    }
  | {
      readonly kind: "REQUESTED";
      readonly intent: GeometryPrecisionTierIntent;
    };

export type GeometryPrecisionRecipeBinding = GeometryPrecisionRecipeBindingData & {
  readonly [trustedGeometryPrecisionRecipeBindingBrand]: true;
};

/**
 * CORR4 §4-18: the module-private runtime provenance registry -- the
 * ACTUAL trust boundary (the brand above is compile-time-only and is
 * trivially defeated by `as unknown as GeometryPrecisionRecipeBinding`).
 * Populated ONLY inside `mintTrustedGeometryPrecisionRecipeBinding`
 * below, which is called ONLY by {@link parseGeometryPrecisionRecipeBinding}
 * -- the SOLE trusted creation path for this type; no public
 * `createGeometryPrecisionRecipeBinding`-style constructor exists. A
 * `WeakSet<object>` (not a `Set`) so registered bindings remain eligible
 * for garbage collection once nothing else references them; OBJECT
 * IDENTITY -- never a binding's own shape/field values -- is what
 * {@link isTrustedGeometryPrecisionRecipeBinding} below actually tests.
 */
const trustedGeometryPrecisionRecipeBindings = new WeakSet<object>();

/**
 * CORR4 §4-18: the ONLY function in this codebase that may produce a
 * value of the branded, exported `GeometryPrecisionRecipeBinding` type --
 * freezes the supplied data (so it can never be mutated after minting,
 * independent of the WeakSet check -- CORR4 TRUST6) and registers the
 * EXACT frozen object's identity in the runtime provenance registry
 * before returning it. The `as GeometryPrecisionRecipeBinding` cast here
 * is the one deliberate, auditable escape hatch this module grants
 * itself for assigning the compile-time-only brand -- never exported,
 * never reused outside this one call site.
 */
function mintTrustedGeometryPrecisionRecipeBinding(data: GeometryPrecisionRecipeBindingData): GeometryPrecisionRecipeBinding {
  const frozen = Object.freeze(data) as GeometryPrecisionRecipeBinding;
  trustedGeometryPrecisionRecipeBindings.add(frozen);
  return frozen;
}

/**
 * CORR4 §4-18: true iff `binding` is the EXACT object identity of a
 * value this module itself minted via {@link parseGeometryPrecisionRecipeBinding}
 * -- the runtime half of the trust boundary. A structurally-identical
 * but independently-constructed object (a hand-built literal, a
 * `{...trusted}` spread copy, or any other replica) is never trusted,
 * even when every field matches byte-for-byte (CORR4 TRUST3) -- only
 * object IDENTITY, proven via `WeakSet` membership, counts. `undefined`
 * (a tier with no binding at all) is never trusted either.
 * `startCandidateLadderJob` calls this BEFORE interpreting any binding's
 * `kind`, and before dispatching any worker for that tier (CORR4 §14).
 */
export function isTrustedGeometryPrecisionRecipeBinding(binding: GeometryPrecisionRecipeBinding | undefined): boolean {
  return binding !== undefined && trustedGeometryPrecisionRecipeBindings.has(binding);
}

/** CORR3 Blocker 2: the outcome of {@link parseGeometryPrecisionRecipeBinding}. */
export type GeometryPrecisionRecipeBindingParseOutcome =
  | { readonly kind: "BOUND"; readonly binding: GeometryPrecisionRecipeBinding }
  /**
   * Every `parseGeometryPrecisionTierIntent` failure kind OTHER than the
   * one that legitimately means "no such operation" --
   * `MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION` -- fails closed here
   * too, rather than being silently reinterpreted as `NOT_REQUESTED`. A
   * caller that gets `PARSE_FAILED` must never proceed as though this
   * tier had no Geometry Precision request (RSP-6F-A+B CORR3 §17 "It
   * must not mean caller forgot to provide an object" -- the same
   * principle applies to every other parse failure: an
   * `IDENTITY_MISMATCH`/`TOOLCHAIN_IDENTITY_MISMATCH`/
   * `MISSING_REQUIRED_CAPABILITY`/etc. is never proof of absence either).
   */
  | { readonly kind: "PARSE_FAILED"; readonly innerKind: Exclude<GeometryPrecisionTierParseOutcome["kind"], "PARSED" | "MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION">; readonly reason: string };

/**
 * CORR3 Blocker 2: the trusted, single parsing boundary that turns one
 * real, already-resolved `ResolvedRecipe` into an explicit, evidence-
 * bearing {@link GeometryPrecisionRecipeBinding} -- `"REQUESTED"` when
 * this resolved recipe genuinely carries one enabled
 * `QuantizeGeometryPositions` operation (delegates entirely to
 * {@link parseGeometryPrecisionTierIntent}'s own `"PARSED"` outcome),
 * `"NOT_REQUESTED"` when it genuinely does not (delegates to that same
 * parser's own `"MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION"` outcome
 * -- by the time that specific outcome is reached, `parseGeometryPrecisionTierIntent`
 * has ALREADY verified `toolchainIdentity` was computed from
 * `toolchainManifest` and that `geometryAnalysisIdentity` matches
 * `resolvedRecipe`'s own source/selection identity, so it is safe to
 * carry those already-verified values forward as this binding's own
 * evidence), and `"PARSE_FAILED"` for every other outcome -- a genuine
 * parse/identity/capability defect this caller must not silently paper
 * over as absence.
 */
export function parseGeometryPrecisionRecipeBinding(input: ParseGeometryPrecisionTierIntentInput): GeometryPrecisionRecipeBindingParseOutcome {
  const outcome = parseGeometryPrecisionTierIntent(input);
  if (outcome.kind === "PARSED") {
    return { kind: "BOUND", binding: mintTrustedGeometryPrecisionRecipeBinding({ kind: "REQUESTED", intent: outcome.tierIntent }) };
  }
  if (outcome.kind === "MISSING_QUANTIZE_GEOMETRY_POSITIONS_OPERATION") {
    return {
      kind: "BOUND",
      binding: mintTrustedGeometryPrecisionRecipeBinding({
        kind: "NOT_REQUESTED",
        geometryAnalysisIdentity: snapshotFrozenGeometryAnalysisIdentity(input.geometryAnalysisIdentity),
        recipeHash: input.resolvedRecipe.recipeHash,
        toolchainIdentity: input.toolchainIdentity,
      }),
    };
  }
  return { kind: "PARSE_FAILED", innerKind: outcome.kind, reason: outcome.reason };
}
