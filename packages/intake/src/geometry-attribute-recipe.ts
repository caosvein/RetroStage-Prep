/**
 * RSP-6G-B2: the trusted intake-layer inspector that turns one real,
 * already-resolved `ResolvedRecipe` into an explicit statement of whether
 * it requests `QuantizeGeometryAttributes`, and (if so) parses that
 * request STRICTLY into a fully-resolved, absolute policy. Mirrors
 * `geometry-precision-recipe.ts` / `asset-safe-cleanup-recipe.ts`'s
 * discipline exactly: only ENABLED operations count, exactly-one
 * enforcement, semantic-class enforcement, closed-key parameter
 * validation, exact-version capability verification against the caller's
 * own `ToolchainManifest`. No second identity mechanism anywhere.
 *
 * RECIPE SHAPE (`operation.parameters`, a closed key set):
 *
 *   {
 *     geometryPrecisionIntent: "PRECISION_NONE" | "PRECISION_HIGH" | "PRECISION_MEDIUM" | "PRECISION_COARSE",   // required
 *     normal?:   { policy: "NONE" }  |  { policy: "QUANTIZE", levels: <integer 1..2^20> },
 *     texcoord?: { policy: "NONE" }  |  { policy: "QUANTIZE", step: <finite > 0>, sets: [<TEXCOORD_n indices, strictly ascending>] }
 *   }
 *
 * DEFAULTS: an absent `normal`/`texcoord` key resolves to the explicit
 * `NONE` no-op policy (a documented default, never a hidden NUMERIC
 * default). There is deliberately NO default `levels`, NO default
 * `step`, NO default `sets`, and NO High/Medium/Coarse -> number preset:
 * every quantizing number is absolute and authored in the recipe (the
 * calibrated production numbers are RSP-6G-C+'s job).
 *
 * BLOCKED DOMAINS: a parameter key naming an attribute domain this
 * operation does not admit (COLOR_n, TANGENT, POSITION, JOINTS/WEIGHTS/
 * skin, morph targets, custom attributes) fails closed with a reason
 * beginning `ATTRIBUTE_DOMAIN_NOT_ADMITTED:` -- never silently ignored,
 * never silently accepted. Any other unknown key is rejected as an
 * output-relevant field the parser would otherwise silently ignore.
 *
 * IDENTITY DISCIPLINE: the whole-recipe `RecipeHash` already folds an
 * enabled `QuantizeGeometryAttributes` operation in through its generic
 * `operationsMaterial` hashing, so ANY change to `levels`/`step`/`sets`/
 * `geometryPrecisionIntent` changes the final Stage-40 identity. The
 * capability's `implementationVersion` reaches `ToolchainIdentity`
 * through the caller's own admitted manifest; this inspector only PROVES
 * the manifest admits the exact implementation version this build runs.
 * Serialization is deterministic because the canonical JSON hashing
 * sorts object keys and `sets` must arrive in strictly ascending form
 * (an unsorted list is rejected, never silently re-sorted -- re-sorting
 * would let two textually different recipes share one behavior).
 */
import type { OperationSemanticClass } from "@retrostage-prep/contracts";
import type { ToolchainManifest } from "@retrostage-prep/processing-ir";
import type { ResolvedRecipe, ResolvedRecipeOperation } from "@retrostage-prep/translation-core";
import {
  findNormalQuantizationPolicyInvalidity,
  findTexcoordQuantizationPolicyInvalidity,
  isGeometryPrecisionIntent,
  RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION,
  type GeometryPrecisionIntent,
  type NormalQuantizationPolicy,
  type TexcoordQuantizationPolicy,
} from "@retrostage-prep/geometry";

import { QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY, QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE } from "./geometry-attribute-operation-definition.ts";

const REQUIRED_SEMANTIC_CLASS: OperationSemanticClass = "BAKED_ASSET_OPERATION";

/** The reason-string prefix (a stable machine-readable code) for a request naming a domain this operation does not admit. */
export const ATTRIBUTE_DOMAIN_NOT_ADMITTED_REASON_PREFIX = "ATTRIBUTE_DOMAIN_NOT_ADMITTED:" as const;

/** The exact, closed set of parameter keys accepted on the operation. */
const ALLOWED_PARAMETER_KEYS: ReadonlySet<string> = new Set(["geometryPrecisionIntent", "normal", "texcoord"]);
const ALLOWED_NORMAL_KEYS: ReadonlySet<string> = new Set(["policy", "levels"]);
const ALLOWED_TEXCOORD_KEYS: ReadonlySet<string> = new Set(["policy", "step", "sets"]);

/** Parameter keys that NAME a real attribute domain this operation never admits -> `ATTRIBUTE_DOMAIN_NOT_ADMITTED` (rather than a generic unexpected-key rejection). */
const BLOCKED_DOMAIN_KEYS: ReadonlyMap<string, string> = new Map([
  ["position", "POSITION is owned by QuantizeGeometryPositions"],
  ["positions", "POSITION is owned by QuantizeGeometryPositions"],
  ["tangent", "TANGENT is never quantized (an existing valid tangent is preserved; regeneration is the existing tangent repair's job)"],
  ["tangents", "TANGENT is never quantized (an existing valid tangent is preserved; regeneration is the existing tangent repair's job)"],
  ["color", "COLOR_n vertex-color domains are preserved untouched"],
  ["colors", "COLOR_n vertex-color domains are preserved untouched"],
  ["vertexColor", "COLOR_n vertex-color domains are preserved untouched"],
  ["vertexColors", "COLOR_n vertex-color domains are preserved untouched"],
  ["joints", "JOINTS_n is skin data and skinned geometry is out of scope"],
  ["weights", "WEIGHTS_n is skin data and skinned geometry is out of scope"],
  ["skin", "skinned geometry is out of scope"],
  ["morph", "morph targets are out of scope"],
  ["morphTargets", "morph targets are out of scope"],
  ["custom", "custom/unknown attributes are preserved untouched"],
  ["customAttributes", "custom/unknown attributes are preserved untouched"],
]);

/** The fully-resolved attribute request parsed out of the recipe (absolute values; `intent` is provenance only). */
export interface GeometryAttributeRecipePolicy {
  readonly geometryPrecisionIntent: GeometryPrecisionIntent;
  readonly normal: NormalQuantizationPolicy;
  readonly texcoord: TexcoordQuantizationPolicy;
}

export type GeometryAttributeRecipeInvalidKind =
  | "INVALID_PARAMETERS"
  | "UNSUPPORTED_SEMANTIC_CLASS"
  | "MISSING_REQUIRED_CAPABILITY"
  /** More than one enabled `QuantizeGeometryAttributes` operation -- ambiguous identity. */
  | "DUPLICATE_QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION";

export type GeometryAttributeRecipeInspection =
  | { readonly kind: "ABSENT" }
  | { readonly kind: "REQUESTED"; readonly operation: ResolvedRecipeOperation; readonly policy: GeometryAttributeRecipePolicy }
  | { readonly kind: "INVALID"; readonly innerKind: GeometryAttributeRecipeInvalidKind; readonly reason: string };

export interface InspectGeometryAttributeRecipeInput {
  readonly resolvedRecipe: ResolvedRecipe;
  readonly toolchainManifest: ToolchainManifest;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type PolicyParse<T> = { readonly kind: "PARSED"; readonly policy: T } | { readonly kind: "INVALID"; readonly reason: string };

function parseNormalPolicy(value: unknown): PolicyParse<NormalQuantizationPolicy> {
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `normal must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpected = Object.keys(value).filter((key) => !ALLOWED_NORMAL_KEYS.has(key));
  if (unexpected.length > 0) {
    return { kind: "INVALID", reason: `normal carries unexpected key(s) that would otherwise be silently ignored: ${unexpected.join(", ")}.` };
  }
  const { policy, levels } = value;
  if (policy === "NONE") {
    if (levels !== undefined) {
      return { kind: "INVALID", reason: `normal.levels must not be supplied when normal.policy is "NONE"; got ${JSON.stringify(levels)}.` };
    }
    return { kind: "PARSED", policy: { kind: "NONE" } };
  }
  if (policy === "QUANTIZE") {
    if (typeof levels !== "number") {
      return { kind: "INVALID", reason: `normal.levels must be a number when normal.policy is "QUANTIZE"; got ${JSON.stringify(levels)}.` };
    }
    const resolved: NormalQuantizationPolicy = { kind: "QUANTIZE", levels };
    const invalidity = findNormalQuantizationPolicyInvalidity(resolved);
    if (invalidity !== undefined) {
      return { kind: "INVALID", reason: invalidity };
    }
    return { kind: "PARSED", policy: resolved };
  }
  return { kind: "INVALID", reason: `normal.policy must be "NONE" or "QUANTIZE"; got ${JSON.stringify(policy)}. No implicit coercion is ever accepted.` };
}

function parseTexcoordPolicy(value: unknown): PolicyParse<TexcoordQuantizationPolicy> {
  if (!isPlainRecord(value)) {
    return { kind: "INVALID", reason: `texcoord must be a plain object; got ${JSON.stringify(value)}.` };
  }
  const unexpected = Object.keys(value).filter((key) => !ALLOWED_TEXCOORD_KEYS.has(key));
  if (unexpected.length > 0) {
    return { kind: "INVALID", reason: `texcoord carries unexpected key(s) that would otherwise be silently ignored: ${unexpected.join(", ")}.` };
  }
  const { policy, step, sets } = value;
  if (policy === "NONE") {
    if (step !== undefined || sets !== undefined) {
      return { kind: "INVALID", reason: `texcoord.step/texcoord.sets must not be supplied when texcoord.policy is "NONE".` };
    }
    return { kind: "PARSED", policy: { kind: "NONE" } };
  }
  if (policy === "QUANTIZE") {
    if (typeof step !== "number") {
      return { kind: "INVALID", reason: `texcoord.step must be a number when texcoord.policy is "QUANTIZE"; got ${JSON.stringify(step)}.` };
    }
    if (!Array.isArray(sets)) {
      return { kind: "INVALID", reason: `texcoord.sets must be an explicit array of TEXCOORD_n indices when texcoord.policy is "QUANTIZE"; got ${JSON.stringify(sets)}.` };
    }
    const resolved: TexcoordQuantizationPolicy = { kind: "QUANTIZE", step, sets: Object.freeze([...(sets as number[])]) };
    const invalidity = findTexcoordQuantizationPolicyInvalidity(resolved);
    if (invalidity !== undefined) {
      return { kind: "INVALID", reason: invalidity };
    }
    return { kind: "PARSED", policy: resolved };
  }
  return { kind: "INVALID", reason: `texcoord.policy must be "NONE" or "QUANTIZE"; got ${JSON.stringify(policy)}. No implicit coercion is ever accepted.` };
}

/**
 * RSP-6G-C (C2): which attribute quantizations the resolved recipe REQUESTS
 * (`normal.policy === "QUANTIZE"` / `texcoord.policy === "QUANTIZE"` on its
 * single enabled `QuantizeGeometryAttributes` operation). Read by the gate-
 * policy semantic check so a NORMAL-deviation / UV-degeneracy constraint is
 * only accepted when the evidence it constrains can exist. Deliberately
 * lenient about everything else -- capability admission, key closure, value
 * ranges and duplicate-operation rejection are `inspectGeometryAttributeRecipe`'s
 * job and still fail closed there; a malformed or duplicated operation reads
 * as "not requested" here, which can only make the gate-policy check
 * STRICTER (it then rejects an attribute constraint), never looser.
 */
export function findRequestedAttributeQuantizationKinds(resolvedRecipe: ResolvedRecipe): { readonly normal: boolean; readonly texcoord: boolean } {
  const operations = resolvedRecipe.operations.filter((operation) => operation.operationType === QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE && operation.enabled);
  const operation = operations.length === 1 ? operations[0] : undefined;
  const parameters = operation?.parameters;
  if (!isPlainRecord(parameters)) {
    return { normal: false, texcoord: false };
  }
  const { normal, texcoord } = parameters;
  return {
    normal: isPlainRecord(normal) && normal.policy === "QUANTIZE",
    texcoord: isPlainRecord(texcoord) && texcoord.policy === "QUANTIZE",
  };
}

/**
 * Inspects `resolvedRecipe` for an enabled `QuantizeGeometryAttributes`
 * operation. `ABSENT` means the recipe GENUINELY carries none (a
 * disabled operation expresses no intent). Every defect in a PRESENT
 * operation fails closed as `INVALID` -- never silently reinterpreted as
 * `ABSENT`.
 */
export function inspectGeometryAttributeRecipe(input: InspectGeometryAttributeRecipeInput): GeometryAttributeRecipeInspection {
  const { resolvedRecipe, toolchainManifest } = input;
  const operations = resolvedRecipe.operations.filter((operation) => operation.operationType === QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE && operation.enabled);
  if (operations.length === 0) {
    return { kind: "ABSENT" };
  }
  if (operations.length > 1) {
    return {
      kind: "INVALID",
      innerKind: "DUPLICATE_QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}" has ${String(operations.length)} enabled "${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}" operations; exactly one is allowed.`,
    };
  }
  const operation = operations[0];
  if (operation === undefined) {
    throw new Error("inspectGeometryAttributeRecipe: internal invariant violation -- operations has length 1 but index 0 is undefined.");
  }
  if (operation.semanticClass !== REQUIRED_SEMANTIC_CLASS) {
    return {
      kind: "INVALID",
      innerKind: "UNSUPPORTED_SEMANTIC_CLASS",
      reason: `resolvedRecipe "${resolvedRecipe.recipeId}"'s enabled "${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}" operation "${operation.operationId}" is classified "${operation.semanticClass}", but "${REQUIRED_SEMANTIC_CLASS}" is required -- no implicit semantic-class coercion is ever performed.`,
    };
  }
  const { parameters } = operation;
  if (!isPlainRecord(parameters)) {
    return {
      kind: "INVALID",
      innerKind: "INVALID_PARAMETERS",
      reason: `"${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}" operation parameters must be a plain object carrying geometryPrecisionIntent (and optionally normal/texcoord); got ${JSON.stringify(parameters)}.`,
    };
  }
  for (const key of Object.keys(parameters)) {
    const blockedReason = BLOCKED_DOMAIN_KEYS.get(key);
    if (blockedReason !== undefined) {
      return {
        kind: "INVALID",
        innerKind: "INVALID_PARAMETERS",
        reason: `${ATTRIBUTE_DOMAIN_NOT_ADMITTED_REASON_PREFIX} "${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}" was asked to quantize "${key}", but ${blockedReason}; the request fails closed and the domain stays preserved.`,
      };
    }
  }
  const unexpectedKeys = Object.keys(parameters).filter((key) => !ALLOWED_PARAMETER_KEYS.has(key));
  if (unexpectedKeys.length > 0) {
    return {
      kind: "INVALID",
      innerKind: "INVALID_PARAMETERS",
      reason: `"${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}" operation parameters carry unexpected key(s) that would otherwise be silently ignored: ${unexpectedKeys.join(", ")}.`,
    };
  }

  const { geometryPrecisionIntent, normal, texcoord } = parameters;
  if (geometryPrecisionIntent === undefined) {
    return { kind: "INVALID", innerKind: "INVALID_PARAMETERS", reason: "geometryPrecisionIntent is required and was not supplied." };
  }
  if (!isGeometryPrecisionIntent(geometryPrecisionIntent)) {
    return {
      kind: "INVALID",
      innerKind: "INVALID_PARAMETERS",
      reason: `geometryPrecisionIntent must be one of "PRECISION_NONE"/"PRECISION_HIGH"/"PRECISION_MEDIUM"/"PRECISION_COARSE"; got ${JSON.stringify(geometryPrecisionIntent)}. No implicit coercion is ever accepted.`,
    };
  }

  let normalPolicy: NormalQuantizationPolicy = { kind: "NONE" };
  if (normal !== undefined) {
    const parsed = parseNormalPolicy(normal);
    if (parsed.kind === "INVALID") {
      return { kind: "INVALID", innerKind: "INVALID_PARAMETERS", reason: `normal is invalid: ${parsed.reason}` };
    }
    normalPolicy = parsed.policy;
  }
  let texcoordPolicy: TexcoordQuantizationPolicy = { kind: "NONE" };
  if (texcoord !== undefined) {
    const parsed = parseTexcoordPolicy(texcoord);
    if (parsed.kind === "INVALID") {
      return { kind: "INVALID", innerKind: "INVALID_PARAMETERS", reason: `texcoord is invalid: ${parsed.reason}` };
    }
    texcoordPolicy = parsed.policy;
  }

  const capability = toolchainManifest.capabilities.get(QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY);
  if (capability === undefined || capability.implementationVersion !== RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION) {
    return {
      kind: "INVALID",
      innerKind: "MISSING_REQUIRED_CAPABILITY",
      reason:
        `resolvedRecipe "${resolvedRecipe.recipeId}" requests "${QUANTIZE_GEOMETRY_ATTRIBUTES_OPERATION_TYPE}", which requires the supplied toolchainManifest.capabilities to admit a "${QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY}" ` +
        `capability with implementationVersion "${RSP6GB_ATTRIBUTE_QUANTIZER_IMPLEMENTATION_VERSION}" -- ` +
        (capability === undefined ? `no "${QUANTIZE_GEOMETRY_ATTRIBUTES_CAPABILITY}" capability is admitted at all.` : `the admitted capability's implementationVersion is ${JSON.stringify(capability.implementationVersion)}.`),
    };
  }

  return {
    kind: "REQUESTED",
    operation,
    policy: Object.freeze({ geometryPrecisionIntent, normal: Object.freeze(normalPolicy), texcoord: Object.freeze(texcoordPolicy) }),
  };
}
