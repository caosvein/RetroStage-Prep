/**
 * RSP-6F-A -- Geometry Precision Contract & Pure Quantization Core.
 *
 * This module defines the CONTRACT types only -- the pure transform lives
 * in `geometry-quantization.ts`, and structural validation lives in
 * `geometry-precision-validation.ts`. Nothing here touches glTF
 * `Mesh`/`Primitive`/`Material`/accessor/scene-node concepts (Section 13);
 * nothing here mutates a source buffer; nothing here defines a
 * High/Medium/Coarse -> numeric-preset table (Section 8/9). RSP-6F-A
 * defines and validates the machine. RSP-6G supplies calibrated
 * production numbers.
 */

import type { NumericBuffer } from "./primitive-input.ts";
import type {
  GeometryPrecisionParametersVersion,
  GeometryQuantizationVersion,
} from "./geometry-precision-version.ts";

/**
 * RSP-6F-A Section 6/8: a closed, purely SEMANTIC precision intent
 * vocabulary. This is deliberately NOT a geometry-complexity/candidate-
 * ladder tier (`CandidateLadderTierIntent`'s "Conservative"/"Balanced"/
 * "Aggressive" vocabulary is a different axis entirely -- reduction
 * aggressiveness, not numeric precision -- and Section 6 forbids
 * conflating the two). It is also deliberately NOT a numeric preset:
 * nothing in this package maps a `GeometryPrecisionIntent` value to any
 * concrete step/basis/tolerance number. `"PRECISION_HIGH"` in particular
 * must never be treated as an implicit no-op (Section 8) --
 * `"PRECISION_NONE"` is the one, explicit, distinct value that means
 * "do not quantize."
 *
 * `quantizePositions` (in `geometry-quantization.ts`) never accepts a
 * `GeometryPrecisionIntent` value directly -- only an already-resolved
 * `ResolvedPositionQuantizationPolicy`. That is the architectural
 * boundary Section 8 requires: this type exists for provenance/labelling
 * on a `ResolvedGeometryPrecisionParameters` value, never as an input any
 * numeric code path branches on.
 */
export type GeometryPrecisionIntent =
  | "PRECISION_NONE"
  | "PRECISION_HIGH"
  | "PRECISION_MEDIUM"
  | "PRECISION_COARSE";

const GEOMETRY_PRECISION_INTENT_VALUES: ReadonlySet<GeometryPrecisionIntent> = new Set<GeometryPrecisionIntent>([
  "PRECISION_NONE",
  "PRECISION_HIGH",
  "PRECISION_MEDIUM",
  "PRECISION_COARSE",
]);

export function isGeometryPrecisionIntent(value: unknown): value is GeometryPrecisionIntent {
  return typeof value === "string" && GEOMETRY_PRECISION_INTENT_VALUES.has(value as GeometryPrecisionIntent);
}

/**
 * RSP-6F-A Section 13/14/17: an explicit, format-neutral quantization
 * basis for ONE scalar axis. Deliberately not derived from any bounding
 * box automatically -- the caller supplies `origin`/`step` explicitly,
 * which is what keeps a zero-extent axis (Section 17) from ever reaching
 * a division-by-zero code path: `step` is required to be finite and
 * strictly positive by `findPositionQuantizationBasisInvalidity`, and
 * "don't quantize" is expressed at the whole-policy level
 * (`ResolvedPositionQuantizationPolicy`'s `"NONE"` branch), never via a
 * zero/absent per-axis step.
 */
export interface PositionQuantizationAxisBasis {
  /** The reference point this axis's quantization grid is anchored to. */
  readonly origin: number;
  /** The grid spacing for this axis. Must be finite and strictly greater than zero. */
  readonly step: number;
}

/**
 * RSP-6F-A Section 13/14: the full explicit, format-neutral basis for
 * quantizing a 3-component position buffer. Nothing in this type, or
 * anywhere it is consumed, knows about glTF `Mesh`/`Primitive`/`Material`/
 * accessor-sharing/scene-node concepts (Section 13) -- it is exactly
 * three independent axis bases, nothing else. Nothing here encodes a
 * primitive-local fallback policy for unknown-adjacency or resource-limit
 * cases -- that grouping/fail-closed decision belongs to RSP-6F-B.
 */
export interface PositionQuantizationBasis {
  readonly x: PositionQuantizationAxisBasis;
  readonly y: PositionQuantizationAxisBasis;
  readonly z: PositionQuantizationAxisBasis;
}

/**
 * RSP-6F-A Section 8/9: the fully-resolved, execution-ready position
 * quantization policy. This is what `quantizePositions` actually
 * consumes -- never a `GeometryPrecisionIntent`. `"NONE"` is the one,
 * explicit, distinct representation of "do not quantize this buffer"
 * (Section 8); `"QUANTIZE"` carries a fully-explicit
 * `PositionQuantizationBasis` with no implicit unit/axis transform and no
 * implicit bounding-box normalization (Section 15).
 */
export type ResolvedPositionQuantizationPolicy =
  | { readonly kind: "NONE" }
  | { readonly kind: "QUANTIZE"; readonly basis: PositionQuantizationBasis };

/**
 * RSP-6F-A Section 39: fully-resolved geometry precision parameters,
 * carrying both the resolved (execution-ready) `position` policy and the
 * originating semantic `intent` purely for provenance/labelling -- see
 * `GeometryPrecisionIntent`'s own doc comment for why `intent` is never
 * itself consumed by `quantizePositions`. `parametersVersion` is the
 * explicit implementation-format marker Section 39 asks this contract to
 * carry so a future `RecipeHash` composition (RSP-6F-B's job, not this
 * slice's) has something deterministic and versioned to hash without a
 * redesign.
 */
export interface ResolvedGeometryPrecisionParameters {
  readonly parametersVersion: GeometryPrecisionParametersVersion;
  readonly intent: GeometryPrecisionIntent;
  readonly position: ResolvedPositionQuantizationPolicy;
}

/**
 * RSP-6F-A Section 23: a dedicated, format-neutral resource budget for the
 * PURE quantization core -- deliberately distinct from any glTF-intake
 * specific budget type (e.g. `GeometryPreservationResourceBudget`), which
 * this module never imports. Bounds vertex count, scalar count (component
 * count across the whole buffer), and output-buffer-allocation size. The
 * metrics pass iterates the same vertex buffer once, so bounding
 * `maxVertexCount` also bounds metrics-pass cost -- no separate
 * metrics-specific limit is needed. `quantizePositions` checks all of
 * these BEFORE performing any expensive allocation (Section 23).
 */
export interface GeometryQuantizationResourceBudget {
  /** Maximum number of vertices (positions) the request may contain. */
  readonly maxVertexCount: number;
  /** Maximum number of scalar components across the whole position buffer (normally `3 * vertexCount`). */
  readonly maxScalarCount: number;
  /** Maximum number of bytes the newly-allocated output position buffer may occupy. */
  readonly maxOutputBufferBytes: number;
}

/**
 * RSP-6F-A Section 22: an explicit, non-NaN axis-aligned bounding box for a
 * position buffer. `min`/`max` are each a 3-tuple. A `PositionBounds`
 * value is never itself NaN-bearing; the surrounding
 * `PositionQuantizationMetrics` field that holds it is `undefined`
 * exactly when the source buffer has zero vertices -- there is no
 * meaningful bounding box for zero points, and this module never invents
 * one (e.g. never a `[0,0,0]`-to-`[0,0,0]` placeholder).
 */
export interface PositionBounds {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

/**
 * RSP-6F-A Section 22: raw, individually-interpretable position
 * quantization metrics -- deliberately NOT a synthetic aggregate
 * `qualityScore`/`retroScore`/`preservationScore` (Section 22 forbids
 * exactly that). Every displacement figure here is measured against the
 * TRUE emitted Float32 output value (Section 20), never a higher-
 * precision intermediate.
 */
export interface PositionQuantizationMetrics {
  readonly inputVertexCount: number;
  readonly changedVertexCount: number;
  readonly unchangedVertexCount: number;
  /** Largest single-vertex Euclidean displacement between input and emitted output position. `0` when `inputVertexCount` is `0`. */
  readonly maxPositionDisplacement: number;
  /** Arithmetic mean of all per-vertex Euclidean displacements. `0` when `inputVertexCount` is `0`. */
  readonly meanPositionDisplacement: number;
  /** Root-mean-square of all per-vertex Euclidean displacements. `0` when `inputVertexCount` is `0`. */
  readonly rmsPositionDisplacement: number;
  readonly sourceBounds: PositionBounds | undefined;
  readonly candidateBounds: PositionBounds | undefined;
  /**
   * `maxPositionDisplacement` divided by the source bounding-box diagonal
   * extent. `undefined` exactly when that diagonal extent is `0` (a
   * zero-vertex or all-vertices-coincident source) -- Section 22 requires
   * this stay a well-defined, non-NaN value or an explicit `undefined`,
   * never a `0/0` NaN.
   */
  readonly maxDisplacementRelativeToSourceBounds: number | undefined;
}

/**
 * RSP-6F-A Section 15: the explicit request to `quantizePositions`. Every
 * field the transform depends on is present here -- there is no hidden
 * global/module-level configuration.
 */
export interface PositionQuantizationRequest {
  /** The prepared source position buffer, laid out as `[x0,y0,z0,x1,y1,z1,...]`. Never mutated (Section 15). */
  readonly positions: NumericBuffer;
  readonly policy: ResolvedPositionQuantizationPolicy;
  readonly resourceBudget: GeometryQuantizationResourceBudget;
}

/**
 * RSP-6F-A Section 15/39: a successful `quantizePositions` outcome.
 * `positions` is always a newly-allocated, owned `Float32Array` -- even
 * under the `"NONE"` policy, where its values are a canonicalized
 * (Section 20's `-0` rule applied) but otherwise untransformed copy of
 * the input, never the same buffer identity as the input (Section 15's
 * "new owned buffer when transformed" requirement, applied here
 * uniformly for every `SUCCESS` outcome).
 */
export interface PositionQuantizationResult {
  readonly resultVersion: GeometryQuantizationVersion;
  /** RSP-6F-A Section 39: mirrors `StaticGeometryCandidateSimplifierEvidence`/`GeometryCandidatePreservationEvaluation.evaluator`'s own `implementationCapability`/`implementationVersion`/`determinismClass` evidence-triple shape exactly, so an orchestration-layer caller can later admit this as a real `CapabilityManifest` entry without redesign. */
  readonly implementationCapability: "GEOMETRY_POSITION_QUANTIZATION";
  readonly implementationVersion: string;
  /**
   * RSP-6F-A Section 21: deliberately `"LOGICALLY_DETERMINISTIC"`, not
   * `"BITWISE_DETERMINISTIC"` -- same-host repeatability (proven by this
   * slice's DET-series tests: identical input + identical params always
   * produce byte-identical `positions` and identical `metrics` in the
   * current supported environment) does not by itself prove cross-platform
   * bitwise determinism, and this contract does not claim more than it has
   * proven.
   */
  readonly determinismClass: "LOGICALLY_DETERMINISTIC";
  readonly positions: Float32Array;
  readonly metrics: PositionQuantizationMetrics;
}

/**
 * RSP-6F-A Section 16/23: the full discriminated outcome of
 * `quantizePositions`. Malformed input is ALWAYS `"INVALID_REQUEST"`,
 * never `"RESOURCE_LIMIT"` (mirrors the established
 * `geometry-preservation-adapter.ts` CORR4 ordering discipline) --
 * `"RESOURCE_LIMIT"` is reserved for a structurally-valid request that
 * exceeds `resourceBudget`. Neither non-success branch ever mutates the
 * source buffer or performs the full output allocation first.
 */
export type PositionQuantizationOutcome =
  | { readonly kind: "SUCCESS"; readonly result: PositionQuantizationResult }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };
