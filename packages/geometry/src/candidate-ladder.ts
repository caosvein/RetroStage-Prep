/**
 * RSP-6D §8.C: `assembleCandidateLadder` -- the pure, headless assembly/
 * validation entry point that turns a set of independently-produced
 * {@link CandidateLadderTierIntent} values into one validated, canonically-
 * ordered {@link CandidateLadderAssembly}. Mirrors `static-candidate.ts`'s
 * own discipline: every rejected state is an explicit
 * `CandidateLadderAssemblyOutcome` (RSP-6C §22 precedent), never a thrown
 * `Error`, because a duplicate/missing/cross-source tier set is an
 * expected caller-input condition, not an internal invariant violation.
 *
 * This function does not call any RSP-6C simplification API, does not
 * touch a worker, and does not import `@retrostage-prep/project-domain`
 * or `@retrostage-prep/translation-core` -- see `candidate-ladder-types.ts`'s
 * own doc comment for the full ownership-boundary reasoning.
 */
import { CANDIDATE_LADDER_TIERS, CANDIDATE_LADDER_VERSION, isCandidateLadderTier, type CandidateLadderTier } from "./candidate-ladder-version.ts";
import type {
  CandidateLadderAssembly,
  CandidateLadderAssemblyOutcome,
  CandidateLadderTierIntent,
  GeometryCandidateLadderPreservationValidationPolicy,
} from "./candidate-ladder-types.ts";
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";
import type { StaticGeometryCandidateSimplificationRequest } from "./static-candidate-types.ts";
import type {
  GeometryPreservationConstraintViolationDisposition,
  GeometryPreservationGatePolicy,
  GeometrySimplificationPreservationIntent,
} from "./geometry-preservation-types.ts";

/**
 * CORR1 BLOCKER 2 / CORR2: a narrow, explicit-field snapshot of the
 * caller-owned {@link GeometryAnalysisIdentity} an assembled ladder (or a
 * parsed tier intent -- see below) executes against -- deliberately NOT a
 * generic/deep-freeze utility (RSP-6D never imports
 * `@retrostage-prep/project-domain` merely to obtain one), just a plain
 * object literal enumerating this package's own, already-closed
 * `GeometryAnalysisIdentity` shape, then frozen.
 *
 * CORR2: exported (not package-private) so
 * `@retrostage-prep/intake`'s own `parseCandidateLadderTierIntent()` can
 * reuse this SAME snapshot function as its own, independent, parse-time
 * defense-in-depth layer -- rather than inventing a second, parallel
 * snapshot implementation. The trusted path is therefore protected
 * TWICE, each call site independently invoking this one function at its
 * own boundary:
 *   ResolvedRecipe -> parseCandidateLadderTierIntent() [snapshot/freeze #1]
 *                  -> assembleCandidateLadder()        [snapshot/freeze #2]
 *                  -> execution
 * This guards against a caller mutating the original object it handed to
 * EITHER function after `RecipeHash`/`LogicalOutputIdentity` were already
 * computed against it -- whether that mutation happens between parse and
 * assembly, or after assembly.
 */
export function snapshotFrozenGeometryAnalysisIdentity(identity: GeometryAnalysisIdentity): GeometryAnalysisIdentity {
  return Object.freeze({
    sourceGraphHash: identity.sourceGraphHash,
    primitiveLocatorValue: identity.primitiveLocatorValue,
    meshLocatorValue: identity.meshLocatorValue,
    ...(identity.contentSelectionIdentityValue === undefined ? {} : { contentSelectionIdentityValue: identity.contentSelectionIdentityValue }),
  });
}

/**
 * CORR1 BLOCKER 2 / CORR2: the same narrow snapshot-and-freeze discipline
 * as {@link snapshotFrozenGeometryAnalysisIdentity}, for RSP-6C's own
 * already-closed {@link StaticGeometryCandidateSimplificationRequest}
 * shape -- the explicit `targetTriangleCount`/`targetError` pair a tier's
 * `RecipeHash`/`LogicalOutputIdentity` was computed against must not be
 * able to drift after the fact either. Exported for the same
 * two-layer-reuse reason as {@link snapshotFrozenGeometryAnalysisIdentity}
 * above.
 */
export function snapshotFrozenSimplification(simplification: StaticGeometryCandidateSimplificationRequest): StaticGeometryCandidateSimplificationRequest {
  return Object.freeze({
    targetTriangleCount: simplification.targetTriangleCount,
    targetError: simplification.targetError,
    ...(simplification.preservation === undefined ? {} : { preservation: snapshotFrozenPreservationIntent(simplification.preservation) }),
  });
}

/**
 * RSP-6E: the same snapshot-and-freeze discipline extended to the nested
 * `preservation` intent object -- CORR2's "the explicit field set a
 * tier's `RecipeHash`/`LogicalOutputIdentity` was computed against must
 * not be able to drift after the fact" applies just as much to this
 * nested object (and its own nested `attributeWeights` array) as it does
 * to the flat fields above. `attributeWeights` is itself frozen, and each
 * element within it is frozen too (RSP-6E's own object nests one level
 * deeper than RSP-6C/6D's plain scalar fields).
 */
export function snapshotFrozenPreservationIntent(preservation: GeometrySimplificationPreservationIntent): GeometrySimplificationPreservationIntent {
  return Object.freeze({
    mode: preservation.mode,
    protectPrimitiveBorders: preservation.protectPrimitiveBorders,
    protectUvSeams: preservation.protectUvSeams,
    attributeWeights: Object.freeze(preservation.attributeWeights.map((weight) => Object.freeze({ semantic: weight.semantic, weight: weight.weight }))),
    fallback: preservation.fallback,
  });
}

function freezeGateConstraint(
  constraint: { readonly limit: number; readonly onViolation: GeometryPreservationConstraintViolationDisposition },
): { readonly limit: number; readonly onViolation: GeometryPreservationConstraintViolationDisposition } {
  return Object.freeze({ limit: constraint.limit, onViolation: constraint.onViolation });
}

function snapshotFrozenGatePolicy(gatePolicy: GeometryPreservationGatePolicy): GeometryPreservationGatePolicy {
  return Object.freeze({
    ...(gatePolicy.maxSilhouetteXorOverUnion === undefined ? {} : { maxSilhouetteXorOverUnion: freezeGateConstraint(gatePolicy.maxSilhouetteXorOverUnion) }),
    ...(gatePolicy.maxLostSilhouetteRatio === undefined ? {} : { maxLostSilhouetteRatio: freezeGateConstraint(gatePolicy.maxLostSilhouetteRatio) }),
    ...(gatePolicy.maxFlaggedThinRegionComponentCount === undefined ? {} : { maxFlaggedThinRegionComponentCount: freezeGateConstraint(gatePolicy.maxFlaggedThinRegionComponentCount) }),
    ...(gatePolicy.maximumMissingUvSeamEdges === undefined ? {} : { maximumMissingUvSeamEdges: freezeGateConstraint(gatePolicy.maximumMissingUvSeamEdges) }),
    ...(gatePolicy.maximumMissingMaterialBoundaryEdges === undefined ? {} : { maximumMissingMaterialBoundaryEdges: freezeGateConstraint(gatePolicy.maximumMissingMaterialBoundaryEdges) }),
    // RSP-6G-C (C2): the four additive constraints MUST be carried through
    // this key-by-key snapshot -- a key omitted here would be silently
    // dropped from every tier intent (and therefore from the worker payload
    // and the evaluation), leaving a configured constraint unevaluated.
    ...(gatePolicy.maximumIntroducedDegeneracy === undefined ? {} : { maximumIntroducedDegeneracy: freezeGateConstraint(gatePolicy.maximumIntroducedDegeneracy) }),
    ...(gatePolicy.maximumCollapsedRetainedProtectedEdges === undefined
      ? {}
      : { maximumCollapsedRetainedProtectedEdges: freezeGateConstraint(gatePolicy.maximumCollapsedRetainedProtectedEdges) }),
    ...(gatePolicy.maximumNormalQuantizationAngularDeviationRadians === undefined
      ? {}
      : { maximumNormalQuantizationAngularDeviationRadians: freezeGateConstraint(gatePolicy.maximumNormalQuantizationAngularDeviationRadians) }),
    ...(gatePolicy.maximumIntroducedUvDegenerateTriangles === undefined
      ? {}
      : { maximumIntroducedUvDegenerateTriangles: freezeGateConstraint(gatePolicy.maximumIntroducedUvDegenerateTriangles) }),
    ...(gatePolicy.incompleteEvidenceAction === undefined ? {} : { incompleteEvidenceAction: gatePolicy.incompleteEvidenceAction }),
  });
}

/**
 * CORR1 Blocker C: the same snapshot-and-freeze discipline extended to a
 * tier's resolved-recipe-owned preservation VALIDATION policy (as
 * opposed to `snapshotFrozenPreservationIntent`'s simplifier-side
 * intent) -- exported for the same two-layer-reuse reason (the intake
 * parser and `assembleCandidateLadder` each independently snapshot/
 * freeze at their own boundary).
 */
export function snapshotFrozenPreservationValidationPolicy(
  policy: GeometryCandidateLadderPreservationValidationPolicy,
): GeometryCandidateLadderPreservationValidationPolicy {
  return Object.freeze({
    referenceViews: Object.freeze(
      policy.referenceViews.map((view) =>
        Object.freeze({
          viewId: view.viewId,
          clipFromPreparedPosition: Object.freeze([...view.clipFromPreparedPosition]),
          rasterWidth: view.rasterWidth,
          rasterHeight: view.rasterHeight,
        }),
      ),
    ),
    ...(policy.thinPartPolicy === undefined
      ? {}
      : {
          thinPartPolicy: Object.freeze({
            thinRegionMaxDistancePixels: policy.thinPartPolicy.thinRegionMaxDistancePixels,
            minimumLostThinPixelsToFlag: policy.thinPartPolicy.minimumLostThinPixelsToFlag,
          }),
        }),
    gatePolicy: snapshotFrozenGatePolicy(policy.gatePolicy),
  });
}

/**
 * Validates and assembles `entries` into one canonical-order
 * {@link CandidateLadderAssembly}.
 *
 * Validation order (RSP-6D §8.C/§22, each check independent of caller
 * insertion order):
 *  1. no tier appears more than once (`DUPLICATE_TIER`);
 *  2. every canonical tier is present (`MISSING_TIER`);
 *  3. every entry shares the same `sourceGraphHash` (`CROSS_SOURCE_MISMATCH`);
 *  4. every entry shares the same `contentSelectionIdentityValue`
 *     (`CROSS_SELECTION_MISMATCH`);
 *  5. every entry shares the same primitive locator
 *     (`primitiveLocatorValue` + `meshLocatorValue`) (`CROSS_PRIMITIVE_MISMATCH`).
 *
 * On success, the returned `ladder.tiers` is always in canonical tier
 * order (`Conservative`, `Balanced`, `Aggressive`), regardless of the
 * order `entries` was supplied in -- input insertion order never leaks
 * into the assembled ladder's own ordering (RSP-6D §23 test matrix item A/E).
 */
export function assembleCandidateLadder(entries: readonly CandidateLadderTierIntent[]): CandidateLadderAssemblyOutcome {
  const seenTiers = new Map<CandidateLadderTier, CandidateLadderTierIntent>();
  for (const entry of entries) {
    // CORR1 BLOCKER 2: fail closed on an unsupported/unknown runtime tier
    // (e.g. a caller-constructed fourth entry outside the closed
    // vocabulary) rather than silently dropping it from the canonical-
    // order output below -- reuses the existing, single closed-vocabulary
    // guard (`isCandidateLadderTier`) rather than a second, ad hoc check.
    if (!isCandidateLadderTier(entry.tier)) {
      return {
        kind: "UNSUPPORTED_TIER",
        reason: `entry has an unsupported tier value (${JSON.stringify(entry.tier)}); a candidate ladder only accepts the closed vocabulary: ${CANDIDATE_LADDER_TIERS.join(", ")}.`,
      };
    }
    if (seenTiers.has(entry.tier)) {
      return {
        kind: "DUPLICATE_TIER",
        reason: `tier "${entry.tier}" was supplied more than once; a candidate ladder must contain exactly one intent per canonical tier (RSP-6D §8.C).`,
      };
    }
    seenTiers.set(entry.tier, entry);
  }

  const missingTiers = CANDIDATE_LADDER_TIERS.filter((tier) => !seenTiers.has(tier));
  if (missingTiers.length > 0) {
    return {
      kind: "MISSING_TIER",
      reason: `missing required tier(s): ${missingTiers.join(", ")}; a candidate ladder must contain exactly one intent for every canonical tier (RSP-6D §8.C).`,
    };
  }

  const canonicalOrder = CANDIDATE_LADDER_TIERS.map((tier) => {
    const entry = seenTiers.get(tier);
    if (entry === undefined) {
      throw new Error(`assembleCandidateLadder: internal invariant violation -- tier "${tier}" passed the missing-tier check but is absent from seenTiers.`);
    }
    return entry;
  });

  const first = canonicalOrder[0];
  if (first === undefined) {
    throw new Error("assembleCandidateLadder: internal invariant violation -- canonicalOrder is empty after passing the missing-tier check.");
  }
  const sharedIdentity = first.geometryAnalysisIdentity;

  for (const entry of canonicalOrder) {
    if (entry.geometryAnalysisIdentity.sourceGraphHash !== sharedIdentity.sourceGraphHash) {
      return {
        kind: "CROSS_SOURCE_MISMATCH",
        reason: `tier "${entry.tier}" targets a different sourceGraphHash ("${entry.geometryAnalysisIdentity.sourceGraphHash}") than tier "${first.tier}" ("${sharedIdentity.sourceGraphHash}"); a candidate ladder is for ONE governed geometry target (RSP-6D §22).`,
      };
    }
    if (entry.geometryAnalysisIdentity.contentSelectionIdentityValue !== sharedIdentity.contentSelectionIdentityValue) {
      return {
        kind: "CROSS_SELECTION_MISMATCH",
        reason: `tier "${entry.tier}" targets a different contentSelectionIdentityValue ("${String(entry.geometryAnalysisIdentity.contentSelectionIdentityValue)}") than tier "${first.tier}" ("${String(sharedIdentity.contentSelectionIdentityValue)}") (RSP-6D §22).`,
      };
    }
    if (
      entry.geometryAnalysisIdentity.primitiveLocatorValue !== sharedIdentity.primitiveLocatorValue ||
      entry.geometryAnalysisIdentity.meshLocatorValue !== sharedIdentity.meshLocatorValue
    ) {
      return {
        kind: "CROSS_PRIMITIVE_MISMATCH",
        reason: `tier "${entry.tier}" targets a different primitive (mesh="${entry.geometryAnalysisIdentity.meshLocatorValue}", primitive="${entry.geometryAnalysisIdentity.primitiveLocatorValue}") than tier "${first.tier}" (mesh="${sharedIdentity.meshLocatorValue}", primitive="${sharedIdentity.primitiveLocatorValue}") (RSP-6D §22).`,
      };
    }
  }

  // CORR1 BLOCKER 2: the assembly owns a STABLE SNAPSHOT of every
  // identity-bearing value from this point on -- the caller's own input
  // objects (`entries[i].geometryAnalysisIdentity`/`.simplification`, and
  // whatever object the caller originally supplied to
  // `parseCandidateLadderTierIntent`) may be mutated afterward without
  // that mutation ever being visible through the returned
  // `CandidateLadderAssembly`. Every tier shares the SAME frozen
  // `geometryAnalysisIdentity` snapshot (already proven structurally
  // equal by the cross-tier checks above), not three independently-cloned
  // copies that merely happen to be equal.
  const frozenSharedIdentity = snapshotFrozenGeometryAnalysisIdentity(sharedIdentity);
  const frozenCanonicalOrder = canonicalOrder.map((entry) =>
    Object.freeze({
      tier: entry.tier,
      geometryAnalysisIdentity: frozenSharedIdentity,
      recipeHash: entry.recipeHash,
      logicalOutputIdentity: entry.logicalOutputIdentity,
      // CORR3 Blocker 1: carried through unchanged -- see
      // `CandidateLadderTierIntent.toolchainIdentity`'s own doc comment.
      toolchainIdentity: entry.toolchainIdentity,
      simplification: snapshotFrozenSimplification(entry.simplification),
      ...(entry.preservationValidation === undefined
        ? {}
        : { preservationValidation: snapshotFrozenPreservationValidationPolicy(entry.preservationValidation) }),
      // RSP-6G-B1: carried through unchanged (absent for every legacy tier).
      ...(entry.assetSafeCleanupRequested === true ? { assetSafeCleanupRequested: true as const } : {}),
    }),
  );

  const ladder: CandidateLadderAssembly = Object.freeze({
    ladderVersion: CANDIDATE_LADDER_VERSION,
    geometryAnalysisIdentity: frozenSharedIdentity,
    tiers: Object.freeze(frozenCanonicalOrder),
  });
  return { kind: "ASSEMBLED", ladder };
}
