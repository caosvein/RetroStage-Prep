/**
 * RSP-6D: the pure, Prep-owned, format-neutral candidate-ladder request/
 * assembly contract -- headless, deterministic given the same admitted
 * toolchain, serializable at the public boundary, and never exposes a
 * glTF-Transform `Document`, meshoptimizer runtime object, worker handle,
 * or filesystem handle. Mirrors `static-candidate-types.ts`'s own
 * discipline exactly (RSP-6C §7/§16 extended to the ladder layer).
 *
 * OWNERSHIP BOUNDARY (RSP-6D §8.A): this module never imports
 * `@retrostage-prep/project-domain`, `@retrostage-prep/translation-core`,
 * `@gltf-transform/core`, Electron, or Babylon -- it knows nothing about
 * `Recipe`/`ResolvedRecipe`, only about already-resolved, already-computed
 * identity VALUES (`RecipeHash`, `LogicalOutputIdentity`,
 * `GeometryAnalysisIdentity`). The trusted intake-layer parser
 * (`@retrostage-prep/intake`'s `geometry-candidate-ladder-recipe.ts`) is
 * the ONLY place that reads a real `ResolvedRecipe` and turns it into the
 * `CandidateLadderTierIntent` values this module accepts.
 *
 * NO PRODUCT NUMERIC PRESETS (RSP-6D §5, Source 05 OD-040): this module
 * defines NO Conservative/Balanced/Aggressive triangle ratio, target-
 * triangle formula, or targetError default anywhere. Every
 * `CandidateLadderTierIntent.simplification` value is an EXPLICIT,
 * caller-supplied {@link import("./static-candidate-types.ts").StaticGeometryCandidateSimplificationRequest}
 * (reused directly from RSP-6C -- never a second, RSP-6D-specific copy of
 * that shape, per RSP-6D §14/§21 "reuse existing RSP-6C validation
 * rules"). There is no code path in this package that can construct a
 * `CandidateLadderTierIntent` without one.
 *
 * NO NEW IDENTITY MECHANISM (RSP-6D §6): `recipeHash` and
 * `logicalOutputIdentity` are opaque, caller-supplied PASSTHROUGH values,
 * exactly like `StaticGeometryCandidateRequest.logicalOutputIdentity`
 * (RSP-6C CORR1) -- this module never computes, derives, or invents a
 * `CandidateHash` or any other RSP-6D-specific identity. The real
 * RSP-4 exit equation (`computeLogicalOutputIdentity`,
 * `@retrostage-prep/processing-ir`) is the only thing that ever produces
 * these values; see `@retrostage-prep/intake`'s
 * `geometry-candidate-ladder-recipe.ts` for where that call happens.
 */
import type { LogicalOutputIdentity, RecipeHash, ToolchainIdentity } from "@retrostage-prep/contracts";
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";
import type { StaticGeometryCandidateSimplificationRequest } from "./static-candidate-types.ts";
import type { CandidateLadderTier, CandidateLadderVersion } from "./candidate-ladder-version.ts";
import type {
  GeometryPreservationGatePolicy,
  GeometryPreservationReferenceView,
  GeometryPreservationThinPartPolicy,
} from "./geometry-preservation-types.ts";

/**
 * CORR1 Blocker C: the resolved recipe's own EVIDENCE-AFFECTING
 * preservation VALIDATION policy -- reference views, thin-part
 * thresholds, and gate thresholds -- as opposed to the SIMPLIFICATION-
 * side preservation intent already carried by
 * `CandidateLadderTierIntent.simplification.preservation`
 * ({@link import("./geometry-preservation-types.ts").GeometrySimplificationPreservationIntent}).
 * Both are resolved-recipe-owned and therefore both flow through
 * `operation.parameters` and participate in the SAME existing
 * `RecipeHash`/`LogicalOutputIdentity` mechanism -- no second identity
 * mechanism, no new hashing (RSP-6D §6 extended to RSP-6E validation
 * policy, CORR1 Blocker C). Resource/execution budgets
 * ({@link import("./geometry-preservation-types.ts").GeometryPreservationResourceBudget})
 * are DELIBERATELY excluded from this shape -- they bound HOW the
 * evaluation is computed (worker/job-level execution concerns), never
 * WHAT is aesthetically/semantically required, so they must never be
 * conflated with recipe-owned preservation policy (CORR1 Blocker C).
 *
 * OPTIONAL at the `CandidateLadderTierIntent` level: a tier may opt into
 * simplifier-side UV-seam/border locking (`simplification.preservation`)
 * without necessarily requesting a full raster-based preservation
 * EVALUATION -- `preservationValidation === undefined` means "this
 * tier's resolved recipe did not request preservation evaluation";
 * `referenceViews` may legitimately be an empty array even when this
 * object IS present (evaluation then measures only UV-seam/material-
 * boundary retention, never silhouette/thin-part).
 */
export interface GeometryCandidateLadderPreservationValidationPolicy {
  readonly referenceViews: readonly GeometryPreservationReferenceView[];
  readonly thinPartPolicy?: GeometryPreservationThinPartPolicy;
  readonly gatePolicy: GeometryPreservationGatePolicy;
}

/**
 * RSP-6D §6/§8.B: one tier's fully-resolved intent -- the semantic
 * equivalent of `ladderTier` + `targetTriangleCount` + `targetError`,
 * plus the exact identity values that resolved intent produced.
 * Immutable, plain data.
 */
export interface CandidateLadderTierIntent {
  readonly tier: CandidateLadderTier;
  /** The primitive this tier targets -- shared across every sibling tier in the same ladder (RSP-6D §22 cross-tier consistency; enforced by `assembleCandidateLadder`, never assumed). */
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  /** This tier's OWN `RecipeHash` -- deliberately DIFFERENT from its siblings' even when the numeric fixture parameters happen to be equal, because `ladderTier` itself participates in the resolved recipe's operation parameters (RSP-6D §6). Reused/passthrough only -- never recomputed here. */
  readonly recipeHash: RecipeHash;
  /**
   * This tier's OWN `LogicalOutputIdentity`, computed by the caller via
   * the existing, unmodified RSP-4 `computeLogicalOutputIdentity` exit
   * equation (RSP-6D §6/§14). Reused/passthrough only -- never
   * recomputed here.
   *
   * CORR3 Blocker 1: when this tier's resolved recipe ALSO carries a
   * materially-executed Stage-40 Geometry Precision operation, this
   * value is the Stage-30 TOPOLOGY INTERMEDIATE's own identity --
   * computed from a narrower, topology-operation-scoped identity input
   * (see `@retrostage-prep/intake`'s `geometry-candidate-ladder-recipe.ts`'s
   * own `computeTopologyIntermediateRecipeHash`) -- deliberately
   * DIFFERENT from the Stage-40 final candidate's own
   * `GeometryPrecisionTierIntent.logicalOutputIdentity`. When Stage 40
   * does not exist for this tier (the ordinary, legacy, topology-only
   * case), this remains exactly what it always was: the whole-recipe
   * `LogicalOutputIdentity`, byte-identical to pre-CORR3 behavior. This
   * field never represents Stage-40 output semantics either way -- it
   * always names "what THIS stage's own output logically is."
   */
  readonly logicalOutputIdentity: LogicalOutputIdentity;
  /**
   * CORR3 Blocker 1: this tier's OWN already-computed `ToolchainIdentity`
   * -- the SAME value the caller passed into `computeLogicalOutputIdentity`
   * to produce `logicalOutputIdentity` above. Reused/passthrough only,
   * never recomputed here. Exists so a caller pairing this ladder intent
   * with a separately-parsed `GeometryPrecisionTierIntent` (see
   * `@retrostage-prep/intake`'s `geometry-precision-recipe.ts`) can prove
   * -- via a direct equality check, no new identity mechanism -- that
   * both intents were computed against the same admitted toolchain,
   * without relying on `logicalOutputIdentity` equality (which, after
   * CORR3, legitimately DIFFERS between this tier's own topology
   * intermediate and its Geometry Precision counterpart's final
   * identity whenever Stage 40 materially exists).
   */
  readonly toolchainIdentity: ToolchainIdentity;
  /** RSP-6C's own explicit, no-hidden-default simplification request, reused directly (RSP-6D §5/§14). */
  readonly simplification: StaticGeometryCandidateSimplificationRequest;
  /**
   * CORR1 Blocker C: this tier's resolved-recipe-owned preservation
   * VALIDATION policy (reference views / thin-part thresholds / gate
   * thresholds) -- `undefined` when preservation evaluation was not
   * requested for this tier. Participates in this tier's OWN
   * `recipeHash`/`logicalOutputIdentity` above exactly like
   * `simplification` does (both flow from the same resolved recipe's
   * `SimplifyMesh.parameters`), never a second, independently-hashed
   * value.
   */
  readonly preservationValidation?: GeometryCandidateLadderPreservationValidationPolicy;
  /**
   * RSP-6G-B1: present (and exactly `true`) iff this tier's resolved
   * recipe carries one enabled, validated `AssetSafeCleanup` operation
   * (`@retrostage-prep/intake`'s `asset-safe-cleanup-recipe.ts`). The
   * cleanup operation participates in this tier's OWN
   * `recipeHash`/`logicalOutputIdentity` exactly like every other recipe
   * operation does -- this flag never carries identity by itself; it
   * exists so the ladder execution layer can prove, structurally and
   * without a caller-supplied side map, that the recipe requested
   * cleanup and therefore that the worker payload MUST request it too
   * (a recipe-derived identity can never claim cleanup that the
   * execution silently skipped). ABSENT for every legacy tier
   * (byte-for-byte as before RSP-6G-B1); `false` is deliberately not
   * representable.
   */
  readonly assetSafeCleanupRequested?: true;
}

/**
 * RSP-6D §8.C: an assembled, validated, canonically-ordered ladder --
 * exactly one entry per canonical tier, all sharing one governed
 * source/selection/primitive basis. Immutable / plain-data at the public
 * boundary (RSP-6D §8.A/§26).
 */
export interface CandidateLadderAssembly {
  readonly ladderVersion: CandidateLadderVersion;
  /** The one shared primitive identity every tier in `tiers` was independently verified to target (RSP-6D §22). */
  readonly geometryAnalysisIdentity: GeometryAnalysisIdentity;
  /** Exactly `CANDIDATE_LADDER_TIERS.length` entries, always in canonical tier order (`Conservative`, `Balanced`, `Aggressive`) regardless of the order `assembleCandidateLadder`'s caller supplied them in (RSP-6D §8.C). */
  readonly tiers: readonly CandidateLadderTierIntent[];
}

/**
 * RSP-6D §8.C/§22: an explicit discriminated assembly outcome rather than
 * throwing for every expected rejected state -- mirrors
 * `StaticGeometryCandidateOutcome`'s own discipline (RSP-6C §22).
 */
export type CandidateLadderAssemblyOutcome =
  | { readonly kind: "ASSEMBLED"; readonly ladder: CandidateLadderAssembly }
  /** CORR1 BLOCKER 2: an entry's `tier` is not one of the closed `CandidateLadderTier` vocabulary -- fails closed rather than silently dropping the entry from the canonical-order output. */
  | { readonly kind: "UNSUPPORTED_TIER"; readonly reason: string }
  | { readonly kind: "DUPLICATE_TIER"; readonly reason: string }
  | { readonly kind: "MISSING_TIER"; readonly reason: string }
  | { readonly kind: "CROSS_SOURCE_MISMATCH"; readonly reason: string }
  | { readonly kind: "CROSS_SELECTION_MISMATCH"; readonly reason: string }
  | { readonly kind: "CROSS_PRIMITIVE_MISMATCH"; readonly reason: string };
