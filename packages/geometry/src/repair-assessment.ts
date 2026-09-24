/**
 * RSP-6B prompt §4/§6/§8/§9: per-repair disposition classification.
 *
 * Deliberately evaluates each repair kind against the SPECIFIC evidence
 * relevant to it (RSP-6B §4: RSP-6A's aggregate ELIGIBLE/REVIEW_REQUIRED/
 * BLOCKED is never treated as one crude boolean gating every repair --
 * e.g. a mirrored occurrence may be REVIEW_REQUIRED-worthy for a future
 * topology-changing translation without automatically blocking
 * unreferenced-vertex pruning here, and conversely non-finite POSITION
 * data or invalid indices must always block every repair kind, never be
 * silently "fixed").
 *
 * This module does not distort `@retrostage-prep/processing-ir`'s
 * `TechnicalRepairRegistry` (exact invalidation-tag matching for
 * planner-inserted repairs) into a source-condition classifier -- see
 * RSP-6B §14. `GeometryRepairAssessment` is this package's own
 * subordinate concept; the honest, thin `ProcessingOperationDefinition`
 * that wraps a call into this module lives in `packages/intake`.
 */
import type { AnalyzedEvidence } from "./analysis-completeness.ts";
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import type { NumericBuffer } from "./primitive-input.ts";
import {
  conversionReversesParity,
  type GeometryNormalizationOutcome,
} from "./coordinate-conversion.ts";
import {
  expandSurvivingTriangleIndicesToFlatVertexIndices,
  planDegenerateTriangleRemoval,
  planUnreferencedVertexPrune,
  type DegenerateTriangleRemovalOutcome,
  type VertexRemapPlan,
} from "./vertex-remap-plan.ts";
import {
  GEOMETRY_REPAIR_KINDS,
  type GeometryPreparationDisposition,
  type GeometryRepairAssessment,
  type GeometryRepairEvidenceReason,
  type VertexStreamKnowledge,
} from "./preparation-types.ts";

function reason(code: string, message: string): GeometryRepairEvidenceReason {
  return { code, message };
}

function evidenceMeasuredPositive(evidence: AnalyzedEvidence<number>): evidence is { readonly completeness: "MEASURED"; readonly value: number } {
  return evidence.completeness === "MEASURED" && evidence.value > 0;
}

export interface KnownInvalidGeometryFacts {
  readonly nonFinitePositionCount: AnalyzedEvidence<number>;
  readonly invalidIndexTriangleCount: AnalyzedEvidence<number>;
}

/**
 * RSP-6B §8/§H: known-invalid required geometry (non-finite positions,
 * out-of-range/non-integer indices) must UNSAFE_TO_REPAIR every repair
 * kind -- never guessed around, never clamped, never silently dropped to
 * "make cleanup easier." Returns a reason when blocking applies, or
 * `undefined` when this facts set does not block (which may itself mean
 * "positively proven clean" OR "not measured" -- callers combine this
 * with their own completeness-specific handling; this helper only
 * answers the BLOCKING question, never asserts non-blocking implies
 * proven-safe).
 */
function knownInvalidGeometryBlockReason(facts: KnownInvalidGeometryFacts): GeometryRepairEvidenceReason | undefined {
  if (evidenceMeasuredPositive(facts.nonFinitePositionCount)) {
    return reason(
      "GEOMETRY_NON_FINITE_POSITION",
      `${String(facts.nonFinitePositionCount.value)} vertex position(s) contain non-finite (NaN/Infinity) components; no technical repair may be applied to geometry with invalid required data.`,
    );
  }
  if (evidenceMeasuredPositive(facts.invalidIndexTriangleCount)) {
    return reason(
      "GEOMETRY_INVALID_INDEX",
      `${String(facts.invalidIndexTriangleCount.value)} triangle(s) reference an out-of-range or non-integer index; no technical repair may be applied to geometry with invalid required data.`,
    );
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Coordinate basis normalization
// ---------------------------------------------------------------------------

/**
 * RSP-6B §7/§7C/§8, corrected by RSP-6B CORR1 blocker 2 (fail-closed
 * Route B, 2026-09-24): disposition for the coordinate-basis-normalization
 * repair.
 *
 *  - `ALREADY_NEUTRAL_NO_OP` -> AUTO_SAFE (nothing to do; RSP-6B §7A: the
 *    real first-class glTF/GLB path normally proves this -- this is the
 *    ONLY way this repair kind ever resolves AUTO_SAFE).
 *  - `SOURCE_CONVENTION_UNKNOWN` / `INVALID_CONVERSION_DESCRIPTOR` ->
 *    REVIEW_REQUIRED (an ambiguous/unproven convention is never guessed --
 *    RSP-6B §7A/§C).
 *  - `EXPLICIT_CONVERSION_RESOLVED` -> UNSAFE_TO_REPAIR when known-invalid
 *    geometry or preservation-sensitive content (skin joints/weights,
 *    morph targets) is present, since RSP-6B does not implement a
 *    coherent conversion of skin inverse-bind matrices or morph deltas
 *    (RSP-6B §7C: "must not partially convert -- return REVIEW_REQUIRED/
 *    UNSAFE_TO_REPAIR rather than partially convert"); OTHERWISE ALWAYS
 *    REVIEW_REQUIRED, NEVER AUTO_SAFE (CORR1 correction: this primitive's
 *    own positions/normals/tangent xyz+handedness/winding ARE provably
 *    transformable, but that alone does not prove full source-level
 *    coherent conversion coverage -- see this function's own inline
 *    comment on its final return for the full reasoning, and
 *    `coordinate-conversion.ts`'s doc comment for why node/hierarchy
 *    transform re-expression, skin inverse-bind, animation, and
 *    camera/light conversion are OUT OF SCOPE for this repair kind, not
 *    silently assumed covered). A caller applying this descriptor across
 *    a whole multi-primitive source remains responsible for applying it
 *    consistently to every sibling primitive and node transform; this
 *    per-primitive assessment cannot see or prove that coverage, so it
 *    never claims AUTO_SAFE on its own.
 */
export function assessCoordinateNormalizationRepair(params: {
  readonly normalization: GeometryNormalizationOutcome;
  readonly mode: GeometryPrimitiveMode;
  readonly hasSkinJointsWeights: boolean;
  readonly morphTargetCount: number;
  readonly knownInvalidGeometry: KnownInvalidGeometryFacts;
}): GeometryRepairAssessment {
  const invalidBlock = knownInvalidGeometryBlockReason(params.knownInvalidGeometry);

  if (params.normalization.kind === "ALREADY_NEUTRAL_NO_OP") {
    return {
      kind: "COORDINATE_BASIS_NORMALIZATION",
      disposition: "AUTO_SAFE",
      reasons: [reason("GEOMETRY_PREP_COORDINATE_NO_OP", params.normalization.reason)],
    };
  }
  if (params.normalization.kind === "SOURCE_CONVENTION_UNKNOWN" || params.normalization.kind === "INVALID_CONVERSION_DESCRIPTOR") {
    return {
      kind: "COORDINATE_BASIS_NORMALIZATION",
      disposition: "REVIEW_REQUIRED",
      reasons: [reason("GEOMETRY_PREP_COORDINATE_CONVENTION_UNPROVEN", params.normalization.reason)],
    };
  }

  // EXPLICIT_CONVERSION_RESOLVED from here on.
  if (invalidBlock !== undefined) {
    return { kind: "COORDINATE_BASIS_NORMALIZATION", disposition: "UNSAFE_TO_REPAIR", reasons: [invalidBlock] };
  }
  if (params.hasSkinJointsWeights || params.morphTargetCount > 0) {
    return {
      kind: "COORDINATE_BASIS_NORMALIZATION",
      disposition: "UNSAFE_TO_REPAIR",
      reasons: [
        reason(
          "GEOMETRY_PREP_COORDINATE_PRESERVATION_SENSITIVE_UNCOVERED",
          "This primitive carries skin joints/weights and/or morph targets; RSP-6B's coordinate-basis conversion does not coherently convert skin inverse-bind matrices or morph target deltas, so a non-identity conversion cannot be proven safe here (RSP-6B §7C).",
        ),
      ],
    };
  }
  // RSP-6B CORR4 (2026-09-24): `GeometryNormalizationOutcome` is a flat
  // interface, not a discriminated union -- the two `kind` checks above
  // narrow `params.normalization.kind` itself, never the sibling
  // `descriptor` field, so `descriptor`'s doc comment ("present only
  // when kind === EXPLICIT_CONVERSION_RESOLVED") is not something
  // TypeScript's control-flow analysis can verify. Converting
  // `GeometryNormalizationOutcome` into a real discriminated union is a
  // public-type redesign out of scope for a lint-only correction; a
  // non-null assertion here would silently trust that documented
  // invariant instead of proving it. This local guard proves it instead
  // -- and, in the otherwise-unreachable case where
  // `resolveGeometryNormalization()` itself is ever miswired to report
  // `EXPLICIT_CONVERSION_RESOLVED` without a descriptor, fails closed to
  // REVIEW_REQUIRED (RSP-6B's existing conservative unknown/invalid-
  // coordinate policy) rather than crashing or auto-applying an
  // unproven repair. Every valid output of `resolveGeometryNormalization()`
  // today always pairs `EXPLICIT_CONVERSION_RESOLVED` with a defined
  // `descriptor` (see that function's own `EXPLICIT_CONVERSION_RESOLVED`
  // return), so this branch is not expected to be reachable in practice.
  const descriptor = params.normalization.descriptor;
  if (descriptor === undefined) {
    return {
      kind: "COORDINATE_BASIS_NORMALIZATION",
      disposition: "REVIEW_REQUIRED",
      reasons: [
        reason(
          "GEOMETRY_PREP_COORDINATE_CONVENTION_UNPROVEN",
          "Coordinate normalization reported EXPLICIT_CONVERSION_RESOLVED without a conversion descriptor; automatic repair is not permitted.",
        ),
      ],
    };
  }
  const reversesParity = conversionReversesParity(descriptor);
  if (reversesParity && params.mode !== "TRIANGLES") {
    return {
      kind: "COORDINATE_BASIS_NORMALIZATION",
      disposition: "REVIEW_REQUIRED",
      reasons: [
        reason(
          "GEOMETRY_PREP_PARITY_WINDING_FLIP_UNSUPPORTED_MODE",
          `This conversion reverses parity (requires a triangle-winding flip) but primitive mode is ${params.mode}; RSP-6B only implements a provably correct winding flip for independent TRIANGLES mode (RSP-6B §9A/J's same conservatism applied to winding).`,
        ),
      ],
    };
  }
  // RSP-6B CORR1 blocker 2 (fail-closed Route B, 2026-09-24): this
  // primitive's own positions/normals/tangents (and, for TRIANGLES mode,
  // triangle winding) ARE mathematically provably transformable by
  // `coordinate-conversion.ts`'s own math -- but that alone does NOT
  // prove full SOURCE-LEVEL coherent conversion coverage. RSP-6B does not
  // re-express node/hierarchy transforms, skin inverse-bind matrices,
  // animation transforms, or camera/light transforms, and a caller
  // applying this same descriptor to a whole multi-primitive source is
  // responsible for every sibling primitive and node transform -- this
  // per-primitive assessment cannot see or prove that coverage. Source
  // 16 forbids partially converting geometry while leaving a required
  // dependent semantic stale, so a non-identity (EXPLICIT_CONVERSION_
  // RESOLVED) coordinate conversion is NEVER classified AUTO_SAFE on
  // primitive-level transformability alone -- it fails closed to
  // REVIEW_REQUIRED here, explicitly distinct from an already-neutral
  // NO_OP (AUTO_SAFE, handled above) and from the malformed/
  // preservation-sensitive/unsupported-mode cases already handled above.
  // Independent review (RSP-6B CORR1 blocker 2) correctly found the
  // previous version of this function returned AUTO_SAFE here even
  // though no code path anywhere in this package or its glTF adapter
  // ever actually APPLIES a coordinate-basis mutation to real data --
  // `prepareGeometry()`'s `appliedRepairs` never includes
  // COORDINATE_BASIS_NORMALIZATION, and `packages/intake`'s adapter only
  // mutates real accessors for DEGENERATE_TRIANGLE_REMOVAL and
  // UNREFERENCED_VERTEX_PRUNE. Claiming AUTO_SAFE for a repair with no
  // real application path, and with no proven source-level coverage, was
  // a disposition claim stronger than the implementation -- this
  // correction removes that gap rather than adding an application path
  // for a hierarchy-aware conversion RSP-6B was never scoped to perform
  // (see `coordinate-conversion.ts`'s own doc comment: this module
  // supplies pure, tested math as a foundation, not a claim of coverage
  // it does not implement).
  return {
    kind: "COORDINATE_BASIS_NORMALIZATION",
    disposition: "REVIEW_REQUIRED",
    reasons: [
      reason(
        "GEOMETRY_PREP_COORDINATE_SOURCE_LEVEL_COVERAGE_UNPROVEN",
        `An explicit, validated source-to-neutral conversion is mathematically well-defined and this primitive's own positions/normals/tangents${reversesParity ? " (and required triangle-winding flip)" : ""} are individually transformable, but RSP-6B does not re-express node/hierarchy transforms, skin inverse-bind matrices, animation, or camera/light transforms that a non-identity conversion may also require, so full source-level coherent conversion coverage cannot be proven at this single-primitive scope; a non-identity coordinate conversion is never classified AUTO_SAFE on primitive-level transformability alone (Source 16's prohibition on partial conversion). No coordinate-basis mutation is applied by this preparation pass for this outcome.`,
      ),
    ],
  };
}

// ---------------------------------------------------------------------------
// Degenerate-triangle removal
// ---------------------------------------------------------------------------

export interface DegenerateTriangleRepairAssessmentResult {
  readonly assessment: GeometryRepairAssessment;
  readonly plan: DegenerateTriangleRemovalOutcome | undefined;
}

/** RSP-6B §9(A)/§I/§J: disposition for repeated-index degenerate-triangle removal. */
export function assessDegenerateTriangleRemovalRepair(params: {
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  readonly indices: NumericBuffer | undefined;
  readonly knownInvalidGeometry: KnownInvalidGeometryFacts;
}): DegenerateTriangleRepairAssessmentResult {
  const invalidBlock = knownInvalidGeometryBlockReason(params.knownInvalidGeometry);
  if (invalidBlock !== undefined) {
    return {
      assessment: { kind: "DEGENERATE_TRIANGLE_REMOVAL", disposition: "UNSAFE_TO_REPAIR", reasons: [invalidBlock] },
      plan: undefined,
    };
  }
  if (params.mode !== "TRIANGLES") {
    return {
      assessment: {
        kind: "DEGENERATE_TRIANGLE_REMOVAL",
        disposition: "AUTO_SAFE",
        reasons: [reason("GEOMETRY_PREP_DEGENERATE_TRIANGLE_NOT_APPLICABLE", `Primitive mode ${params.mode} is not independent TRIANGLES mode; no degenerate-triangle removal is applicable or performed (RSP-6B §9A/J).`)],
      },
      plan: undefined,
    };
  }
  // Completeness not MEASURED (e.g. UNAVAILABLE/SKIPPED_RESOURCE_LIMIT) --
  // cannot prove absence of invalid indices, so this repair cannot be
  // proven safe to apply (distinct from the "positively measured > 0" case
  // above, which is UNSAFE_TO_REPAIR; this is "unproven," which is
  // REVIEW_REQUIRED, per RSP-6B §6's own distinction).
  if (params.knownInvalidGeometry.invalidIndexTriangleCount.completeness !== "MEASURED") {
    return {
      assessment: {
        kind: "DEGENERATE_TRIANGLE_REMOVAL",
        disposition: "REVIEW_REQUIRED",
        reasons: [reason("GEOMETRY_PREP_DEGENERATE_TRIANGLE_INDEX_VALIDITY_UNPROVEN", "Index validity was not measured for this primitive (resource limit or unavailable raw buffers); degenerate-triangle removal cannot be proven safe without it.")],
      },
      plan: undefined,
    };
  }
  if (params.indices === undefined && params.indexed) {
    return {
      assessment: {
        kind: "DEGENERATE_TRIANGLE_REMOVAL",
        disposition: "REVIEW_REQUIRED",
        reasons: [reason("GEOMETRY_PREP_RAW_BUFFERS_UNAVAILABLE", "Raw index buffer was not supplied to this preparation; degenerate-triangle removal requires it.")],
      },
      plan: undefined,
    };
  }
  const plan = planDegenerateTriangleRemoval({ mode: params.mode, indexed: params.indexed, vertexCount: params.vertexCount, indices: params.indices });
  if (!plan.applicable) {
    return {
      assessment: { kind: "DEGENERATE_TRIANGLE_REMOVAL", disposition: "AUTO_SAFE", reasons: [reason("GEOMETRY_PREP_DEGENERATE_TRIANGLE_NOT_APPLICABLE", plan.reason)] },
      plan,
    };
  }
  return {
    assessment: {
      kind: "DEGENERATE_TRIANGLE_REMOVAL",
      disposition: "AUTO_SAFE",
      reasons: [
        reason(
          "GEOMETRY_PREP_DEGENERATE_TRIANGLE_REMOVABLE",
          `${String(plan.removedTriangleIndices.length)} of ${String(plan.originalTriangleCount)} triangle(s) are repeated-index degenerates in independent TRIANGLES mode and are safe to remove; no additional per-face semantics are carried by this raw-buffer primitive representation.`,
        ),
      ],
    },
    plan,
  };
}

// ---------------------------------------------------------------------------
// Unreferenced-vertex prune
// ---------------------------------------------------------------------------

export interface VertexPruneRepairAssessmentResult {
  readonly assessment: GeometryRepairAssessment;
  readonly plan: VertexRemapPlan | undefined;
}

/** RSP-6B §9(B)/§9(C)/§K/§L: disposition for cascading unreferenced-vertex pruning, gated on `VertexStreamKnowledge` proving every real vertex-domain stream is remappable. */
export function assessUnreferencedVertexPruneRepair(params: {
  readonly vertexCount: number;
  readonly knownInvalidGeometry: KnownInvalidGeometryFacts;
  readonly vertexStreamKnowledge: VertexStreamKnowledge | undefined;
  readonly degenerateTriangleOutcome: DegenerateTriangleRemovalOutcome | undefined;
  readonly indexed: boolean;
  readonly indices: NumericBuffer | undefined;
}): VertexPruneRepairAssessmentResult {
  const invalidBlock = knownInvalidGeometryBlockReason(params.knownInvalidGeometry);
  if (invalidBlock !== undefined) {
    return { assessment: { kind: "UNREFERENCED_VERTEX_PRUNE", disposition: "UNSAFE_TO_REPAIR", reasons: [invalidBlock] }, plan: undefined };
  }
  if (params.vertexStreamKnowledge === undefined || !params.vertexStreamKnowledge.allStreamsKnownAndRemappable) {
    const unresolved = params.vertexStreamKnowledge?.unresolvedSemantics ?? [];
    return {
      assessment: {
        kind: "UNREFERENCED_VERTEX_PRUNE",
        disposition: "REVIEW_REQUIRED",
        reasons: [
          reason(
            "GEOMETRY_PREP_VERTEX_STREAM_COMPLETENESS_UNPROVEN",
            unresolved.length > 0
              ? `The following vertex-domain stream(s) could not be proven remappable: ${unresolved.join(", ")}; pruning is not applied (RSP-6B §9B/§L never prunes without complete-stream proof).`
              : "No adapter-supplied proof that every vertex-domain attribute stream on this primitive is known and remappable was provided; pruning is not applied without it (RSP-6B §9B/§L).",
          ),
        ],
      },
      plan: undefined,
    };
  }
  if (params.degenerateTriangleOutcome === undefined || !params.degenerateTriangleOutcome.applicable) {
    return {
      assessment: {
        kind: "UNREFERENCED_VERTEX_PRUNE",
        disposition: "REVIEW_REQUIRED",
        reasons: [reason("GEOMETRY_PREP_VERTEX_PRUNE_REQUIRES_TRIANGLE_PLAN", "Unreferenced-vertex pruning requires a resolved surviving-triangle set (from degenerate-triangle removal or an equivalent proven triangle list); none is available for this primitive.")],
      },
      plan: undefined,
    };
  }
  const flat = expandSurvivingTriangleIndicesToFlatVertexIndices({
    indexed: params.indexed,
    indices: params.indices,
    survivingTriangleIndices: params.degenerateTriangleOutcome.survivingTriangleIndices,
  });
  const plan = planUnreferencedVertexPrune({ originalVertexCount: params.vertexCount, survivingTriangleVertexIndicesFlat: flat });
  const prunedCount = plan.originalVertexCount - plan.survivingOriginalVertexIndices.length;
  return {
    assessment: {
      kind: "UNREFERENCED_VERTEX_PRUNE",
      disposition: "AUTO_SAFE",
      reasons: [
        reason(
          "GEOMETRY_PREP_VERTEX_PRUNE_SAFE",
          prunedCount > 0
            ? `${String(prunedCount)} of ${String(plan.originalVertexCount)} vertex(es) are unreferenced by any surviving triangle and are safe to prune; every declared vertex-domain stream (${params.vertexStreamKnowledge.presentSemantics.join(", ") || "(none declared)"}) remaps consistently.`
            : "No vertices are unreferenced by the surviving triangle set; no pruning is required.",
        ),
      ],
    },
    plan,
  };
}

/** Canonical, deterministic ordering for `GeometryPreparationResult.repairAssessments` (RSP-6B §6/§O). */
export function orderRepairAssessments(assessments: readonly GeometryRepairAssessment[]): readonly GeometryRepairAssessment[] {
  return GEOMETRY_REPAIR_KINDS.map((kind) => assessments.find((a) => a.kind === kind)).filter(
    (a): a is GeometryRepairAssessment => a !== undefined,
  );
}

export function dispositionAllowsApplication(disposition: GeometryPreparationDisposition): boolean {
  return disposition === "AUTO_SAFE";
}
