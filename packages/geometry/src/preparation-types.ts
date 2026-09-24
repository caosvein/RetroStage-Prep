/**
 * RSP-6B prompt §5/§6/§18: the new Prep-owned "RSP-6B TECHNICAL-REPAIR
 * DISPOSITION" contract -- `GeometryPreparationInput` /
 * `GeometryPreparationPolicy` / `GeometryPreparationResult` /
 * `GeometryRepairAssessment` / `GeometryAppliedRepair` /
 * `GeometryPreparationMetrics`.
 *
 * Headless, deterministic, serializable at the public boundary, and
 * source-relative/bound to `GeometryAnalysisIdentity` (already-existing
 * RSP-6A identity, never a second canonical identity/hash system -- RSP-6B
 * §5). Never exposes a glTF-Transform `Document`, Babylon object,
 * Electron object, worker handle, filesystem handle, or native/WASM
 * object (same public-contract discipline `primitive-input.ts` already
 * established for RSP-6A).
 *
 * The disposition vocabulary below is explicitly distinct from RSP-6A's
 * `GeometryTranslationEligibility` (ELIGIBLE/REVIEW_REQUIRED/BLOCKED --
 * a PRE-topology semantic-eligibility axis for a later topology-changing
 * translation that does not exist yet) and from a future Source-11
 * candidate-quality tier -- this is a disposition over ONE TECHNICAL
 * REPAIR, not over the whole primitive or a translated candidate (RSP-6B
 * §6).
 */
import type { NeutralGeometryConvention } from "@retrostage-prep/asset-semantics";
import type { GeometryAnalysisIdentity, NumericBuffer } from "./primitive-input.ts";
import type { GeometryTranslationEligibility } from "./eligibility.ts";
import type { GeometryPreparationVersion } from "./preparation-version.ts";
import type { GeometryNormalizationOutcome, SourceCoordinateConversionDescriptor } from "./coordinate-conversion.ts";
import type { VertexRemapPlan } from "./vertex-remap-plan.ts";
import type { GeometryPrimitiveMode } from "./geometry-primitive-mode.ts";
import type { AnalyzedEvidence } from "./analysis-completeness.ts";

/**
 * RSP-6B §6: AUTO_SAFE = fully determined and preservation-safe under
 * proven facts; REVIEW_REQUIRED = plausible but not provably safe to
 * auto-mutate; UNSAFE_TO_REPAIR = current capability cannot safely
 * perform it (a capability gap, an incoherent/partial-conversion risk, or
 * known-invalid required geometry -- never "weakened to get an AUTO_SAFE
 * result," RSP-6B §8's explicit instruction generalizes to every repair
 * kind here).
 */
export const GEOMETRY_PREPARATION_DISPOSITIONS = ["AUTO_SAFE", "REVIEW_REQUIRED", "UNSAFE_TO_REPAIR"] as const;
export type GeometryPreparationDisposition = (typeof GEOMETRY_PREPARATION_DISPOSITIONS)[number];

export function isGeometryPreparationDisposition(value: unknown): value is GeometryPreparationDisposition {
  return typeof value === "string" && (GEOMETRY_PREPARATION_DISPOSITIONS as readonly string[]).includes(value);
}

/** The small, deliberately bounded set of technical-repair kinds RSP-6B actually implements (RSP-6B §7/§9; explicitly not a general repair-registry). */
export const GEOMETRY_REPAIR_KINDS = [
  "COORDINATE_BASIS_NORMALIZATION",
  "DEGENERATE_TRIANGLE_REMOVAL",
  "UNREFERENCED_VERTEX_PRUNE",
] as const;
export type GeometryRepairKind = (typeof GEOMETRY_REPAIR_KINDS)[number];

export interface GeometryRepairEvidenceReason {
  /** A short, stable machine-readable code (reuses a `GeometryDiagnosticCode` where one already fits; otherwise an RSP-6B-scoped code string, always UPPER_SNAKE_CASE, never a free-text-only reason). */
  readonly code: string;
  readonly message: string;
}

/**
 * One repair kind's disposition, with deterministic evidence -- never a
 * wall-clock timestamp, randomness, object identity, Map iteration order,
 * or filesystem discovery order (RSP-6B §6 hard requirement; test matrix
 * item O).
 */
export interface GeometryRepairAssessment {
  readonly kind: GeometryRepairKind;
  readonly disposition: GeometryPreparationDisposition;
  /** Deterministically ordered; empty only for a trivial AUTO_SAFE no-op. */
  readonly reasons: readonly GeometryRepairEvidenceReason[];
}

/** What was ACTUALLY applied (a subset of the AUTO_SAFE-disposition assessments the caller's policy admitted), with honest before/after counts (RSP-6B §18/§21 -- never an incidental/fragile assertion target, only real, meaningful counts). */
export interface GeometryAppliedRepair {
  readonly kind: GeometryRepairKind;
  readonly summary: string;
  readonly countsBefore: Readonly<Record<string, number>>;
  readonly countsAfter: Readonly<Record<string, number>>;
}

/**
 * RSP-6B §9(B)/§L: whether every vertex-domain attribute stream this
 * primitive actually carries is KNOWN to, and provably remappable by, the
 * caller -- supplied by the format-specific adapter (e.g. `packages/
 * intake`'s glTF adapter, which alone can enumerate every real accessor),
 * never assumed true by this format-neutral package. `undefined`
 * (the caller did not supply this evidence at all) is treated identically
 * to `allStreamsKnownAndRemappable: false` by `repair-assessment.ts` --
 * absence of proof is never treated as proof of safety.
 */
export interface VertexStreamKnowledge {
  readonly allStreamsKnownAndRemappable: boolean;
  /** Every vertex-domain semantic name the adapter found present on this primitive (e.g. "POSITION", "NORMAL", "TEXCOORD_0", "_MY_CUSTOM"), for evidence/debugging -- not consumed as control flow by this package. */
  readonly presentSemantics: readonly string[];
  /** Semantics the adapter found present but could NOT prove remappable (e.g. an unrecognized custom accessor layout) -- non-empty implies `allStreamsKnownAndRemappable === false`. */
  readonly unresolvedSemantics: readonly string[];
}

export interface GeometryPreparationPolicy {
  /** When `false`, this is assessment-only (a dry run): every disposition is still computed, but `appliedRepairs`/`vertexRemapPlan` are always empty/`undefined` and no mutation plan is produced. */
  readonly applyAutoSafeRepairs: boolean;
}

export interface GeometryPreparationMetrics {
  readonly vertexCountBefore: number;
  readonly vertexCountAfter: number;
  readonly triangleCountBefore: number | undefined;
  readonly triangleCountAfter: number | undefined;
  /** RSP-6B §12/§18: true only when every vertex/triangle count change is attributable SOLELY to applied technical-repair evidence (degenerate-triangle removal, cascading unreferenced-vertex prune) -- never a simplification/decimation outcome, and this result must never be described as "low poly" (RSP-6B §12). */
  readonly countsChangedOnlyDueToTechnicalCleanup: boolean;
}

/**
 * RSP-6B CORR2 (2026-09-24): the accepted RSP-6A `GeometryTranslationEligibility`
 * result for this EXACT primitive, bound to the same `GeometryAnalysisIdentity`
 * `GeometryPreparationInput.identity` itself carries -- never a second
 * canonical identity/hash system (RSP-6B CORR2 requires reusing RSP-4/
 * RSP-6A identity verbatim). `GeometryPreparationInput.translationEligibility`
 * carries this wrapper so `prepareGeometry` can prove the supplied
 * eligibility actually belongs to the primitive being prepared before ever
 * trusting it for `readyForDownstreamSimplification` -- see that field's
 * own doc comment on `GeometryPreparationResult` for the exact binding
 * rule (identity mismatch, like absence, fails closed).
 */
export interface GeometryPreparationTranslationEligibilityEvidence {
  readonly identity: GeometryAnalysisIdentity;
  readonly eligibility: GeometryTranslationEligibility;
}

export interface GeometryPreparationInput {
  readonly identity: GeometryAnalysisIdentity;
  readonly mode: GeometryPrimitiveMode;
  readonly indexed: boolean;
  readonly vertexCount: number;
  /** RSP-6A evidence this module reuses rather than re-deriving (RSP-6B §4): non-finite-position/invalid-index counts, classification, orientation/topology evidence. */
  readonly nonFinitePositionCount: AnalyzedEvidence<number>;
  readonly invalidIndexTriangleCount: AnalyzedEvidence<number>;
  readonly hasSkinJointsWeights: boolean;
  readonly morphTargetCount: number;
  /** Raw buffers, when available -- `undefined` for a Level-1-structural-only input, exactly like `GeometryAnalysisInput.geometry` (RSP-6A precedent). */
  readonly indices: NumericBuffer | undefined;
  readonly sourceCoordinateConvention?: NeutralGeometryConvention;
  readonly explicitConversionDescriptor?: SourceCoordinateConversionDescriptor;
  readonly vertexStreamKnowledge?: VertexStreamKnowledge;
  /**
   * RSP-6B CORR2 (2026-09-24) -- independent review's final downstream-
   * readiness blocker: `readyForDownstreamSimplification` is a readiness
   * signal for the LATER topology-changing RSP-6C operation, so it must
   * incorporate RSP-6A's own accepted `GeometryTranslationEligibility`
   * decision for this exact primitive -- reused verbatim, never
   * re-derived from a narrower subset of this module's own evidence
   * (positions/indices/coordinate convention alone cannot see the skin/
   * morph/transform/orientation/attribute evidence RSP-6A already
   * evaluated). RSP-6A remains the sole semantic authority for this
   * PRE-topology, whole-primitive eligibility axis; this module only ever
   * CONSUMES its accepted result, bound to the identity it was computed
   * for.
   *
   * `undefined` here is treated identically to a supplied-but-mismatched-
   * identity or a non-`ELIGIBLE` eligibility: readiness cannot be
   * established without it (fail closed, never silently trusted).
   *
   * This field does NOT gate any individual per-repair-kind assessment in
   * `repairAssessments` below -- those continue to evaluate only the
   * evidence relevant to that specific repair kind, exactly as before
   * CORR2 (RSP-6A eligibility is not turned into a crude boolean
   * controlling every technical repair). It gates ONLY the
   * `readyForDownstreamSimplification` summary flag, which is
   * specifically a proxy for "may RSP-6C's topology-changing translation
   * proceed automatically" -- a question RSP-6A's own eligibility axis
   * already answers.
   */
  readonly translationEligibility?: GeometryPreparationTranslationEligibilityEvidence;
}

export interface GeometryPreparationResult {
  readonly preparationVersion: GeometryPreparationVersion;
  readonly identity: GeometryAnalysisIdentity;
  readonly normalization: GeometryNormalizationOutcome;
  /** One entry per {@link GeometryRepairKind} RSP-6B implements, always in `GEOMETRY_REPAIR_KINDS` order (deterministic; RSP-6B §6). */
  readonly repairAssessments: readonly GeometryRepairAssessment[];
  readonly appliedRepairs: readonly GeometryAppliedRepair[];
  /** Present only when an AUTO_SAFE unreferenced-vertex-prune repair was both assessed AUTO_SAFE and actually applied under `policy.applyAutoSafeRepairs`. The format-specific adapter is the only place that ever turns this into real remapped attribute arrays (RSP-6B §9's ownership split). */
  readonly vertexRemapPlan: VertexRemapPlan | undefined;
  readonly metrics: GeometryPreparationMetrics;
  /**
   * RSP-6B §18, corrected by RSP-6B CORR1 blocker 4 and RSP-6B CORR2
   * (2026-09-24): "is the derived basis ready for RSP-6C" -- true only
   * when ALL of:
   *
   *  1. RSP-6A's own accepted `GeometryTranslationEligibility` for this
   *     exact primitive (`GeometryPreparationInput.translationEligibility`,
   *     identity-matched) has `status === "ELIGIBLE"` -- CORR2. Neither
   *     `REVIEW_REQUIRED` nor an absent/identity-mismatched supply is
   *     ever treated as automatic readiness; RSP-6A's own decision is
   *     never overridden or re-derived from a narrower evidence subset.
   *  2. No known-invalid required geometry remains (non-finite
   *     positions, invalid indices) -- unchanged from CORR1.
   *  3. The coordinate-basis-normalization repair itself -- the one
   *     PREREQUISITE this flag was always actually about -- is
   *     `AUTO_SAFE` (which, after the CORR1 blocker-2 correction, only
   *     ever happens for an `ALREADY_NEUTRAL_NO_OP` outcome: a declared
   *     source convention independently proven to already match
   *     neutral). A required normalization that is `REVIEW_REQUIRED`
   *     (unproven/ambiguous source convention) or `UNSAFE_TO_REPAIR`
   *     (preservation-sensitive content uncovered) correctly makes this
   *     `false` -- unchanged from CORR1.
   *  4. Every required malformed-geometry evidence check this
   *     preparation run needed is POSITIVELY complete -- CORR2. For the
   *     triangle-family path, `invalidIndexTriangleCount` (and
   *     `nonFinitePositionCount`) at `SKIPPED_RESOURCE_LIMIT` or
   *     `UNAVAILABLE` must NOT produce downstream-ready: "we did not
   *     check it" is never treated as "it passed" (mirrors this
   *     package's own `AnalyzedEvidence` discipline). `MEASURED` and
   *     `NOT_APPLICABLE` both count as positively complete -- the latter
   *     means the check genuinely does not apply to this primitive (e.g.
   *     a non-triangle-family mode), not that it was skipped.
   *
   * Deliberately independent of the OTHER two repair kinds'
   * (degenerate-triangle-removal, unreferenced-vertex-prune) own
   * dispositions: those are optional technical-cleanup evidence, not a
   * normalization prerequisite, so a REVIEW_REQUIRED cleanup item never
   * blocks readiness by itself -- it is surfaced in
   * `reviewRequiredReasons` below, never silently claimed resolved. Nor
   * does it turn RSP-6A eligibility into a crude boolean gating every
   * individual RSP-6B technical repair -- `repairAssessments` below is
   * entirely unaffected by `translationEligibility`; only this one
   * summary flag consumes it.
   */
  readonly readyForDownstreamSimplification: boolean;
  readonly reviewRequiredReasons: readonly GeometryRepairEvidenceReason[];
  readonly blockedReasons: readonly GeometryRepairEvidenceReason[];
  /**
   * RSP-6B CORR2 (2026-09-24): every reason `readyForDownstreamSimplification`
   * is `false` that stems specifically from EITHER (a) the RSP-6A
   * translation-eligibility gate (not supplied, its identity did not
   * match this exact primitive, or its own accepted status was
   * `REVIEW_REQUIRED`/`BLOCKED` -- RSP-6A's own `reasons` are passed
   * through verbatim for the latter two) OR (b) a required malformed-
   * geometry evidence check that was not positively complete. Distinct
   * from `reviewRequiredReasons`/`blockedReasons` above (which report
   * every PER-REPAIR-KIND assessment's own reasons, an orthogonal axis)
   * -- this array is specifically about the readiness SUMMARY flag's own
   * additional gate, so a caller can always answer "why isn't this ready
   * for RSP-6C" from one place. Can be non-empty even when
   * `readyForDownstreamSimplification` would also be `false` for an
   * unrelated CORR1 reason (known-invalid geometry, an unresolved
   * coordinate-normalization prerequisite); conversely it is empty
   * whenever neither of these two CORR2 gates contributed to `false`,
   * even if readiness is still `false` for one of those CORR1 reasons.
   */
  readonly downstreamReadinessBlockedReasons: readonly GeometryRepairEvidenceReason[];
}
