/**
 * RSP-6C: the pure, Prep-owned request/result contract for one static-
 * geometry-candidate generation (index-only meshoptimizer-baseline
 * simplification over an already RSP-6B-prepared vertex domain). Mirrors
 * `preparation-types.ts`'s own discipline exactly: headless, deterministic
 * given the same admitted toolchain, serializable at the public boundary,
 * and never exposes a glTF-Transform `Document`, meshoptimizer runtime
 * object, worker handle, or filesystem handle (RSP-6C §7/§16).
 *
 * CORR1 (2026-09-24) -- `LogicalOutputIdentity` IS carried, as an opaque,
 * caller-supplied PASSTHROUGH value only: this pure package still never
 * COMPUTES a `LogicalOutputIdentity` -- it has no `RecipeHash`/
 * `ToolchainIdentity` concept at all, and never will; those require a
 * `ResolvedRecipe` (`@retrostage-prep/translation-core`) and a
 * `ToolchainManifest` (`@retrostage-prep/processing-ir`), neither of which
 * exists below the trusted orchestration layer. What CORR1 changed is
 * narrower: the trusted caller -- the intake-layer
 * `geometry-candidate-operation-definition.ts` integration, which already
 * has `ResolvedRecipe.recipeHash` and computes `ToolchainIdentity` from its
 * own admitted `MESH_SIMPLIFICATION` capability -- calls the existing
 * `computeLogicalOutputIdentity()` (RSP-4, `@retrostage-prep/processing-ir`)
 * BEFORE ever constructing a `StaticGeometryCandidateRequest`, and this
 * package now threads that already-computed value through unchanged:
 * `StaticGeometryCandidateRequest.logicalOutputIdentity` in,
 * `StaticGeometryCandidate.logicalOutputIdentity` out, byte-for-byte
 * identical, never recomputed, never derived from any other field. See
 * docs/architecture/RSP-6C_STATIC_GEOMETRY_CANDIDATE_CORE.md, "Candidate
 * identity", for the full reasoning behind this passthrough-only placement.
 */
import type { LogicalOutputIdentity } from "@retrostage-prep/contracts";
import type { GeometryAnalysisIdentity, NumericBuffer } from "./primitive-input.ts";
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import type { GeometryPreparationResult } from "./preparation-types.ts";
import type { StaticGeometryCandidateVersion } from "./static-candidate-version.ts";

/**
 * RSP-6C §14: an explicit, caller-supplied domain processing budget --
 * this package never invents its own default (mirrors
 * `GeometryAnalysisResourceBudget`'s own discipline). Checked BEFORE any
 * defensive buffer copy or simplifier initialization/call, so an
 * oversized candidate never reaches the WASM simplifier at all (CORR1:
 * also checked before this package's own O(N) element-level shape scans
 * -- see `static-candidate.ts`'s own doc comment on step ordering).
 */
export interface GeometryCandidateResourceBudget {
  readonly maxInputVertexCount: number;
  readonly maxInputTriangleCount: number;
}

/**
 * RSP-6C §13: explicit, caller-supplied simplification target -- never a
 * product preset/ladder (Conservative/Balanced/Aggressive is RSP-6D's own
 * concern). `targetTriangleCount` must be a positive integer strictly
 * below the current prepared triangle count for a real reduction request;
 * `targetError` must be finite and satisfy `0 <= targetError <= 1` (CORR1:
 * the exact range the admitted meshoptimizer baseline `simplify()` API
 * supports -- values above `1` are rejected as `INVALID_REQUEST`, never
 * silently clamped). Neither has a hidden implementation-chosen default --
 * both are validated present and well-formed by
 * `createStaticGeometryCandidate` before any simplifier call (RSP-6C test
 * matrix item E).
 */
export interface StaticGeometryCandidateSimplificationRequest {
  readonly targetTriangleCount: number;
  readonly targetError: number;
}

/**
 * RSP-6C §11: the pure/headless candidate request. Proves (RSP-6C §11
 * points 1-6, each enforced by `createStaticGeometryCandidate` itself,
 * never merely assumed from a caller-supplied boolean):
 *
 *  1. the primitive identity is known (`identity`);
 *  2. the supplied `geometryPreparationResult` belongs to that EXACT
 *     identity (`geometryPreparationResult.identity` is compared
 *     field-for-field against `identity`; a mismatch fails closed with
 *     `IDENTITY_MISMATCH`, never silently trusted -- RSP-6C §11 "Do not
 *     trust only a caller-supplied boolean such as `ready: true`");
 *  3. `geometryPreparationResult.readyForDownstreamSimplification === true`
 *     (re-read from the real RSP-6B result itself, never a second,
 *     independently-suppliable flag);
 *  4. the input is supported by this slice (RSP-6C §12 -- indexed
 *     TRIANGLES only, checked against `mode`/`indexed` below);
 *  5. explicit simplification parameters were supplied (`simplification`);
 *  6. the input falls inside an explicit domain processing budget
 *     (`domainResourceBudget`).
 */
export interface StaticGeometryCandidateRequest {
  readonly identity: GeometryAnalysisIdentity;
  /**
   * CORR1: the already-computed `LogicalOutputIdentity` for this EXACT
   * operation, supplied by the trusted caller and echoed back unchanged
   * on the returned `StaticGeometryCandidate` -- never computed, never
   * derived, never validated for internal consistency by this package
   * (that is the caller's own RSP-4 exit-equation responsibility). See
   * this module's own doc comment.
   */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /** The real RSP-6B preparation result for this exact primitive -- consumed directly, never re-derived (RSP-6C §11/§25: "Do not reimplement RSP-6B readiness logic. Do not duplicate eligibility logic."). */
  readonly geometryPreparationResult: GeometryPreparationResult;
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  /** The PREPARED (post-RSP-6B, pre-RSP-6C) vertex count -- `positions.length` must equal `vertexCount * 3`. */
  readonly vertexCount: number;
  /** Flattened vec3 positions for the PREPARED vertex domain. Never mutated by this package (RSP-6C §15) -- a defensive copy is always made before any third-party call. */
  readonly positions: NumericBuffer;
  /** Flattened triangle-family indices for the PREPARED vertex domain. Never mutated by this package (RSP-6C §15). */
  readonly indices: NumericBuffer;
  readonly simplification: StaticGeometryCandidateSimplificationRequest;
  readonly domainResourceBudget: GeometryCandidateResourceBudget;
}

/**
 * RSP-6C §20: honest, layered metrics -- keeps RSP-6B's own prior
 * technical-cleanup counts (`preparedVertexCountBeforeSimplification`/
 * `preparedTriangleCountBeforeSimplification`, i.e. the RSP-6B-prepared
 * baseline THIS candidate started from) strictly separate from what this
 * slice's own simplification actually did. Never conflates a technical-
 * cleanup-driven count change (RSP-6B) with an aesthetic/complexity-
 * reduction one (RSP-6C) -- see this package's own
 * `GeometryPreparationMetrics.countsChangedOnlyDueToTechnicalCleanup`
 * doc comment for the equivalent RSP-6B-side discipline this mirrors.
 */
export interface StaticGeometryCandidateMetrics {
  readonly preparedVertexCountBeforeSimplification: number;
  readonly preparedTriangleCountBeforeSimplification: number;
  /** RSP-6C §21: unchanged from `preparedVertexCountBeforeSimplification` by construction -- this slice never compacts the vertex domain. */
  readonly candidateStoredVertexCount: number;
  /** RSP-6C §21: the number of DISTINCT vertex indices the candidate's own index buffer actually references -- may be smaller than `candidateStoredVertexCount` (unused-but-retained vertices are not a failure -- RSP-6C §4/§21). */
  readonly candidateReferencedVertexCount: number;
  readonly candidateTriangleCount: number;
  readonly inputIndexCount: number;
  readonly candidateIndexCount: number;
  readonly simplificationRemovedTriangleCount: number;
  /** `simplificationRemovedTriangleCount / preparedTriangleCountBeforeSimplification`, or `0` when the denominator is `0`. A topology metric only -- RSP-6C §20 "Do not label reduction fraction 'quality'." */
  readonly simplificationReductionFraction: number;
  readonly requestedTargetTriangleCount: number;
  /** Whether `candidateTriangleCount <= requestedTargetTriangleCount` was actually achieved -- the baseline simplifier is allowed to stop above target (RSP-6C §8/§37); this is never forced or retried into `true`. */
  readonly targetReached: boolean;
  /** The raw second return value of meshoptimizer's `MeshoptSimplifier.simplify(...)` call, reported verbatim. RSP-6C §20: "Do not label meshoptimizerResultError 'silhouette deviation'. It is NOT RSP-6E silhouette evidence." -- a pure topology-error metric from the admitted third-party algorithm, nothing more. */
  readonly meshoptimizerResultError: number;
}

/** RSP-6C §19: real, version-distinguishing evidence for the exact admitted simplifier implementation -- never a bare, unversioned `"meshoptimizer"` string (RSP-6C §19 explicit instruction). */
export interface StaticGeometryCandidateSimplifierEvidence {
  readonly implementationCapability: "MESH_SIMPLIFICATION";
  /** e.g. `"meshoptimizer@1.2.0+rsp6c-adapter-v1"` -- distinguishes the exact admitted upstream package version AND this package's own adapter version, so an upstream algorithm update can never silently collide with an older `LogicalOutputIdentity` (RSP-6C §19). */
  readonly implementationVersion: string;
  /** RSP-6C §19: `LOGICALLY_DETERMINISTIC`, never `BITWISE_DETERMINISTIC`, unless independently proven byte-identical across every supported host -- not claimed here. */
  readonly determinismClass: "LOGICALLY_DETERMINISTIC";
}

/**
 * RSP-6C §17: a successful, DERIVED static-geometry candidate --
 * `GENERATED` evidence only, never adopted/canonical project data (RSP-6C
 * §32).
 */
export interface StaticGeometryCandidate {
  readonly candidateVersion: StaticGeometryCandidateVersion;
  readonly identity: GeometryAnalysisIdentity;
  /** CORR1: the exact `request.logicalOutputIdentity` value, echoed back unchanged (pure passthrough -- see this module's own doc comment). */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /** The simplified triangle index buffer -- references a subset of the PREPARED vertex domain (`request.positions`); that vertex domain itself is never compacted or remapped by this slice (RSP-6C §4/§21). */
  readonly indices: Uint32Array;
  readonly metrics: StaticGeometryCandidateMetrics;
  readonly simplifier: StaticGeometryCandidateSimplifierEvidence;
}

/**
 * RSP-6C §22: an explicit discriminated outcome rather than throwing for
 * every expected unsupported/rejected state (exceptions are reserved for
 * genuine internal invariant failures). `IDENTITY_MISMATCH` is this
 * package's own addition, beyond §22's minimum list (§22 itself says
 * "Exact names are implementation-owned") -- mirroring RSP-6B's own
 * worker-level `IDENTITY_MISMATCH` outcome (RSP-6C §26 "keep CORR3
 * hardening"), pushed down one layer earlier into this pure function
 * itself as an additional, cheap, always-available check.
 */
export type StaticGeometryCandidateOutcome =
  | { readonly kind: "GENERATED"; readonly candidate: StaticGeometryCandidate }
  /** RSP-6C §22/§37: a legitimate outcome, not a failure -- the baseline simplifier is allowed to stop before reaching the requested target, and this slice never secretly escalates to a more destructive algorithm to force a reduction. `metrics` still reports the honestly-achieved (zero-or-near-zero) result. */
  | { readonly kind: "NO_REDUCTION"; readonly reason: string; readonly metrics: StaticGeometryCandidateMetrics }
  | { readonly kind: "NOT_READY_FOR_SIMPLIFICATION"; readonly reason: string }
  | { readonly kind: "UNSUPPORTED_PRIMITIVE"; readonly reason: string }
  | { readonly kind: "RESOURCE_LIMIT"; readonly reason: string }
  | { readonly kind: "SIMPLIFIER_UNSUPPORTED"; readonly reason: string }
  | { readonly kind: "INVALID_REQUEST"; readonly reason: string }
  | { readonly kind: "IDENTITY_MISMATCH"; readonly reason: string };
