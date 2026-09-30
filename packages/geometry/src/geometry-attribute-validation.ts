/**
 * RSP-6G-B2: strict, fail-closed CONFIGURATION validation for the static
 * attribute quantization contract -- the NORMAL policy, the TEXCOORD
 * policy, the dedicated resource budget, and the top-level resolved
 * parameters wrapper. Mirrors `geometry-precision-validation.ts`'s own
 * style exactly: every check is a cheap, pure scalar/shape inspection
 * with no buffer-content scanning and no allocation, and every function
 * returns a descriptive reason string (never throws) or `undefined` when
 * the value is valid. No silent coercion of NaN/Infinity/negative/
 * fractional/non-number values anywhere.
 */
import type {
  GeometryAttributeResourceBudget,
  NormalQuantizationPolicy,
  ResolvedGeometryAttributeParameters,
  TexcoordQuantizationPolicy,
} from "./geometry-attribute-quantization-types.ts";
import { NORMAL_QUANTIZATION_MAX_LEVELS, TEXCOORD_QUANTIZATION_MAX_SET_INDEX } from "./geometry-attribute-quantization-types.ts";
import { isGeometryPrecisionIntent } from "./geometry-precision-types.ts";
import { GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION } from "./geometry-attribute-quantization-version.ts";

function isPositiveFiniteInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value > 0;
}

/** `"NONE"` is valid on its own; `"QUANTIZE"` requires an integer `levels` in `[1, NORMAL_QUANTIZATION_MAX_LEVELS]`. Any other `kind` (or an extra field) is rejected explicitly. */
export function findNormalQuantizationPolicyInvalidity(policy: NormalQuantizationPolicy): string | undefined {
  if (policy === null || typeof policy !== "object") {
    return `normal policy must be an object with kind "NONE" or "QUANTIZE"; got ${String(policy)}.`;
  }
  if (policy.kind === "NONE") {
    return Object.keys(policy).length === 1 ? undefined : `normal policy kind "NONE" must carry no other field; got keys ${Object.keys(policy).join(", ")}.`;
  }
  if (policy.kind === "QUANTIZE") {
    const unexpected = Object.keys(policy).filter((key) => key !== "kind" && key !== "levels");
    if (unexpected.length > 0) {
      return `normal policy kind "QUANTIZE" carries unexpected key(s): ${unexpected.join(", ")}.`;
    }
    if (!isPositiveFiniteInteger(policy.levels) || policy.levels > NORMAL_QUANTIZATION_MAX_LEVELS) {
      return `normal policy levels must be an integer in [1, ${String(NORMAL_QUANTIZATION_MAX_LEVELS)}]; got ${String(policy.levels)}.`;
    }
    return undefined;
  }
  return `normal policy kind is not a recognized value ("NONE" | "QUANTIZE"); got ${String((policy as { kind: unknown }).kind)}.`;
}

/** Validates an explicit selected-set list: an array of non-negative integers within bounds, strictly ascending (which also proves unique), at least one. */
export function findTexcoordSetsInvalidity(sets: unknown): string | undefined {
  if (!Array.isArray(sets)) {
    return `texcoord policy sets must be an array of TEXCOORD_n indices; got ${String(sets)}.`;
  }
  if (sets.length === 0) {
    return 'texcoord policy kind "QUANTIZE" requires at least one explicitly selected set (use kind "NONE" to select nothing).';
  }
  let previous = -1;
  for (const entry of sets as unknown[]) {
    if (typeof entry !== "number" || !Number.isInteger(entry) || entry < 0 || entry > TEXCOORD_QUANTIZATION_MAX_SET_INDEX) {
      return `texcoord policy sets entries must be integers in [0, ${String(TEXCOORD_QUANTIZATION_MAX_SET_INDEX)}]; got ${String(entry)}.`;
    }
    if (entry <= previous) {
      return `texcoord policy sets must be strictly ascending and unique (canonical form); got ${JSON.stringify(sets)}.`;
    }
    previous = entry;
  }
  return undefined;
}

export function findTexcoordQuantizationPolicyInvalidity(policy: TexcoordQuantizationPolicy): string | undefined {
  if (policy === null || typeof policy !== "object") {
    return `texcoord policy must be an object with kind "NONE" or "QUANTIZE"; got ${String(policy)}.`;
  }
  if (policy.kind === "NONE") {
    return Object.keys(policy).length === 1 ? undefined : `texcoord policy kind "NONE" must carry no other field; got keys ${Object.keys(policy).join(", ")}.`;
  }
  if (policy.kind === "QUANTIZE") {
    const unexpected = Object.keys(policy).filter((key) => key !== "kind" && key !== "step" && key !== "sets");
    if (unexpected.length > 0) {
      return `texcoord policy kind "QUANTIZE" carries unexpected key(s): ${unexpected.join(", ")}.`;
    }
    if (typeof policy.step !== "number" || !Number.isFinite(policy.step) || policy.step <= 0) {
      return `texcoord policy step must be a finite number strictly greater than zero; got ${String(policy.step)}.`;
    }
    return findTexcoordSetsInvalidity(policy.sets);
  }
  return `texcoord policy kind is not a recognized value ("NONE" | "QUANTIZE"); got ${String((policy as { kind: unknown }).kind)}.`;
}

const RESOURCE_BUDGET_POSITIVE_INTEGER_FIELDS: readonly (keyof GeometryAttributeResourceBudget)[] = [
  "maxVertexCount",
  "maxIndexCount",
  "maxTexcoordSetCount",
  "maxScalarCount",
  "maxOutputBufferBytes",
];

/** Every field must be a positive finite integer; each is an independent, separately-reachable cap (no cross-field consistency requirement, mirroring `findGeometryQuantizationResourceBudgetInvalidity`'s own precedent). */
export function findGeometryAttributeResourceBudgetInvalidity(budget: GeometryAttributeResourceBudget): string | undefined {
  if (budget === null || typeof budget !== "object") {
    return `resourceBudget must be an object; got ${String(budget)}.`;
  }
  for (const field of RESOURCE_BUDGET_POSITIVE_INTEGER_FIELDS) {
    const value: unknown = budget[field];
    if (!isPositiveFiniteInteger(value)) {
      return `resourceBudget.${field} must be a positive finite integer; got ${String(value)}.`;
    }
  }
  return undefined;
}

/**
 * Validates the top-level `ResolvedGeometryAttributeParameters`
 * wrapper. `intent` must be a recognized `GeometryPrecisionIntent` value
 * (provenance only -- deliberately NOT cross-checked against the
 * resolved policies, exactly like `ResolvedGeometryPrecisionParameters`),
 * and `parametersVersion` must be this contract's own version.
 */
export function findResolvedGeometryAttributeParametersInvalidity(parameters: ResolvedGeometryAttributeParameters): string | undefined {
  if (parameters === null || typeof parameters !== "object") {
    return `parameters must be an object; got ${String(parameters)}.`;
  }
  if (parameters.parametersVersion !== GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION) {
    return `parameters.parametersVersion must be "${String(GEOMETRY_ATTRIBUTE_PARAMETERS_VERSION)}"; got ${String(parameters.parametersVersion)}.`;
  }
  if (!isGeometryPrecisionIntent(parameters.intent)) {
    return `parameters.intent is not a recognized GeometryPrecisionIntent value: ${String(parameters.intent)}.`;
  }
  const normalInvalidity = findNormalQuantizationPolicyInvalidity(parameters.normal);
  if (normalInvalidity !== undefined) {
    return normalInvalidity;
  }
  return findTexcoordQuantizationPolicyInvalidity(parameters.texcoord);
}
