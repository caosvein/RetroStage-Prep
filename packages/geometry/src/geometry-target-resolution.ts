/**
 * RSP-6G-C (C4): DF-1 ratified as Option A -- the pure mechanics that turn an
 * EXACT RSP-6B prepared triangle count into either one absolute
 * `targetTriangleCount` or an explicit `NO_REDUCTION_NEEDED`, with a
 * resolution record that binds the answer to the exact basis it was computed
 * from, and the structural basis check that refuses to run a candidate whose
 * own prepared basis differs.
 *
 * WHY THIS EXISTS. A `SimplifyMesh` recipe carries an ABSOLUTE
 * `targetTriangleCount`, and the RSP-6C core rejects a target at or above the
 * prepared triangle count (with free text only). The prepared count is known
 * only after RSP-6B, and it can be lower than the inspection count (6B removes
 * degenerate triangles). DF-1 Option A therefore resolves the target from the
 * exact RSP-6B preparation evidence BEFORE any recipe or candidate exists.
 * The inspection count may only ever be a non-authoritative pre-filter; this
 * module takes no inspection count at all.
 *
 * WHAT THIS MODULE DOES NOT DO.
 *  - No calibrated number: the retention fractions are a caller-supplied,
 *    explicit table ({@link GeometryTargetResolutionPolicy}); there is no
 *    default and no product ratio here (RSP-6G-D owns calibration).
 *  - No I/O, no clock, no randomness, no hidden state: every function is pure
 *    over its explicit arguments.
 *  - No retry / recompute / clamp / mutation. A basis mismatch is a terminal,
 *    structured outcome; a computed target at or above the prepared count is
 *    `NO_REDUCTION_NEEDED`, never silently clamped to `prepared - 1`.
 *  - No recommendation, ranking or adoption.
 *
 * ARITHMETIC (single rule, documented): `rawTarget = Math.round(fraction *
 * preparedTriangleCount)` on IEEE-754 doubles, `target = max(1, rawTarget)`.
 * A prepared count below 2 cannot be reduced at all (a positive target must be
 * strictly below it) and resolves `NO_REDUCTION_NEEDED`. When `target >=
 * preparedTriangleCount` the prepared topology already satisfies the request
 * and the result is `NO_REDUCTION_NEEDED`. Otherwise the result is the target
 * exactly as computed: a computed `prepared - 1` is a real target, never a
 * clamp, because no clamp exists.
 *
 * CONSERVATIVE UNCERTAINTY. A caller supplies the asset role and relevance
 * explicitly. `UNSPECIFIED` is never a hidden default that loosens the
 * decision: an `UNSPECIFIED` relevance resolves to the MAXIMUM retention
 * fraction among the supplied entries for the tier (that is, the LEAST
 * reduction any known choice would have made), mirroring the Reference View
 * Rig's own `UNSPECIFIED` raster rule. The role is validated and recorded but
 * does not select any number in these mechanics (no role-keyed table exists
 * before RSP-6G-D), so an `UNSPECIFIED` role cannot loosen anything.
 */
import { CANDIDATE_LADDER_TIERS, isCandidateLadderTier, type CandidateLadderTier } from "./candidate-ladder-version.ts";
import type { GeometryCandidateDispositionReasonCode } from "./geometry-candidate-disposition-vocabulary.ts";
import {
  GEOMETRY_POLICY_MECHANICS_VERSION,
  isGeometryAssetRole,
  isGeometryRelevanceHint,
  type GeometryAssetRole,
  type GeometryPolicyMechanicsVersion,
  type GeometryRelevanceHint,
} from "./geometry-policy-vocabulary.ts";
import type { GeometryAnalysisIdentity } from "./primitive-input.ts";

/** Version marker of the DF-1 target-resolution implementation. Provenance/evidence for the resolution record; it is NOT `ToolchainIdentity` or `RecipeHash` material (the absolute target a resolver emits is what enters the recipe and therefore the hash). */
export const GEOMETRY_TARGET_RESOLUTION_VERSION = "rsp6g.targetResolution.v1" as const;
export type GeometryTargetResolutionVersion = typeof GEOMETRY_TARGET_RESOLUTION_VERSION;

/**
 * The closed reasons a resolution is `NO_REDUCTION_NEEDED`:
 *  - `PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION`: fewer than 2
 *    prepared triangles; no positive target can be strictly below the count.
 *  - `RESOLVED_TARGET_AT_OR_ABOVE_PREPARED`: the computed target is not below
 *    the prepared count, so the prepared topology already satisfies it.
 */
export const GEOMETRY_NO_REDUCTION_NEEDED_REASONS = [
  "PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION",
  "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED",
] as const;
export type GeometryNoReductionNeededReason = (typeof GEOMETRY_NO_REDUCTION_NEEDED_REASONS)[number];

/** The EXACT RSP-6B prepared basis a target is resolved against. */
export interface GeometryPreparedTriangleBasis {
  /** The governed primitive this basis belongs to (source graph, content selection, primitive/mesh locators). */
  readonly identity: GeometryAnalysisIdentity;
  /** `GeometryPreparationResult.metrics.triangleCountAfter` of the exact preparation run -- a positive integer. Never an inspection estimate. */
  readonly preparedTriangleCount: number;
  /** Deterministic identity of the preparation evidence the count was read from (computed by the intake layer; recorded verbatim, never parsed here). */
  readonly preparationEvidenceIdentity: string;
}

/** Retention fractions by KNOWN relevance for one ladder tier. Each is a caller-supplied number in (0, 1]; a closer view never retains LESS than a more distant one. */
export interface GeometryTargetRetentionTable {
  readonly closeView: number;
  readonly midView: number;
  readonly distant: number;
}

/** The explicit, caller-supplied policy input. No member has a default. */
export interface GeometryTargetResolutionPolicy {
  /** Opaque identity of the catalog / policy input these fractions came from (for example a calibrated catalog version). Recorded verbatim; must be a non-empty string. */
  readonly policyInputIdentity: string;
  /** Retention fractions per ladder tier; a more conservative tier never retains LESS than a more aggressive one, for every relevance. */
  readonly retentionByTier: Readonly<Record<CandidateLadderTier, GeometryTargetRetentionTable>>;
}

export interface GeometryTargetResolutionRequest {
  readonly basis: GeometryPreparedTriangleBasis;
  readonly tier: CandidateLadderTier;
  /** Explicit; `UNSPECIFIED` is honest and never loosens (see the module doc). */
  readonly role: GeometryAssetRole;
  /** Explicit; `UNSPECIFIED` resolves to the maximum retention among the supplied entries. */
  readonly relevance: GeometryRelevanceHint;
  readonly policy: GeometryTargetResolutionPolicy;
}

export type GeometryTargetResolutionRelevanceRule = "EXPLICIT_RETENTION_FOR_RELEVANCE" | "UNSPECIFIED_MAXIMUM_OF_SUPPLIED_RETENTION_ENTRIES";

export type GeometryResolvedTopologyTarget =
  | { readonly kind: "TARGET_TRIANGLE_COUNT"; readonly targetTriangleCount: number }
  | { readonly kind: "NO_REDUCTION_NEEDED"; readonly reason: GeometryNoReductionNeededReason };

/** The deterministic, plain-data record of one resolution: everything needed to reproduce it and to prove which basis it was bound to. */
export interface GeometryTargetResolutionRecord {
  readonly resolutionVersion: GeometryTargetResolutionVersion;
  readonly mechanicsVersion: GeometryPolicyMechanicsVersion;
  readonly basis: GeometryPreparedTriangleBasis;
  readonly tier: CandidateLadderTier;
  readonly role: GeometryAssetRole;
  readonly relevance: GeometryRelevanceHint;
  readonly relevanceRule: GeometryTargetResolutionRelevanceRule;
  readonly policyInputIdentity: string;
  /** The retention fraction actually used (after the `UNSPECIFIED` rule, when it applied). */
  readonly retentionFraction: number;
  readonly resolved: GeometryResolvedTopologyTarget;
}

export const GEOMETRY_TARGET_RESOLUTION_INVALID_CODES = ["INVALID_BASIS", "INVALID_POLICY", "INVALID_TIER", "INVALID_ROLE", "INVALID_RELEVANCE"] as const;
export type GeometryTargetResolutionInvalidCode = (typeof GEOMETRY_TARGET_RESOLUTION_INVALID_CODES)[number];

export type GeometryTargetResolutionOutcome =
  | { readonly kind: "RESOLVED"; readonly record: GeometryTargetResolutionRecord }
  | { readonly kind: "INVALID_REQUEST"; readonly code: GeometryTargetResolutionInvalidCode; readonly reason: string };

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isFractionInHalfOpenUnit(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function findBasisInvalidity(basis: GeometryPreparedTriangleBasis): string | undefined {
  if (basis === null || typeof basis !== "object") {
    return "basis must be an object.";
  }
  if (!isPositiveInteger(basis.preparedTriangleCount)) {
    return `basis.preparedTriangleCount must be a positive integer read from the exact RSP-6B preparation evidence; got ${String(basis.preparedTriangleCount)}.`;
  }
  if (!isNonEmptyString(basis.preparationEvidenceIdentity)) {
    return "basis.preparationEvidenceIdentity must be a non-empty string.";
  }
  const identity = basis.identity as GeometryAnalysisIdentity | null | undefined;
  if (identity === null || identity === undefined || typeof identity !== "object") {
    return "basis.identity must be the governed primitive's GeometryAnalysisIdentity.";
  }
  if (!isNonEmptyString(identity.sourceGraphHash) || !isNonEmptyString(identity.primitiveLocatorValue) || !isNonEmptyString(identity.meshLocatorValue)) {
    return "basis.identity must carry non-empty sourceGraphHash, primitiveLocatorValue and meshLocatorValue.";
  }
  return undefined;
}

function findRetentionTableInvalidity(name: string, table: GeometryTargetRetentionTable): string | undefined {
  if (table === null || typeof table !== "object") {
    return `${name} must be an object with closeView, midView and distant retention fractions; there is no default.`;
  }
  for (const key of ["closeView", "midView", "distant"] as const) {
    if (!isFractionInHalfOpenUnit(table[key])) {
      return `${name}.${key} must be a finite retention fraction in (0, 1]; got ${String(table[key])}.`;
    }
  }
  if (table.closeView < table.midView || table.midView < table.distant) {
    return `${name} must satisfy closeView >= midView >= distant (a closer view never retains less than a more distant one).`;
  }
  return undefined;
}

/**
 * Validates a caller-supplied policy: a non-empty identity, a complete,
 * in-range, internally ordered retention table for EVERY ladder tier, and the
 * cross-tier ordering (for each relevance, Conservative >= Balanced >=
 * Aggressive). Returns a reason, or `undefined` when valid. No default exists
 * for any member.
 */
export function findGeometryTargetResolutionPolicyInvalidity(policy: GeometryTargetResolutionPolicy): string | undefined {
  if (policy === null || typeof policy !== "object") {
    return "policy must be an object; there is no default policy.";
  }
  if (!isNonEmptyString(policy.policyInputIdentity)) {
    return "policy.policyInputIdentity must be a non-empty string naming the catalog / policy input the fractions came from.";
  }
  if (policy.retentionByTier === null || typeof policy.retentionByTier !== "object") {
    return "policy.retentionByTier must be an object with one retention table per ladder tier.";
  }
  for (const tier of CANDIDATE_LADDER_TIERS) {
    const invalid = findRetentionTableInvalidity(`policy.retentionByTier.${tier}`, policy.retentionByTier[tier]);
    if (invalid !== undefined) {
      return invalid;
    }
  }
  for (const key of ["closeView", "midView", "distant"] as const) {
    const conservative = policy.retentionByTier.Conservative[key];
    const balanced = policy.retentionByTier.Balanced[key];
    const aggressive = policy.retentionByTier.Aggressive[key];
    if (conservative < balanced || balanced < aggressive) {
      return `policy.retentionByTier must satisfy Conservative >= Balanced >= Aggressive for ${key} (a more conservative tier never retains less).`;
    }
  }
  return undefined;
}

/**
 * The retention fraction a relevance resolves to under one tier's table. A
 * known relevance uses exactly its own entry. `UNSPECIFIED` uses the MAXIMUM
 * of the three entries, i.e. the least reduction any known choice would have
 * made: uncertainty never increases reduction. The table must already be valid.
 */
export function resolveGeometryTargetRetentionFraction(
  relevance: GeometryRelevanceHint,
  table: GeometryTargetRetentionTable,
): { readonly retentionFraction: number; readonly rule: GeometryTargetResolutionRelevanceRule } {
  switch (relevance) {
    case "CLOSE_VIEW":
      return { retentionFraction: table.closeView, rule: "EXPLICIT_RETENTION_FOR_RELEVANCE" };
    case "MID_VIEW":
      return { retentionFraction: table.midView, rule: "EXPLICIT_RETENTION_FOR_RELEVANCE" };
    case "DISTANT":
      return { retentionFraction: table.distant, rule: "EXPLICIT_RETENTION_FOR_RELEVANCE" };
    case "UNSPECIFIED":
      return { retentionFraction: Math.max(table.closeView, table.midView, table.distant), rule: "UNSPECIFIED_MAXIMUM_OF_SUPPLIED_RETENTION_ENTRIES" };
  }
}

function invalid(code: GeometryTargetResolutionInvalidCode, reason: string): GeometryTargetResolutionOutcome {
  return { kind: "INVALID_REQUEST", code, reason };
}

/**
 * DF-1 Option A: resolves one tier's topology target from the exact prepared
 * basis and an explicit policy. Pure and deterministic: equal requests give
 * equal records. See the module doc for the arithmetic and the
 * `NO_REDUCTION_NEEDED` rule.
 */
export function resolveGeometryTopologyTarget(request: GeometryTargetResolutionRequest): GeometryTargetResolutionOutcome {
  const basisInvalidity = findBasisInvalidity(request.basis);
  if (basisInvalidity !== undefined) {
    return invalid("INVALID_BASIS", basisInvalidity);
  }
  if (!isCandidateLadderTier(request.tier)) {
    return invalid("INVALID_TIER", `tier must be one of ${CANDIDATE_LADDER_TIERS.join(", ")}; got ${JSON.stringify(request.tier)}.`);
  }
  if (!isGeometryAssetRole(request.role)) {
    return invalid("INVALID_ROLE", `role must be a member of the closed role vocabulary; got ${JSON.stringify(request.role)}.`);
  }
  if (!isGeometryRelevanceHint(request.relevance)) {
    return invalid("INVALID_RELEVANCE", `relevance must be a member of the closed relevance vocabulary; got ${JSON.stringify(request.relevance)}.`);
  }
  const policyInvalidity = findGeometryTargetResolutionPolicyInvalidity(request.policy);
  if (policyInvalidity !== undefined) {
    return invalid("INVALID_POLICY", policyInvalidity);
  }

  const { retentionFraction, rule } = resolveGeometryTargetRetentionFraction(request.relevance, request.policy.retentionByTier[request.tier]);
  const prepared = request.basis.preparedTriangleCount;

  let resolved: GeometryResolvedTopologyTarget;
  if (prepared < 2) {
    resolved = { kind: "NO_REDUCTION_NEEDED", reason: "PREPARED_TRIANGLE_COUNT_BELOW_MINIMUM_FOR_REDUCTION" };
  } else {
    const target = Math.max(1, Math.round(retentionFraction * prepared));
    resolved = target >= prepared ? { kind: "NO_REDUCTION_NEEDED", reason: "RESOLVED_TARGET_AT_OR_ABOVE_PREPARED" } : { kind: "TARGET_TRIANGLE_COUNT", targetTriangleCount: target };
  }

  const record: GeometryTargetResolutionRecord = Object.freeze({
    resolutionVersion: GEOMETRY_TARGET_RESOLUTION_VERSION,
    mechanicsVersion: GEOMETRY_POLICY_MECHANICS_VERSION,
    basis: Object.freeze({
      identity: Object.freeze({
        sourceGraphHash: request.basis.identity.sourceGraphHash,
        primitiveLocatorValue: request.basis.identity.primitiveLocatorValue,
        meshLocatorValue: request.basis.identity.meshLocatorValue,
        ...(request.basis.identity.contentSelectionIdentityValue === undefined ? {} : { contentSelectionIdentityValue: request.basis.identity.contentSelectionIdentityValue }),
      }),
      preparedTriangleCount: prepared,
      preparationEvidenceIdentity: request.basis.preparationEvidenceIdentity,
    }),
    tier: request.tier,
    role: request.role,
    relevance: request.relevance,
    relevanceRule: rule,
    policyInputIdentity: request.policy.policyInputIdentity,
    retentionFraction,
    resolved: Object.freeze(resolved),
  });
  return { kind: "RESOLVED", record };
}

/** What a resolved tier becomes: a simplification tier with an absolute target, a precision-only tier (DI-1), or no transform candidate at all. */
export type GeometryTierExecutionShape =
  | { readonly kind: "SIMPLIFICATION_TIER"; readonly targetTriangleCount: number }
  | { readonly kind: "PRECISION_ONLY_TIER" }
  | { readonly kind: "NO_TRANSFORM_CANDIDATE" };

/**
 * Maps a resolution to the execution shape it implies. A resolved target is a
 * simplification tier (Stage 40 may still follow it, exactly as before).
 * `NO_REDUCTION_NEEDED` never becomes a simplifier request: with a meaningful
 * precision request it is the precision-only shape (DI-1), without one there
 * is NO transform candidate (nothing is dispatched, nothing is fabricated).
 */
export function resolveGeometryTierExecutionShape(record: GeometryTargetResolutionRecord, precisionRequested: boolean): GeometryTierExecutionShape {
  if (record.resolved.kind === "TARGET_TRIANGLE_COUNT") {
    return { kind: "SIMPLIFICATION_TIER", targetTriangleCount: record.resolved.targetTriangleCount };
  }
  return precisionRequested ? { kind: "PRECISION_ONLY_TIER" } : { kind: "NO_TRANSFORM_CANDIDATE" };
}

/** The exact prepared facts a candidate run observed (or a resolution recorded). `preparationEvidenceIdentity` is optional so the worker, which reads counts only, can use the same check. */
export interface GeometryPreparedBasisObservation {
  readonly preparedTriangleCount: number;
  readonly preparationEvidenceIdentity?: string;
}

export type GeometryPreparedBasisCheckOutcome =
  | { readonly kind: "MATCH" }
  | {
      readonly kind: "PREPARED_BASIS_MISMATCH";
      readonly reasonCode: Extract<GeometryCandidateDispositionReasonCode, "PREPARED_BASIS_MISMATCH">;
      /** The first differing field, in a fixed check order (count, then evidence identity). */
      readonly field: "PREPARED_TRIANGLE_COUNT" | "PREPARATION_EVIDENCE_IDENTITY";
      readonly expected: string;
      readonly actual: string;
    };

/**
 * The mandatory fail-closed basis check. `expected` is the basis the target
 * was resolved against; `actual` is what the candidate run observed. A
 * difference is terminal: this function never suggests a retry, a recompute,
 * a clamp or a mutation, and its result is a structured value -- callers
 * branch on `kind`/`field`, never on free text. The evidence identity is
 * compared only when BOTH sides carry one.
 */
export function checkGeometryPreparedBasis(expected: GeometryPreparedBasisObservation, actual: GeometryPreparedBasisObservation): GeometryPreparedBasisCheckOutcome {
  if (expected.preparedTriangleCount !== actual.preparedTriangleCount) {
    return {
      kind: "PREPARED_BASIS_MISMATCH",
      reasonCode: "PREPARED_BASIS_MISMATCH",
      field: "PREPARED_TRIANGLE_COUNT",
      expected: String(expected.preparedTriangleCount),
      actual: String(actual.preparedTriangleCount),
    };
  }
  if (expected.preparationEvidenceIdentity !== undefined && actual.preparationEvidenceIdentity !== undefined && expected.preparationEvidenceIdentity !== actual.preparationEvidenceIdentity) {
    return {
      kind: "PREPARED_BASIS_MISMATCH",
      reasonCode: "PREPARED_BASIS_MISMATCH",
      field: "PREPARATION_EVIDENCE_IDENTITY",
      expected: expected.preparationEvidenceIdentity,
      actual: actual.preparationEvidenceIdentity,
    };
  }
  return { kind: "MATCH" };
}
