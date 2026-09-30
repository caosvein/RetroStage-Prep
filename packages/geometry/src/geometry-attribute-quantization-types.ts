/**
 * RSP-6G-B2 -- static ATTRIBUTE quantization contract: NORMAL
 * (deterministic octahedral-grid snap -> reconstruct -> normalize) and
 * TEXCOORD_n (per-axis grid snap in UV units, explicit selected sets
 * only). This module defines the CONTRACT types only -- the pure
 * transforms live in `geometry-attribute-quantization.ts`, structural
 * validation in `geometry-attribute-validation.ts`. Nothing here touches
 * glTF `Mesh`/`Primitive`/`Material`/accessor/scene-node concepts;
 * nothing mutates a source buffer; nothing defines a High/Medium/Coarse
 * -> numeric preset table (RSP-6G-C+ owns calibrated production
 * numbers -- every number here is an explicit, caller-supplied value).
 *
 * STATIC-VALUE QUANTIZATION, NOT STORAGE ENCODING: results are always
 * newly-allocated Float32 buffers holding grid-snapped VALUES. Nothing
 * here selects or implies a normalized-integer storage type, a
 * `KHR_mesh_quantization` layout, or any encoder filter.
 */

import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";

import type {
  GeometryAttributeCandidateVersion,
  GeometryAttributeParametersVersion,
  GeometryAttributeQuantizationVersion,
} from "./geometry-attribute-quantization-version.ts";
import type { GeometryPrecisionIntent } from "./geometry-precision-types.ts";
import type { GeometryAnalysisIdentity, NumericBuffer } from "./primitive-input.ts";

/**
 * The resolved NORMAL policy. `"NONE"` is the one explicit, distinct
 * representation of "do not quantize NORMAL". `"QUANTIZE"` carries
 * `levels` -- the number of grid steps per HALF-range of each octahedral
 * map coordinate (the grid is `k / levels` for integer `k` in
 * `[-levels, levels]`, so `0` and `+/-1` are always exact grid points).
 * `levels` must be a positive integer no greater than
 * {@link NORMAL_QUANTIZATION_MAX_LEVELS}.
 */
export type NormalQuantizationPolicy = { readonly kind: "NONE" } | { readonly kind: "QUANTIZE"; readonly levels: number };

/**
 * The resolved TEXCOORD policy. `"NONE"` is the explicit no-op.
 * `"QUANTIZE"` carries an absolute UV-unit grid `step` (origin is always
 * exactly 0 -- there is no implicit bounding-box normalization) and the
 * EXPLICIT selected `sets` (`TEXCOORD_n` indices): strictly ascending,
 * unique, non-negative integers, at least one. An unselected set is never
 * touched.
 */
export type TexcoordQuantizationPolicy =
  | { readonly kind: "NONE" }
  | { readonly kind: "QUANTIZE"; readonly step: number; readonly sets: readonly number[] };

/** The largest accepted `levels` -- `2^20`: grid spacing stays comfortably above Float32 resolution for values in `[-1, 1]`. A validation BOUND, never a default. */
export const NORMAL_QUANTIZATION_MAX_LEVELS = 1_048_576;

/** The largest accepted `TEXCOORD_n` set index. A validation bound, never a default. */
export const TEXCOORD_QUANTIZATION_MAX_SET_INDEX = 255;

/**
 * The largest accepted `|value / step|` for a TEXCOORD component: `2^22`.
 * Beyond this the grid is finer than Float32 can even represent, so the
 * "quantization" would neither change the value meaningfully nor allow
 * exact lattice-degeneracy evidence -- rejected as an invalid request
 * rather than silently degraded.
 */
export const TEXCOORD_QUANTIZATION_MAX_LATTICE_RATIO = 4_194_304;

/**
 * The fully-resolved, execution-ready attribute parameters. `intent` is
 * carried purely for provenance/labelling (never branched on by the pure
 * quantizers, mirroring `ResolvedGeometryPrecisionParameters.intent`).
 * Absent-op semantics: a caller with no `QuantizeGeometryAttributes`
 * request simply never constructs this value.
 */
export interface ResolvedGeometryAttributeParameters {
  readonly parametersVersion: GeometryAttributeParametersVersion;
  readonly intent: GeometryPrecisionIntent;
  readonly normal: NormalQuantizationPolicy;
  readonly texcoord: TexcoordQuantizationPolicy;
}

/**
 * A dedicated, format-neutral resource budget for the pure attribute
 * quantizers. Every field is checked against cheap structural counts
 * BEFORE any output allocation or value scan.
 */
export interface GeometryAttributeResourceBudget {
  /** Maximum number of vertices in the shared vertex domain. */
  readonly maxVertexCount: number;
  /** Maximum number of indices (3 per triangle) the degenerate-triangle evidence pass may read per selected set. */
  readonly maxIndexCount: number;
  /** Maximum number of selected TEXCOORD sets. */
  readonly maxTexcoordSetCount: number;
  /** Maximum TOTAL scalar count across every requested output buffer (`3 * V` for NORMAL plus `2 * V` per selected set). */
  readonly maxScalarCount: number;
  /** Maximum TOTAL bytes the newly-allocated output buffers may occupy. */
  readonly maxOutputBufferBytes: number;
}

// ---------------------------------------------------------------------------
// NORMAL
// ---------------------------------------------------------------------------

export interface NormalQuantizationRequest {
  /** `[nx0,ny0,nz0,nx1,...]`. Never mutated. */
  readonly normals: NumericBuffer;
  readonly policy: NormalQuantizationPolicy;
  readonly resourceBudget: GeometryAttributeResourceBudget;
}

/**
 * Raw, individually-interpretable NORMAL quantization metrics -- never a
 * synthetic aggregate quality score. Every deviation figure is measured
 * against the TRUE emitted Float32 value.
 */
export interface NormalQuantizationMetrics {
  readonly inputVertexCount: number;
  /** Vertices whose emitted normal differs from the input in at least one component (this includes a merely re-normalized non-unit input). */
  readonly changedVertexCount: number;
  readonly unchangedVertexCount: number;
  /** Largest angle, in RADIANS, between the input direction and the emitted normal. `0` when `inputVertexCount` is `0`. */
  readonly maxAngularDeviationRadians: number;
  /** Arithmetic mean angle, in RADIANS. `0` when `inputVertexCount` is `0`. */
  readonly meanAngularDeviationRadians: number;
  /** Always `0` on a successful quantization (a zero normal fails the whole request closed); carried so evidence is explicit. */
  readonly zeroNormalCount: number;
  /** The `levels` parameter this result was produced with (absolute resolved value, never a preset). */
  readonly levels: number;
}

export interface NormalQuantizationResult {
  readonly resultVersion: GeometryAttributeQuantizationVersion;
  readonly implementationCapability: "GEOMETRY_ATTRIBUTE_QUANTIZATION";
  readonly implementationVersion: string;
  /** Deliberately `"LOGICALLY_DETERMINISTIC"` -- same-host repeatability is proven by tests; cross-platform bitwise determinism is not claimed. */
  readonly determinismClass: "LOGICALLY_DETERMINISTIC";
  /** Always a newly-allocated, owned `Float32Array` of unit-length normals. */
  readonly normals: Float32Array;
  readonly metrics: NormalQuantizationMetrics;
}

/**
 * The full discriminated outcome of `quantizeNormals`. Malformed
 * configuration/shape is ALWAYS `"INVALID_REQUEST"`; `"RESOURCE_LIMIT"` is
 * reserved for a structurally-valid request exceeding the budget;
 * `"INVALID_VALUES"` means the VALUES are unusable (a non-finite
 * component, or a zero-length normal that has no direction to snap) --
 * the whole request fails closed and no partial output is ever returned.
 */
export type NormalQuantizationOutcome =
  | { readonly kind: "SUCCESS"; readonly result: NormalQuantizationResult }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string }
  | { readonly kind: "INVALID_VALUES"; readonly reason: string; readonly zeroNormalCount: number; readonly nonFiniteVertexCount: number };

// ---------------------------------------------------------------------------
// TEXCOORD
// ---------------------------------------------------------------------------

export interface TexcoordQuantizationRequest {
  /** The `TEXCOORD_n` set index this buffer belongs to (evidence label only). */
  readonly set: number;
  /** `[u0,v0,u1,v1,...]`. Never mutated. */
  readonly texcoords: NumericBuffer;
  /** The FINAL candidate's triangle-family indices into this vertex domain -- read only, for the introduced-degenerate-triangle evidence. */
  readonly indices: NumericBuffer;
  /** Absolute UV-unit grid step; finite and strictly positive. */
  readonly step: number;
  readonly resourceBudget: GeometryAttributeResourceBudget;
}

export interface TexcoordQuantizationMetrics {
  readonly set: number;
  readonly inputVertexCount: number;
  /** Vertices with at least one changed coordinate. */
  readonly changedVertexCount: number;
  /** Individual scalar coordinates (u or v) whose emitted value differs from the input. */
  readonly changedCoordinateCount: number;
  /** Largest per-vertex Euclidean UV displacement, in UV units. `0` when `inputVertexCount` is `0`. */
  readonly maxUvDisplacement: number;
  /** Mean per-vertex Euclidean UV displacement, in UV units. `0` when `inputVertexCount` is `0`. */
  readonly meanUvDisplacement: number;
  readonly triangleCount: number;
  /** Triangles (of the supplied final indices) with exactly zero UV area in the SOURCE values. */
  readonly sourceUvDegenerateTriangleCount: number;
  /**
   * Triangles that are UV-degenerate after quantization but were NOT
   * degenerate before. Degeneracy is exact-zero signed area: evaluated in
   * float64 over the source values for the source side, and in EXACT
   * integer lattice arithmetic over the snapped grid coordinates for the
   * candidate side (never an epsilon guess).
   */
  readonly introducedUvDegenerateTriangleCount: number;
  /** The `step` parameter this result was produced with (absolute resolved value, never a preset). */
  readonly step: number;
}

export interface TexcoordQuantizationResult {
  readonly resultVersion: GeometryAttributeQuantizationVersion;
  readonly implementationCapability: "GEOMETRY_ATTRIBUTE_QUANTIZATION";
  readonly implementationVersion: string;
  readonly determinismClass: "LOGICALLY_DETERMINISTIC";
  /** Always a newly-allocated, owned `Float32Array`. */
  readonly texcoords: Float32Array;
  readonly metrics: TexcoordQuantizationMetrics;
}

export type TexcoordQuantizationOutcome =
  | { readonly kind: "SUCCESS"; readonly result: TexcoordQuantizationResult }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string }
  | { readonly kind: "INVALID_VALUES"; readonly reason: string; readonly nonFiniteVertexCount: number };

// ---------------------------------------------------------------------------
// Attribute-domain classification
// ---------------------------------------------------------------------------

/**
 * Why a glTF attribute semantic is NOT quantized by this operation. Every
 * non-admitted semantic is PRESERVED byte-for-byte; an explicit request
 * to quantize one fails closed with `ATTRIBUTE_DOMAIN_NOT_ADMITTED`.
 */
export type GeometryAttributeNotAdmittedCategory =
  | "POSITION_OWNED_BY_POSITION_QUANTIZER"
  | "TANGENT_NEVER_QUANTIZED"
  | "COLOR_PRESERVED"
  | "SKIN_JOINTS_WEIGHTS"
  | "MORPH_TARGET"
  | "CUSTOM_OR_UNKNOWN";

export type GeometryAttributeDomainClassification =
  | { readonly kind: "ADMITTED_NORMAL" }
  | { readonly kind: "ADMITTED_TEXCOORD"; readonly set: number }
  | { readonly kind: "NOT_ADMITTED"; readonly category: GeometryAttributeNotAdmittedCategory; readonly reason: string };

// ---------------------------------------------------------------------------
// Assembled candidate
// ---------------------------------------------------------------------------

/**
 * The pure, headless Stage-40 attribute-candidate request. Mirrors
 * `GeometryPrecisionCandidateRequest`'s discipline: `logicalOutputIdentity`
 * is an opaque, caller-supplied PASSTHROUGH (this package never computes
 * one); every buffer is only ever READ.
 */
export interface GeometryAttributeCandidateRequest {
  readonly identity: GeometryAnalysisIdentity;
  /** The single FINAL `LogicalOutputIdentity` for this Stage-40 candidate (position + attribute work share one identity). Echoed back unchanged, never derived here. */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /** The number of vertices in the shared prepared vertex domain (the SAME domain POSITION quantization consumed). */
  readonly vertexCount: number;
  /** The FINAL candidate's triangle-family indices into that domain. Never mutated. */
  readonly indices: NumericBuffer;
  /** The source NORMAL values, or `undefined` when the primitive has no usable NORMAL. Required (else `ATTRIBUTE_UNAVAILABLE`) exactly when `parameters.normal.kind === "QUANTIZE"`. */
  readonly normals: NumericBuffer | undefined;
  /** The source values of every TEXCOORD set the caller could resolve, keyed by set index. Every set in `parameters.texcoord.sets` must be present (else `ATTRIBUTE_UNAVAILABLE`). */
  readonly texcoordSets: readonly { readonly set: number; readonly values: NumericBuffer }[];
  readonly parameters: ResolvedGeometryAttributeParameters;
  readonly resourceBudget: GeometryAttributeResourceBudget;
}

export interface GeometryAttributeCandidate {
  readonly candidateVersion: GeometryAttributeCandidateVersion;
  readonly identity: GeometryAnalysisIdentity;
  /** CORR1-style passthrough: the exact `request.logicalOutputIdentity`, echoed back unchanged. */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  readonly parameters: ResolvedGeometryAttributeParameters;
  /** Present iff `parameters.normal.kind === "QUANTIZE"`. */
  readonly normal?: { readonly values: Float32Array; readonly metrics: NormalQuantizationMetrics };
  /** One entry per selected set, in strictly ascending set order. Empty when `parameters.texcoord.kind === "NONE"`. */
  readonly texcoordSets: readonly { readonly set: number; readonly values: Float32Array; readonly metrics: TexcoordQuantizationMetrics }[];
  readonly quantizer: {
    readonly implementationCapability: "GEOMETRY_ATTRIBUTE_QUANTIZATION";
    readonly implementationVersion: string;
    readonly determinismClass: "LOGICALLY_DETERMINISTIC";
  };
}

export type GeometryAttributeCandidateOutcome =
  | { readonly kind: "GENERATED"; readonly candidate: GeometryAttributeCandidate }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string }
  | {
      readonly kind: "INVALID_VALUES";
      readonly reason: string;
      /** `"NORMAL"` or `"TEXCOORD_<n>"`. */
      readonly semantic: string;
      readonly zeroNormalCount: number;
      readonly nonFiniteVertexCount: number;
    }
  | { readonly kind: "ATTRIBUTE_UNAVAILABLE"; readonly reason: string; readonly semantic: string };
