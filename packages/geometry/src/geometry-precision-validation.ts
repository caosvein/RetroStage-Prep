/**
 * RSP-6F-A Section 12/23: strict, fail-closed CONFIGURATION validation for
 * the pure Geometry Precision contract -- the quantization basis, the
 * fully-resolved position policy, the dedicated format-neutral resource
 * budget, and the top-level resolved parameters wrapper. Mirrors the
 * established `geometry-preservation-validation.ts` CORR1 Blocker D
 * style: every check is a cheap, pure scalar/shape inspection with no
 * buffer-content scanning and no allocation, and every function returns a
 * descriptive reason string (never throws) or `undefined` when the value
 * is valid.
 *
 * Buffer-content-level checks (position-value finiteness, position-count
 * vs. resource-budget comparisons) are NOT here -- they live directly in
 * `geometry-quantization.ts`'s `quantizePositions`, ordered per Section
 * 16/23's discipline (malformed config is ALWAYS `INVALID_REQUEST`; a
 * structurally-valid request that exceeds the budget is
 * `RESOURCE_LIMIT`; the budget check itself uses only `positions.length`,
 * never a full value scan, so it stays cheap and runs before both the
 * value-finiteness scan and the output allocation).
 */
import type {
  GeometryQuantizationResourceBudget,
  PositionQuantizationAxisBasis,
  PositionQuantizationBasis,
  ResolvedGeometryPrecisionParameters,
  ResolvedPositionQuantizationPolicy,
} from "./geometry-precision-types.ts";
import { isGeometryPrecisionIntent } from "./geometry-precision-types.ts";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveFiniteInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value > 0;
}

function findPositionQuantizationAxisBasisInvalidity(axisLabel: "x" | "y" | "z", axis: PositionQuantizationAxisBasis): string | undefined {
  if (axis === null || typeof axis !== "object") {
    return `basis.${axisLabel} must be an object with a finite origin and a finite, strictly-positive step; got ${String(axis)}.`;
  }
  if (!isFiniteNumber(axis.origin)) {
    return `basis.${axisLabel}.origin must be a finite number; got ${String(axis.origin)}.`;
  }
  if (!isFiniteNumber(axis.step) || axis.step <= 0) {
    return `basis.${axisLabel}.step must be a finite number strictly greater than zero; got ${String(axis.step)}.`;
  }
  return undefined;
}

/**
 * RSP-6F-A Section 16/17: every axis's `origin` must be finite and `step`
 * must be finite and strictly positive -- this is precisely what keeps a
 * zero-extent axis from ever reaching a division-by-zero code path in
 * `quantizePositions` (Section 17), since "don't quantize" is expressed
 * at the whole-policy level, never via a zero/negative per-axis step.
 */
export function findPositionQuantizationBasisInvalidity(basis: PositionQuantizationBasis): string | undefined {
  return (
    findPositionQuantizationAxisBasisInvalidity("x", basis.x) ??
    findPositionQuantizationAxisBasisInvalidity("y", basis.y) ??
    findPositionQuantizationAxisBasisInvalidity("z", basis.z)
  );
}

/**
 * RSP-6F-A Section 8/16: `"NONE"` is always valid on its own (there is
 * nothing further to check -- no basis is carried); `"QUANTIZE"` defers
 * to `findPositionQuantizationBasisInvalidity` for its `basis`. An
 * unrecognized `kind` (only reachable with untyped/deserialized input,
 * never from a well-typed caller) is rejected explicitly rather than
 * silently falling through.
 */
export function findResolvedPositionQuantizationPolicyInvalidity(policy: ResolvedPositionQuantizationPolicy): string | undefined {
  if (policy === null || typeof policy !== "object") {
    return `policy must be an object with kind "NONE" or "QUANTIZE"; got ${String(policy)}.`;
  }
  if (policy.kind === "NONE") {
    return undefined;
  }
  if (policy.kind === "QUANTIZE") {
    return findPositionQuantizationBasisInvalidity(policy.basis);
  }
  return `policy.kind is not a recognized value ("NONE" | "QUANTIZE"); got ${String((policy as { kind: unknown }).kind)}.`;
}

const RESOURCE_BUDGET_POSITIVE_INTEGER_FIELDS: readonly (keyof GeometryQuantizationResourceBudget)[] = [
  "maxVertexCount",
  "maxScalarCount",
  "maxOutputBufferBytes",
];

/**
 * RSP-6F-A Section 23: every field of `GeometryQuantizationResourceBudget`
 * must be a positive finite integer, no exceptions, no silent coercion of
 * `NaN`/`Infinity`/negative/fractional/non-number values -- mirrors
 * `findResourceBudgetInvalidity`'s own established style exactly,
 * including its precedent of validating each field independently with no
 * cross-field consistency requirement between related budget dimensions.
 */
export function findGeometryQuantizationResourceBudgetInvalidity(budget: GeometryQuantizationResourceBudget): string | undefined {
  if (budget === null || typeof budget !== "object") {
    return `resourceBudget must be an object; got ${String(budget)}.`;
  }
  for (const field of RESOURCE_BUDGET_POSITIVE_INTEGER_FIELDS) {
    const value: unknown = budget[field];
    if (!isPositiveFiniteInteger(value)) {
      return `resourceBudget.${field} must be a positive finite integer; got ${String(value)}.`;
    }
  }
  // RSP-6F-A Section 23: deliberately no cross-field consistency check
  // between maxVertexCount/maxScalarCount/maxOutputBufferBytes -- mirrors
  // `findResourceBudgetInvalidity`'s own established precedent, whose
  // `maxRasterWidth`/`maxRasterHeight`/`maxTotalRasterPixels` fields are
  // validated independently with no cross-field relationship enforced
  // either. Each of the three fields here is an independent, separately
  // meaningful cap -- a caller MAY legitimately set a tighter
  // maxScalarCount or maxOutputBufferBytes than a naive derivation from
  // maxVertexCount would suggest (e.g. deliberate headroom for other
  // concurrent allocations) -- and `quantizePositions` checks all three
  // independently, so each one remains independently reachable and
  // independently testable as its own `"RESOURCE_LIMIT"` outcome.
  return undefined;
}

/**
 * RSP-6F-A Section 39: validates the top-level `ResolvedGeometryPrecisionParameters`
 * wrapper -- `intent` must be a recognized `GeometryPrecisionIntent`
 * value, and `position` must pass `findResolvedPositionQuantizationPolicyInvalidity`.
 * Deliberately does NOT cross-check `intent` against `position.kind`
 * (e.g. does not require `"PRECISION_NONE"` to imply `position.kind ===
 * "NONE"`) -- `intent` is retained purely for provenance/labelling
 * (`GeometryPrecisionIntent`'s own doc comment), and the resolved
 * `position` policy is always the sole source of truth for what
 * `quantizePositions` actually does.
 */
export function findResolvedGeometryPrecisionParametersInvalidity(parameters: ResolvedGeometryPrecisionParameters): string | undefined {
  if (parameters === null || typeof parameters !== "object") {
    return `parameters must be an object; got ${String(parameters)}.`;
  }
  if (!isGeometryPrecisionIntent(parameters.intent)) {
    return `parameters.intent is not a recognized GeometryPrecisionIntent value: ${String(parameters.intent)}.`;
  }
  return findResolvedPositionQuantizationPolicyInvalidity(parameters.position);
}
