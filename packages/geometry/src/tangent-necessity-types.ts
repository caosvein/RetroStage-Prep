/**
 * RSP-6F-D: the pure, Prep-owned, format-neutral evidence contract for
 * the tangent-correctness NECESSITY decision -- "should tangent data be
 * (re)generated for this primitive at all", strictly separate from
 * "how do we actually generate it" (`tangent-regeneration-types.ts`).
 * No glTF/`Material`/`TextureInfo`/`Primitive`/accessor concept anywhere
 * in this module (mirrors `static-candidate-types.ts`'s own "no
 * glTF-Transform Document" discipline) -- every field here is a plain,
 * already-resolved boolean/string fact the caller (the intake-layer
 * adapter, which DOES know about glTF materials/textures/accessors)
 * computes and supplies.
 *
 * Source-16 tangent rule (governing task, restated): preserve existing
 * valid tangents unless an explicit operation requires otherwise;
 * regenerate ONLY when topology/geometry changed AND tangent-dependent
 * material detail remains. Never regenerate merely because a TANGENT
 * accessor exists, merely because a material exists, or merely because
 * Geometry Precision ran. `evaluateTangentNecessity` (`tangent-necessity.ts`)
 * is the single, pure decision function that enforces exactly this rule
 * from the evidence below -- see that module's own doc comment for the
 * full truth table and the anti-heuristic regressions it was built to
 * satisfy.
 */

/**
 * Real, already-resolved evidence about ONE primitive's tangent-space
 * situation -- every field is a genuine fact the caller derived from live
 * data, never a caller-supplied intent/preference. In particular this is
 * NOT "should I regenerate" (a caller must never pre-decide the answer
 * and pass it in as if it were evidence) -- it is strictly "what is true"
 * evidence the necessity function itself reasons about.
 */
export interface TangentNecessityEvidence {
  /**
   * Whether this primitive's actually-bound material genuinely uses
   * tangent-space normal-map detail -- resolved from the real bound
   * material's own normal-texture usage, NEVER inferred from a filename,
   * a material name, or the mere presence/absence of a TANGENT/NORMAL
   * accessor (governing task, explicit prohibition). `false` when the
   * primitive has no bound material, or the bound material has no
   * normal texture at all.
   */
  readonly materialUsesTangentSpaceDetail: boolean;
  /** Whether this primitive currently carries a TANGENT accessor (regardless of whether it is still valid for the CURRENT topology/positions -- that is a separate question this evidence does not answer; validity is expressed instead via `topologyChanged`/`positionsChanged`). */
  readonly existingTangentPresent: boolean;
  /** Whether Stage-30 topology actually changed for this primitive's final candidate -- `true` only for a real `GENERATED` topology outcome with changed indices; `false` for `NO_REDUCTION`. Never `true` for `SIMPLIFIER_EMPTY_RESULT` -- that outcome carries no candidate at all, so this evidence (and therefore tangent repair) is never constructed for it in the first place (the worker gates tangent evaluation on the same `simplifierActuallyRan` condition Stage 40 itself uses). */
  readonly topologyChanged: boolean;
  /** Whether Stage-40 Geometry Precision actually changed at least one vertex's stored position for this primitive's final candidate -- real evidence (`quantizationMetrics.changedVertexCount > 0`), never merely "Geometry Precision was requested" or "quantization ran". `false` when Geometry Precision was not requested at all, or ran but changed nothing. */
  readonly positionsChanged: boolean;
  /**
   * RSP-6G-B2 (ADDITIVE, optional -- absent means `false`, so every
   * pre-RSP-6G-B evidence value, and therefore every legacy decision,
   * is byte-for-byte unchanged): whether Stage-40 attribute quantization
   * actually changed at least one vertex's stored NORMAL for this
   * primitive's final candidate -- real evidence
   * (`normal.metrics.changedVertexCount > 0` of a GENERATED attribute
   * candidate), never merely "attribute quantization was requested". A
   * changed normal invalidates an existing TANGENT's correctness exactly
   * as a changed position does.
   */
  readonly normalsChanged?: boolean;
  /**
   * RSP-6G-B2 (ADDITIVE, optional -- absent means `false`): whether
   * Stage-40 attribute quantization actually changed at least one
   * coordinate of the EFFECTIVE normal-texture UV set (the set resolved
   * by `resolveEffectiveNormalTextureTexCoord`) for this primitive's
   * final candidate. A change to any OTHER TEXCOORD set (for example an
   * unrelated lightmap `TEXCOORD_1`) is deliberately NOT this fact and
   * must never force regeneration.
   */
  readonly effectiveUvChanged?: boolean;
  /** Whether this primitive currently carries a NORMAL accessor -- a hard precondition for tangent generation (positions+normals+UV set are all required); tangent generation never falls back to a hidden/flat/recomputed normal. */
  readonly normalSemanticAvailable: boolean;
  /**
   * Whether the EFFECTIVE normal-texture UV set (resolved by the caller
   * from `normalTexture.texCoord`, honoring the glTF default of
   * `TEXCOORD_0` when absent, and from any representable
   * `KHR_texture_transform` `texCoord` override) both exists as a real
   * accessor on this primitive AND was itself representable by the
   * current pipeline (a non-representable `KHR_texture_transform`
   * override -- e.g. a non-identity offset/rotation/non-uniform-scale on
   * the SAME `TextureInfo` -- is resolved as `false` here by the caller,
   * never silently ignored or approximated; see
   * `tangent-necessity-adapter.ts`'s own doc comment for the full
   * representability rule). `false` whenever `materialUsesTangentSpaceDetail`
   * is `true` but no safely-representable, accessor-backed UV set could
   * be resolved.
   */
  readonly effectiveTexcoordSemanticAvailable: boolean;
}

/**
 * The necessity decision itself -- four conceptually distinct outcomes
 * per the governing task, expressed here as the concrete, already-final
 * semantic labels a caller can report directly (rather than a separate
 * "is regeneration required" boolean plus a second "was the existing
 * tangent still valid" boolean the caller would have to reconcile
 * itself): `NOT_REQUIRED` (tangent-space detail is not relevant to this
 * primitive at all -- an existing TANGENT accessor, if any, is left
 * completely untouched, neither validated nor regenerated),
 * `PRESERVED` (tangent-space detail IS relevant, and the existing
 * TANGENT accessor remains valid for the current topology/positions --
 * nothing is regenerated), `REGENERATION_REQUIRED` (tangent-space detail
 * is relevant and the existing tangent -- if any -- can no longer be
 * trusted; a real generation attempt must run), and
 * `REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE` (regeneration is
 * required by the same rule, but a hard precondition -- NORMAL semantic,
 * or a safely-resolvable effective UV set -- is not available, so
 * generation cannot even be attempted; this is a distinct, explicit
 * failure evidence, never silently downgraded to `NOT_REQUIRED`).
 * `REGENERATION_REQUIRED_BUT_CAPABILITY_UNAVAILABLE` is deliberately NOT
 * a member of this type -- capability availability is a host/runtime
 * fact, not evidence this pure evidence-only function reasons about; see
 * `tangent-regeneration.ts`'s own `repairTangentsForCandidate`, which
 * combines a `REGENERATION_REQUIRED` decision from this function with a
 * live `ensureMeshoptimizerTangentsReady()` check to produce the full,
 * six-kind `TangentRepairOutcome`.
 */
export type TangentNecessityDecision =
  | { readonly kind: "NOT_REQUIRED"; readonly reason: string }
  | { readonly kind: "PRESERVED"; readonly reason: string }
  | { readonly kind: "REGENERATION_REQUIRED"; readonly reason: string }
  | { readonly kind: "REGENERATION_REQUIRED_BUT_INPUT_UNAVAILABLE"; readonly reason: string };
