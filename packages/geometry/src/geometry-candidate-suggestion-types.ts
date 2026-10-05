/**
 * RSP-6G-E (Layer 2): the plain-data contracts of the EXPLICIT-INTENT candidate suggestion.
 *
 * Layer 2 is a SEPARATE concept from Layer 1 (the candidate disposition). Layer 1 answers "what is the standing of THIS
 * slot?" and never chooses another candidate. Layer 2 answers "given the caller's explicit intent, which slot (if any)
 * does the evidence support suggesting?" It consumes only the FINAL Layer-1 dispositions plus the minimal objective facts
 * its three intents need (the ladder tier, the candidate's final triangle count and `LogicalOutputIdentity`, the homogeneity
 * context of the slot, and -- optionally -- caller-supplied tier distinguishability evidence). It never re-derives a
 * disposition, never reads gate evidence, never scores or ranks globally, never reads candidate bytes, and never adopts
 * anything: a suggested slot is a REFERENCE for a person or a later, separately authorized step.
 *
 * THE INTENT IS ALWAYS EXPLICIT. There is no default intent and no default tier: the caller must supply one of the closed
 * intents below, and an absent intent is `INVALID_INPUT`. Nothing here maps a product profile (PS1, PS2, ...) to an intent.
 *
 * ELIGIBILITY. A slot is eligible for a suggestion only by its FINAL Layer-1 disposition:
 *  - `RECOMMENDABLE` (a generated candidate that passed every rule), or
 *  - `NO_REDUCTION_NEEDED` (the explicit "keep the prepared geometry" option; no candidate exists and none is invented).
 * `NOT_EVALUATED`, `CANDIDATE_ABSENT`, `INTEGRITY_REJECTED`, `PRESERVATION_REJECTED`, `EVIDENCE_INSUFFICIENT` and
 * `NEEDS_HUMAN_REVIEW` slots are never suggested under any intent, whatever their size or tier.
 *
 *  - `EXACT_TIER{requestedTier}`: the caller asked for exactly that tier. It is suggested iff THAT tier's slot is eligible;
 *    otherwise the result is `NO_SUGGESTION` -- never a silent fallback to a neighbouring tier.
 *  - `PREFER_PRESERVATION`: among the eligible slots, the least transformed option in the ladder's own declared order: the
 *    no-reduction option first, then `Conservative`, `Balanced`, `Aggressive`. The order is the ladder's definition, not a score.
 *  - `PREFER_ECONOMY`: among the `RECOMMENDABLE` generated slots only (a no-reduction slot has no candidate to compare), the
 *    one with the smallest FINAL triangle count. A tie at the minimum is `NO_UNIQUE_SUGGESTION` (no second key breaks it).
 *
 * AMBIGUITY. For the two PREFER_* intents, when caller-supplied evidence says the two competing top choices are ADJACENT
 * ladder tiers whose pair is `INDISTINGUISHABLE`, no unique winner is manufactured: `NO_SUGGESTION` with
 * `NO_UNIQUE_SUGGESTION` + `TIER_INDISTINGUISHABLE`. Absent evidence claims nothing. `EXACT_TIER` always honours the request.
 *
 * HOMOGENEOUS SET. All slots of one suggestion share one context (same source graph, content selection, prepared basis, role,
 * relevance, precision level and catalog / resolver generation). Slots of different contexts are never compared:
 * `NO_SUGGESTION` with `INVALID_SUGGESTION_SET` naming the keys that differ. There is no cross-precision, cross-role or
 * cross-source ranking and no combined score.
 *
 * Versions (`rsp6g.geometrySelectionIntent.v1`, `rsp6g.candidateSuggestion.v1`) are provenance/evidence only: never
 * `ToolchainIdentity`, `RecipeHash` or `LogicalOutputIdentity` material.
 */
import type { CandidateLadderTier } from "./candidate-ladder-version.ts";
import type { GeometryCandidateDisposition } from "./geometry-candidate-disposition-vocabulary.ts";

export const GEOMETRY_SELECTION_INTENT_VERSION = "rsp6g.geometrySelectionIntent.v1" as const;
export type GeometrySelectionIntentVersion = typeof GEOMETRY_SELECTION_INTENT_VERSION;

export const GEOMETRY_CANDIDATE_SUGGESTION_VERSION = "rsp6g.candidateSuggestion.v1" as const;
export type GeometryCandidateSuggestionVersion = typeof GEOMETRY_CANDIDATE_SUGGESTION_VERSION;

/** The closed intent kinds, in canonical order. */
export const GEOMETRY_SELECTION_INTENT_KINDS = ["EXACT_TIER", "PREFER_PRESERVATION", "PREFER_ECONOMY"] as const;
export type GeometrySelectionIntentKind = (typeof GEOMETRY_SELECTION_INTENT_KINDS)[number];

export type GeometrySelectionIntent =
  | { readonly kind: "EXACT_TIER"; readonly requestedTier: CandidateLadderTier }
  | { readonly kind: "PREFER_PRESERVATION" }
  | { readonly kind: "PREFER_ECONOMY" };

/**
 * The keys that must be IDENTICAL across every slot of one suggestion, in canonical order. Together they say "the same source, the same
 * selected content, the same prepared basis, the same role / relevance, the same precision level and the same catalog / resolver generation":
 * a set that differs in any of them is not one comparable ladder.
 */
export const GEOMETRY_SUGGESTION_CONTEXT_KEYS = [
  "sourceGraphHash",
  "contentSelectionIdentity",
  "preparedBasisIdentity",
  "preparedTriangleCount",
  "role",
  "relevance",
  "precisionLevel",
  "catalogVersion",
  "resolverVersion",
  "catalogEvidenceDigest",
  "policyInputIdentity",
] as const;
export type GeometrySuggestionContextKey = (typeof GEOMETRY_SUGGESTION_CONTEXT_KEYS)[number];

/** The homogeneity context of one slot. Opaque values compared by equality; the catalog keys are `null` for a recipe not resolved from the governed catalog (and the content selection is `null` for a whole-source run). */
export interface GeometrySuggestionSlotContext {
  readonly sourceGraphHash: string;
  /** `null` is a whole-source run with no content selection (the prepared basis carries no `contentSelectionIdentityValue`): two `null`s are the same context. */
  readonly contentSelectionIdentity: string | null;
  readonly preparedBasisIdentity: string;
  readonly preparedTriangleCount: number;
  readonly role: string;
  readonly relevance: string;
  /** The semantic precision-level label (for example the D `precisionLevel`). */
  readonly precisionLevel: string;
  readonly catalogVersion: string | null;
  readonly resolverVersion: string | null;
  readonly catalogEvidenceDigest: string | null;
  /**
   * RSP-6G-E CORR1: the DF-1 policy identity (`GeometryTargetResolutionRecord.policyInputIdentity`) the slot's topology target was resolved with. Slots resolved
   * with different target-resolution policies are not one comparable ladder, whether or not their recipes came from the governed catalog (a non-empty string:
   * every DF-1 record carries one). Slots of ONE policy stay comparable even though their recipes (and `RecipeHash`es) differ; sameness of `RecipeHash` is never required.
   */
  readonly policyInputIdentity: string;
}

/** One candidate slot as Layer 2 sees it: the FINAL Layer-1 disposition and the minimal objective facts the intents need. */
export interface GeometryCandidateSuggestionSlot {
  readonly tier: CandidateLadderTier;
  readonly disposition: GeometryCandidateDisposition;
  /** The candidate's FINAL triangle count: a non-negative integer for a `RECOMMENDABLE` slot; `null` (or an ignored integer) otherwise. */
  readonly candidateTriangleCount: number | null;
  /** The final candidate's `LogicalOutputIdentity` (an opaque reference): a non-empty string for a `RECOMMENDABLE` slot; `null` (or an ignored string) otherwise. */
  readonly candidateLogicalOutputIdentity: string | null;
  readonly context: GeometrySuggestionSlotContext;
}

/** The verdict vocabulary of a tier-pair distinguishability finding (the D `DDistinguishVerdict` values). */
export const GEOMETRY_TIER_DISTINGUISHABILITY_VERDICTS = ["DISTINGUISHABLE", "INDISTINGUISHABLE", "NOT_APPLICABLE"] as const;
export type GeometryTierDistinguishabilityVerdict = (typeof GEOMETRY_TIER_DISTINGUISHABILITY_VERDICTS)[number];

/** One finding about two ADJACENT ladder tiers (`lower` is the more conservative one), for the role / relevance / precision level of the slots. */
export interface GeometryTierDistinguishabilityPair {
  readonly lower: CandidateLadderTier;
  readonly higher: CandidateLadderTier;
  readonly verdict: GeometryTierDistinguishabilityVerdict;
}

/** Caller-supplied, already-measured tier distinguishability evidence (for example from the RSP-6G-D tables). Context only; never computed here. */
export interface GeometryTierDistinguishabilityEvidence {
  readonly pairs: readonly GeometryTierDistinguishabilityPair[];
}

export interface GeometryCandidateSuggestionInput {
  readonly intent: GeometrySelectionIntent;
  readonly slots: readonly GeometryCandidateSuggestionSlot[];
  /** Optional evidence. Absent means "no claim": it never makes a pair indistinguishable. */
  readonly tierDistinguishability?: GeometryTierDistinguishabilityEvidence;
}

/**
 * The closed suggestion reason vocabulary, in canonical order (selection reasons first, then the reasons for no suggestion). Disjoint from the
 * candidate dispositions, the disposition reason codes and the gate statuses (a mechanical test pins it).
 */
export const GEOMETRY_SUGGESTION_REASON_CODES = [
  "EXACT_TIER_SELECTED",
  "PRESERVATION_INTENT_SELECTED",
  "ECONOMY_INTENT_SELECTED",
  "NO_REDUCTION_OPTION_SELECTED",
  "REQUESTED_TIER_NOT_RECOMMENDABLE",
  "NO_RECOMMENDABLE_CANDIDATES",
  "NO_UNIQUE_SUGGESTION",
  "TIER_INDISTINGUISHABLE",
  "INVALID_SUGGESTION_SET",
] as const;
export type GeometrySuggestionReasonCode = (typeof GEOMETRY_SUGGESTION_REASON_CODES)[number];

/** Why a suggestion input could not be evaluated at all. Closed, structured; never free text. */
export const GEOMETRY_SUGGESTION_INVALID_INPUT_CODES = [
  "INPUT_NOT_AN_OBJECT",
  "INTENT_NOT_SUPPLIED",
  "UNKNOWN_INTENT_KIND",
  "UNKNOWN_REQUESTED_TIER",
  "INVALID_SLOTS",
  "EMPTY_SLOT_SET",
  "UNKNOWN_TIER",
  "DUPLICATE_TIER",
  "UNKNOWN_DISPOSITION",
  "INVALID_SLOT_CONTEXT",
  "INVALID_TRIANGLE_COUNT",
  "INVALID_LOGICAL_OUTPUT_IDENTITY",
  "INVALID_DISTINGUISHABILITY_EVIDENCE",
  "REQUESTED_TIER_NOT_IN_SET",
] as const;
export type GeometrySuggestionInvalidInputCode = (typeof GEOMETRY_SUGGESTION_INVALID_INPUT_CODES)[number];

/** Every slot Layer 2 looked at, in the ladder's canonical tier order: the disposition is the slot's own, never rewritten. */
export interface GeometryCandidateSuggestionConsideredSlot {
  readonly tier: CandidateLadderTier;
  readonly disposition: GeometryCandidateDisposition;
  readonly candidateTriangleCount: number | null;
  readonly candidateLogicalOutputIdentity: string | null;
}

interface GeometryCandidateSuggestionBase {
  readonly selectionIntentVersion: GeometrySelectionIntentVersion;
  readonly candidateSuggestionVersion: GeometryCandidateSuggestionVersion;
  /** The explicit intent the caller supplied, echoed (never defaulted). */
  readonly intent: GeometrySelectionIntent;
  readonly considered: readonly GeometryCandidateSuggestionConsideredSlot[];
}

export type GeometryCandidateSuggestionOutcome =
  /** Exactly one `RECOMMENDABLE` generated candidate is suggested, by reference. Nothing is adopted; no candidate bytes are carried. */
  | (GeometryCandidateSuggestionBase & {
      readonly kind: "SUGGESTED_CANDIDATE";
      readonly tier: CandidateLadderTier;
      readonly disposition: "RECOMMENDABLE";
      readonly candidateTriangleCount: number;
      readonly candidateLogicalOutputIdentity: string;
      readonly reasonCodes: readonly GeometrySuggestionReasonCode[];
    })
  /** The explicit "keep the prepared geometry" option is suggested: no candidate exists, so there is no identity or count to reference. `noReductionTiers` lists every no-reduction slot. */
  | (GeometryCandidateSuggestionBase & {
      readonly kind: "SUGGESTED_NO_REDUCTION";
      readonly tier: CandidateLadderTier;
      readonly disposition: "NO_REDUCTION_NEEDED";
      readonly noReductionTiers: readonly CandidateLadderTier[];
      readonly reasonCodes: readonly GeometrySuggestionReasonCode[];
    })
  /**
   * No unique, supportable suggestion exists (a valid, honest result). `tiers` names the slots involved (the requested tier, the tied or
   * indistinguishable tiers; empty when none exists). Exactly one of the structured detail fields accompanies the matching reason.
   */
  | (GeometryCandidateSuggestionBase & {
      readonly kind: "NO_SUGGESTION";
      readonly reasonCodes: readonly GeometrySuggestionReasonCode[];
      readonly tiers: readonly CandidateLadderTier[];
      /** `REQUESTED_TIER_NOT_RECOMMENDABLE`: the requested tier and its own final disposition (no other tier is substituted). */
      readonly requestedTier?: CandidateLadderTier;
      readonly requestedTierDisposition?: GeometryCandidateDisposition;
      /** `TIER_INDISTINGUISHABLE`: the supplied findings that made the two competing top choices ambiguous. */
      readonly indistinguishablePairs?: readonly GeometryTierDistinguishabilityPair[];
      /** `INVALID_SUGGESTION_SET`: the context keys on which the slots differ, in canonical key order. */
      readonly inconsistentContextKeys?: readonly GeometrySuggestionContextKey[];
    })
  | { readonly kind: "INVALID_INPUT"; readonly code: GeometrySuggestionInvalidInputCode; readonly path: string };
