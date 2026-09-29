/**
 * RSP-6F-D: the pure, Prep-owned request/result contract for tangent
 * regeneration -- format-neutral, headless, deterministic given the same
 * admitted toolchain, serializable at the public boundary. Mirrors
 * `static-candidate-types.ts`/`geometry-precision-candidate-types.ts`'s
 * own discipline exactly: no glTF-Transform `Document`, `Primitive`,
 * `Material`, `TextureInfo`, Map/Set/WeakMap, third-party runtime object,
 * or WASM object ever appears anywhere in this module.
 *
 * INPUT CONTRACT (governing task, explicit): this pure generator consumes
 * ONLY bounded, Prep-owned data the caller has already assembled --
 * triangle topology (`indices`), FINAL positions (never
 * pre-quantization/prepared positions -- the caller must supply the
 * Stage-40 quantized positions when Stage 40 ran, or the prepared
 * positions otherwise), normals, the EFFECTIVE normal-texture UV
 * coordinates (already resolved by the caller -- this package has no
 * `normalTexture`/`texCoord`/`KHR_texture_transform` concept at all), and
 * an explicit resource budget. Never a glTF Document.
 */
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";
import type { GeometryAnalysisIdentity, NumericBuffer } from "./primitive-input.ts";
import type { TangentRegenerationContractVersion } from "./tangent-regeneration-version.ts";
import type { TangentNecessityEvidence } from "./tangent-necessity-types.ts";

/**
 * Explicit, caller-supplied resource budget -- checked BEFORE any
 * indexed-to-corner-domain expansion is allocated (governing task,
 * CRITICAL: "bounded before allocation -- never allocate
 * `triangleCount*cornerStride` first and check limits later"). This
 * package never invents its own default (mirrors
 * `GeometryCandidateResourceBudget`'s own discipline).
 */
export interface TangentRegenerationResourceBudget {
  /** Upper bound on `indices.length / 3` (the triangle count this generation call may process). */
  readonly maxTriangleCount: number;
  /** Upper bound on `indices.length` (equivalently, the per-corner scalar-count multiplier basis -- `cornerCount = indices.length`). Checked independently of `maxTriangleCount` so a caller can bound raw corner allocation directly, without relying on the triangle-count bound alone to imply it. */
  readonly maxCornerCount: number;
  /** Upper bound on `vertexCount` (the indexed vertex-domain size positions/normals/uvs/output are all expected to share). */
  readonly maxVertexCount: number;
}

/**
 * The pure, headless tangent-repair request -- the single input to
 * `repairTangentsForCandidate` (`tangent-regeneration.ts`), covering both
 * the necessity DECISION (`necessityEvidence`) and the real generation
 * inputs used only when that decision resolves to
 * `REGENERATION_REQUIRED`. The caller always supplies both halves
 * together (never a conditional/optional generation-input bundle) --
 * mirrors `StaticGeometryCandidateRequest`'s own "always supply the full
 * request shape, even for outcomes that never end up using every field"
 * discipline.
 *
 * `vertexCount` is the FINAL candidate's own indexed vertex-domain size
 * -- `positions.length` must equal `vertexCount * 3`, `normals.length`
 * must equal `vertexCount * 3`, `effectiveUv.length` must equal
 * `vertexCount * 2` (checked BEFORE the third-party call is ever invoked
 * -- governing task: "verify normal count == final candidate vertex-
 * domain count and uv element count == candidate vertex-domain count
 * before invoking the third-party implementation; fail closed on
 * mismatch").
 */
export interface TangentRepairRequest {
  readonly necessityEvidence: TangentNecessityEvidence;
  readonly identity: GeometryAnalysisIdentity;
  /** The already-computed `LogicalOutputIdentity` for this exact operation, echoed back unchanged on a `REGENERATED` outcome's candidate -- never computed or derived by this package (mirrors `StaticGeometryCandidateRequest.logicalOutputIdentity`'s own passthrough-only discipline). */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /** The FINAL candidate's own vertex-domain size (never the prepared/pre-quantization size when Stage 40 changed it). */
  readonly vertexCount: number;
  /** The FINAL candidate's own triangle-family indices -- Stage-40-final when Stage 40 ran, Stage-30-final otherwise. Never the original source indices. */
  readonly indices: NumericBuffer;
  /** The FINAL candidate's own flattened vec3 positions -- Stage-40-quantized when Stage 40 ran, prepared (pre-Stage-40) positions otherwise. Never `preparedPositions`/pre-quantization positions when a real Stage-40 GENERATED candidate exists. */
  readonly positions: NumericBuffer;
  /** Flattened vec3 normals over the SAME final vertex domain as `positions`. A hard precondition -- absence is the caller's own responsibility to detect and report as `REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE` (necessity layer) before this request is ever constructed. */
  readonly normals: NumericBuffer;
  /** Flattened vec2 UV coordinates, over the SAME final vertex domain, from the EFFECTIVE normal-texture UV set the caller already resolved (never `TEXCOORD_0` hard-coded by this package). */
  readonly effectiveUv: NumericBuffer;
  readonly resourceBudget: TangentRegenerationResourceBudget;
}

/** Real, version-distinguishing evidence for the exact admitted tangent-generation implementation -- never a bare, unversioned `"meshoptimizer"` string (mirrors `StaticGeometryCandidateSimplifierEvidence`). */
export interface TangentRegenerationGeneratorEvidence {
  readonly implementationCapability: "TANGENT_REGENERATION";
  /** e.g. `"meshoptimizer@1.2.0+rsp6fd-tangents-adapter-v1"`. */
  readonly implementationVersion: string;
  /** `LOGICALLY_DETERMINISTIC`, never `BITWISE_DETERMINISTIC`, unless independently proven byte-identical across every supported host -- not claimed here (governing task: never claim BITWISE_DETERMINISTIC without proof; default to the weakest truthful class). */
  readonly determinismClass: "LOGICALLY_DETERMINISTIC";
}

/**
 * A successfully generated, owned, indexed-vertex-domain tangent
 * accessor -- one VEC4 (xyz normalized, w exactly +-1) per vertex in the
 * FINAL candidate's own vertex domain (`tangents.length === vertexCount * 4`).
 * This is DERIVED evidence only -- binding it onto a real glTF primitive
 * is the intake-layer adapter's own, separate responsibility (see
 * `tangent-regeneration-adapter.ts`), performed only after this
 * candidate's own generation AND the caller's own vertex-domain-
 * compatibility proof (`collapseCornerTangentsToVertexDomain`, below)
 * have both already succeeded.
 */
export interface TangentRegenerationCandidate {
  readonly contractVersion: TangentRegenerationContractVersion;
  readonly identity: GeometryAnalysisIdentity;
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  readonly tangents: Float32Array;
  readonly vertexCount: number;
  readonly generator: TangentRegenerationGeneratorEvidence;
}

/**
 * The final, already-combined tangent-repair outcome (governing task
 * §68's own "Final-tangent result contract"): three success kinds
 * (`NOT_REQUIRED`/`PRESERVED`/`REGENERATED`) and five failure kinds
 * (`INPUT_UNAVAILABLE`/`CAPABILITY_UNAVAILABLE`/`RESOURCE_LIMIT`/
 * `VERTEX_DOMAIN_SPLIT_REQUIRED`/`INVALID_IMPLEMENTATION_OUTPUT`) -- no
 * unnecessary new variant beyond this set, and none of the existing
 * `StaticGeometryCandidateOutcome`/`GeometryPrecisionCandidateOutcome`
 * kinds is reused/overloaded with a false tangent-specific meaning.
 * Produced ONLY by `repairTangentsForCandidate` (`tangent-regeneration.ts`)
 * -- never constructed piecemeal by a caller.
 */
export type TangentRepairOutcome =
  | { readonly kind: "NOT_REQUIRED"; readonly reason: string }
  | { readonly kind: "PRESERVED"; readonly reason: string }
  | { readonly kind: "REGENERATED"; readonly candidate: TangentRegenerationCandidate }
  | { readonly kind: "INPUT_UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "CAPABILITY_UNAVAILABLE"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string }
  /**
   * The governing task's own flagged CRITICAL correctness point: corners
   * that map to the same indexed vertex disagree (not within exact
   * Float32 VEC4 agreement) on their generated tangent. Never averaged,
   * never picked-first/last, never silently discarded, and never
   * resolved by introducing an undocumented epsilon merge threshold.
   * Vertex splitting itself is explicitly out of RSP-6F-D's scope (would
   * change stored vertex count/indices/attribute ownership/Stage-30
   * topology identity/preservation evidence/candidate identity/shared-
   * accessor behavior) -- this outcome reports the need for it without
   * ever performing it.
   */
  | { readonly kind: "VERTEX_DOMAIN_SPLIT_REQUIRED"; readonly reason: string; readonly metrics: VertexDomainSplitMetrics }
  | { readonly kind: "INVALID_IMPLEMENTATION_OUTPUT"; readonly reason: string };

/** Honest, minimal diagnostic evidence for a `VERTEX_DOMAIN_SPLIT_REQUIRED` outcome -- counts only, never the actual disagreeing tangent values (which carry no useful caller-facing meaning outside this package's own internal debugging). */
export interface VertexDomainSplitMetrics {
  readonly vertexCount: number;
  /** Number of distinct indexed vertices for which at least two referencing corners disagree (not exact-Float32-VEC4-equal) on their generated tangent. */
  readonly disagreeingVertexCount: number;
  /** The first (lowest-indexed) disagreeing vertex index -- deterministic and reproducible, useful for a caller's own diagnostic message, never implying it is the only one. */
  readonly firstDisagreeingVertexIndex: number;
}
