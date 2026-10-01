/**
 * RSP-6G-C (C3): the explicit FULL-COVERAGE gate-policy builder for NEW
 * RSP-6G recipes.
 *
 * A legacy gate policy may configure any subset of constraints (or none) and
 * keeps doing exactly that -- the legacy parser and evaluator are untouched.
 * A NEW 6G recipe instead declares the gate dimensions its tier REQUIRES;
 * this module turns an explicit, caller-supplied constraint value per
 * required dimension into one `GeometryPreservationGatePolicy`, or refuses
 * with a named, structured reason. It never emits a partial policy.
 *
 * REQUIRED DIMENSIONS for a tier (see {@link findRequiredGateCoverageKinds}):
 * the seven base kinds (silhouette xor-over-union, lost-silhouette ratio,
 * thin-region components, missing UV-seam edges, missing material-boundary
 * edges, introduced geometry degeneracy, collapsed retained protected edges),
 * plus the NORMAL-deviation kind exactly when NORMAL quantization is
 * requested, plus the UV-degeneracy kind exactly when TEXCOORD quantization
 * is requested. A constraint for a kind that is NOT required (for instance a
 * NORMAL limit for a tier that does not quantize NORMAL) is refused, never
 * silently dropped -- the existing semantic validity would reject it anyway.
 *
 * NO PRODUCT DEFAULTS. Every `limit`/`onViolation` pair is supplied by the
 * caller; this module contains no numeric threshold and no profile preset.
 * RSP-6G-D owns calibrated production numbers.
 *
 * FAIL-CLOSED INCOMPLETE EVIDENCE. `incompleteEvidenceAction` must be one of
 * the review-class / fail-closed actions ({@link FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS}).
 * `IGNORE` is refused (a required dimension whose evidence could not be
 * measured must never read as a pass) and so is `WARN` (incomplete required
 * evidence is not a warning-level event). The builder therefore cannot emit
 * a policy that silently ignores a required kind.
 *
 * UV-SEAM PREREQUISITE (documented fact, carried to RSP-6G-D): the existing
 * semantic validity (RSP-6E CORR3 §11.3) rejects a missing-UV-seam-edges
 * constraint unless `protectUvSeams` is true, and the missing-UV-seam kind is
 * REQUIRED for full coverage, so the builder requires `protectUvSeams: true`
 * and refuses otherwise. It does not relax CORR3 §11.3.
 *
 * Pure: no I/O, no clock, no randomness; the output depends only on the
 * explicit request and is emitted in the canonical
 * {@link GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS} order, so equal requests
 * yield byte-identical policies (and therefore identical RecipeHash input).
 */
import {
  GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS,
  GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS,
  isGeometryPreservationGateCoverageKind,
  type GeometryPreservationGateCoverageKind,
} from "./geometry-preservation-gate-coverage.ts";
import type { GeometryPreservationConstraint, GeometryPreservationGatePolicy } from "./geometry-preservation-types.ts";
import {
  findGatePolicyInvalidity,
  findGatePolicySemanticInvalidity,
  type GeometryPreservationAttributeQuantizationRequested,
} from "./geometry-preservation-validation.ts";

/** The incomplete-evidence actions a full-coverage policy may use: review-class or fail-closed only. Never `IGNORE`, never `WARN`. */
export const FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS = ["REVIEW_REQUIRED", "UNSAFE_TO_AUTO_TRANSLATE", "BLOCKED"] as const;
export type FullCoverageIncompleteEvidenceAction = (typeof FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS)[number];
export function isFullCoverageIncompleteEvidenceAction(value: unknown): value is FullCoverageIncompleteEvidenceAction {
  return typeof value === "string" && (FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS as readonly string[]).includes(value);
}

/** The base kinds EVERY full-coverage tier requires, in canonical order. */
export const FULL_COVERAGE_BASE_GATE_KINDS: readonly GeometryPreservationGateCoverageKind[] = [
  "SILHOUETTE_XOR_OVER_UNION",
  "LOST_SILHOUETTE_RATIO",
  "THIN_REGION_COMPONENTS",
  "MISSING_UV_SEAM_EDGES",
  "MISSING_MATERIAL_BOUNDARY_EDGES",
  "INTRODUCED_DEGENERACY",
  "COLLAPSED_PROTECTED_EDGES",
];

/** What the tier under construction asks for -- this, and only this, decides which dimensions are REQUIRED. */
export interface FullCoverageTierShape {
  /** Must be `true` (see the module doc's UV-seam prerequisite). */
  readonly protectUvSeams: boolean;
  /** The number of reference views the tier's `preservation.validation` carries; silhouette and thin-part evidence need at least one. */
  readonly referenceViewCount: number;
  /** Whether the tier's `preservation.validation` carries a `thinPartPolicy`; thin-region evidence needs one. */
  readonly thinPartPolicyPresent: boolean;
  /** Which attribute channels the tier's `QuantizeGeometryAttributes` operation quantizes. */
  readonly attributeQuantizationRequested: GeometryPreservationAttributeQuantizationRequested;
}

export type FullCoverageConstraintValues = Partial<Record<GeometryPreservationGateCoverageKind, GeometryPreservationConstraint<number>>>;

export interface FullCoverageGatePolicyRequest {
  readonly tier: FullCoverageTierShape;
  /** One explicit, caller-supplied `{limit, onViolation}` per REQUIRED kind. No product default exists. */
  readonly constraints: FullCoverageConstraintValues;
  readonly incompleteEvidenceAction: FullCoverageIncompleteEvidenceAction;
}

export const FULL_COVERAGE_GATE_POLICY_INVALID_CODES = [
  "INCOMPLETE_EVIDENCE_ACTION_NOT_FAIL_CLOSED",
  "UNKNOWN_CONSTRAINT_KIND",
  "MISSING_REQUIRED_CONSTRAINT",
  "CONSTRAINT_NOT_REQUIRED_FOR_TIER",
  "UV_SEAM_PROTECTION_REQUIRED",
  "REFERENCE_VIEW_REQUIRED",
  "THIN_PART_POLICY_REQUIRED",
  "INVALID_CONSTRAINT_VALUE",
  "SEMANTICALLY_INCOHERENT",
] as const;
export type FullCoverageGatePolicyInvalidCode = (typeof FULL_COVERAGE_GATE_POLICY_INVALID_CODES)[number];

export type FullCoverageGatePolicyOutcome =
  | {
      readonly kind: "BUILT";
      readonly gatePolicy: GeometryPreservationGatePolicy;
      /** Exactly the kinds the policy configures, in canonical order (equal to {@link findRequiredGateCoverageKinds} for the tier). */
      readonly requiredKinds: readonly GeometryPreservationGateCoverageKind[];
    }
  | {
      readonly kind: "INVALID";
      readonly code: FullCoverageGatePolicyInvalidCode;
      readonly reason: string;
      /** The kinds the refusal is about, when it is about specific kinds (canonical order). */
      readonly kinds: readonly GeometryPreservationGateCoverageKind[];
    };

/**
 * The kinds a tier REQUIRES for full coverage, in canonical order: the seven
 * base kinds, plus NORMAL-deviation iff NORMAL quantization is requested,
 * plus UV-degeneracy iff TEXCOORD quantization is requested. Pure.
 */
export function findRequiredGateCoverageKinds(tier: Pick<FullCoverageTierShape, "attributeQuantizationRequested">): readonly GeometryPreservationGateCoverageKind[] {
  return GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => {
    if (kind === "NORMAL_QUANTIZATION_DEVIATION") return tier.attributeQuantizationRequested.normal;
    if (kind === "INTRODUCED_UV_DEGENERACY") return tier.attributeQuantizationRequested.texcoord;
    return true;
  });
}

/**
 * The required kinds a given (for example already-parsed) gate policy does
 * NOT configure, in canonical order. Empty means the policy has full
 * coverage for the tier. Pure; the builder's own output always yields `[]`.
 */
export function findMissingRequiredGateCoverageKinds(
  gatePolicy: GeometryPreservationGatePolicy,
  tier: Pick<FullCoverageTierShape, "attributeQuantizationRequested">,
): readonly GeometryPreservationGateCoverageKind[] {
  return findRequiredGateCoverageKinds(tier).filter((kind) => gatePolicy[GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind]] === undefined);
}

function invalid(code: FullCoverageGatePolicyInvalidCode, reason: string, kinds: readonly GeometryPreservationGateCoverageKind[] = []): FullCoverageGatePolicyOutcome {
  return { kind: "INVALID", code, reason, kinds };
}

/**
 * Builds the full-coverage gate policy for `request.tier`, or returns the
 * first applicable named refusal. The checks run in a fixed order (so the
 * refusal for a given request is deterministic): action, unknown kinds,
 * tier prerequisites, missing required kinds, kinds not required, then the
 * existing value/semantic validity of the assembled policy.
 */
export function buildFullCoverageGatePolicy(request: FullCoverageGatePolicyRequest): FullCoverageGatePolicyOutcome {
  const { tier, constraints, incompleteEvidenceAction } = request;

  if (!isFullCoverageIncompleteEvidenceAction(incompleteEvidenceAction)) {
    return invalid(
      "INCOMPLETE_EVIDENCE_ACTION_NOT_FAIL_CLOSED",
      `incompleteEvidenceAction must be one of ${FULL_COVERAGE_INCOMPLETE_EVIDENCE_ACTIONS.join(", ")} for a full-coverage policy; got ${JSON.stringify(incompleteEvidenceAction)} (IGNORE and WARN would let an unmeasured required dimension read as a pass).`,
    );
  }

  const unknownKinds = Object.keys(constraints).filter((key) => !isGeometryPreservationGateCoverageKind(key));
  if (unknownKinds.length > 0) {
    return invalid("UNKNOWN_CONSTRAINT_KIND", `constraints carries unknown kind(s): ${unknownKinds.join(", ")}.`);
  }

  if (!tier.protectUvSeams) {
    return invalid(
      "UV_SEAM_PROTECTION_REQUIRED",
      "full coverage requires the MISSING_UV_SEAM_EDGES dimension, and the existing semantic validity (RSP-6E CORR3 §11.3) accepts that constraint only when preservation.simplification.protectUvSeams is true.",
      ["MISSING_UV_SEAM_EDGES"],
    );
  }
  if (!Number.isInteger(tier.referenceViewCount) || tier.referenceViewCount < 1) {
    return invalid(
      "REFERENCE_VIEW_REQUIRED",
      `full coverage requires at least one reference view (silhouette and thin-region evidence are rasterized per view); got referenceViewCount ${String(tier.referenceViewCount)}.`,
      ["SILHOUETTE_XOR_OVER_UNION", "LOST_SILHOUETTE_RATIO", "THIN_REGION_COMPONENTS"],
    );
  }
  if (!tier.thinPartPolicyPresent) {
    return invalid("THIN_PART_POLICY_REQUIRED", "full coverage requires the THIN_REGION_COMPONENTS dimension, which can only be measured when the tier supplies a thinPartPolicy.", ["THIN_REGION_COMPONENTS"]);
  }

  const required = findRequiredGateCoverageKinds(tier);
  const missing = required.filter((kind) => constraints[kind] === undefined);
  if (missing.length > 0) {
    return invalid("MISSING_REQUIRED_CONSTRAINT", `a full-coverage policy requires an explicit constraint for every required kind; missing: ${missing.join(", ")}.`, missing);
  }
  const notRequired = GEOMETRY_PRESERVATION_GATE_COVERAGE_KINDS.filter((kind) => constraints[kind] !== undefined && !required.includes(kind));
  if (notRequired.length > 0) {
    return invalid(
      "CONSTRAINT_NOT_REQUIRED_FOR_TIER",
      `constraint(s) supplied for kind(s) this tier does not require (their quantization is not requested): ${notRequired.join(", ")}. A constraint that could never gather its evidence is refused, not dropped.`,
      notRequired,
    );
  }

  // Assembled in canonical kind order, then frozen. Every gate-policy
  // constraint key has the SAME value type, so writing through the
  // kind -> key map needs no cast.
  const assembled: { -readonly [K in keyof GeometryPreservationGatePolicy]: GeometryPreservationGatePolicy[K] } = {};
  for (const kind of required) {
    const constraint = constraints[kind];
    if (constraint === undefined) continue; // unreachable: `missing` above is empty.
    assembled[GEOMETRY_PRESERVATION_GATE_COVERAGE_POLICY_KEYS[kind]] = Object.freeze({ limit: constraint.limit, onViolation: constraint.onViolation });
  }
  assembled.incompleteEvidenceAction = incompleteEvidenceAction;
  const gatePolicy: GeometryPreservationGatePolicy = Object.freeze(assembled);

  const valueInvalidity = findGatePolicyInvalidity(gatePolicy);
  if (valueInvalidity !== undefined) {
    return invalid("INVALID_CONSTRAINT_VALUE", valueInvalidity);
  }
  const semanticInvalidity = findGatePolicySemanticInvalidity(
    gatePolicy,
    tier.referenceViewCount,
    tier.thinPartPolicyPresent,
    tier.protectUvSeams,
    tier.attributeQuantizationRequested,
  );
  if (semanticInvalidity !== undefined) {
    return invalid("SEMANTICALLY_INCOHERENT", semanticInvalidity);
  }

  return { kind: "BUILT", gatePolicy, requiredKinds: required };
}
