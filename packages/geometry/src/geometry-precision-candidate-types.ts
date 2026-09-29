/**
 * RSP-6F-B: the pure, Prep-owned Stage-40 "Geometry Precision candidate"
 * request/result contract -- the real, glTF-neutral wrapper around
 * RSP-6F-A's pure `quantizePositions` core that turns an already-resolved
 * `ResolvedGeometryPrecisionParameters` + an already-resolved
 * `PositionQuantizationBasis` (both supplied by the caller -- see
 * `topologyBasisKind`'s own doc comment and RSP-6F-B §19: basis
 * resolution belongs to the glTF/intake integration layer, never to this
 * package) into a real, identity-carrying, serializable candidate over an
 * already-prepared/already-topology-resolved vertex domain.
 *
 * Mirrors `static-candidate-types.ts`'s own discipline exactly: headless,
 * deterministic given the same admitted toolchain, serializable at the
 * public boundary, and never exposes a glTF-Transform `Document`,
 * `Mesh`/`Primitive`/`Material`/accessor, worker handle, or filesystem
 * handle anywhere in this module (RSP-6F-B §10 "Do not expose glTF
 * Document / Primitive / Accessor / Mesh / worker handle / filesystem
 * path / third-party runtime object in the public candidate contract").
 *
 * `LogicalOutputIdentity` is threaded through as an opaque, caller-
 * supplied PASSTHROUGH value only -- mirrors `StaticGeometryCandidateRequest`
 * /`StaticGeometryCandidate`'s own CORR1 passthrough-only placement
 * exactly (see that module's own doc comment): this package still never
 * COMPUTES a `LogicalOutputIdentity` itself. That remains the trusted
 * intake-layer caller's own RSP-4 exit-equation responsibility (RSP-6F-B
 * §13/§53 -- the new `geometry-precision-recipe.ts` parser).
 */
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";
import type { GeometryAnalysisIdentity, NumericBuffer } from "./primitive-input.ts";
import type { GeometryPrecisionCandidateVersion } from "./geometry-precision-candidate-version.ts";
import type {
  GeometryQuantizationResourceBudget,
  PositionQuantizationBasis,
  PositionQuantizationMetrics,
  ResolvedGeometryPrecisionParameters,
} from "./geometry-precision-types.ts";

/**
 * RSP-6F-B §11: which real topology outcome this Stage-40 candidate
 * quantizes over. Both are legitimate, honest inputs to Stage 40 -- a
 * `NO_TOPOLOGY_REDUCTION` topology outcome never means "skip Stage 40"
 * (RSP-6F-B §11 "Do not make NO_REDUCTION mean skip Stage 40 entirely" --
 * a mesh may already have acceptable topology but still require
 * deliberate Geometry Precision reduction).
 *
 * - `GENERATED_TOPOLOGY_CANDIDATE`: the effective indices come from a
 *   real RSP-6C `StaticGeometryCandidateOutcome` of kind `"GENERATED"`
 *   (`StaticGeometryCandidate.indices`).
 * - `NO_TOPOLOGY_REDUCTION`: RSP-6C legitimately returned `"NO_REDUCTION"`
 *   -- the effective indices are the prepared (post-RSP-6B) effective
 *   index domain instead (RSP-6F-B §39: "the prepared effective index
 *   domain", read from the same live, RSP-6B-prepared primitive RSP-6C
 *   itself would have read from had it been asked to generate a
 *   candidate).
 *
 * This is a discriminant/label field only -- it never changes how
 * `createGeometryPrecisionCandidate` itself quantizes `preparedPositions`
 * (identical quantization logic either way); it exists purely so a
 * caller/evidence-consumer can tell which real upstream path this
 * candidate's `indices` actually came from, without re-deriving it.
 */
export type GeometryPrecisionTopologyBasisKind = "GENERATED_TOPOLOGY_CANDIDATE" | "NO_TOPOLOGY_REDUCTION";

const GEOMETRY_PRECISION_TOPOLOGY_BASIS_KIND_VALUES: ReadonlySet<GeometryPrecisionTopologyBasisKind> = new Set<GeometryPrecisionTopologyBasisKind>([
  "GENERATED_TOPOLOGY_CANDIDATE",
  "NO_TOPOLOGY_REDUCTION",
]);

export function isGeometryPrecisionTopologyBasisKind(value: unknown): value is GeometryPrecisionTopologyBasisKind {
  return typeof value === "string" && GEOMETRY_PRECISION_TOPOLOGY_BASIS_KIND_VALUES.has(value as GeometryPrecisionTopologyBasisKind);
}

/**
 * RSP-6F-B §75: the pure, headless Stage-40 candidate request. Proves
 * (each enforced by `createGeometryPrecisionCandidate` itself, never
 * merely assumed):
 *
 *  1. `topologyBasisKind` is one of the two legitimate values;
 *  2. `indices` is array-like, its length is a non-negative multiple of
 *     3, and every element is an integer index into the `preparedPositions`
 *     vertex domain (§75 "all indices integer, >= 0, < candidate vertex
 *     count");
 *  3. `preparedPositions` is array-like with a length that is a multiple
 *     of 3 (finite-value scanning itself remains `quantizePositions`'s
 *     own job -- never duplicated here, RSP-6F-A's contract already
 *     performs it);
 *  4. `parameters` is a well-formed `ResolvedGeometryPrecisionParameters`
 *     (delegates to `findResolvedGeometryPrecisionParametersInvalidity`,
 *     RSP-6F-A's own, unmodified validator -- never a second copy);
 *  5. `resourceBudget` is well-formed (delegates to
 *     `findGeometryQuantizationResourceBudgetInvalidity`, likewise
 *     unmodified/reused).
 *
 * Deliberately carries NO separate top-level `basis` field: when
 * `parameters.position.kind === "QUANTIZE"`, `parameters.position.basis`
 * already IS the one, single-source-of-truth basis -- a second,
 * independently-suppliable `basis` field here would risk silently
 * disagreeing with what `parameters` itself claims. (The returned
 * `GeometryPrecisionCandidate.basis` field below is a convenience
 * mirror, derived FROM `parameters` by this module itself, never an
 * independent input.)
 */
export interface GeometryPrecisionCandidateRequest {
  readonly identity: GeometryAnalysisIdentity;
  /** RSP-6F-B §13: the already-computed `LogicalOutputIdentity` for this EXACT Stage-40 operation, supplied by the trusted caller and echoed back unchanged -- never computed, never derived here. See this module's own doc comment. */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  readonly topologyBasisKind: GeometryPrecisionTopologyBasisKind;
  /** The prepared (post-RSP-6B) vec3 position domain -- the SAME prepared vertex domain the topology stage itself consumed (RSP-6F-B §74). Never mutated by this package. */
  readonly preparedPositions: NumericBuffer;
  /** The effective triangle-family indices for this Stage-40 candidate (RSP-6F-B §73/§38/§39) -- unchanged by quantization; quantization touches positions only. Never mutated by this package. */
  readonly indices: NumericBuffer;
  readonly parameters: ResolvedGeometryPrecisionParameters;
  readonly resourceBudget: GeometryQuantizationResourceBudget;
}

/**
 * RSP-6F-B §10: a successful, DERIVED Stage-40 Geometry Precision
 * candidate -- evidence only, never adopted/canonical project data
 * (RSP-6F-B §65 "No auto-adoption").
 */
export interface GeometryPrecisionCandidate {
  readonly candidateVersion: GeometryPrecisionCandidateVersion;
  readonly identity: GeometryAnalysisIdentity;
  /** CORR1-style passthrough: the exact `request.logicalOutputIdentity` value, echoed back unchanged. See this module's own doc comment. */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  readonly topologyBasisKind: GeometryPrecisionTopologyBasisKind;
  /** RSP-6F-B §73: unchanged from `request.indices`, but as an independent, owned copy (RSP-6F-B §43 "a Stage-40 candidate must own its returned buffers"). */
  readonly indices: Uint32Array;
  /** RSP-6F-A's own newly-allocated, owned `Float32Array` -- see `PositionQuantizationResult.positions`'s own doc comment (always a new buffer, even under the `"NONE"` policy). */
  readonly positions: Float32Array;
  readonly parameters: ResolvedGeometryPrecisionParameters;
  /**
   * RSP-6F-B §10/§23: convenience evidence mirrored from
   * `parameters.position` -- `undefined` exactly when
   * `parameters.position.kind === "NONE"` (no basis was used for this
   * candidate). Always internally consistent with `parameters` because it
   * is derived FROM `parameters` by `createGeometryPrecisionCandidate`
   * itself, never independently supplied by a caller.
   */
  readonly basis: PositionQuantizationBasis | undefined;
  readonly quantizationMetrics: PositionQuantizationMetrics;
  /** RSP-6F-A's own quantizer implementation evidence, reused verbatim (never re-derived) from `PositionQuantizationResult`. */
  readonly quantizer: {
    readonly implementationCapability: "GEOMETRY_POSITION_QUANTIZATION";
    readonly implementationVersion: string;
    readonly determinismClass: "LOGICALLY_DETERMINISTIC";
  };
}

/**
 * RSP-6F-B §42: an explicit discriminated outcome, never exceptions for
 * an expected unsupported/rejected state (RSP-6F-B §42 "Do not use
 * exceptions for expected unsupported/resource states").
 *
 * Deliberately a single `"GENERATED"` success kind, not a separate
 * `"NO_CHANGE"` -- RSP-6F-B §42 explicitly allows either choice ("can
 * legitimately result in NO_CHANGE or a GENERATED candidate whose values
 * equal source, depending on the cleanest existing convention. Be
 * consistent."). RSP-6F-A's own `quantizePositions` ALREADY resolved this
 * exact question for its own `"SUCCESS"` outcome: even under the
 * `"NONE"` policy it always returns a real, newly-allocated,
 * -0-canonicalized `Float32Array` result, never a distinct "nothing
 * happened" outcome kind (see `PositionQuantizationResult`'s own doc
 * comment). Reintroducing a separate `NO_CHANGE` kind one layer up would
 * contradict that already-settled RSP-6F-A convention for no benefit --
 * `candidate.parameters.position.kind` (`"NONE"` vs `"QUANTIZE"`) is
 * already the honest, always-present evidence for "was this a real
 * quantization or an explicit no-op", so this module stays consistent
 * with RSP-6F-A rather than inventing a second way to say the same thing.
 *
 * Deliberately NO `"IDENTITY_MISMATCH"` kind here either: unlike
 * `StaticGeometryCandidateOutcome` (which cross-checks its own
 * `request.identity` against a nested `request.geometryPreparationResult
 * .identity`), a `GeometryPrecisionCandidateRequest` carries only ONE
 * identity value with nothing else to cross-check it against internally
 * -- there is no second, independently-suppliable identity for this pure
 * function to compare. The real identity-binding check for Stage 40
 * happens where it has something real to compare against: once, at the
 * worker's own single up-front check (RSP-6F-B §26, unchanged from
 * RSP-6C), and again at the trusted-layer recipe parser
 * (`geometry-precision-recipe.ts`, mirroring
 * `geometry-candidate-ladder-recipe.ts`'s own `IDENTITY_MISMATCH`
 * outcome) -- never duplicated a third time here with nothing real to
 * check.
 */
export type GeometryPrecisionCandidateOutcome =
  | { readonly kind: "GENERATED"; readonly candidate: GeometryPrecisionCandidate }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string };
